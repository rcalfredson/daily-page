import compression from 'compression';
import stream from 'stream';
import express from 'express';
import bodyParser from 'body-parser';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { createServer } from 'http';
import { ExpressPeerServer } from 'peer';
import axios from 'axios';
import DateHelper from './lib/dateHelper.js';
import * as encodeHelper from './lib/encodeHelper.js';

import { config } from './config/config.js';
import { forestReleasePolicy } from './server/services/forestReleasePolicy.js';

import useAuthAPI from './server/api/v1/auth.js';
import useBlockAPI from './server/api/v1/blocks.js';
import useCommentsAPI from './server/api/v1/comments.js';
import useForestAPI from './server/api/v1/forest.js';
import useNotificationsAPI from './server/api/v1/notifications.js';
import useQuestAPI from './server/api/v1/quests.js';
import usePeersAPI from './server/api/v1/peers.js';
import useReactionsAPI from './server/api/v1/reactions.js';
import useRoomAPI from './server/api/v1/rooms.js';
import useSearchAPI from './server/api/v1/search.js';
import useStripeAPI from './server/api/v1/stripe.js';
import useUserAPI from './server/api/v1/users.js';
import useVoteAPI from './server/api/v1/votes.js';

import roomRoute from './server/routes/rooms.js'; // Routes
import usersRoute from './server/routes/users.js';
import searchRoute from './server/routes/search.js';
import tagsRoute from './server/routes/tags.js';
import loginRoute from './server/routes/login.js';
import blocksRoute from './server/routes/blocks.js';
import archiveRoutes from './server/routes/archive.js';
import blockViewRoute from './server/routes/blockView.js';
import questsRoute from './server/routes/quests.js';
import readingTrailsRoute from './server/routes/readingTrails.js';
import devViewsRoute from './server/routes/devViews.js';
import { privateForestResponse } from './server/middleware/forestAccess.js';
import forestRoute from './server/routes/forest.js';
import forestWritingRoute from './server/routes/forestWriting.js';
import discoveryRoute from './server/routes/discovery.js';
import seoRoute from './server/routes/seo.js';
import { getRoomDiscoveryStats, roomSeoFacts } from './server/db/roomSeoService.js';

import { handleRoomRequest } from './server/services/roomRequests.js';
import * as cache from './server/services/cache.js';
import { getUiLang, getPreferredContentLang } from './server/services/localeContext.js';
import { isLocalizedPath } from './server/services/localizedPaths.js';
import { initI18n, addI18n } from './server/services/i18n.js'
import { startJobs } from './server/services/cron.js';
import * as google from './server/services/google.js';
import { timeIt } from './server/services/perf.js';
import {
  getHomeActivitySince,
  getHomeActivityVisibility,
  getHomeFeedPosts,
  getHomeTrendingTagsOptions,
  toHomeDiscoveryCards,
  toHomeFeedPreviewDTO
} from './server/services/homepage.js';
import { getHomeDiscoveryShelf } from './server/services/homeDiscovery.js';
import { getRecurringSupportMonthlyTotalUsd } from './server/db/supportFundingService.js';
import { listPublicQuestsOverview } from './server/db/questService.js';

import { renderMarkdownContent } from './server/utils/markdownHelper.js';
import { titleOnlyMeta } from './server/utils/unfinished.js';
import * as viewHelper from './server/utils/view.js'; // Utils

import { initMongooseConnection, STAGING_DATABASE } from './server/db/mongoose.js';
import { corsOptionsDelegate } from './server/services/corsPolicy.js';
import {
  getBlocksByRoomWithFallback,
  getTopBlocksWithFallback, getTrendingTagsWithFallback,
  getFeaturedBlockWithFallback, getFeaturedRoomWithFallback,
  getGlobalBlockStats,
  getTotalTags
} from './server/db/blockService.js';
import { getRoomEditorialClusters } from './server/db/roomEditorialClusterService.js';
import {
  getRecentCommentActivity,
  getRecentReactionActivity
} from './server/db/homeActivityService.js';
import {
  pagesByDate,
  getPageDatesByYearAndMonth,
  getPage,
  pageByDateAndRoom
} from './server/db/pageService.js';
import {
  getAllRooms, getRoomMetadata, getRoomMetadataByIds,
  getTotalRooms, warmRoomDirectoryCache

} from './server/db/roomService.js'
import optionalAuth from './server/middleware/optionalAuth.js';
import { makePrefixRedirectMiddleware } from './server/middleware/prefixRedirect.js'
import { addSeoLocals } from './server/middleware/seo.js';
import { normalizeHtmlUrl, validateSeoUrl, validArchiveDate } from './server/middleware/seoUrlNormalization.js';
import { stripLegacyLang } from './server/middleware/stripLegacyLang.js';
import { uiLangFallbackNotice } from './server/middleware/uiLangFallbackNotice.js';
import { uiPrefixAndLangContext } from './server/middleware/uiPrefix.js';
import { findUserById } from './server/db/userService.js';
import {
  blockAuthorDisplayName,
  toBlockPreviewDTO
} from './server/utils/block.js';

