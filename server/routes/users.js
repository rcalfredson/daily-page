import express from 'express';

import { isAuthenticated } from '../middleware/auth.js';
import { optionalViewer } from '../middleware/optionalAuth.js';
import { stripLegacyLang } from '../middleware/stripLegacyLang.js';
import { addI18n } from '../services/i18n.js';
import { getUiLang, getPreferredContentLang } from '../services/localeContext.js';
import { findUserById, findPublicUserByUsername } from "../db/userService.js";
import {
  findDraftsByUser,
  findByUserWithLangPref,
  getRecentActivityByUser,
  userBlocksMatch
} from '../db/blockService.js';
import Block from '../db/models/Block.js';
import { getPublicQuestAchievements, getUserQuestContributions } from '../db/questService.js';
import { getRoomMetadata } from "../db/roomService.js";

const router = express.Router();

// Navigation describes the signed-in viewer, never the subject of the URL.
function setNavigationViewer(req, res, next) {
  const viewer = req.user;
  res.locals.user = viewer
    ? { id: viewer.id, username: viewer.username, profilePic: viewer.profilePic }
    : null;
  next();
}

async function loadPublicSubject(req, res, next) {
  const { t } = res.locals;
  try {
    const subject = await findPublicUserByUsername(req.params.username);
    if (!subject) return res.status(404).render('404', { title: t('errors.notFound.metaTitle') });
    req.profileSubject = subject;
    res.locals.isOwnProfile = req.user?.id === subject.id;
    next();
  } catch (error) {
    renderProfileError(res, error);
  }
}

function renderProfileError(res, error) {
  console.error('Error loading public profile:', error.name);
  res.status(500).render('error', { title: res.locals.t('errors.generic.title') });
}

function collaboratorOnlyMatch(username) {
  return {
    collaborators: username,
    creator: { $ne: username }
  };
}

router.get(
  '/signup',
  addI18n(['signup']),
  stripLegacyLang({ canonicalPath: '/signup' }),
  (req, res) => {
    const { t } = res.locals;
    const uiLang = getUiLang(res);
    res.render('signup', {
      title: t('signup.meta.title'),
      description: t('signup.meta.description'),
      uiLang,
    });
  });

router.get(
  '/verify-email',
  addI18n(['verifyEmail']),
  stripLegacyLang({ canonicalPath: '/verify-email' }),
  (req, res) => {
    const { t } = res.locals;
    const uiLang = getUiLang(res);

    res.render('users/verify-email', {
      title: t('verifyEmail.meta.title'),
      description: t('verifyEmail.meta.description'),
      uiLang,
    });
  }
);

router.get(
  '/forgot-password',
  addI18n(['forgotPassword']),
  stripLegacyLang({ canonicalPath: '/forgot-password' }),
  (req, res) => {
    const { t } = res.locals;
    const uiLang = getUiLang(res);

    res.render('users/forgot-password', {
      title: t('forgotPassword.meta.title'),
      description: t('forgotPassword.meta.description'),
      uiLang,
    });
  }
);

router.get(
  '/reset-password',
  addI18n(['resetPassword']),
  stripLegacyLang({ canonicalPath: '/reset-password' }),
  (req, res) => {
    const { t } = res.locals;
    const uiLang = getUiLang(res);

    res.render('users/reset-password', {
      title: t('resetPassword.meta.title'),
      description: t('resetPassword.meta.description'),
      uiLang,
    });
  });

router.get('/privacy', addI18n(['privacy']), (req, res) => {
  const { t, lang } = res.locals;
  const lastUpdatedISO = '2025-08-30'; // ISO constante
  const lastUpdated = new Intl.DateTimeFormat(lang || 'en', { dateStyle: 'long' })
    .format(new Date(lastUpdatedISO));

  res.render('privacy', {
    title: t('privacy.meta.title'),
    description: t('privacy.meta.description'),
    lastUpdated
  });
});

router.get(
  '/users/anonymous',
  optionalViewer,
  setNavigationViewer,
  addI18n(['anonymousUser']),
  stripLegacyLang({ canonicalPath: '/users/anonymous' }),
  async (req, res) => {
    const { t } = res.locals;
    const uiLang = getUiLang(res);

    res.render('users/anonymous', {
      title: t('anonymousUser.meta.title'),
      description: t('anonymousUser.meta.description'),
      uiLang,
    });
  }
);


