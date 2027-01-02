import fs from 'node:fs';
import express from 'express';
import cookieParser from 'cookie-parser';
import { JSDOM } from 'jsdom';
import { inject } from './support/inject.js';
import { uiPrefixAndLangContext } from '../server/middleware/uiPrefix.js';
import { normalizeHtmlUrl } from '../server/middleware/seoUrlNormalization.js';
import { makePrefixRedirectMiddleware } from '../server/middleware/prefixRedirect.js';
import { isLocalizedPath } from '../server/services/localizedPaths.js';
import { addSeoLocals } from '../server/middleware/seo.js';
import { noCache } from '../server/middleware/auth.js';
import { initI18n } from '../server/services/i18n.js';
import { SUPPORTED_UI_LANGS } from '../server/services/localeContext.js';
import { AUTH_COOKIE_NAME } from '../server/services/authSessions.js';
import { publiclyVisibleBlockMatch } from '../server/services/blockVisibility.js';
import useUserAPI from '../server/api/v1/users.js';
import users from '../server/routes/users.js';
import AuthSession from '../server/db/models/AuthSession.js';
import User from '../server/db/models/User.js';
import Room from '../server/db/models/Room.js';
import Block from '../server/db/models/Block.js';
import QuestSubmission from '../server/db/models/QuestSubmission.js';
import Quest from '../server/db/models/Quest.js';

const subject = {
  _id: '1234567890abcdef12345678', username: 'Lina & نور', profilePic: '/assets/img/default-pic.png',
  bio: 'Writing <script>unsafe()</script>', preferredUiLang: 'fr', email: 'private-email@example.org',
  starredRooms: ['private-star'], streakLength: 72913, password: 'private-password',
  resetPasswordToken: 'private-reset', twoFactorSecret: 'private-secret',
  createdAt: new Date('2001-05-10T12:00:00Z'), futureAccountField: 'private-extension'
};
const other = { ...subject, _id: '2234567890abcdef12345678', username: 'River' };
const profile = '/en/users/' + encodeURIComponent(subject.username);
const api = '/api/v1/users/' + subject._id;
const headers = { cookie: `${AUTH_COOKIE_NAME}=fixture` };
const row = {
  _id: '0123456789abcdef01234567', roomId: 'physics', lang: 'es', title: 'Un ensayo',
  createdAt: new Date('2026-01-01'), voteCount: 3, editToken: 'private-token', collaborators: ['private-peer']
};

function expectPrivateCache(response) {
  expect(response.headers['cache-control']).toBe('private, no-store');
  expect(response.headers.vary).toContain('Cookie');
  expect(response.headers.vary).toContain('Origin');
}