if (!forestReleasePolicy().progressionOwnerIds.length) {
  console.warn('Forest gameplay and progression closed. Check release stage and development owner IDs.');
}

if (['1', 'true', 'yes', 'on'].includes(
  String(process.env.DISABLE_BACKGROUND_JOBS || '').trim().toLowerCase()
)) {
  console.warn('Background jobs disabled by DISABLE_BACKGROUND_JOBS.');
} else {
  startJobs();
}

const app = express();
const port = config.port || 3000;
const audioHost = 'https://ipod.dailypage.org';
const ROOM_BASED_CUTOFF = new Date('2024-12-31');

const formatUsd = (amount) => {
  const normalizedAmount = Number.isInteger(amount) ? amount.toFixed(0) : amount.toFixed(2);
  return `$${normalizedAmount}`;
};

async function getSupportFundingViewModel() {
  const configuredMonthlyGoal = Number.parseFloat(config.supportMonthlyGoalUsd);
  const monthlyGoal = configuredMonthlyGoal > 0 ? configuredMonthlyGoal : 20;
  let monthlyRaised = Math.max(0, Number.parseFloat(config.supportMonthlyRaisedUsd) || 0);

  try {
    const stripeMonthlyRaised = await getRecurringSupportMonthlyTotalUsd();
    if (typeof stripeMonthlyRaised === 'number') {
      monthlyRaised = Math.max(0, stripeMonthlyRaised);
    }
  } catch (error) {
    console.error('Failed to load Stripe support funding total:', error);
  }

  const previewMonthlyRaised = Number.parseFloat(config.supportFundingPreviewRaisedUsd);
  if (
    process.env.NODE_ENV !== 'production'
    && Number.isFinite(previewMonthlyRaised)
    && previewMonthlyRaised >= 0
  ) {
    monthlyRaised = previewMonthlyRaised;
  }

  const fundingPercent = Math.min(100, Math.round((monthlyRaised / monthlyGoal) * 100));
  const fundingMeterValue = Math.min(monthlyRaised, monthlyGoal);
  const goalReached = monthlyRaised >= monthlyGoal;
  const monthlyDonateUrl = config.supportMonthlyDonateUrl || config.supportDonateUrl || null;
  const monthlyDonateOptions = (config.supportMonthlyDonateOptions || []).map((option) => ({
    ...option,
    amountDisplay: formatUsd(option.amount),
  }));
  const oneTimeDonateUrl = config.supportOneTimeDonateUrl || null;

  return {
    monthlyGoal,
    monthlyRaised,
    monthlyGoalDisplay: formatUsd(monthlyGoal),
    monthlyRaisedDisplay: formatUsd(monthlyRaised),
    meterValue: fundingMeterValue,
    percent: fundingPercent,
    goalReached,
    monthlyDonateUrl,
    monthlyDonateOptions,
    oneTimeDonateUrl,
  };
}

