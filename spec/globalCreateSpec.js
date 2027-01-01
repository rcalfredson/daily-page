import fs from 'node:fs';
import express from 'express';
import cookieParser from 'cookie-parser';
import pug from 'pug';
import { JSDOM } from 'jsdom';
import { inject } from './support/inject.js';
import { uiPrefixAndLangContext } from '../server/middleware/uiPrefix.js';
import { makePrefixRedirectMiddleware } from '../server/middleware/prefixRedirect.js';
import { isLocalizedPath } from '../server/services/localizedPaths.js';
import { addSeoLocals } from '../server/middleware/seo.js';
import { initI18n, getTranslatorRuntime } from '../server/services/i18n.js';
import { SUPPORTED_UI_LANGS } from '../server/services/localeContext.js';
import { AUTH_COOKIE_NAME } from '../server/services/authSessions.js';
import useUserAPI from '../server/api/v1/users.js';
import blocksRouter from '../server/routes/blocks.js';
import { prepareRoomPicker } from '../server/db/roomService.js';
import AuthSession from '../server/db/models/AuthSession.js';
import User from '../server/db/models/User.js';
import Room from '../server/db/models/Room.js';
import Block from '../server/db/models/Block.js';
import Session from '../server/db/models/Session.js';
import QuestSubmission from '../server/db/models/QuestSubmission.js';
import ForestJob from '../server/db/models/ForestOwnerGroupReconciliationJob.js';

const rooms = [
  { _id: 'physics', name: 'Physics', topic: 'Science', name_i18n: { es: 'Física' },
    topic_i18n: { es: 'Ciencia' }, description_i18n: { es: 'Materia y energía' } },
  { _id: 'garden', name: 'Garden', topic: 'Nature', name_i18n: { es: 'Jardín' } }
];
const member = { _id: '1234567890abcdef12345678', username: 'river', preferredUiLang: 'es', starredRooms: ['gone', 'physics', 'physics'] };
const headers = { cookie: `${AUTH_COOKIE_NAME}=test; ui=es` };

function application() {
  const app = express();
  app.set('views', './views');
  app.set('view engine', 'pug');
  app.use(cookieParser());
  app.use(uiPrefixAndLangContext);
  app.use(makePrefixRedirectMiddleware({ isLocalizedPath }));
  app.use(addSeoLocals);
  app.use(initI18n(['layout', 'nav', 'modals', 'notifications', 'errors']));
  app.use(blocksRouter);
  return app;
}

