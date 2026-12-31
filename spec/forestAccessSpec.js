import express from 'express';
import cookieParser from 'cookie-parser';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { inject } from './support/inject.js';
import useForestAPI, { buildForestGardenRouteHandler } from '../server/api/v1/forest.js';
import { buildForestHomesteadRouteHandler } from '../server/api/v1/forestHomestead.js';
import forest from '../server/routes/forest.js';
import writing from '../server/routes/forestWriting.js';
import devViews from '../server/routes/devViews.js';
import { uiPrefixAndLangContext } from '../server/middleware/uiPrefix.js';
import { addSeoLocals } from '../server/middleware/seo.js';
import { canEnterForest } from '../server/middleware/forestAccess.js';
import { initI18n } from '../server/services/i18n.js';
import { SUPPORTED_UI_LANGS } from '../server/services/localeContext.js';
import { buildSitemapEntries } from '../server/services/sitemap.js';
import { resolveSeo } from '../server/services/seoPolicy.js';
import World from '../server/db/models/ForestOwnerWorld.js';
import User from '../server/db/models/User.js';
import AuthSession from '../server/db/models/AuthSession.js';
import { AUTH_COOKIE_NAME } from '../server/services/authSessions.js';
import { createForestOwnerWorld } from '../server/services/forestOwnerWorldCreation.js';
import { runForestOwnerConvergenceSweepStep } from '../server/services/forestOwnerConvergenceSweep.js';
import { reconcileForestOwnerGroup } from '../server/services/forestOwnerGroupReconciliation.js';
import { createForestWritingTree } from '../server/services/forestWritingTreeCreation.js';
import { enqueueForestOwnerGroupReconciliation, enqueueForestOwnerGroupReconciliationForBlock }
  from '../server/services/forestOwnerGroupReconciliationQueue.js';

const owner = '507f1f77bcf86cd799439011';
const ordinary = '507f1f77bcf86cd799439013';
const operations = [
  ['GET', 'regions'], ['GET', 'terrain-regions'], ['GET', 'assets'], ['GET', 'authored-regions'],
  ['GET', 'authored-diagnostics'], ['GET', 'trees/id/inspection'], ['GET', 'authored-objects/id/inspection'],
  ['GET', 'garden'], ['GET', 'homestead?site=1'], ['POST', 'garden'], ['POST', 'homestead'],
  ['POST', 'traveler'], ['PATCH', 'trees/id/inclusion'], ['PUT', 'authored-objects/id'],
  ['PATCH', 'authored-objects/id/placement'], ['POST', 'authored-objects/id/removal']
];

function expectPrivate(response) {
  expect(response.headers['cache-control']).toBe('private, no-store');
  expect(response.headers.vary).toContain('Cookie');
}

