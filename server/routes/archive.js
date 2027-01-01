import express from 'express';
import Block from '../db/models/Block.js';
import {
  findByRoomWithLangPref,
  getAllBlockYearMonthCombos,
  getBlockDatesByYearMonth,
  getTopBlocksByTimeframe,
  publiclyVisibleBlockMatch
} from '../db/blockService.js';
import { getRoomMetadata } from '../db/roomService.js';
import DateHelper from '../../lib/dateHelper.js';
import { addI18n } from '../services/i18n.js';
import { getUiLang, getPreferredContentLang } from '../services/localeContext.js';
import { getMonthNav, getDateNav } from '../utils/archiveNav.js';
import { chooseActiveBestOfTab } from '../utils/bestOf.js';
import { toBlockPreviewDTO } from '../utils/block.js';
import optionalAuth from '../middleware/optionalAuth.js';
import { stripLegacyLang } from '../middleware/stripLegacyLang.js';
const router = express.Router();

// GET /archive - Muestra todos los meses/años con contenido
router.get(
  '/archive',
  optionalAuth,
  addI18n(['archive']),
  stripLegacyLang({ canonicalPath: '/archive' }),
  async (req, res) => {
    try {
      const yearMonthCombos = await getAllBlockYearMonthCombos();

      const { t } = res.locals;
      const uiLang = getUiLang(res);

      const description = t('archive.meta.description');

      res.render('archive/calendar-index', {
        title: t('archive.meta.title'),
        description,
        yearMonthCombos,

        // Month names should follow UI chrome language
        monthName: (m) => DateHelper.monthName(m, uiLang),

        uiLang,
        user: req.user || null,
      });
    } catch (error) {
      console.error('Error loading archive index:', error);
      res.status(500).render('error', { message: 'Error loading archive index.' });
    }
  });

router.get(
  '/rooms/:roomId/archive/best-of',
  optionalAuth,
  addI18n([
    'bestOf', 'blockCommon', 'translation', 'readMore', 'voteControls', 'reactions'
  ]),
  stripLegacyLang(
    { canonicalPath: (req) => `/rooms/${req.params.roomId}/archive/best-of` }
  ),
  async (req, res) => {
    const { roomId } = req.params;
    const { t } = res.locals;

    const uiLang = getUiLang(res);
    const preferredContentLang = getPreferredContentLang(res);

    const userId = req.user?.id || null;

    try {
      const [top24h, top7d, top30d, topAll, roomMetadata] = await Promise.all([
        getTopBlocksByTimeframe(1, 20, roomId, { preferredContentLang }),
        getTopBlocksByTimeframe(7, 20, roomId, { preferredContentLang }),
        getTopBlocksByTimeframe(30, 20, roomId, { preferredContentLang }),
        getTopBlocksByTimeframe(null, 20, roomId, { preferredContentLang }),

        // Room chrome metadata should follow UI language
        getRoomMetadata(roomId, uiLang)
      ]);

      const top24hDTO = top24h.map(b => toBlockPreviewDTO(b, { userId }));
      const top7dDTO = top7d.map(b => toBlockPreviewDTO(b, { userId }));
      const top30dDTO = top30d.map(b => toBlockPreviewDTO(b, { userId }));
      const topAllDTO = topAll.map(b => toBlockPreviewDTO(b, { userId }));

      const activeTab = chooseActiveBestOfTab({
        top24h: top24hDTO,
        top7d: top7dDTO,
        top30d: top30dDTO,
        topAll: topAllDTO
      });

      if (!roomMetadata) return res.sendStatus(404);
      const roomName = roomMetadata.displayName || roomMetadata.name;

      const title = t('bestOf.meta.titleRoom', { roomName });
      const description = t('bestOf.meta.descriptionRoom', { roomName });

      res.render('archive/best-of-room', {
        title,
        description,
        top24h: top24hDTO,
        top7d: top7dDTO,
        top30d: top30dDTO,
        topAll: topAllDTO,
        activeTab,
        roomMetadata: { ...roomMetadata, roomName },
        uiLang,
        preferredContentLang,
        user: req.user || null,
      });
    } catch (error) {
      console.error(`Error loading best-of archive for room ${roomId}:`, error);
      res.status(500).render('error', {
        message: 'Error loading room-specific best-of archive.'
      });
    }
  }
);