describe('Global Create routes', () => {
  const app = application();
  beforeEach(() => {
    spyOn(AuthSession, 'findOne').and.resolveTo({ userId: member._id, lastSeenAt: new Date() });
    spyOn(User, 'findById').and.resolveTo(User.hydrate(member));
    spyOn(Block.prototype, 'save');
    spyOn(ForestJob, 'findOneAndUpdate');
    spyOn(QuestSubmission, 'create');
    spyOn(User, 'updateOne');
  });

  afterEach(() => {
    expect(Block.prototype.save).not.toHaveBeenCalled();
    expect(ForestJob.findOneAndUpdate).not.toHaveBeenCalled();
    expect(QuestSubmission.create).not.toHaveBeenCalled();
    expect(User.updateOne).not.toHaveBeenCalled();
  });

  it('localizes plain links and requires a current session before loading rooms', async () => {
    spyOn(Room, 'find');
    expect((await inject(app, '/create', { headers })).headers.location).toBe('/es/create');
    AuthSession.findOne.and.resolveTo(null);
    for (const options of [{}, { headers }]) {
      const response = await inject(app, '/es/create', options);
      expect(response.status).toBe(302);
      expect(response.headers.location).toBe('/login');
      expect(response.headers['cache-control']).toContain('no-store');
    }
    expect(Room.find).not.toHaveBeenCalled();
  });

  it('recovers from a cold directory failure and shares only unpersonalized room data', async () => {
    spyOn(console, 'error');
    const lean = jasmine.createSpy('lean').and.rejectWith(new Error('offline'));
    spyOn(Room, 'find').and.returnValue({ lean });
    const failure = await inject(app, '/es/create', { headers });
    expect(failure.status).toBe(503);
    const errorPage = new JSDOM(failure.body).window.document;
    expect(errorPage.querySelector('[role=alert]').textContent).toContain('salas');
    expect(errorPage.querySelector('main a').getAttribute('href')).toBe('/es/create');

    lean.and.resolveTo([
      { ...rooms[0], aliases_i18n: { es: ['Física antigua'] } }, rooms[1],
      { _id: 'gone', archived: true, suggestedRoomId: 'physics', name: 'Gravity', name_i18n: { es: 'Gravedad' } }
    ]);
    const result = await inject(app, '/es/create', { headers });
    expect(result.status).toBe(200);
    expect(result.headers['cache-control']).toContain('no-store');
    expect(result.headers.vary).toContain('Cookie');
    expect(result.headers['x-robots-tag']).toBe('noindex, follow');
    const doc = new JSDOM(result.body).window.document;
    expect(doc.querySelector('link[rel=canonical]')).toBeNull();
    expect(doc.querySelector('.nav-create').hidden).toBeFalse();
    expect(doc.querySelectorAll('.room-picker__shortcuts a').length).toBe(1);
    const shortcut = doc.querySelector('.room-picker__shortcuts a');
    expect(shortcut.textContent).toBe('Física');
    expect(shortcut.getAttribute('href')).toBe('/es/rooms/physics/blocks/new');
    expect(doc.querySelector('.room-picker summary').textContent).toContain('Ciencia');
    expect(doc.querySelector('.room-picker__choice small').textContent).toBe('Materia y energía');
    expect(result.body).not.toContain('gone');
    const choice = doc.querySelector('.room-picker__choice');
    expect(choice.dataset.aliases).toContain('Física antigua');
    expect(JSON.parse(choice.dataset.suggestions)).toEqual([{ name: 'Gravedad', english: 'Gravity' }]);
    expect(choice.querySelector('svg[aria-hidden=true] use').getAttribute('href')).toContain('#physics');

    User.findById.and.resolveTo(User.hydrate({ ...member, _id: 'abcdef1234567890abcdef12', username: 'sam', starredRooms: [] }));
    const second = await inject(app, '/es/create', { headers });
    expect(new JSDOM(second.body).window.document.querySelector('.room-picker__stars')).toBeNull();
    expect(lean).toHaveBeenCalledTimes(2);
  });

  it('rejects an archived selection for members and guests even from a stale picker', async () => {
    spyOn(Room, 'findOne').and.resolveTo(Room.hydrate({ ...rooms[0], archived: true }));
    for (const options of [{}, { headers }]) {
      const response = await inject(app, '/es/rooms/physics/blocks/new', options);
      expect(response.status).toBe(404);
      expect(response.body).not.toContain('id="block-form"');
    }
  });

  it('refuses new stars on unavailable rooms and lets members remove an old star', async () => {
    const api = express();
    api.use(cookieParser());
    api.use((req, res, next) => {
      req.body = { action: req.query.action, roomId: 'gone' };
      next();
    });
    useUserAPI(api);
    spyOn(Room, 'exists').and.resolveTo(null);
    spyOn(User.prototype, 'save').and.resolveTo();
    const patch = action => inject(api, `/api/v1/users/${member._id}/starredRooms?action=${action}`,
      { method: 'PATCH', headers });
    expect((await patch('star')).status).toBe(404);
    expect(User.prototype.save).not.toHaveBeenCalled();
    const result = await patch('unstar');
    expect(result.status).toBe(200);
    expect(JSON.parse(result.body).starredRooms).not.toContain('gone');
    expect(Room.exists).toHaveBeenCalledOnceWith({ _id: 'gone', archived: { $ne: true } });
  });

  it('keeps the editor and peer session open when starting another post', async () => {
    const block = Block.hydrate({
      _id: '0123456789abcdef01234567', title: 'Writing', content: 'Unfinished',
      creator: member.username, userId: member._id, roomId: 'physics', lang: 'en'
    });
    spyOn(Block, 'findById').and.resolveTo(block);
    spyOn(Room, 'findOne').and.resolveTo(Room.hydrate(rooms[0]));
    spyOn(Session, 'findOne').and.resolveTo(null);
    spyOn(QuestSubmission, 'find').and.resolveTo([]);
    const response = await inject(app, `/rooms/physics/blocks/${block._id}/edit`, { headers });
    expect(response.status).toBe(200);
    const doc = new JSDOM(response.body).window.document;
    expect(doc.querySelector('#editor-content').textContent).toBe(block.content);
    expect(doc.querySelector('.navbar-right .nav-create').target).toBe('_blank');
    expect(doc.querySelector('.main-menu .nav-create').getAttribute('href')).toBe('/es/create');
  });

  it('loads the current room on selection, keeps guest creation and handles removal', async () => {
    spyOn(Room, 'findOne').and.resolveTo(Room.hydrate(rooms[0]));
    const url = '/es/rooms/physics/blocks/new';
    for (const signedIn of [true, false]) {
      const response = await inject(app, url, signedIn ? { headers } : {});
      expect(response.status).toBe(200);
      const doc = new JSDOM(response.body).window.document;
      expect(doc.querySelector('#block-form').getAttribute('action')).toBe('/api/v1/rooms/physics/blocks');
      expect(Boolean(doc.querySelector('.change-room'))).toBe(signedIn);
      expect(Boolean(doc.querySelector('[name=requiresAuth]'))).toBe(signedIn);
      expect(doc.querySelector('#unlisted-option').disabled).toBe(!signedIn);
    }
    Room.findOne.and.resolveTo(null);
    const missing = await inject(app, url, { headers });
    expect(missing.status).toBe(404);
    expect(new JSDOM(missing.body).window.document.querySelector('main a').getAttribute('href')).toBe('/es/create');
  });
});