// View user profile (public)
router.get(
  '/users/:username',
  optionalViewer,
  setNavigationViewer,
  addI18n(['profile', 'quests']),
  stripLegacyLang({ canonicalPath: req => `/users/${encodeURIComponent(req.params.username)}` }),
  loadPublicSubject,
  async (req, res) => {
    try {
      const { t } = res.locals;
      const uiLang = getUiLang(res);
      const { id, username, bio, profilePic } = req.profileSubject;
      const questAchievements = await getPublicQuestAchievements({ userId: id, uiLang });

      res.render('profile', {
        title: t('profile.meta.titleUser', { username }),
        description: t('profile.meta.descriptionUser', { username }),
        uiLang,
        profileUser: { username, bio, profilePic },
        questAchievements
      });
    } catch (error) {
      renderProfileError(res, error);
    }
  }
);

router.get(
  '/dashboard',
  isAuthenticated,
  addI18n(['dashboard', 'profile', 'quests']),
  stripLegacyLang({ canonicalPath: '/dashboard' }),
  async (req, res) => {
    try {
      const { t } = res.locals;
      const uiLang = getUiLang(res);

      const username = req.user.username;
      const userId = req.user.id;

      const [recentActivity, draftBlocks, questAchievements] = await Promise.all([
        getRecentActivityByUser(username, { days: 7, limit: 10 }),
        findDraftsByUser({
          username,
          preferredLang: getPreferredContentLang(res),
          limit: 5
        }),
        getUserQuestContributions({ userId, uiLang })
      ]);
      const dbUser = await findUserById(userId);
      const starredRooms = dbUser.starredRooms || [];

      const starredRoomsPreview = await Promise.all(
        starredRooms.slice(0, 3).map(async (roomId) => {
          const metadata = await getRoomMetadata(roomId, uiLang);
          return {
            id: roomId,
            name: metadata?.displayName || metadata?.name || t('dashboard.starredRooms.unnamedRoom'),
          };
        })
      );

      // 🔥 Obtener estadísticas básicas del usuario
      const totalBlocks = await Block.countDocuments({ creator: username });
      const totalCollaborations = await Block.countDocuments(collaboratorOnlyMatch(username));
      const totalVotesGiven = await Block.countDocuments({ 'votes.userId': userId });

      const activeDaysAgg = await Block.aggregate([
        { $match: { $or: [{ creator: username }, { collaborators: username }] } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } } } },
        { $count: "activeDays" }
      ]);

      const daysActive = activeDaysAgg[0]?.activeDays || 0;

      res.render('dashboard', {
        title: t('dashboard.meta.title'),
        description: t('dashboard.meta.description'),
        uiLang,
        user: req.user,
        recentActivity,
        draftBlocks,
        questAchievements,
        streakLength: req.user.streakLength,
        starredRooms: starredRoomsPreview,
        totalStarredRooms: starredRooms.length,
        userStats: {
          totalBlocks,
          totalCollaborations,
          totalVotesGiven,
          daysActive
        }
      });
    } catch (error) {
      console.error('Error loading dashboard:', error.message);
      // leave error page i18n for later, or do it now if you already have error ns
      res.status(500).render('error', { message: 'Error loading dashboard' });
    }
  }
);

router.get(
  '/dashboard/security',
  isAuthenticated,
  addI18n(['accountSecurity']),
  stripLegacyLang({ canonicalPath: '/dashboard/security' }),
  async (req, res) => {
    try {
      const { t } = res.locals;
      const uiLang = getUiLang(res);
      const dbUser = await findUserById(req.user.id);

      if (!dbUser) {
        return res.status(404).render('error', { title: 'User not found', message: 'User not found' });
      }

      res.render('users/account-security', {
        title: t('accountSecurity.meta.title'),
        description: t('accountSecurity.meta.description'),
        uiLang,
        user: req.user,
        account: {
          email: dbUser.email,
          twoFactorEnabled: !!dbUser.twoFactorEnabled,
        },
      });
    } catch (error) {
      console.error('Error loading account security:', error.message);
      res.status(500).render('error', { message: 'Error loading account security' });
    }
  }
);

router.get(
  '/dashboard/stats',
  isAuthenticated,
  addI18n(['detailedStats']),
  stripLegacyLang({ canonicalPath: '/dashboard/stats' }),
  async (req, res) => {
    try {
      const { t } = res.locals;
      const uiLang = getUiLang(res);

      const userId = req.user.id;
      const username = req.user.username;

      const totalBlocks = await Block.countDocuments({ creator: username });
      const totalCollaborations = await Block.countDocuments(collaboratorOnlyMatch(username));
      const totalVotesGiven = await Block.countDocuments({ 'votes.userId': userId });

      const activeDaysAgg = await Block.aggregate([
        { $match: { $or: [{ creator: username }, { collaborators: username }] } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } } } },
        { $count: "activeDays" }
      ]);

      const daysActive = activeDaysAgg[0]?.activeDays || 0;

      res.render('detailed-stats', {
        title: t('detailedStats.meta.title'),
        description: t('detailedStats.meta.description'),
        uiLang,
        user: req.user,
        stats: { totalBlocks, totalCollaborations, totalVotesGiven, daysActive },
      });
    } catch (error) {
      console.error('Error loading detailed stats:', error.message);
      res.status(500).render('error', { message: 'Error loading detailed stats' });
    }
  }
);

