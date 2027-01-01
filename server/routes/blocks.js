import { isActiveRoom } from '../db/roomPolicy.js';
import express from 'express';

import { config } from '../../config/config.js';
import { isAuthenticated, noCache } from '../middleware/auth.js';
import optionalAuth from '../middleware/optionalAuth.js';
import { resolveBlockLangParam } from '../middleware/resolveBlockLangParam.js';
import { stripLegacyLang } from '../middleware/stripLegacyLang.js';
import {
  getBlockById,
  getTranslationByGroupAndLang,
  getTranslationResolverCandidates
} from '../db/blockService.js';
import { fetchAndGroupRooms, getRoomMetadata, loadRoomMetadata, prepareRoomPicker } from '../db/roomService.js';
import { getQuestMutationPolicyForBlock } from '../db/questBlockMutationService.js';
import { getQuestContributionStartContext } from '../db/questService.js';
import { QUEST_BLOCK_OPERATIONS } from '../db/questSubmissionPolicy.js';
import { getPeerIDs } from '../db/sessionService.js';
import { addI18n } from '../services/i18n.js';
import { getUiLang } from '../services/localeContext.js';
import { generateAnonymousId } from '../utils/anonymousId.js';
import { canEditBlockContent, canManageBlock, parseEditTokens } from '../utils/block.js';
import { canonicalBlockEditPath } from '../utils/canonical.js';
import { renderMarkdownContent } from '../utils/markdownHelper.js';

const port = config.port || 3000;

const backendBaseUrl = `${(config.backendUrl || `http://localhost:${port}`)}`;

const router = express.Router();

router.get(
  '/create',
  noCache,
  isAuthenticated,
  addI18n(['roomPicker', 'roomsDirectory']),
  stripLegacyLang({ canonicalPath: '/create' }),
  async (req, res) => {
    const { t } = res.locals;
    const uiLang = getUiLang(res);
    let picker;
    try {
      const topics = await fetchAndGroupRooms(uiLang);
      picker = prepareRoomPicker(topics, req.dbUser.starredRooms);
    } catch (error) {
      console.error('Error loading room picker:', error.message);
      res.status(503);
    }

    res.render('rooms/choose-room', {
      user: req.user,
      title: t('nav.create'),
      picker
    });
  }
);

// Render "Create New Block" page
router.get(
  '/rooms/:room_id/blocks/new',
  noCache,
  optionalAuth,
  addI18n(['createBlock', 'blockTags', 'quests']),
  stripLegacyLang({ canonicalPath: (req) => `/rooms/${req.params.room_id}/blocks/new` }),
  async (req, res) => {
    try {
      const { room_id } = req.params;
      const { t } = res.locals;

      const uiLang = getUiLang(res);
      const roomMetadata = await loadRoomMetadata(room_id, uiLang);
      if (!isActiveRoom(roomMetadata)) {
        return res.status(404).render('rooms/choose-room', {
          user: req.user,
          title: t('createBlock.messages.roomUnavailable'),
          unavailable: true
        });
      }
      let questContribution = null;
      if (req.query.questId) {
        if (!req.user) return res.redirect('/login');
        questContribution = await getQuestContributionStartContext({
          questId: req.query.questId,
          itemId: req.query.itemId || null,
          userId: req.user.id,
          uiLang
        });
        if (questContribution.roomId !== room_id) return res.sendStatus(404);
      }

      res.render('rooms/create-block', {
        title: t('createBlock.meta.title'),
        description: t('createBlock.meta.description'),
        room_id,
        roomMetadata,
        user: req.user || null,
        preserveWriting: true,
        uiLang,
        questContribution,
      });
    } catch (error) {
      console.error('Error loading create-block page:', error);
      return res.status(error?.status || 500).render('error', {
        message: error?.status ? error.message : res.locals.t('createBlock.messages.genericError')
      });
    }
  }
);

// Render Block Editor Page
router.get(
  '/rooms/:room_id/blocks/:block_id/edit',
  optionalAuth,
  addI18n(['blockEditor', 'blockTags', 'blockCommon']),
  resolveBlockLangParam({
    loadBlock: async (req) => {
      const block = await getBlockById(req.params.block_id);
      if (!block || block.roomId !== req.params.room_id) return null;
      return block;
    },
    getTranslation: getTranslationByGroupAndLang,
    getCandidates: getTranslationResolverCandidates,
    canonicalPathForBlock: canonicalBlockEditPath,
  }),
  async (req, res) => {
    const { room_id, block_id } = req.params;
    const { t } = res.locals;
    const user = req.user;

    const editTokens = parseEditTokens(req.cookies.edit_tokens);

    try {
      const block = await getBlockById(block_id);
      if (!block || block.roomId !== room_id) {
        return res.status(404).render('error', {
          message: t('blockEditor.errors.notFound')
        });
      }

      // UI language (chrome)
      const uiLang = res.locals.uiLang || res.locals.lang || 'en';

      const descriptionHTML = renderMarkdownContent(block.description, {
        emptyHtml: '',
        allowStreetViewEmbeds: false
      });

      const collaboratorId = user
        ? user.username
        : (req.cookies.anonymousId || generateAnonymousId());

      if (!user && !req.cookies.anonymousId) {
        res.cookie('anonymousId', collaboratorId, {
          maxAge: 24 * 60 * 60 * 1000
        });
      }

      const peerIDs = await getPeerIDs(block_id);
      const canManage = canManageBlock(user, block, editTokens);
      const questMutationPolicy = await getQuestMutationPolicyForBlock({
        blockId: block_id,
        operation: QUEST_BLOCK_OPERATIONS.CONTENT
      });

      if (!canEditBlockContent(user, block)
        || (block.status === 'locked' && !canManage)
        || !questMutationPolicy.allowed) {
        return res.redirect(`/rooms/${room_id}/blocks/${block_id}`);
      }

      if (peerIDs.length >= 6) {
        return res.render('fullBlock', {
          block_title: block.title,
          room_id
        });
      }

      const initialTargetPeerId =
        peerIDs.length > 0
          ? peerIDs[Math.floor(Math.random() * peerIDs.length)]
          : '0';

      // Room metadata localized to UI lang (chrome)
      const roomMetadata = await getRoomMetadata(room_id, uiLang);
      const roomName = roomMetadata?.displayName || roomMetadata?.name || room_id;

      // Page title i18n
      const key = 'blockEditor.meta.title';
      const raw = t(key, { blockTitle: block.title });
      const pageTitle =
        raw && raw !== key
          ? raw
          : `${t('blockEditor.meta.titleFallback')} - ${block.title}`;

      // Render the block editor page
      res.render('rooms/block-editor', {
        title: pageTitle,
        preserveWriting: true,
        block,
        descriptionHTML,
        room_id,
        roomName,
        block_id,
        user,
        turnUsername: config.turnUsername,
        turnCredential: config.turnCredential,
        peerIDs,
        initialTargetPeerId,
        canManageBlock: canManage,
        backendURL: backendBaseUrl,

        // Make the split explicit:
        uiLang,              // UI chrome language
        lang: block.lang     // content language used by template wrappers (if you follow your block-view convention)
      });
    } catch (error) {
      console.error('Error loading block editor:', error.message);
      return res.status(500).render('error', {
        message: t('blockEditor.errors.loadFailed')
      });
    }
  }
);


export default router;