describe('Forest release boundary', () => {
  const app = express();
  let viewer;
  beforeAll(() => {
    app.set('view engine', 'pug');
    app.set('view cache', true);
    app.use(cookieParser(), uiPrefixAndLangContext, addSeoLocals, initI18n(['layout', 'nav', 'notifications']));
    app.use((req, res, next) => {
      if (viewer) {
        req.user = { id: viewer, verified: true, username: 'river', disposableTestAccount: true };
        req.authSession = { _id: 'test', userId: viewer };
      }
      req.body = { ownerUserId: owner, action: 'establish' };
      next();
    });
    useForestAPI(app);
    app.use(forest, writing, devViews);
  });
  beforeEach(() => {
    viewer = null;
    spyOn(World, 'findOne').and.returnValue({ lean: async () => null });
  });

  for (const id of [null, ordinary]) {
    it(`denies all private API operations for ${id ? 'ordinary accounts' : 'guests'}`, async () => {
      viewer = id;
      for (const [method, path] of operations) {
        const response = await inject(app, '/api/v1/forest/' + path, { method, headers: {
          origin: 'http://dailypage.org', 'content-type': 'application/json', 'content-length': '42'
        } });
        expectPrivate(response);
        expect(response.status).withContext(path).toBe(id ? 403 : 401);
        expect(JSON.parse(response.body).code).toBe(id ? 'FOREST_ACCESS_RESTRICTED' : 'AUTHENTICATION_REQUIRED');
        expect(response.headers['x-robots-tag']).toContain('noindex');
      }
      for (const path of ['/en/API/v1/Forest/regions?ownerUserId=' + owner, '/__dev/api/activity-forest/assets']) {
        expect((await inject(app, path)).status).toBe(id ? 403 : 401);
      }
      expect(World.findOne).not.toHaveBeenCalled();
    });

    it(`redirects ${id ? 'members' : 'guests'} without transferring private locators`, async () => {
      viewer = id;
      for (const path of ['forest?returnTree=secret', 'Forest?returnMarker=secret', 'forest/writing',
        'forest/writing?view=marked', 'forest/writing?view=hidden', '__dev/views/activity-forest', '__dev/views/forest-lab']) {
        const response = await inject(app, '/ar/' + path);
        expectPrivate(response);
        expect(response.status).toBe(302);
        expect(response.headers.location).toBe('/ar/forest/about');
      }
      expect(World.findOne).not.toHaveBeenCalled();
    });
  }

  it('requires a matching session and a verified account even for a listed ID', () => {
    const user = { id: owner, verified: true };
    const authSession = { _id: 'test', userId: owner };
    expect(canEnterForest({ user })).toBeFalse();
    expect(canEnterForest({ user, authSession: { ...authSession, userId: ordinary } })).toBeFalse();
    expect(canEnterForest({ user: { ...user, verified: false }, authSession })).toBeFalse();
    expect(canEnterForest({ user, authSession })).toBeTrue();
  });

  it('uses the real session expiry and revocation filter and clears an invalid cookie', async () => {
    spyOn(AuthSession, 'findOne').and.resolveTo(null);
    spyOn(User, 'findById');
    const response = await inject(app, '/api/v1/forest/regions', { headers: { cookie: AUTH_COOKIE_NAME + '=invalid' } });
    expect(response.status).toBe(401);
    expect(String(response.headers['set-cookie'])).toContain(AUTH_COOKIE_NAME + '=;');
    expect(AuthSession.findOne).toHaveBeenCalledWith(jasmine.objectContaining({
      revokedAt: null, expiresAt: { $gt: jasmine.any(Date) }, absoluteExpiresAt: { $gt: jasmine.any(Date) }
    }));
    expect(User.findById).not.toHaveBeenCalled();
    expect(World.findOne).not.toHaveBeenCalled();
  });

  it('enforces origin and content type on tree inclusion before the mutation handler', async () => {
    viewer = owner;
    const path = '/api/v1/forest/trees/id/inclusion';
    for (const [origin, type, status] of [['https://example.invalid', 'application/json', 403],
      ['http://dailypage.org', 'text/plain', 415], ['http://dailypage.org', 'application/json', 400]]) {
      const response = await inject(app, path, { method: 'PATCH', headers: {
        origin, 'content-type': type, 'content-length': '42'
      } });
      expect(response.status).toBe(status);
      expectPrivate(response);
    }
  });

  it('never dispatches a HEAD request to a mutator', async () => {
    const service = { read: jasmine.createSpy().and.resolveTo({}), mutate: jasmine.createSpy() };
    const stub = express();
    stub.use((req, res, next) => { req.user = { id: owner }; next(); });
    stub.get('/garden', buildForestGardenRouteHandler({ service }));
    stub.get('/homestead', buildForestHomesteadRouteHandler({ service }));
    for (const path of ['/garden', '/homestead']) {
      expect((await inject(stub, path, { method: 'HEAD' })).status).toBe(200);
    }
    expect(service.read).toHaveBeenCalledTimes(2);
    expect(service.mutate).not.toHaveBeenCalled();
  });

  it('keeps an authorized owner on the private page with no canonical or alternates', async () => {
    viewer = owner;
    const response = await inject(app, '/en/forest?ownerUserId=' + ordinary);
    expectPrivate(response);
    expect(response.status).toBe(200);
    expect(response.headers['x-robots-tag']).toContain('noindex');
    expect(World.findOne.calls.first().args[0]).toEqual({ ownerUserId: owner, worldRole: 'primary' });
    const doc = new JSDOM(response.body).window.document;
    expect(doc.querySelector('.forest-release').textContent).toContain('experimental');
    expect(doc.querySelector('link[rel=canonical],link[hreflang]')).toBeNull();
  });

  it('provides an entry action only to authorized viewers, without bootstrapping a scene', async () => {
    for (viewer of [owner, ordinary, null]) {
      const response = await inject(app, '/en/forest/about?returnTree=secret');
      expectPrivate(response);
      const doc = new JSDOM(response.body).window.document;
      expect(Boolean(doc.querySelector('.forest-about__enter'))).toBe(viewer === owner);
      expect(doc.querySelector('#owner-forest-bootstrap,script[src*="forest"]')).toBeNull();
      expect(response.body).not.toContain('secret');
    }
    expect(World.findOne).not.toHaveBeenCalled();
  });

  it('advertises only real, translated introductions across HTML and the sitemap', async () => {
    const baseUrl = 'https://dailypage.org';
    const urls = buildSitemapEntries({ baseUrl }).map(row => row.loc).filter(url => url.includes('/forest'));
    expect(urls.sort()).toEqual(SUPPORTED_UI_LANGS.map(lang => baseUrl + '/' + lang + '/forest/about').sort());
    for (const lang of SUPPORTED_UI_LANGS) {
      const copy = JSON.parse(readFileSync(`i18n/${lang}/forestAbout.json`, 'utf8')).forestAbout;
      const path = '/' + lang + '/forest/about';
      const response = await inject(app, path);
      expect(response.status).toBe(200);
      expect(response.headers['x-robots-tag']).toBe('index, follow');
      const doc = new JSDOM(response.body).window.document;
      expect(doc.documentElement.dir).toBe(['ar', 'he'].includes(lang) ? 'rtl' : 'ltr');
      expect(doc.title).toBe(copy.meta.title);
      expect(doc.querySelector('h1').textContent).toBe(copy.heading);
      expect(doc.querySelector('link[rel=canonical]').href).toMatch(new RegExp(path + '$'));
      expect(doc.querySelectorAll('link[hreflang]').length).toBe(SUPPORTED_UI_LANGS.length + 1);
      expect(doc.querySelector('link[hreflang="x-default"]').href).toContain('/en/forest/about');
      expect(doc.querySelector('meta[property="og:image:alt"]').content).toBe(copy.imageAlt);
      expect(doc.querySelector('meta[property="og:image"]').content).toMatch(/\/assets\/img\/forest-about-social\.jpg$/);
      expect(doc.querySelector('.forest-about__valley').getAttribute('aria-label')).toBe(copy.imageAlt);
      expect(doc.querySelector('meta[name="description"]').content).toBe(copy.meta.description);
    }
    for (const path of ['/Forest', '/forest/about', '/forest/ABOUT', '/__dev/views/forest-lab']) {
      expect(resolveSeo({ path, availableLocales: [] }).indexable).toBeFalse();
    }
  });

  it('also protects direct initialization and worker service entry points', async () => {
    const identity = { ownerUserId: ordinary, translationGroupId: owner };
    for (const action of [createForestOwnerWorld, createForestWritingTree, enqueueForestOwnerGroupReconciliation,
      reconcileForestOwnerGroup, runForestOwnerConvergenceSweepStep]) {
      await expectAsync(action(identity)).toBeRejectedWith(jasmine.objectContaining({ code: 'FOREST_ACCESS_RESTRICTED' }));
    }
    const enqueue = jasmine.createSpy();
    const result = await enqueueForestOwnerGroupReconciliationForBlock({ block: { userId: ordinary, groupId: owner }, enqueue });
    expect(result).toEqual({ scheduled: false, reason: 'progression-paused' });
    expect(enqueue).not.toHaveBeenCalled();
  });
});