router.get(
  '/archive/best-of',
  optionalAuth,
  addI18n([
    'bestOf', 'blockCommon', 'translation', 'readMore', 'voteControls', 'reactions'
  ]),
  stripLegacyLang({ canonicalPath: '/archive/best-of' }),
  async (req, res) => {
    try {
      const { t } = res.locals;
      const uiLang = getUiLang(res);
      const preferredContentLang = getPreferredContentLang(res);

      const userId = req.user?.id || null;

      const [top24h, top7d, top30d, topAll] = await Promise.all([
        getTopBlocksByTimeframe(1, 20, null, { preferredContentLang }),
        getTopBlocksByTimeframe(7, 20, null, { preferredContentLang }),
        getTopBlocksByTimeframe(30, 20, null, { preferredContentLang }),
        getTopBlocksByTimeframe(null, 20, null, { preferredContentLang })
      ]);

      const top24hDTO = top24h.map(b => toBlockPreviewDTO(b, { userId }));
      const top7dDTO = top7d.map(b => toBlockPreviewDTO(b, { userId }));
      const top30dDTO = top30d.map(b => toBlockPreviewDTO(b, { userId }));
      const topAllDTO = topAll.map(b => toBlockPreviewDTO(b, { userId }));

      const activeTab = chooseActiveBestOfTab({
        top24h: top24hDTO,
        top7d: top7dDTO,
        top30d: top30dDTO,
        topAll: topAllDTO
      });

      res.render('archive/best-of', {
        title: t('bestOf.meta.title'),
        description: t('bestOf.meta.description'),
        top24h: top24hDTO,
        top7d: top7dDTO,
        top30d: top30dDTO,
        topAll: topAllDTO,
        activeTab,
        uiLang,
        preferredContentLang,
        user: req.user || null,
      });
    } catch (error) {
      console.error('Error loading best-of archive:', error);
      res.status(500).render('error', { message: 'Error loading best-of archive.' });
    }
  }
);

// GET /archive/:year/:month - Muestra calendario del mes
router.get(
  '/archive/:year/:month',
  optionalAuth,
  addI18n(['archive']),
  stripLegacyLang(
    { canonicalPath: (req) => `/archive/${req.params.year}/${req.params.month}` }
  ),
  async (req, res) => {
    try {
      const { year, month } = req.params;

      const datesWithContent = await getBlockDatesByYearMonth(year, month);

      const { t } = res.locals;
      const uiLang = getUiLang(res);

      const monthNum = Number(month);
      const monthStr = DateHelper.monthName(monthNum, uiLang);
      const description = t('archive.calendar.meta.description', { month: monthStr, year });

      const { prevMonth, nextMonth } = await getMonthNav(
        null,
        year,
        month,
        { getAllBlockYearMonthCombos }
      );

      res.render('archive/calendar', {
        title: t('archive.calendar.title', { month: monthStr, year }),
        description,
        year,
        month,
        prevMonth,
        nextMonth,
        datesWithContent,

        // UI-localized helpers
        monthName: (m) => DateHelper.monthName(Number(m), uiLang),
        weekdaysShort: DateHelper.weekdayShortNames(uiLang),

        user: req.user || null,
        uiLang,
      });
    } catch (error) {
      console.error(`Error loading calendar for ${req.params.year}-${req.params.month}:`, error);
      res.status(500).render('error', { message: 'Error loading calendar.' });
    }
  }
);

