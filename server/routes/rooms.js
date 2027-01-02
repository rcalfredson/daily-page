import express from 'express';
import { fetchAndGroupRooms, loadRoomMetadata } from '../db/roomService.js';
import { recentPublicRoomIds } from '../db/sessionService.js';
import { addI18n } from '../services/i18n.js';
import { stripLegacyLang } from '../middleware/stripLegacyLang.js';
import { getUiLang, getPreferredContentLang } from '../services/localeContext.js';

import { getBlocksByRoomWithFallback, getTopBlocksWithFallback } from '../db/blockService.js';
import Block from '../db/models/Block.js';
import { publiclyVisibleBlockMatch } from '../services/blockVisibility.js';
import { latestWrittenRoomDate } from '../db/pageService.js';
import { getRoomEditorialClusters } from '../db/roomEditorialClusterService.js';
import { getRoomDiscoveryStats, roomSeoFacts } from '../db/roomSeoService.js';
import { isActiveRoom } from '../db/roomPolicy.js';
import { noCache } from '../middleware/auth.js';
import optionalAuth, { optionalViewer } from '../middleware/optionalAuth.js';
import { roomContext, roomDirectory } from '../services/roomPresentation.js';
import { writingCredits } from '../services/memberIdentity.js';
import { toBlockPreviewDTO } from '../utils/block.js';

const router = express.Router();

router.get(
  '/rooms',
  noCache,
  optionalViewer,
  addI18n(['roomsDirectory', 'roomPicker']),
  stripLegacyLang({ canonicalPath: '/rooms' }),
  async (req, res) => {
    try {
      const { t } = res.locals;
      const uiLang = getUiLang(res);
      const [topics, recentIds] = await Promise.all([
        fetchAndGroupRooms(uiLang),
        recentPublicRoomIds().catch(error => {
          console.error('Error loading recent rooms:', error);
          return [];
        })
      ]);

      res.render('rooms', {
        title: t('roomsDirectory.meta.title'),
        description: t('roomsDirectory.meta.description'),
        user: req.user || null,
        directory: roomDirectory(topics, req.dbUser?.starredRooms, recentIds),
        uiLang,
      });
    } catch (error) {
      console.error('Error fetching room directory:', error);
      res.status(500).send('Error fetching room directory.');
    }
  });

router.get(
  '/random',
  addI18n(['random']),
  stripLegacyLang({ canonicalPath: '/random' }),
  (req, res) => {
    const { t } = res.locals;

    res.render('random', {
      title: t('random.meta.title'),
      description: t('random.meta.description'),
      uiLang: getUiLang(res),
    });
  });

router.get(
  '/rooms/:room_id',
  noCache,
  optionalAuth,
  addI18n(['roomDashboard', 'roomInvitations', 'blockCommon', 'blockList', 'translation', 'voteControls', 'reactions']),
  stripLegacyLang({ canonicalPath: req => '/rooms/' + encodeURIComponent(req.params.room_id) }),
  async (req, res) => {
    const roomId = req.params.room_id;
    const uiLang = getUiLang(res);
    const preferredLang = getPreferredContentLang(res);
    const { t } = res.locals;
    try {
      // Never offer a contextual write action on stale lifecycle evidence.
      const room = await loadRoomMetadata(roomId, uiLang);
      if (!room) return res.sendStatus(404);
      const active = isActiveRoom(room);
      const selection = { roomId, preferredLang, limit: 20 };
      const [locked, working, guides, discovery, topics, suggestion, earlierDate] = await Promise.all([
        getTopBlocksWithFallback({ ...selection, status: 'locked', lockedOnly: true }),
        getBlocksByRoomWithFallback({ ...selection, status: 'in-progress', dedupeGroups: false }),
        getRoomEditorialClusters({ roomId, preferredLang }),
        getRoomDiscoveryStats(),
        active ? fetchAndGroupRooms(uiLang) : [],
        !active && room.suggestedRoomId ? loadRoomMetadata(room.suggestedRoomId, uiLang) : null,
        latestWrittenRoomDate(roomId)
      ]);

      const roomStats = roomSeoFacts(room, discovery);
      res.locals.seoResource = { room, roomStats };
      // Both ranked selections and SEO counts can be cached across the first
      // publication. Check for a public record before offering a first post.
      const hasKnownPosts = locked.blocks.length > 0 || working.blocks.length > 0
        || Boolean(await Block.exists(publiclyVisibleBlockMatch({ roomId })));
      const rows = [...locked.blocks, ...working.blocks];
      const credits = await writingCredits(rows, t);
      const preview = (block, index) => ({ ...toBlockPreviewDTO(block, {
        userId: req.user?.id, previewChars: 220, plainText: true
      }), credit: credits[index] });
      const roomName = room.displayName || room.name || roomId;
      res.render('rooms/blocks-dashboard', {
        ...roomContext(room, topics),
        room_id: roomId,
        createRoomId: active ? roomId : null,
        suggestedRoom: isActiveRoom(suggestion) ? suggestion : null,
        title: t('roomDashboard.meta.title', { roomName }),
        description: room.displayDescription || room.description || roomName,
        lockedBlocks: locked.blocks.map(preview),
        inProgressBlocks: working.blocks.map((block, index) => preview(block, locked.blocks.length + index)),
        lockedPeriod: locked.period?.type === 'all' ? 'all' : locked.period?.value ?? locked.period,
        inProgressPeriod: working.period,
        earlierDate,
        hasKnownPosts,
        user: req.user || null,
        roomMetadata: room,
        isStarred: req.dbUser?.starredRooms?.includes(roomId) || false,
        roomEditorialClusters: guides,
        uiLang
      });
    } catch (error) {
      console.error('Error loading room dashboard:', error);
      res.status(500).send('Error loading room dashboard.');
    }
  }
);

export default router;