describe('public profile contract', () => {
  const app = express();
  let viewer, model, selected;

  beforeAll(() => {
    app.set('view engine', 'pug');
    app.set('view cache', true);
    app.use(cookieParser(), uiPrefixAndLangContext);
    app.use((req, res, next) => {
      res.vary('Origin');
      const render = res.render;
      res.render = function (view, options, callback) {
        model = { ...res.locals, ...options };
        return render.call(this, view, options, callback);
      };
      next();
    });
    app.use(['/users', '/dashboard', '/api/v1/users'], noCache);
    app.use(normalizeHtmlUrl, makePrefixRedirectMiddleware({ isLocalizedPath }), addSeoLocals);
    app.use(initI18n(['layout', 'nav', 'modals', 'notifications', 'errors']));
    useUserAPI(app);
    app.use(users);
  });

  beforeEach(() => {
    viewer = subject;
    spyOn(AuthSession, 'findOne').and.callFake(async () => viewer && ({
      userId: viewer._id, lastSeenAt: new Date()
    }));
    spyOn(User, 'findById').and.callFake(async () => User.hydrate(viewer));
    spyOn(User, 'updateOne');
    selected = jasmine.createSpy('select').and.returnValue({ lean: async () => subject });
    spyOn(User, 'findOne').and.returnValue({ select: selected });
    spyOn(Room, 'findOne');
    spyOn(Block, 'find');
    spyOn(Block, 'countDocuments');
    spyOn(Block, 'aggregate').and.callFake(stages => {
      if (stages.at(-1).$facet) return { exec: async () => [{
        authored: [], collaborated: [], working: [{}], page: []
      }] };
      if (stages.at(-1).$count) return Promise.resolve([{ total: 65 }]);
      return { exec: async () => [{ docs: [row], best: row }] };
    });
    spyOn(QuestSubmission, 'aggregate').and.resolveTo([]);
    spyOn(Quest, 'find').and.returnValue({ lean: async () => [] });
  });

  afterEach(() => {
    expect(User.updateOne).not.toHaveBeenCalled();
  });

  it('allowlists the same four fields for every API viewer even if the database returns extras', async () => {
    for (viewer of [null, subject, other]) {
      const response = await inject(app, api, { headers });
      expectPrivateCache(response);
      expect(response.status).toBe(200);
      expect(JSON.parse(response.body)).toEqual({
        id: subject._id, username: subject.username, profilePic: subject.profilePic, bio: subject.bio
      });
      expect(User.findOne).toHaveBeenCalledWith({ _id: subject._id });
      expect(selected).toHaveBeenCalledWith('_id username profilePic bio');
    }
    expect(AuthSession.findOne).not.toHaveBeenCalled();
  });

  it('never serializes nested values in legacy profile fields', async () => {
    selected.and.returnValue({ lean: async () => ({ ...subject, profilePic: { subject }, bio: [subject] }) });
    const response = await inject(app, api);
    expect(JSON.parse(response.body)).toEqual({
      id: subject._id, username: subject.username, profilePic: '/assets/img/default-pic.png', bio: ''
    });
  });

  it('returns no user data for malformed or missing IDs and accounts', async () => {
    expect((await inject(app, '/api/v1/users/bad-id')).status).toBe(404);
    expect(User.findOne).not.toHaveBeenCalled();
    selected.and.returnValue({ lean: async () => null });
    for (const path of [api, profile, profile + '/blocks']) {
      const response = await inject(app, path);
      expectPrivateCache(response);
      expect(response.status).toBe(404);
      expect(response.headers['x-robots-tag']).toBe('noindex, follow');
      expect(response.body).not.toContain(subject.email);
    }
    expect(Block.aggregate).not.toHaveBeenCalled();
  });

  it('keeps navigation separate, compares IDs and omits all private modules even for the owner', async () => {
    for (viewer of [null, subject, other, { ...other, username: subject.username }]) {
      const response = await inject(app, profile, viewer ? { headers } : {});
      expect(response.status).toBe(200);
      expectPrivateCache(response);
      expect(response.body).not.toMatch(/private-|72913|2001-05-10|<script>unsafe/);
      expect(model.profileUser).toEqual({
        displayName: subject.username, bio: subject.bio, avatarUrl: null, initial: 'L',
        profilePath: '/users/' + encodeURIComponent(subject.username)
      });
      expect(model.user).toEqual(viewer && {
        id: viewer._id, username: viewer.username, profilePic: viewer.profilePic
      });
      const doc = new JSDOM(response.body).window.document;
      expect(doc.querySelector('h1').textContent).toBe(subject.username);
      expect(doc.querySelector('.bio-text').textContent).toBe(subject.bio);
      expect(doc.querySelector('.profile-archive a:last-child').getAttribute('href')).toBe(profile + '/blocks');
      expect(doc.querySelector('main a[href="/en/dashboard/blocks"]') !== null).toBe(viewer === subject);
      expect(doc.querySelector('main .quest-achievements, .activity-section, .starred-rooms, .account-stats')).toBeNull();
      expect(doc.querySelector('[data-nav-profile]').getAttribute('href'))
        .toBe(viewer ? '/en/users/' + encodeURIComponent(viewer.username) : null);
      expect(doc.querySelector('link[rel=canonical]').href.endsWith(profile)).toBeTrue();
      expect(response.headers['x-robots-tag']).toBe('index, follow');
    }
    expect(Block.aggregate).toHaveBeenCalledTimes(4);
    for (const lookup of [Block.find, Block.countDocuments, Room.findOne]) {
      expect(lookup).not.toHaveBeenCalled();
    }
  });

  it('shows approved public badges without draft quests, private progress or administrative fields', async () => {
    const statuses = ['active', 'completed', 'archived', 'draft'];
    QuestSubmission.aggregate.and.resolveTo(statuses.map(_id => ({ _id, contributionCount: 3 })));
    Quest.find.and.returnValue({ lean: async () => statuses.map(status => ({
      _id: status, status, type: 'count', slug: status, name_i18n: { en: status },
      badgeAssetPath: '/assets/img/quests/virtual-road-trip.svg', targetCount: 10,
      administratorUserId: 'private-admin'
    })) });
    const response = await inject(app, profile, { headers });
    expect(QuestSubmission.aggregate.calls.first().args[0][0].$match)
      .toEqual({ status: 'approved', contributorUserIds: subject._id });
    expect(model.questAchievements.length).toBe(3);
    expect(model.questAchievements[0]).toEqual({
      quest: { slug: 'active', displayName: 'active', badgeAssetPath: '/assets/img/quests/virtual-road-trip.svg' },
      medalTier: 'bronze'
    });
    expect(response.body).toContain('/en/quests/archived');
    expect(response.body).not.toMatch(/private-|\/en\/quests\/draft|3 of 10 contributions/);
  });

  it('keeps public result, count, translation lookup and pager scoped for guests, members and owners', async () => {
    const path = profile + '/blocks?page=2&sort=title&dir=asc';
    const match = publiclyVisibleBlockMatch({
      $or: [{
        authorshipState: { $in: ['live', null] },
        $or: [{ userId: subject._id }, { userId: { $in: ['', null] }, creator: subject.username }]
      }, { collaborators: subject.username }]
    });
    for (viewer of [null, subject, other]) {
      Block.aggregate.calls.reset();
      const response = await inject(app, path, viewer ? { headers } : {});
      expectPrivateCache(response);
      expect(response.status).toBe(200);
      const [page, count] = Block.aggregate.calls.allArgs().map(([pipeline]) => pipeline);
      expect(page[0].$match).toEqual(match);
      expect(count[0].$match).toEqual(match);
      for (const stages of [page, count]) {
        const rooms = stages.findIndex(s => s.$lookup?.localField === 'roomId');
        expect(rooms).toBeGreaterThan(0);
        expect(stages[rooms + 1].$match).toEqual({ 'matchedRoom.0': { $exists: true } });
        expect(rooms).toBeLessThan(stages.findIndex(s => s.$group));
      }
      expect(page.slice(-2)).toEqual([{ $skip: 20 }, { $limit: 20 }]);
      expect(model.blocks).toEqual([{
        _id: row._id, title: row.title, createdAt: row.createdAt, roomId: row.roomId, lang: 'es', status: undefined, voteCount: 3
      }]);
      const doc = new JSDOM(response.body).window.document;
      expect(doc.querySelector('form.sort-bar').getAttribute('action')).toBe(profile + '/blocks');
      expect(doc.querySelector('.pagination a').getAttribute('href')).toBe(profile + '/blocks?sort=title&dir=asc&page=1');
      expect(doc.querySelector('link[rel=canonical]').href.endsWith(path)).toBeTrue();
      expect(doc.querySelector('main a[href="/en/dashboard/blocks"]') !== null).toBe(viewer === subject);
      expect(response.body).not.toContain('private-');
    }
    expect(Block.find).not.toHaveBeenCalled();
  });

  it('keeps the full dashboard list authenticated, unfiltered and independently paginated', async () => {
    const path = '/en/dashboard/blocks';
    const guest = await inject(app, path);
    expect(guest.headers.location).toBe('/login');
    expectPrivateCache(guest);
    Block.aggregate.and.returnValues({ exec: async () => [{ best: { ...row, lang: 'en' } }] }, [{ total: 42 }]);
    const response = await inject(app, path, { headers });
    expect(response.status).toBe(200);
    expectPrivateCache(response);
    expect(response.headers['x-robots-tag']).toBe('noindex, follow');
    for (const [pipeline] of Block.aggregate.calls.allArgs()) {
      expect(pipeline[0].$match).toEqual({ $or: [{ creator: subject.username }, { collaborators: subject.username }] });
    }
    const doc = new JSDOM(response.body).window.document;
    expect(doc.querySelector('form.sort-bar').getAttribute('action')).toBe(path);
    expect(doc.querySelector('.pagination a').getAttribute('href')).toContain(path + '?');
  });

  it('keeps redirects, failures and expired sessions out of shared caches', async () => {
    for (const path of [profile.slice(3), profile + '?lang=es', profile + '/blocks?lang=es']) {
      const response = await inject(app, path);
      expectPrivateCache(response);
      expect(response.headers.location).toBe(profile + (path.includes('/blocks') ? '/blocks' : ''));
    }
    viewer = null;
    const expired = await inject(app, profile + '/blocks?page=-1', { headers });
    expect(expired.status).toBe(200);
    expect(model.currentPage).toBe(1);
    expect(model.user).toBeNull();
    spyOn(console, 'error');
    selected.and.throwError('private-error');
    const failure = await inject(app, profile);
    expectPrivateCache(failure);
    expect(failure.status).toBe(500);
    expect(failure.body).not.toContain('private-error');
  });

  it('returns a localized retry response on timeout without exposing the query', async () => {
    spyOn(console, 'error');
    Block.aggregate.and.returnValue({
      exec: async () => { throw Object.assign(new Error('private-query'), { code: 50 }); }
    });
    const response = await inject(app, profile.replace('/en/', '/fr/'));
    expectPrivateCache(response);
    expect(response.status).toBe(503);
    expect(response.headers['retry-after']).toBe('30');
    expect(response.body).toContain(model.t('errors.generic.message'));
    expect(response.body).not.toContain('private-query');
  });

  it('renders only the authenticated account in saved preview with guest content and no hydration', async () => {
    const url = '/en/dashboard/profile/preview';
    expect((await inject(app, url)).headers.location).toBe('/login');
    const guest = await inject(app, profile);
    const response = await inject(app, url + '?username=River', { headers });
    expect(response.status).toBe(200);
    expectPrivateCache(response);
    expect(response.headers['x-robots-tag']).toBe('noindex, follow');
    expect(User.findOne).toHaveBeenCalledWith({ _id: subject._id });
    const doc = new JSDOM(response.body).window.document;
    expect(doc.querySelector('main').outerHTML).toBe(new JSDOM(guest.body).window.document.querySelector('main').outerHTML);
    expect(doc.querySelector('[data-user-id], [data-nav-member], [data-notifications-root], .profile-owner')).toBeNull();
    expect(response.body).not.toMatch(/private-|72913|2001-05-10|js\/(auth|notifications)\.js|api\/v1\/auth/);
    expect(doc.querySelector('.profile-preview a').getAttribute('href')).toBe('/en/dashboard');
  });

  it('keeps ongoing writing accessible before archive grouping and through sorting', async () => {
    const response = await inject(app, profile + '/blocks?state=working&sort=title', { headers });
    for (const [stages] of Block.aggregate.calls.allArgs()) {
      expect(stages[0].$match.$and[0].$and[1]).toEqual({ status: 'in-progress' });
    }
    const doc = new JSDOM(response.body).window.document;
    expect(doc.querySelector('input[name=state]').value).toBe('working');
    expect(doc.querySelector('.pagination a').getAttribute('href')).toContain('state=working');
    expect(doc.querySelector('link[rel=canonical]').href).toContain('state=working');
  });

  it('has public profile and archive labels in every supported locale', () => {
    for (const lang of SUPPORTED_UI_LANGS) {
      const { profile: copy } = JSON.parse(fs.readFileSync(`i18n/${lang}/profile.json`, 'utf8'));
      expect(copy.meta.descriptionUser).withContext(lang).toContain('{username}');
      expect(copy.viewPosts.trim()).withContext(lang).toBeTruthy();
      for (const key of ['managePosts', 'writing', 'all', 'authored', 'collaborated', 'with', 'newest',
        'oldest', 'member', 'working', 'created', 'visitor', 'preview']) {
        expect(copy[key]?.trim()).withContext(lang + ' ' + key).toBeTruthy();
      }
      expect(copy.starredRooms || copy.stats || copy.activity).toBeUndefined();
    }
  });
});