describe('reusable room picker', () => {
  const script = fs.readFileSync('public/js/room-picker.js', 'utf8');
  const render = pug.compileFile('views/rooms/choose-room.pug');
  const groups = [
    { topic: 'Ciencia', rooms: [{ ...rooms[0], displayName: 'Física', searchAliases: ['Física antigua'],
      suggestions: [{ name: 'Gravedad', english: 'Gravity' }] }, { _id: 'space', name: '宇宙' }] },
    { topic: 'Naturaleza', rooms: [{ ...rooms[1], displayName: 'Jardín' }] }
  ];
  let t;
  beforeAll(async () => {
    t = await getTranslatorRuntime('es', ['roomPicker', 'roomsDirectory', 'nav', 'layout']);
  });

  function fixture(topics = groups) {
    const html = render({
      t, picker: prepareRoomPicker(topics, ['physics']), uiLang: 'es', unprefixedPath: '/create',
      uiPath: path => '/es' + path, uiPathFor: lang => '/' + lang + '/create'
    });
    return new JSDOM(html, { runScripts: 'outside-only' }).window;
  }

  it('provides direct native links without JavaScript and an honest empty state', () => {
    const doc = fixture().document;
    expect(doc.querySelector('[data-picker-search]').hidden).toBeTrue();
    expect(doc.querySelector('.room-picker details a').getAttribute('href')).toBe('/es/rooms/physics/blocks/new');
    expect(doc.querySelector('.create-page__directory').getAttribute('href')).toBe('/es/rooms');
    const empty = fixture([]).document;
    expect(empty.querySelector('main > p').textContent).toBe(t('roomsDirectory.empty'));
    expect(empty.querySelector('[data-room-picker]')).toBeNull();
  });

  it('filters in place across topics, aliases and scripts, announces matches and restores browsing', () => {
    const win = fixture();
    win.fetch = jasmine.createSpy('fetch');
    win.eval(script);
    const doc = win.document;
    const input = doc.querySelector('input[type=search]');
    const details = doc.querySelectorAll('.room-picker details');
    const stars = doc.querySelector('.room-picker__stars');
    details[1].open = true;
    function search(value) {
      input.value = value;
      input.dispatchEvent(new win.Event('input'));
      return Array.from(doc.querySelectorAll('details[open] a:not([hidden])'), a => a.dataset.roomId);
    }
    for (const query of [' fisica ', 'FÍSICA', 'physics']) expect(search(query)).toEqual(['physics']);
    expect(stars.hidden).toBeTrue();
    expect(search('fisica antigua')).toEqual(['physics']);
    for (const term of ['gravity', 'gravedad']) {
      expect(search(term)).toEqual(['physics']);
      expect(doc.querySelector('.room-picker__suggestion').textContent).toBe('Gravedad → Física');
    }
    expect(search('ciencia')).toEqual(['physics', 'space']);
    expect(doc.querySelector('.room-picker [role=status]').textContent).toContain('2');
    expect(search('宇')).toEqual(['space']);
    expect(search('missing')).toEqual([]);
    expect(doc.querySelector('.room-picker [role=status]').textContent).toBe(t('roomPicker.noMatches'));
    doc.querySelector('[data-picker-search] button').click();
    expect(doc.activeElement).toBe(input);
    expect(stars.hidden).toBeFalse();
    expect(details[0].open).toBeFalse();
    expect(details[1].open).toBeTrue();
    search('jardin');
    input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }));
    expect(input.value).toBe('');
    expect(win.fetch).not.toHaveBeenCalled();
    win.close();
  });

  it('provides all Create strings in every supported locale without relying on English fallback', () => {
    const keys = Object.keys(JSON.parse(fs.readFileSync('i18n/en/roomPicker.json', 'utf8')).roomPicker).sort();
    for (const lang of SUPPORTED_UI_LANGS) {
      const load = ns => JSON.parse(fs.readFileSync(`i18n/${lang}/${ns}.json`, 'utf8'))[ns];
      const picker = load('roomPicker');
      const nav = load('nav');
      const form = load('createBlock');
      expect(Object.keys(picker).sort()).withContext(lang).toEqual(keys);
      expect(picker.matches).toContain('{count}');
      for (const text of [...Object.values(picker), nav.create, nav.startPost, nav.newTab,
        form.changeRoom, form.messages.roomUnavailable, form.messages.sessionRequired,
        load('home').hero.prompt, load('roomsDirectory').browseByTopic, load('roomsDirectory').empty]) {
        expect(typeof text === 'string' && text.trim().length > 0).withContext(lang).toBeTrue();
      }
    }
  });
});