// Render archive view for a specific date
router.get(
  '/archive/:year/:month/:day',
  optionalAuth,
  addI18n([
    'archive', 'blockCommon', 'translation', 'readMore', 'voteControls', 'reactions'
  ]),
  stripLegacyLang({
    canonicalPath: (req) => `/archive/${req.params.year}/${req.params.month}/${req.params.day}`,
  }),
  async (req, res) => {
    try {
      const { year, month, day } = req.params;
      const { t } = res.locals;

      const uiLang = getUiLang(res);
      const preferredContentLang = getPreferredContentLang(res);

      const y = parseInt(year, 10);
      const m = parseInt(month, 10) - 1;
      const d = parseInt(day, 10);

      const start = new Date(Date.UTC(y, m, d, 0, 0, 0));
      const end = new Date(Date.UTC(y, m, d + 1, 0, 0, 0));

      const page = parseInt(req.query.page, 10) || 1;
      const limit = parseInt(req.query.limit, 10) || 50;
      const skip = (page - 1) * limit;

      const userId = req.user?.id || null;

      const blocks = await Block.find(publiclyVisibleBlockMatch({
        createdAt: { $gte: start, $lt: end }
      }))
        .sort({ voteCount: -1, createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .lean();

      const lightBlocks = blocks.map(b => toBlockPreviewDTO(b, { userId }));

      const totalBlocks = await Block.countDocuments(publiclyVisibleBlockMatch({
        createdAt: { $gte: start, $lt: end }
      }));

      const dateISO = `${year}-${month}-${day}`;
      const { prevDate, nextDate } = await getDateNav(null, dateISO, Block);

      const fmtDate = new Intl.DateTimeFormat(uiLang, { dateStyle: 'full', timeZone: 'UTC' })
        .format(new Date(Date.UTC(y, m, d)));

      const fmtDateTime = (dt) =>
        new Intl.DateTimeFormat(uiLang, { dateStyle: 'medium', timeStyle: 'short' })
          .format(new Date(dt));

      res.render('archive/date', {
        title: t('archive.date.meta.titleSite', { date: fmtDate }),
        description: t('archive.date.meta.descriptionSite', { date: fmtDate }),
        date: fmtDate,
        dateISO,
        blocks: lightBlocks,
        currentPage: page,
        prevDate,
        nextDate,
        totalPages: Math.ceil(totalBlocks / limit),
        formatDateTime: fmtDateTime,
        user: req.user || null,
        uiLang,
        preferredContentLang,
      });
    } catch (error) {
      console.error('Error loading archive:', error);
      res.status(500).render('error', { message: 'Error loading archive page.' });
    }
  }
);

// GET /rooms/:roomId/index?page=1&sort=createdAt&dir=desc
router.get(
  '/rooms/:roomId/index',
  optionalAuth,
  addI18n(['archive']),
  stripLegacyLang({ canonicalPath: (req) => `/rooms/${req.params.roomId}/index` }),
  async (req, res) => {
    const { t } = res.locals;
    const { roomId } = req.params;

    const uiLang = getUiLang(res);
    const preferredContentLang = getPreferredContentLang(res);

    const requestedPage = Number(req.query.page);
    const limit = 20;

    const sortKey = ['title', 'createdAt', 'voteCount'].includes(req.query.sort)
      ? req.query.sort
      : 'createdAt';

    const dirStr = req.query.dir === 'asc' ? 'asc' : 'desc';
    const sortDir = dirStr === 'asc' ? 1 : -1;

    const roomMetadata = await getRoomMetadata(roomId, uiLang);
    if (!roomMetadata) return res.sendStatus(404);
    const roomDisplayName = roomMetadata.displayName || roomMetadata.name;

    const [count] = await Block.aggregate([
      { $match: publiclyVisibleBlockMatch({ roomId }) },
      { $group: { _id: { $ifNull: ['$groupId', '$_id'] } } },
      { $count: 'total' }
    ]);
    const totalPages = Math.ceil((count?.total || 0) / limit);
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? Math.min(requestedPage, totalPages || 1) : 1;

    const blocks = await findByRoomWithLangPref({
      roomId,
      preferredLang: preferredContentLang,
      sortBy: sortKey,
      sortDir,
      startDate: null,
      endDate: null,
      indexOnly: true,
      skip: (page - 1) * limit,
      limit
    });

    const pageTitle = t('archive.index.meta.titleRoom', { roomName: roomDisplayName });

    res.render('archive/index', {
      blocks,
      roomId,
      roomName: roomDisplayName,
      title: pageTitle,
      currentPage: page,
      totalPages,
      sortKey,
      dir: dirStr,
      user: req.user || null,
      uiLang,
      preferredContentLang,
    });
  }
);

// Obtener todos los meses/años con contenido para una sala específica
router.get(
  '/rooms/:roomId/archive',
  optionalAuth,
  addI18n(['archive']),
  stripLegacyLang({ canonicalPath: (req) => `/rooms/${req.params.roomId}/archive` }),
  async (req, res) => {
    try {
      const { roomId } = req.params;
      const { t } = res.locals;

      const uiLang = getUiLang(res);

      const yearMonthCombos = await getAllBlockYearMonthCombos(roomId);
      const roomMetadata = await getRoomMetadata(roomId, uiLang);

      if (!roomMetadata) return res.sendStatus(404);
      const roomName = roomMetadata.displayName || roomMetadata.name;
      const description = t('archive.meta.descriptionRoom', { roomName });

      res.render('archive/calendar-index', {
        title: t('archive.meta.titleRoom', { roomName }),
        description,
        yearMonthCombos,
        monthName: (m) => DateHelper.monthName(m, uiLang),
        roomId,
        roomName,
        user: req.user || null,
        uiLang,
      });
    } catch (error) {
      console.error(`Error loading archive index for room ${req.params.roomId}:`, error);
      res.status(500).render('error', { message: 'Error loading archive index for room.' });
    }
  }
);

// Calendario del mes específico en una sala
router.get(
  '/rooms/:roomId/archive/:year/:month',
  optionalAuth,
  addI18n(['archive']),
  stripLegacyLang({
    canonicalPath: (req) => `/rooms/${req.params.roomId}/archive/${req.params.year}/${req.params.month}`
  }),
  async (req, res) => {
    try {
      const { roomId, year, month } = req.params;
      const { t } = res.locals;

      const uiLang = getUiLang(res);

      const datesWithContent = await getBlockDatesByYearMonth(year, month, roomId);
      const roomMetadata = await getRoomMetadata(roomId, uiLang);

      if (!roomMetadata) return res.sendStatus(404);
      const roomName = roomMetadata.displayName || roomMetadata.name;
      const monthStr = DateHelper.monthName(Number(month), uiLang);

      const description = t('archive.calendar.meta.descriptionRoom', {
        roomName, month: monthStr, year
      });

      const { prevMonth, nextMonth } = await getMonthNav(
        roomId, year, month, { getAllBlockYearMonthCombos }
      );

      res.render('archive/calendar', {
        title: t('archive.calendar.title', { month: monthStr, year }),
        description,
        year,
        month,
        prevMonth,
        nextMonth,
        datesWithContent,
        monthName: (m) => DateHelper.monthName(m, uiLang),
        weekdaysShort: DateHelper.weekdayShortNames(uiLang),
        roomId,
        roomName,
        user: req.user || null,
        uiLang,
      });
    } catch (error) {
      console.error(`Error loading calendar for room ${req.params.roomId}, ${req.params.year}-${req.params.month}:`, error);
      res.status(500).render('error', { message: 'Error loading calendar for room.' });
    }
  }
);

// Archivo de una fecha específica en una sala
router.get(
  '/rooms/:roomId/archive/:year/:month/:day',
  optionalAuth,
  addI18n([
    'archive', 'blockCommon', 'translation', 'readMore', 'voteControls', 'reactions'
  ]),
  stripLegacyLang({
    canonicalPath: (req) => `/rooms/${req.params.roomId}/archive/${req.params.year}/${req.params.month}/${req.params.day}`
  }),
  async (req, res) => {
    try {
      const { t } = res.locals;

      const uiLang = getUiLang(res);
      const preferredContentLang = getPreferredContentLang(res);

      const { roomId, year, month, day } = req.params;
      const roomMetadata = await getRoomMetadata(roomId, uiLang);

      if (!roomMetadata) return res.sendStatus(404);
      const roomName =
        roomMetadata.displayName ||
        roomMetadata.name_i18n?.[uiLang] ||
        roomMetadata.name;

      const y = parseInt(year, 10);
      const m = parseInt(month, 10) - 1;
      const d = parseInt(day, 10);

      const start = new Date(Date.UTC(y, m, d, 0, 0, 0));
      const end = new Date(Date.UTC(y, m, d + 1, 0, 0, 0));

      const page = parseInt(req.query.page, 10) || 1;
      const limit = parseInt(req.query.limit, 10) || 20;
      const skip = (page - 1) * limit;

      const userId = req.user?.id || null;

      const blocks = await Block.find(publiclyVisibleBlockMatch({
        roomId,
        createdAt: { $gte: start, $lt: end }
      }))
        .sort({ voteCount: -1 })
        .skip(skip)
        .limit(limit)
        .lean();

      const lightBlocks = blocks.map(b => toBlockPreviewDTO(b, { userId }));

      const totalBlocks = await Block.countDocuments(publiclyVisibleBlockMatch({
        roomId,
        createdAt: { $gte: start, $lt: end }
      }));

      const dateISO = `${year}-${month}-${day}`;
      const { prevDate, nextDate } = await getDateNav(roomId, dateISO, Block);

      const fmtDate = new Intl.DateTimeFormat(uiLang, { dateStyle: 'full', timeZone: 'UTC' })
        .format(new Date(Date.UTC(y, m, d)));

      const fmtDateTime = (dt) =>
        new Intl.DateTimeFormat(uiLang, { dateStyle: 'medium', timeStyle: 'short' })
          .format(new Date(dt));

      res.render('archive/date', {
        title: t('archive.date.meta.titleRoom', { roomName, date: fmtDate }),
        description: t('archive.date.meta.descriptionRoom', { roomName, date: fmtDate }),
        date: fmtDate,
        dateISO,
        blocks: lightBlocks,
        currentPage: page,
        prevDate,
        nextDate,
        totalPages: Math.ceil(totalBlocks / limit),
        roomId,
        roomName,
        formatDateTime: fmtDateTime,
        user: req.user || null,
        uiLang,
        preferredContentLang,
      });
    } catch (error) {
      console.error(`Error loading archive for room ${req.params.roomId}:`, error);
      res.status(500).render('error', { message: 'Error loading archive page for room.' });
    }
  }
);

export default router;
