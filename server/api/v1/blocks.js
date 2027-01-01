import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { createdBlock, publicBlock, publicTranslation } from './blockResponses.js';
import {
  getBlockById,
  getBlockDatesByYearMonth,
  getAllBlockYearMonthCombos,
  createBlock,
  updateBlock,
  getPublicTranslations,
  findByRoomWithLangPref,
  findByDateWithLangPref
} from '../../db/blockService.js';
import Block from '../../db/models/Block.js';
import { canSelectRoom } from '../../db/roomService.js';
import { createFlag } from '../../db/flagService.js';
import { updateUserStreak } from '../../db/userService.js';
import optionalAuth from '../../middleware/optionalAuth.js';
import { normalizeEditorialInput } from '../../db/editorial.js';
import { normalizeBannerImageInput } from '../../db/bannerImage.js';
import { generateAnonymousId } from '../../utils/anonymousId.js';
import { QuestDomainError } from '../../db/questErrors.js';
import { assertQuestMutationAllowedForBlock } from '../../db/questBlockMutationService.js';
import {
  createQuestSubmission,
  deleteBlockWithQuestReconciliation
} from '../../db/questSubmissionService.js';
import { QUEST_BLOCK_OPERATIONS } from '../../db/questSubmissionPolicy.js';
import {
  canEditBlockContent,
  canManageBlock,
  parseEditTokens
} from '../../utils/block.js';
import {
  enqueueForestOwnerGroupReconciliationForBlock
} from '../../services/forestOwnerGroupReconciliationQueue.js';
import {
  assertSupportedContentLanguage,
  resolvePostTranslation
} from '../../services/postTranslationResolver.js';

const roomScopedRouter = Router({ mergeParams: true });
const globalRouter = Router();

function getValidationMessage(error, fallbackMessage) {
  if (error?.name === 'ValidationError' || error?.name === 'CastError') {
    return error.message;
  }
  return fallbackMessage;
}

function sendQuestMutationError(res, error) {
  if (!(error instanceof QuestDomainError)) return false;
  res.status(error.status || 409).json({
    error: 'This block cannot be changed during its current quest review state.',
    code: error.code,
    details: error.details
  });
  return true;
}

function normalizeVisibility(value, user) {
  if (!user) return 'public';
  return value === 'unlisted' ? 'unlisted' : 'public';
}

export function buildQuestAwareBlockCreator({
  createBlockFn = createBlock,
  createSubmissionFn = createQuestSubmission,
  BlockModel = Block
} = {}) {
  return async function createQuestAwareBlock({ blockData, questId = null, questItemId = null, userId }) {
    const block = await createBlockFn(blockData);
    if (!questId) return { block, questSubmission: null };
    try {
      const questSubmission = await createSubmissionFn({
        questId,
        itemId: questItemId || null,
        blockId: block._id,
        ownerUserId: userId
      });
      return { block, questSubmission };
    } catch (error) {
      await BlockModel.deleteOne({ _id: block._id });
      throw error;
    }
  };
}

const createQuestAwareBlock = buildQuestAwareBlockCreator();