router.get(
  '/dashboard/starred-rooms',
  isAuthenticated,
  addI18n(['starredRooms']),
  stripLegacyLang({ canonicalPath: '/dashboard/starred-rooms' }),
  async (req, res) => {
    try {
      const { t } = res.locals;
      const uiLang = getUiLang(res);

      const dbUser = await findUserById(req.user.id);
      const starredRooms = dbUser.starredRooms || [];

      const starredRoomsFull = await Promise.all(
        starredRooms.map(async (roomId) => {
          const metadata = await getRoomMetadata(roomId, uiLang);
          return {
            id: roomId,
            name: metadata?.displayName || t('starredRooms.rooms.unnamedRoom'),
            description: metadata?.displayDescription || t('starredRooms.rooms.noDescription')
          };
        })
      );

      res.render('starred-rooms', {
        title: t('starredRooms.meta.title'),
        description: t('starredRooms.meta.description'),
        uiLang,
        starredRooms: starredRoomsFull,
        user: req.user
      });
    } catch (error) {
      console.error('Error loading starred rooms:', error.message);
      res.status(500).render('error', { message: 'Error loading starred rooms' });
    }
  }
);


const ARCHIVE_LIMIT = 20;

function archiveOptions(query) {
  const page = typeof query.page === 'string' && /^\d+$/.test(query.page) ? Number(query.page) : 1;
  return {
    currentPage: page > 0 && Number.isSafeInteger(page * ARCHIVE_LIMIT) ? page : 1,
    sortKey: ['title', 'createdAt', 'voteCount'].includes(query.sort) ? query.sort : 'createdAt',
    dir: query.dir === 'asc' ? 'asc' : 'desc'
  };
}

// Scope comes from the route, never the viewer's identity or a query parameter.
function blockList({ dashboardList }) {
  const publicOnly = !dashboardList;
  return async (req, res) => {
    try {
      const { t } = res.locals;
      const { username } = dashboardList ? req.user : req.profileSubject;
      const { currentPage, sortKey, dir } = archiveOptions(req.query);
      const preferredContentLang = getPreferredContentLang(res);
      const blocks = await findByUserWithLangPref({
        username,
        preferredLang: preferredContentLang,
        sortBy: sortKey,
        sortDir: dir === 'asc' ? 1 : -1,
        skip: (currentPage - 1) * ARCHIVE_LIMIT,
        limit: ARCHIVE_LIMIT,
        publicOnly
      });

      const [{ total = 0 } = {}] = await Block.aggregate([
        { $match: userBlocksMatch(username, { publicOnly }) },
        { $group: { _id: '$groupId' } },
        { $count: 'total' }
      ]);

      res.render('users/blocks', {
        title: dashboardList ? t('userBlocks.meta.title') : t('userBlocks.titleUser', { username }),
        description: dashboardList ? t('userBlocks.meta.description') : t('profile.meta.descriptionUser', { username }),
        username,
        blocks: blocks.map(({ _id, roomId, lang, title, createdAt, voteCount }) => ({
          _id, roomId, lang, title, createdAt, voteCount
        })),
        currentPage,
        totalPages: Math.max(1, Math.ceil(total / ARCHIVE_LIMIT)),
        sortKey,
        dir,
        dashboardList,
        uiLang: getUiLang(res),
        preferredContentLang
      });
    } catch (error) {
      renderProfileError(res, error);
    }
  };
}

router.get(
  '/dashboard/blocks',
  isAuthenticated,
  setNavigationViewer,
  addI18n(['userBlocks', 'archive']),
  stripLegacyLang({ canonicalPath: '/dashboard/blocks' }),
  blockList({ dashboardList: true })
);

router.get(
  '/users/:username/blocks',
  optionalViewer,
  setNavigationViewer,
  addI18n(['userBlocks', 'archive', 'profile']),
  stripLegacyLang({ canonicalPath: req => `/users/${encodeURIComponent(req.params.username)}/blocks` }),
  loadPublicSubject,
  blockList({ dashboardList: false })
);

export default router;