describe('Create entry points and handoff', () => {
  const user = { id: '1', username: 'river' };
  const room = { room_id: 'physics', roomMetadata: { _id: 'physics', name: 'Physics' } };
  let t;
  beforeAll(async () => {
    t = await getTranslatorRuntime('en', [
      'nav', 'layout', 'home', 'dashboard', 'createBlock', 'blockTags', 'notifications', 'quests'
    ]);
  });

  function page(view, locals) {
    return new JSDOM(pug.renderFile(`views/${view}.pug`, {
      user, t, uiLang: 'en', uiPath: path => '/en' + path, uiPathFor: lang => '/' + lang,
      ...locals
    }), { url: 'https://example.test/en/', runScripts: 'outside-only' }).window;
  }

  it('invites members from home and the dashboard and preserves the guest directory link', () => {
    const home = { globalStats: {}, topBlocks: [] };
    const guest = page('home', { ...home, user: null }).document;
    expect(guest.querySelector('.home-create')).toBeNull();
    expect(guest.querySelector('.join-room').pathname).toBe('/en/rooms');
    expect(page('home', home).document.querySelector('.home-create a').pathname).toBe('/en/create');
    const dashboard = page('dashboard', {
      questAchievements: [], recentActivity: [], userStats: {}, starredRooms: [], draftBlocks: []
    }).document;
    expect(dashboard.querySelector('.draft-actions a').pathname).toBe('/en/create');
  });

  it('keeps the selected destination fixed for a quest', () => {
    const doc = page('rooms/create-block', {
      ...room, questContribution: { quest: { _id: 'q1' }, item: { id: 'i1' } }
    }).document;
    expect(doc.querySelector('.change-room')).toBeNull();
    expect(doc.querySelector('[name=questId]').value).toBe('q1');
    expect(doc.querySelector('[name=questItemId]').value).toBe('i1');
  });

  for (const [code, key] of [['ROOM_UNAVAILABLE', 'roomUnavailable'], ['SESSION_REQUIRED', 'sessionRequired']]) {
    it(`protects entered text on navigation and a rejected submission (${code})`, async () => {
      const win = page('rooms/create-block', { ...room, preserveWriting: true });
      const doc = win.document;
      const ready = new Promise(resolve => doc.addEventListener('DOMContentLoaded', resolve, { once: true }));
      win.fetch = jasmine.createSpy('fetch').and.resolveTo({ ok: false, json: async () => ({ code }) });
      win.i18nT = t;
      win.eval(fs.readFileSync('public/js/create-block.js', 'utf8'));
      await ready;
      const links = [...doc.querySelectorAll('.nav-create, .change-room')];
      expect(links.length).toBe(3);
      expect(links.every(link => link.target === '_self')).toBeTrue();
      const input = doc.querySelector('#title');
      input.value = 'A note from the field';
      input.dispatchEvent(new win.Event('input', { bubbles: true }));
      for (const link of links) {
        expect(link.target).toBe('_blank');
        expect(link.rel).toBe('noopener');
        expect(link.getAttribute('aria-label')).toContain(t('nav.newTab'));
      }
      expect(win.fetch).not.toHaveBeenCalled();
      doc.querySelector('#block-form').requestSubmit();
      await new Promise(resolve => win.setTimeout(resolve, 0));
      expect(win.fetch).toHaveBeenCalledTimes(1);
      const [url, options] = win.fetch.calls.first().args;
      expect(url).toBe('https://example.test/api/v1/rooms/physics/blocks');
      expect(JSON.parse(options.body).requiresAuth).toBe('true');
      expect(doc.querySelector('#creation-error').hidden).toBeFalse();
      expect(doc.querySelector('#creation-error').textContent).toBe(t('createBlock.messages.' + key));
      expect(input.value).toBe('A note from the field');
      win.close();
    });
  }
});