const useBlockAPI = (app) => {
  // 🏠 Room-specific block routes
  app.use('/api/v1/rooms/:room_id/blocks', roomScopedRouter);

  // 🌍 Global block routes
  app.use('/api/v1/blocks', globalRouter);

  /** 🏠 Room-Specific Endpoints **/

  // 📌 Get all blocks for a specific room
  roomScopedRouter.get('/', async (req, res) => {
    const { room_id } = req.params;
    const { status, startDate, endDate, lang } = req.query;
    // Deriva el idioma: prioridad a query → usuario → header → default 'en'
    const preferredLang = lang
      || req.user?.preferredLang
      || (req.acceptsLanguages()[0] || 'en').split('-')[0]
      || 'en';

    try {
      // Intentamos primero en preferredLang
      const blocks = await findByRoomWithLangPref({
        roomId: room_id,
        preferredLang,
        status,
        startDate,
        endDate,
        sortBy: 'voteCount',  // o el que quieras
        limit: 20
      });

      res.status(200).json(blocks.map(publicBlock));
    } catch (error) {
      console.error('Error fetching blocks:', error.message);
      res.status(500).json({ error: 'Failed to fetch blocks.' });
    }
  });

  // 📌 Create a new block (within a specific room)
  roomScopedRouter.post('/', optionalAuth, async (req, res) => {
    const { room_id } = req.params;
    const {
      title,
      description,
      tags,
      content,
      visibility,
      lang,
      groupId,
      originalBlock,
      audienceScope,
      translationPriority,
      editorial,
      bannerImage,
      timeZone,
      questId,
      questItemId
    } = req.body;

    if (!title || title.length < 3) {
      return res
        .status(400)
        .json({ error: 'Title is required and must be at least 3 characters long.' });
    }
    if (questId && !req.user) {
      return res.status(401).json({ error: 'Sign in to create a quest contribution.' });
    }

    // A signed-in form must not silently become an anonymous public post on expiry.
    if (req.body.requiresAuth && !req.user) {
      return res.status(401).json({ code: 'SESSION_REQUIRED', error: 'Please sign in again.' });
    }

    let sourceBlock = null;
    if (originalBlock) {
      const requestedSource = await getBlockById(originalBlock);
      if (!requestedSource) {
        return res.status(400).json({ error: 'Source block not found.' });
      }
      const family = await Block.find({ groupId: requestedSource.groupId })
        .select('_id roomId creator groupId lang originalBlock sourceLanguage createdAt')
        .lean();
      sourceBlock = resolvePostTranslation(family, '__source_only__')?.canonicalSourceRecord
        || requestedSource;
      if (groupId && String(groupId) !== String(requestedSource.groupId)) {
        return res.status(400).json({ error: 'groupId does not match the source block family.' });
      }
    } else if (groupId) {
      return res.status(400).json({ error: 'A groupId requires an originalBlock.' });
    }

    let normalizedLang;
    try {
      normalizedLang = assertSupportedContentLanguage(
        lang || req.user?.preferredLang || 'en'
      );
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }


    const existingTokens = parseEditTokens(req.cookies.edit_tokens);

    let normalizedEditorial;
    let normalizedBannerImage;
    try {
      normalizedEditorial = normalizeEditorialInput(editorial);
      normalizedBannerImage = normalizeBannerImageInput(bannerImage);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    const blockData = {
      title,
      description,
      content: content || '',
      tags,
      visibility: normalizeVisibility(visibility, req.user),
      creator: req.user?.username || 'anonymous',
      userId: req.user?.id || null,
      roomId: room_id,
      editToken: uuidv4(),
      lang: normalizedLang,
      groupId: sourceBlock?.groupId || groupId || null
    };

    if (!sourceBlock) {
      blockData.sourceLanguage = normalizedLang;
      blockData.audienceScope = audienceScope || 'global';
      blockData.translationPriority = translationPriority || 'normal';
    }

    if (normalizedEditorial?.value !== undefined) {
      blockData.editorial = normalizedEditorial.value;
    }
    if (normalizedBannerImage?.value !== undefined) {
      blockData.bannerImage = normalizedBannerImage.value;
    }

    existingTokens.push(blockData.editToken);

    // if this is a translation, record its source & author
    if (sourceBlock) {
      blockData.originalBlock = String(sourceBlock._id);
      blockData.originalAuthor = sourceBlock.creator;
    }

    try {
      if (!await canSelectRoom(room_id)) {
        return res.status(404).json({ code: 'ROOM_UNAVAILABLE', error: 'Room unavailable.' });
      }
      const { block: newBlock, questSubmission } = await createQuestAwareBlock({
        blockData,
        questId: questId || null,
        questItemId: questItemId || null,
        userId: req.user?.id || null
      });
      await enqueueForestOwnerGroupReconciliationForBlock({ block: newBlock });

      // 1️⃣ Guardar el token de edición
      res.cookie('edit_tokens', JSON.stringify(existingTokens), {
        httpOnly: true,
        maxAge: 24 * 60 * 60 * 1000,
      });

      // 2️⃣ Si hubo contenido inicial, actualizamos el streak
      if (req.user && content && content.trim() !== '') {
        try {
          await updateUserStreak(req.user.id, { timeZone });
        } catch (streakErr) {
          console.error('Error updating streak on block create:', streakErr);
        }
      }

      // 3️⃣ Responder al cliente
      res.set('Cache-Control', 'private, no-store');
      res.status(201).json(createdBlock(newBlock, questSubmission));
    } catch (error) {
      if (error instanceof QuestDomainError) {
        return res.status(error.status || 409).json({
          error: error.message,
          code: error.code,
          details: error.details
        });
      }
      // Duplicate translation => friendly 409
      if ([11000, 11001].includes(error.code)) {
        return res
          .status(409)
          .json({ error: 'A translation for that language already exists.' });
      }
      if (error?.name === 'ValidationError' || error?.name === 'CastError') {
        return res.status(400).json({ error: error.message });
      }
      console.error('Error creating block:', error.message);
      res.status(500).json({ error: 'Failed to create block.' });
    }
  });

  /** 🌍 Global Block Endpoints **/

  // 📌 Get all blocks created on a specific date
  globalRouter.get('/by-date/:date', async (req, res) => {
    const { date } = req.params;
    const preferredLang = req.query.lang
      || req.user?.preferredLang
      || (req.acceptsLanguages()[0] || 'en').split('-')[0];

    try {
      const blocks = await findByDateWithLangPref({ date, preferredLang, sortBy: 'voteCount', limit: 50 });
      res.status(200).json(blocks.map(publicBlock));
    } catch (error) {
      console.error('Error fetching blocks by date:', error.message);
      res.status(500).json({ error: 'Failed to fetch blocks by date.' });
    }
  });

  // 📌 Get a single block by ID within a specific room
  globalRouter.get('/:block_id', async (req, res) => {
    const { block_id } = req.params;

    try {
      const block = await getBlockById(block_id);

      if (!block) {
        return res.status(404).json({ error: 'Block not found.' });
      }

      const translations = await getPublicTranslations(block.groupId);

      res.status(200).json({
        block: publicBlock(block),
        translations: translations.map(publicTranslation)
      });
    } catch (error) {
      console.error('Error fetching block:', error.message);
      res.status(500).json({ error: 'Failed to fetch block.' });
    }
  });

  // 📌 Get blocks created in a given year/month
  globalRouter.get('/dates/:year/:month', async (req, res) => {
    const { year, month } = req.params;

    try {
      const dates = await getBlockDatesByYearMonth(year, month);
      res.status(200).json(dates);
    } catch (error) {
      console.error('Error fetching block dates:', error.message);
      res.status(500).json({ error: 'Failed to fetch block dates.' });
    }
  });

  // 📌 Get all year/month combinations with blocks
  globalRouter.get('/dates', async (_, res) => {
    try {
      const dateCombos = await getAllBlockYearMonthCombos();
      res.status(200).json(dateCombos);
    } catch (error) {
      console.error('Error fetching block year/month combos:', error.message);
      res.status(500).json({ error: 'Failed to fetch block year/month combos.' });
    }
  });

  /** 🌍 Single Block Endpoints (Now inside Global Router) **/

  globalRouter.post('/:block_id/collaborators', optionalAuth, async (req, res) => {
    const { block_id } = req.params;

    try {
      const block = await getBlockById(block_id);
      if (!block) {
        return res.status(404).json({ error: 'Block not found.' });
      }
      if (block.authorshipState && block.authorshipState !== 'live') {
        return res.status(403).json({ error: 'This post no longer has an editable owner.' });
      }

      const collaboratorId = req.user
        ? req.user.username
        : (req.cookies.anonymousId || generateAnonymousId());

      if (!req.user && !req.cookies.anonymousId) {
        res.cookie('anonymousId', collaboratorId, {
          maxAge: 24 * 60 * 60 * 1000
        });
      }

      if (collaboratorId !== block.creator) {
        await assertQuestMutationAllowedForBlock({
          blockId: block_id,
          operation: QUEST_BLOCK_OPERATIONS.COLLABORATORS
        });
        await updateBlock(block_id, {
          $addToSet: { collaborators: collaboratorId }
        });
      }

      res.status(200).json({ message: 'Block collaborator updated successfully.' });
    } catch (error) {
      if (sendQuestMutationError(res, error)) return;
      console.error('Error updating block collaborator:', error.message);
      res.status(500).json({ error: 'Failed to update block collaborator.' });
    }
  });

  // 📌 Update the **content** of a block
  globalRouter.post('/:block_id/content', optionalAuth, async (req, res) => {
    const { block_id } = req.params;
    const { content } = req.body;

    try {
      const block = await getBlockById(block_id);
      if (!block) {
        return res.status(404).json({ error: 'Block not found.' });
      }

      if (!canEditBlockContent(req.user, block)) {
        return res.status(403).json({ error: 'You are not authorized to update this block.' });
      }

      await assertQuestMutationAllowedForBlock({
        blockId: block_id,
        operation: QUEST_BLOCK_OPERATIONS.CONTENT
      });
      await updateBlock(block_id, { content });
      res.status(200).json({ message: 'Block content updated successfully.' });
    } catch (error) {
      if (sendQuestMutationError(res, error)) return;
      console.error('Error updating block content:', error.message);
      res.status(500).json({ error: 'Failed to update block content.' });
    }
  });

  // 📌 Update the **metadata** of a block (Title, Description, Tags) → Requires Authentication or Edit Token
  globalRouter.post('/:block_id/metadata', optionalAuth, async (req, res) => {
    const { block_id } = req.params;
    const { title, description, tags, status, editorial, bannerImage } = req.body;

    try {
      const block = await getBlockById(block_id);
      if (!block) {
        return res.status(404).json({ error: 'Block not found.' });
      }

      // Check ownership before allowing edits
      const editTokens = parseEditTokens(req.cookies.edit_tokens);

      if (!canManageBlock(req.user, block, editTokens)) {
        return res.status(403).json({ error: 'You are not authorized to update this block.' });
      }

      await assertQuestMutationAllowedForBlock({
        blockId: block_id,
        operation: QUEST_BLOCK_OPERATIONS.METADATA
      });

      const fieldUpdates = {};
      if (title !== undefined) fieldUpdates.title = title;
      if (description !== undefined) fieldUpdates.description = description;
      if (tags !== undefined) fieldUpdates.tags = tags;
      if (status !== undefined) fieldUpdates.status = status;

      const updates = {};
      if (bannerImage !== undefined) {
        let normalizedBannerImage;
        try {
          normalizedBannerImage = normalizeBannerImageInput(bannerImage);
        } catch (error) {
          return res.status(400).json({ error: error.message });
        }

        if (normalizedBannerImage.shouldUnset) {
          updates.$unset = { ...(updates.$unset || {}), bannerImage: 1 };
        } else if (normalizedBannerImage.value !== undefined) {
          fieldUpdates.bannerImage = normalizedBannerImage.value;
        }
      }
      if (editorial !== undefined) {
        let normalizedEditorial;
        try {
          normalizedEditorial = normalizeEditorialInput(editorial);
        } catch (error) {
          return res.status(400).json({ error: error.message });
        }

        if (normalizedEditorial.shouldUnset) {
          updates.$unset = { ...(updates.$unset || {}), editorial: 1 };
        } else if (normalizedEditorial.value !== undefined) {
          fieldUpdates.editorial = normalizedEditorial.value;
        }
      }

      if (updates.$unset) {
        if (Object.keys(fieldUpdates).length) {
          updates.$set = fieldUpdates;
        }
      } else {
        Object.assign(updates, fieldUpdates);
      }

      const updatedBlock = await updateBlock(block_id, updates);
      if (status !== undefined) {
        await enqueueForestOwnerGroupReconciliationForBlock({ block: updatedBlock });
      }
      res.status(200).json({ message: 'Block metadata updated successfully.' });
    } catch (error) {
      if (sendQuestMutationError(res, error)) return;
      const message = getValidationMessage(error, 'Failed to update block metadata.');
      const statusCode = message === 'Failed to update block metadata.' ? 500 : 400;
      if (statusCode === 500) {
        console.error('Error updating block metadata:', error.message);
      }
      res.status(statusCode).json({ error: message });
    }
  });

  // 📌 Delete a block (Requires Authentication or Edit Token)
  globalRouter.delete('/:block_id', optionalAuth, async (req, res) => {
    const { block_id } = req.params;

    try {
      const block = await getBlockById(block_id);
      if (!block) {
        return res.status(404).json({ error: 'Block not found.' });
      }

      const editTokens = parseEditTokens(req.cookies.edit_tokens);

      if (!canManageBlock(req.user, block, editTokens)) {
        return res.status(403).json({ error: 'You are not authorized to delete this block.' });
      }

      await assertQuestMutationAllowedForBlock({
        blockId: block_id,
        operation: QUEST_BLOCK_OPERATIONS.DELETE
      });
      const deletedBlock = await deleteBlockWithQuestReconciliation({ blockId: block_id });
      await enqueueForestOwnerGroupReconciliationForBlock({ block: deletedBlock });
      res.status(200).json({ message: 'Block deleted successfully.' });
    } catch (error) {
      if (sendQuestMutationError(res, error)) return;
      console.error('Error deleting block:', error.message);
      res.status(500).json({ error: 'Failed to delete block.' });
    }
  });

  // 📌 Report/Flag a block
  globalRouter.post(
    '/:block_id/flags',
    optionalAuth,            // allows both anon and logged-in
    async (req, res) => {
      const { block_id } = req.params;
      const { reason, description } = req.body;
      const reporter = req.user?.username || null;

      if (!reason) {
        return res.status(400).json({ error: 'Reason is required.' });
      }

      try {
        const flag = await createFlag({
          blockId: block_id,
          reason,
          description,
          reporter,
        });
        res.status(201).json(flag);
      } catch (err) {
        console.error('Error creating flag:', err);
        res.status(500).json({ error: 'Failed to submit report.' });
      }
    }
  );

  // Block ownership and quest administration grant no community moderation rights.
  // Deny all reads until an explicit report-review policy exists.
  globalRouter.get('/:block_id/flags', (_req, res) => {
    res.set('Cache-Control', 'private, no-store');
    res.status(403).json({ error: 'Forbidden' });
  });

};

export default useBlockAPI;