(async () => {
  try {
    const database = await initMongooseConnection();
    await warmRoomDirectoryCache('en').catch(error => {
      console.error('Failed to warm room directory cache:', error);
    });
    if (database !== STAGING_DATABASE) google.init();

    app.set('trust proxy', true);

    if (process.env.NODE_ENV === 'production') {
      app.set('view cache', true);
      app.use(compression());
      app.use((req, res, next) => {
        if (!req.secure) {
          // return res.redirect(301, `https://${req.get('host')}${req.originalUrl}`);
        }
        next();
      });
    }

    app.use(cookieParser());
    app.use((req, res, next) => {
      res.set('Content-Security-Policy', "frame-src 'self' https://www.google.com;");
      next();
    });
    app.use(cors(corsOptionsDelegate));
    app.use(uiPrefixAndLangContext);
    // Include language redirects and body-parser errors in the private cache boundary.
    app.use(['/forest', '/api/v1/forest'], privateForestResponse);
    app.use(uiLangFallbackNotice);
    app.use(normalizeHtmlUrl);
    app.use(validateSeoUrl);
    app.use(makePrefixRedirectMiddleware({ isLocalizedPath }))
    app.use(addSeoLocals);
    app.use(initI18n(['layout', 'nav', 'modals', 'notifications', 'errors']));
    app.use((req, res, next) => {
      const authorLabels = {
        anonymous: res.locals.t('layout.anonymousAuthor'),
        deletedAuthor: res.locals.t('layout.deletedAuthor')
      };
      res.locals.blockAuthorDisplayName = (block) => blockAuthorDisplayName(block, authorLabels);
      next();
    });
    app.options('/{*splat}', cors(corsOptionsDelegate));

    app.use('/', seoRoute);
    app.use(express.static('public'));
    app.use(express.urlencoded({ extended: true }));
    useStripeAPI(app);
    app.use(bodyParser.json());
    app.set('views', './views');
    app.set('view engine', 'pug');

    useAuthAPI(app);
    useBlockAPI(app);
    useCommentsAPI(app);
    useForestAPI(app);
    useNotificationsAPI(app);
    useQuestAPI(app);
    useReactionsAPI(app);
    useRoomAPI(app);
    usePeersAPI(app);
    useSearchAPI(app);
    useUserAPI(app);
    useVoteAPI(app);
    app.use('/', roomRoute);
    app.use('/', searchRoute);
    app.use('/', usersRoute);
    app.use('/', tagsRoute);
    app.use('/', loginRoute);
    app.use('/', blocksRoute);
    app.use('/', questsRoute);
    app.use('/', readingTrailsRoute);
    app.use('/', archiveRoutes);
    app.use('/', blockViewRoute);
    app.use('/', forestRoute);
    app.use('/', forestWritingRoute);
    app.use('/', discoveryRoute);
    if (process.env.NODE_ENV !== 'production') {
      app.use('/', devViewsRoute);
    }

    const server = createServer(app)

    const peerServer = ExpressPeerServer(server, {
      debug: true,
    });

    app.use('/peerjs', peerServer);

    server.listen(port, () => {
      console.log(`Listening on port ${port}`);
    });

    app.get('/random-writer', addI18n(['randomWriter']), (_, res) => {
      const { t } = res.locals;

      res.render('randomWriter', {
        title: t('randomWriter.meta.title'),
        description: t('randomWriter.meta.description')
      });
    });

    app.get('/baseball', async (_, res) => {
      const docTitles = await google.getDocTitles();
      const sortable = [];
      Object.keys(docTitles).forEach((slug) => sortable.push([slug, docTitles[slug].name]));
      sortable.sort((a, b) => {
        if (a[1] > b[1]) { return -1; }
        if (b[1] > a[1]) { return 1; }
        return 0;
      });
      const firstNumericElement = sortable.findIndex((el) => !Number.isNaN(parseInt(el[1], 10)));
      const generalSortable = sortable.slice(0, firstNumericElement);
      generalSortable.sort((a, b) => {
        if (a[1] > b[1]) { return 1; }
        if (b[1] > a[1]) { return -1; }
        return 0;
      });
      const dateSortable = sortable.slice(firstNumericElement, sortable.length);
      dateSortable.sort((a, b) => {
        const date1 = Date.parse(a[1]);
        const date2 = Date.parse(b[1]);
        if (date1 > date2) { return -1; }
        if (date2 > date1) { return 1; }
        return 0;
      });
      const titlesWithHeaders = {
        'General notes': generalSortable,
        'Daily notes': dateSortable,
      };
      res.render('linkList', {
        basePaths: '/baseball',
        title: "Robert's Miscellaneous Baseball Notes",
        titlesWithHeaders,
      });
    });

    app.get('/baseball/:pageId', async (req, res) => {
      res.send(await google.docText(req.params.pageId));
    });

    app.get('/iPod{/:gen}', async (req, res) => {
      res.render('iPod', {
        backendURL: audioHost,
        version: req.params.gen || '1g',
      });
    });

    app.get('/music', async (req, res) => {
      res.render('linkList', {
        basePaths: ['/artist', '/album'],
        title: 'Music',
        titlesWithHeaders: { Artists: [], Albums: [] },
      });
    });

    app.get('/music/meta/artist/:artistID', async (req, res) => {
      const albumIDs = await google.getAlbumIDsByArtist(req.params.artistID);
      const { Albums } = await cache.get('albums', google.getAlbums, [], 40 * 1000);
      res.send(albumIDs.map((albumID) => Albums.find(
        (el) => el[0] === albumID,
      )));
    });

    app.get('/artist/:artistID', async (req, res) => {
      const artistName = req.params.artistID;
      let albums = JSON.parse((await axios.get(`${audioHost}/meta/music/artist/${artistName}/albums`)).body);
      albums = albums.map((album) => [encodeHelper.htmlString(album), album]);

      res.render('linkList', {
        basePaths: `/artist/${artistName}/album`,
        title: '← Music',
        titleLink: '/music',
        titlesWithHeaders: {
          [artistName]: albums,
        },
      });
    });

    app.get('/album', async (req, res) => {
      res.render('linkList', {
        basePaths: '/album',
        title: '← Music',
        titleLink: '/music',
        titlesWithHeaders: await cache.get('albums', google.getAlbums, [], 40 * 1000),
      });
    });

    app.get('/artist', async (req, res) => {
      let artistRes = JSON.parse((await axios.get(`${audioHost}/meta/music/artists`)).body);
      artistRes = artistRes.map((artist) => [encodeHelper.htmlString(artist), artist]);
      res.render('linkList', {
        basePaths: '/artist',
        title: '← Music',
        titleLink: '/music',
        titlesWithHeaders: { Artists: artistRes },
      });
    });

    app.get('/music/meta/artist', async (req, res) => {
      res.send(await cache.get('artists', google.getArtists, [], 40 * 1000));
    });

    app.get('/music/meta/album', async (req, res) => {
      res.send(await cache.get('albums', google.getAlbums, [], 40 * 1000));
    });

    app.get('/music/meta/song', async (req, res) => {
      res.send(await cache.get('songs', google.getSongs, [], 40 * 1000));
    });

    app.get('/music/meta/album/:albumID', async (req, res) => {
      res.send({
        albumArtist: await google.getArtist(req.params.albumID),
        tracks: await cache.get(req.params.albumID, google.getTracks, [req.params.albumID],
          2 * 60 * 1000),
      });
    });

    app.get('/artist/:artistID/album/:albumID', async (req, res) => {
      const artist = req.params.artistID;
      const album = req.params.albumID;
      const albumTracks = JSON.parse((await axios.get(`${audioHost}/meta/music/artist/${artist}/${album}`)).body);
      res.redirect(`/artist/${artist}/album/${album}/${encodeHelper.htmlString(albumTracks.tracks[0].name)}`);
    });

    app.get(/^\/audio\/(?<fileID>[^/]+?)(?:\/(?<albumID>[^/]+?)(?:\/.+?)?)?\.wav\/?$/i, async (req, res) => {
      let readStream;
      if (req.headers.range) {
        const { range } = req.headers;
        const parts = range.replace(/bytes=/, '').split('-');
        const partialStart = parts[0];
        const partialEnd = parts[1];

        const start = parseInt(partialStart, 10);
        let end;
        const total = parseInt((await cache.get(req.params.albumID, google.getTracks, [
          req.params.albumID], 30 * 1000)).find((el) => el[0] === req.params.fileID)[2], 10);
        let buffer;
        const chunksize = 1125000;
        if (partialEnd && partialEnd !== '1') {
          end = parseInt(partialEnd, 10);
          if (end - start > chunksize && end - start !== total - 1) {
            end = start + chunksize - 1;
          }
          buffer = await google.wavFromText(req.params.fileID, req.params.albumID, start, end);
        } else {
          end = start + chunksize - 1;
          buffer = await google.wavFromText(req.params.fileID, req.params.albumID, start, end);
          if (buffer.byteLength > 1 && partialEnd === '1') {
            end = 1;
            buffer = Buffer.from(buffer.toString('base64', 0, 1), 'base64');
          }
        }
        readStream = new stream.PassThrough();
        readStream.end(buffer);

        res.writeHead(206, {
          Range: `bytes ${start}-${end}/${total}`,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': buffer.byteLength,
          'Accept-Ranges': 'bytes',
          'Content-Type': 'audio/x-wav',
        });
        readStream.pipe(res);
      } else {
        const buffer = await cache.get(req.params.fileID, google.wavFromText, [req.params.fileID,
        req.params.albumID], 5 * 60 * 1000);
        const total = buffer.byteLength;
        readStream = new stream.PassThrough();
        readStream.end(buffer);
        res.writeHead(200, { 'Content-Length': total, 'Content-Type': 'audio/x-wav' });
        readStream.pipe(res);
      }
    });

    app.get('/today', (_, res) => {
      res.redirect(`/rooms/overview/${DateHelper.currentDate()}`);
    });

    app.get(/^\/(?<year>[0-9]{4})\/(?<month>1[0-2]|0?[1-9])\/?$/i, addI18n(['archive']), async (req, res) => {
      const { year, month } = req.params;
      if (!validArchiveDate(year, month)) return res.sendStatus(404);
      const formattedTime = new Intl.DateTimeFormat(res.locals.uiLang || 'en', {
        month: 'long',
        timeZone: 'UTC',
        year: 'numeric'
      }).format(new Date(Date.UTC(Number(year), Number(month) - 1, 1)));
      const dates = await cache.get(`${year}-${month}`, getPageDatesByYearAndMonth, [year, month]);

      res.render('yearMonth', {
        title: res.locals.t('archive.yearMonth.meta.title', { time: formattedTime }),
        header: formattedTime,
        dates,
      });
    });

    app.get(/^\/rooms\/overview\/(?<date>[0-9]{4}-[0-9]{2}-[0-9]{2})\/?$/i, async (req, res) => {
      const requestedDate = new Date(req.params.date);

      try {
        if (requestedDate < ROOM_BASED_CUTOFF) {
          // Legacy Concatenated View
          const pageData = await cache.get(req.params.date, getPage, [req.params.date]);
          const [errorMessage, text] = viewHelper.archiveContent(pageData);
          if (!pageData) return res.sendStatus(404);
          res.locals.seoResource = { legacyHasWriting: Boolean(text) };

          return res.render('archivedPage', {
            title: `Daily Page for ${DateHelper.formatDate(req.params.date, 'long')}`,
            header: DateHelper.formatDate(req.params.date, 'long'),
            errorMessage,
            text,
          });
        } else {
          // Room-Based View
          const pages = await pagesByDate(req.params.date); // Fetch all pages for the date
          if (!pages.length) return res.sendStatus(404);
          const rooms = await getAllRooms(); // Fetch all room metadata

          const roomContents = rooms.map((room) => {
            const page = pages.find((p) => p.room === room._id); // Find the page matching the room
            const [, text] = viewHelper.archiveContent(page)
            return {
              name: room.name,
              id: room._id,
              content: page ? text : null, // Include content or null if no page exists
            };
          });

          res.locals.seoResource = { legacyHasWriting: roomContents.some(room => Boolean(room.content)) };
          res.render('archivedPage', {
            title: `Daily Page for ${DateHelper.formatDate(req.params.date, 'long')}`,
            header: DateHelper.formatDate(req.params.date, 'long'),
            date: req.params.date,
            roomContents,
          });
        }
      } catch (error) {
        console.error('Error fetching archive content:', error.message);
        res.status(500).render('archivedPage', {
          title: 'Error',
          header: 'An Error Occurred',
          errorMessage: 'An error occurred while loading the archive. Please try again later.',
        });
      }
    });

    app.get(/^\/rooms\/(?<room>[a-zA-Z0-9-]+)\/(?<date>[0-9]{4}-[0-9]{2}-[0-9]{2})\/?$/i, async (req, res) => {
      const roomReq = req.params.room;
      const roomMetdata = await getRoomMetadata(roomReq);
      if (!roomMetdata) return res.sendStatus(404);
      const dateAndRoom = `${DateHelper.formatDate(req.params.date, 'long')} - ${roomMetdata.name} Room`;
      const pageData = await cache.get(`legacy:${roomReq}:${req.params.date}`, pageByDateAndRoom,
        [req.params.date, roomReq]);
      if (!pageData) return res.sendStatus(404);

      const [errorMessage, text] = viewHelper.archiveContent(pageData);
      res.locals.seoResource = { legacyHasWriting: Boolean(text) };

      res.render('archivedPage', {
        title: `Daily Page for ${dateAndRoom}`,
        header: dateAndRoom,
        errorMessage,
        text,
      });
    });

    app.get('/support', addI18n(['support']), async (_, res) => {
      const { t } = res.locals;

      res.render('support', {
        title: t('support.meta.title'),
        description: t('support.meta.description'),
        funding: await getSupportFundingViewModel(),
        repoUrl: 'https://github.com/rcalfredson/daily-page',
        issuesUrl: 'https://github.com/rcalfredson/daily-page/issues'
      })
    });

    app.post('/request-room', handleRoomRequest);

    app.get(
      '/rooms/:room_id',
      optionalAuth,
      addI18n([
        'roomDashboard', 'blockCommon', 'blockList', 'translation', 'readMore', 'voteControls', 'reactions'
      ]),
      stripLegacyLang({ canonicalPath: (req) => `/rooms/${encodeURIComponent(req.params.room_id)}` }),
      async (req, res) => {
        try {
          const { room_id } = req.params;

          const uiLang = getUiLang(res);
          const preferredContentLang = getPreferredContentLang(res);
          const userId = req.user?.id || null;

          const roomMetadataRaw = await getRoomMetadata(room_id, uiLang);
          if (!roomMetadataRaw) return res.sendStatus(404);

          const [
            { blocks: lockedBlocks, period: lockedPeriod },
            { blocks: inProgressBlocks, period: inProgressPeriod },
            roomEditorialClusters,
            roomDiscoveryStats
          ] = await Promise.all([
            getTopBlocksWithFallback({
              roomId: room_id,
              status: 'locked',
              lockedOnly: true,
              limit: 20,
              preferredLang: preferredContentLang,
            }),
            getBlocksByRoomWithFallback({
              roomId: room_id,
              userId,
              status: 'in-progress',
              limit: 20,
              preferredLang: preferredContentLang,
              dedupeGroups: false
            }),
            getRoomEditorialClusters({
              roomId: room_id,
              preferredLang: preferredContentLang
            }),
            getRoomDiscoveryStats()
          ]);

          res.locals.seoResource = { room: roomMetadataRaw, roomStats: roomSeoFacts(roomMetadataRaw, roomDiscoveryStats) };

          const roomMetadata = roomMetadataRaw ? {
            ...roomMetadataRaw,
            displayName:
              roomMetadataRaw?.name_i18n?.get?.(uiLang)
              || roomMetadataRaw?.name_i18n?.[uiLang]
              || roomMetadataRaw?.name,
            displayDescription:
              roomMetadataRaw?.description_i18n?.get?.(uiLang)
              || roomMetadataRaw?.description_i18n?.[uiLang]
              || roomMetadataRaw?.description
          } : null;

          let isStarred = false;
          if (req.user) {
            const dbUser = await findUserById(req.user.id);
            isStarred = dbUser?.starredRooms?.includes(room_id);
          }

          // Render markdown…
          const lightLocked = lockedBlocks.map(
            b => toBlockPreviewDTO(b, {
              userId
            })
          );
          const lightInProg = inProgressBlocks.map(
            b => toBlockPreviewDTO(b, {
              userId
            })
          )

          const date = DateHelper.currentDateI18n(uiLang || 'en', 'Europe/London');

          const lockedPeriodLabel = lockedPeriod?.type === 'all'
            ? 'all'
            : (lockedPeriod?.value ?? lockedPeriod);
          const showInProgressTab = (inProgressBlocks.length > 0);
          const showLockedTab = (lockedBlocks.length > 0);
          const useTabs = (showLockedTab ? 1 : 0) + (showInProgressTab ? 1 : 0) >= 2;

          const suggestedRoom = roomMetadata.archived && roomMetadata.suggestedRoomId
            ? await getRoomMetadata(roomMetadata.suggestedRoomId, uiLang) : null;
          const roomName = roomMetadata?.displayName || roomMetadata?.name || '';

          res.render('rooms/blocks-dashboard', {
            room_id,
            createRoomId: roomMetadata.archived ? null : room_id,
            suggestedRoom: suggestedRoom?.archived ? null : suggestedRoom,
            title: res.locals.t('roomDashboard.meta.title', { roomName }),
            description: res.locals.t('roomDashboard.meta.description', { roomName }),

            lockedBlocks: lightLocked,
            inProgressBlocks: lightInProg,
            lockedPeriod: lockedPeriodLabel,
            inProgressPeriod,
            showInProgressTab,
            showLockedTab,
            useTabs,

            user: req.user || null,
            roomMetadata,
            isStarred,
            roomEditorialClusters,
            date,

            uiLang,
            preferredContentLang,
          });
        } catch (error) {
          console.error('Error loading room dashboard:', error);
          res.status(500).send('Error loading room dashboard.');
        }
      });

    app.get('/about', optionalAuth, addI18n(['about']), async (req, res) => {
      const { t } = res.locals;

      res.render('about', {
        title: t('about.meta.title'),
        description: t('about.meta.description')
      })
    })

    app.get(
      '/',
      optionalAuth,
      addI18n([
        'home', 'quests', 'blockCommon', 'translation', 'reactions', 'readMore', 'voteControls'
      ]),
      stripLegacyLang({ canonicalPath: '/' }),
      async (req, res) => {
        try {
          const { t } = res.locals;
          const uiLang = getUiLang(res);
          const preferredContentLang = getPreferredContentLang(res);
          const userId = req.user?.id || null;

          const PERF = process.env.PERF_HOME === '1';

          let fbRes, frRes, topRes, tagsRes, statsRes, roomsRes, totalTagsRes, recentComments, recentReactions, supportFunding, questsRes, discoveryRes;
          const activitySince = getHomeActivitySince();
          const loadHomeFeed = () => getHomeFeedPosts({
            preferredLang: preferredContentLang,
            fallbackLimit: config.homeSourceFallbackLimit
          });
          const loadHomeDiscovery = async () => {
            try {
              return await getHomeDiscoveryShelf({ preferredLang: preferredContentLang });
            } catch (error) {
              console.error('Failed to load homepage discovery shelf:', error);
              return [];
            }
          };

          // Dispara todo en paralelo (con perf opcional por cada llamada)
          if (!PERF) {
            [fbRes, frRes, topRes, tagsRes, statsRes, roomsRes, totalTagsRes, recentComments, recentReactions, supportFunding, questsRes, discoveryRes] = await Promise.all([
              config.homeShowFeaturedPost ? getFeaturedBlockWithFallback({ preferredLang: preferredContentLang }) : null,
              config.homeShowFeaturedRoom ? getFeaturedRoomWithFallback() : null,
              loadHomeFeed(),
              getTrendingTagsWithFallback(getHomeTrendingTagsOptions(preferredContentLang)),
              getGlobalBlockStats(),
              getTotalRooms(),
              getTotalTags(),
              getRecentCommentActivity({ limit: 5, lang: uiLang, since: activitySince }),
              getRecentReactionActivity({ limit: 5, lang: uiLang, since: activitySince }),
              config.homeShowSupport ? getSupportFundingViewModel() : null,
              listPublicQuestsOverview({ uiLang, page: 1, limit: 3 }),
              loadHomeDiscovery(),
            ]);
          } else {
            const perfResults = await Promise.all([
              timeIt('featuredBlock', () => config.homeShowFeaturedPost ? getFeaturedBlockWithFallback({ preferredLang: preferredContentLang }) : null),
              timeIt('featuredRoomRaw', () => config.homeShowFeaturedRoom ? getFeaturedRoomWithFallback() : null),
              timeIt('topBlocks', loadHomeFeed),
              timeIt('trendingTags', () => getTrendingTagsWithFallback(getHomeTrendingTagsOptions(preferredContentLang))),
              timeIt('globalBlockStats', () => getGlobalBlockStats()),
              timeIt('totalRooms', () => getTotalRooms()),
              timeIt('totalTags', () => getTotalTags()),
              timeIt('recentComments', () => getRecentCommentActivity({ limit: 5, lang: uiLang, since: activitySince })),
              timeIt('recentReactions', () => getRecentReactionActivity({ limit: 5, lang: uiLang, since: activitySince })),
              timeIt('supportFunding', () => config.homeShowSupport ? getSupportFundingViewModel() : null),
              timeIt('quests', () => listPublicQuestsOverview({ uiLang, page: 1, limit: 3 })),
              timeIt('homeDiscovery', loadHomeDiscovery),
            ]);

            perfResults
              .slice()
              .sort((a, b) => b.ms - a.ms)
              .forEach(r => {
                const status = r.ok ? 'OK' : 'ERR';
                console.log(`[home] ${status} ${r.label}: ${r.ms.toFixed(1)}ms`);
                if (!r.ok) console.log(`[home] ${r.label} error:`, r.err);
              });

            fbRes = perfResults.find(r => r.label === 'featuredBlock')?.value;
            frRes = perfResults.find(r => r.label === 'featuredRoomRaw')?.value;
            topRes = perfResults.find(r => r.label === 'topBlocks')?.value;
            tagsRes = perfResults.find(r => r.label === 'trendingTags')?.value;
            statsRes = perfResults.find(r => r.label === 'globalBlockStats')?.value;
            roomsRes = perfResults.find(r => r.label === 'totalRooms')?.value;
            totalTagsRes = perfResults.find(r => r.label === 'totalTags')?.value;
            recentComments = perfResults.find(r => r.label === 'recentComments')?.value || [];
            recentReactions = perfResults.find(r => r.label === 'recentReactions')?.value || [];
            supportFunding = perfResults.find(r => r.label === 'supportFunding')?.value;
            questsRes = perfResults.find(r => r.label === 'quests')?.value;
            discoveryRes = perfResults.find(r => r.label === 'homeDiscovery')?.value || [];
          }

          // Post-procesamiento mínimo (sin I/O extra)
          const fb = fbRes?.featuredBlock || null;
          const featuredBlock = fb && !fb.selection?.isSourceFallback ?
            {
              ...fb,
              ...titleOnlyMeta(fb, { graceDays: 7 }),
              contentHTML: fb?.content ? renderMarkdownContent(fb.content, { emptyHtml: '' }) : ''
            }
            : null;

          const featuredBlockPeriod = fbRes?.period || null;

          // Para el room necesitamos metadata en el idioma -> un pequeño paso secuencial
          const featuredRoomData = frRes?.featuredRoomData || null;
          const featuredRoomPeriod = frRes?.period || null;


          const [featuredRoom, discoveryRooms] = await Promise.all([
            featuredRoomData?._id
              ? getRoomMetadata(featuredRoomData._id, uiLang)
              : null,
            getRoomMetadataByIds(
              (discoveryRes || []).map(post => post.roomId),
              uiLang
            ).catch(error => {
              console.error('Failed to localize homepage discovery rooms:', error);
              return {};
            })
          ]);

          const topBlocks = (topRes?.exact || []).map(post => toHomeFeedPreviewDTO(post, { userId }));
          const sourceFallbackBlocks = (topRes?.sourceFallbacks || []).map(
            post => toHomeFeedPreviewDTO(post, { userId })
          );

          // Tags + period
          const trendingTags = tagsRes?.tags || [];
          const tagsPeriod = tagsRes?.period || null;

          const globalStats = {
            totalBlocks: statsRes?.totalBlocks ?? 0,
            totalRooms: roomsRes ?? 0,
            totalTags: totalTagsRes ?? 0,
            collaborationsToday: statsRes?.collaborationsToday ?? 0,
          };
          const { showRecentComments, showRecentReactions } = getHomeActivityVisibility({
            comments: recentComments,
            reactions: recentReactions
          });
          const homeQuests = (questsRes?.quests || []).filter(quest => quest.status === 'active');
          const homeDiscoveryPosts = toHomeDiscoveryCards(discoveryRes, discoveryRooms);

          res.render('home', {
            title: t('home.meta.title'),
            description: t('home.meta.description'),

            topBlocks,
            sourceFallbackBlocks,
            featuredBlock,
            featuredBlockPeriod,
            featuredRoom,
            featuredRoomData,
            featuredRoomPeriod,
            globalStats,
            trendingTags,
            tagsPeriod,
            recentComments: recentComments || [],
            recentReactions: recentReactions || [],
            showRecentComments,
            showRecentReactions,
            homeQuests,
            homeDiscoveryPosts,
            supportFunding,

            user: req.user || null,
            uiLang,
            preferredContentLang,
          });
        } catch (err) {
          console.error('Error fetching homepage data:', err);
          res.status(500).send('Server Error');
        }
      });

    app.get('/{*splat}', (req, res) => {
      const { t } = res.locals;
      res.status(404).render('404', {
        title: t('errors.notFound.metaTitle'),
        translations: res.locals.translations,
        lang: res.locals.lang,
      });
    });
  } catch (error) {
    console.log(`Server startup failed: ${error.message}`);
    console.log(error.stack);
    process.exitCode = 1;
  }
})();
