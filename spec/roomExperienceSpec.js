import { readFileSync } from 'node:fs';
import pug from 'pug';
import { JSDOM } from 'jsdom';
import { getTranslatorRuntime } from '../server/services/i18n.js';
import { SUPPORTED_UI_LANGS } from '../server/services/localeContext.js';
import { roomContext, roomDirectory } from '../server/services/roomPresentation.js';
import { toBlockPreviewDTO } from '../server/utils/block.js';
import { renderMarkdownContent } from '../server/utils/markdownHelper.js';
import { latestWrittenRoomDate } from '../server/db/pageService.js';
import Page from '../server/db/models/Page.js';
import { recentPublicRoomIds } from '../server/db/sessionService.js';
import Block from '../server/db/models/Block.js';
import Session from '../server/db/models/Session.js';
import { publiclyVisibleBlockMatch } from '../server/services/blockVisibility.js';

const read = path => readFileSync(path, 'utf8');
const run = (win, file) => win.eval(read('public/js/' + file + '.js'));
const catalog = JSON.parse(read('config/rooms/m1e/en.json'));
const manifest = JSON.parse(read('config/rooms/m1e/manifest.json')).rooms;
const topics = Object.entries(catalog.topics).map(([key, topic]) => ({
  topic,
  rooms: Object.entries(catalog.rooms)
    .filter(([id]) => manifest[id].topic === key)
    .map(([_id, room]) => ({ _id, ...room, topic, displayTopic: topic }))
}));
const byId = id => topics.flatMap(group => group.rooms).find(r => r._id === id);
const view = path => pug.compileFile('views/' + path + '.pug');
const directory = view('rooms');
const landing = view('rooms/blocks-dashboard');

describe('room discovery and reading', () => {
  let t;
  beforeAll(async () => {
    t = await getTranslatorRuntime('en', [
      'layout', 'nav', 'modals', 'notifications', 'roomPicker', 'roomsDirectory', 'roomDashboard', 'roomInvitations',
      'blockCommon', 'blockList', 'archive', 'translation', 'voteControls', 'reactions'
    ]);
  });

  function render(template, locals) {
    const html = template({
      t, uiLang: 'en', uiPath: path => '/en' + path, uiPathFor: lang => '/' + lang + '/rooms',
      unprefixedPath: '/rooms', blockAuthorDisplayName: block => block.creator, ...locals
    });
    return new JSDOM(html, { url: 'https://example.test/en/rooms', runScripts: 'outside-only' }).window;
  }

  function room(id, extra = {}) {
    const metadata = byId(id) || { _id: id, name: id, archived: true };
    return render(landing, {
      roomMetadata: metadata, room_id: id, createRoomId: metadata.archived ? null : id,
      ...roomContext(metadata, topics), ...extra
    });
  }

  it('localizes every surface and all room invitations independently of fallback', () => {
    for (const lang of SUPPORTED_UI_LANGS) {
      for (const ns of ['roomDashboard', 'roomsDirectory', 'roomInvitations']) {
        const bundle = code => JSON.parse(read('i18n/' + code + '/' + ns + '.json'))[ns];
        function compare(actual, reference) {
          if (typeof reference === 'string') {
            expect(actual?.trim()).withContext(lang + ' ' + ns).toBeTruthy();
            if (reference.includes('{roomName}')) expect(actual).toContain('{roomName}');
            return;
          }
          for (const key of Object.keys(reference)) compare(actual[key], reference[key]);
        }
        const messages = bundle(lang);
        compare(messages, bundle('en'));
        if (ns === 'roomInvitations') {
          const pairs = Object.values(messages);
          for (const part of ['question', 'support']) {
            expect(new Set(pairs.map(pair => pair[part])).size).withContext(lang + ' ' + part).toBe(pairs.length);
          }
        }
      }
    }
    for (const id of Object.keys(catalog.rooms)) {
      expect(roomContext(byId(id), topics).topicKey).toBe(manifest[id].topic);
      expect(t('roomDashboard.prompts.' + manifest[id].topic)).not.toContain('roomDashboard.');
    }
  });

  it('pairs the artwork and text by active room ID and keeps the catalog off the client', () => {
    const art = new JSDOM(read('public/assets/img/room-illustrations.svg'), { contentType: 'image/svg+xml' }).window.document;
    const bundle = JSON.parse(read('i18n/en/roomInvitations.json'));
    const ids = Object.keys(catalog.rooms);
    expect(Object.keys(bundle.roomInvitations).sort()).toEqual(ids.sort());
    for (const id of ids) {
      for (const layer of ['back', 'front']) expect(art.getElementById(id + '-' + layer)).not.toBeNull();
      expect(roomContext(byId(id), topics).illustrated).toBeTrue();
    }
    const doc = room('chemistry', { __i18n: { ...bundle, nav: { rooms: 'Rooms' } } }).document;
    expect(doc.querySelector('#i18n-nav')).not.toBeNull();
    expect(doc.querySelector('#i18n-roomInvitations, .room-idea')).toBeNull();
    expect(doc.querySelector('.room-empty p').textContent).toBe(bundle.roomInvitations.chemistry.support);
  });

  it('shows an illustration only once and uses the same invitation before and after publication', () => {
    const empty = room('letters-unsent', { earlierDate: '2025-03-16' }).document;
    const populated = room('letters-unsent', { hasKnownPosts: true }).document;
    for (const [doc, region] of [[empty, '.room-empty'], [populated, '.room-identity']]) {
      expect(doc.querySelectorAll('.room-illustration').length).toBe(1);
      const layers = doc.querySelectorAll(region + ' .room-illustration use');
      expect([...layers].map(layer => layer.getAttribute('href'))).toEqual([
        '/assets/img/room-illustrations.svg#letters-unsent-back',
        '/assets/img/room-icons.svg#letters-unsent',
        '/assets/img/room-illustrations.svg#letters-unsent-front'
      ]);
      expect(doc.querySelector('.room-write').getAttribute('href')).toBe('/en/rooms/letters-unsent/blocks/new');
    }
    for (const part of ['h2', 'p']) {
      expect(empty.querySelector('.room-empty ' + part).textContent)
        .toBe(populated.querySelector('.room-invitation ' + part).textContent);
    }
  });

  it('offers inspiration only on request when writing exists and preserves the blank editor URL', () => {
    const win = room('physics', { hasKnownPosts: true });
    const doc = win.document;
    const art = doc.querySelector('.room-identity .room-illustration');
    expect(art.querySelectorAll('use').length).toBe(3);
    expect(doc.querySelectorAll('.star-btn').length).toBe(1);
    run(win, 'room-reading');
    const toggle = doc.querySelector('.room-idea');
    const panel = doc.getElementById(toggle.getAttribute('aria-controls'));
    expect(toggle.hidden).toBeFalse();
    expect(panel.hidden).toBeTrue();
    toggle.focus();
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBeFalse();
    expect(panel.querySelector('h2').textContent).toBe(t('roomInvitations.physics.question'));
    expect(doc.querySelector('.room-write').pathname).toBe('/en/rooms/physics/blocks/new');
    toggle.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }));
    expect(panel.hidden).toBeTrue();
    expect(doc.activeElement).toBe(toggle);
    win.close();
  });

  it('keeps shortcuts request-scoped, active, unique and in preference order', () => {
    const before = JSON.stringify(topics);
    const ids = ['france', 'physics', 'physics', 'poetry', 'sports', 'astronomy', 'history', 'daily-page'];
    const model = roomDirectory(topics, ids, ids);
    expect(model.starred.map(r => r.id)).toEqual(['physics', 'poetry', 'sports']);
    expect(model.recent.map(r => r.id)).toEqual(['physics', 'poetry', 'sports', 'astronomy', 'history']);
    expect(roomDirectory(topics).starred).toEqual([]);
    expect(JSON.stringify(topics)).toBe(before);
    const { related } = roomContext(byId('physics'), topics);
    expect(related.length).toBe(3);
    expect(related.every(r => r._id !== 'physics' && r.topic === 'Science & Nature')).toBeTrue();
  });

  it('serves direct links before enhancement and reuses alias and retirement filtering', () => {
    const model = roomDirectory(topics, ['physics'], ['game-design']);
    const choices = model.groups.flatMap(g => g.rooms);
    choices.find(r => r.id === 'geography-and-travel').suggestions = [{ name: 'Francia', english: 'France' }];
    choices.find(r => r.id === 'tales-of-the-unexpected').aliases = 'Earlier name';
    const win = render(directory, { directory: model });
    const doc = win.document;
    expect(doc.querySelectorAll('.directory-rows a').length).toBe(51);
    expect(doc.querySelectorAll('.directory-groups details').length).toBe(0);
    expect(doc.querySelectorAll('[data-picker-group]').length).toBe(10);
    expect(doc.querySelector('.room-chip').pathname).toBe('/en/rooms/physics');
    expect(doc.querySelector('[data-picker-search]').hidden).toBeTrue();
    win.fetch = jasmine.createSpy('fetch');
    run(win, 'room-picker');
    const input = doc.querySelector('input[type=search]');
    const search = term => {
      input.value = term;
      input.dispatchEvent(new win.Event('input'));
      return [...doc.querySelectorAll('.directory-rows a:not([hidden])')].map(a => a.pathname);
    };
    expect(search('France')).toEqual(['/en/rooms/geography-and-travel']);
    expect(doc.querySelector('.room-picker__suggestion').textContent).toContain('Francia');
    expect(search('earlier name')).toEqual(['/en/rooms/tales-of-the-unexpected']);
    expect(search('science & nature').length).toBe(8);
    expect(search('nothing-matches')).toEqual([]);
    expect(doc.querySelector('.room-picker__status').textContent).toBe(t('roomPicker.noMatches'));
    input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }));
    expect(doc.activeElement).toBe(input);
    expect(win.history.state.roomQuery).toBe('');
    expect(doc.querySelector('.directory-topics').hidden).toBeFalse();
    expect(win.fetch).not.toHaveBeenCalled();
    win.close();
  });

  it('limits recent evidence to visible updates without considering editor sessions', async () => {
    spyOn(Session, 'find');
    spyOn(Block, 'aggregate').and.resolveTo([{ _id: 'game-design' }]);
    expect(await recentPublicRoomIds()).toEqual(['game-design']);
    const [pipeline] = Block.aggregate.calls.first().args;
    expect(pipeline[0].$match).toEqual(publiclyVisibleBlockMatch({ updatedAt: { $gte: jasmine.any(Date) } }));
    expect(Session.find).not.toHaveBeenCalled();
  });

  it('queries just the latest written date per room and caches it without creating a page', async () => {
    const lean = jasmine.createSpy('lean').and.resolveTo({ date: '2025-03-16' });
    const sort = jasmine.createSpy('sort').and.returnValue({ lean });
    spyOn(Page, 'findOne').and.returnValue({ sort });
    spyOn(Page, 'updateOne');
    for (let i = 0; i < 2; i++) expect(await latestWrittenRoomDate('letters-unsent')).toBe('2025-03-16');
    expect(Page.findOne).toHaveBeenCalledTimes(1);
    const [filter, projection] = Page.findOne.calls.first().args;
    expect(filter.room).toBe('letters-unsent');
    expect(projection).toEqual({ date: 1, _id: 0 });
    expect(filter.content.test(' \u200b\n')).toBeFalse();
    expect(filter.content.test(' ˚')).toBeTrue();
    expect(sort).toHaveBeenCalledWith({ date: -1 });
    expect(Page.updateOne).not.toHaveBeenCalled();
  });

  it('reuses the header symbol and offers the correct guest form or earlier writing', () => {
    const film = room('film-and-theatre').document;
    const icons = Array.from(film.querySelectorAll('.room-identity use, .room-empty use[href*="room-icons.svg"]'), el => el.getAttribute('href'));
    expect(icons).toEqual(Array(2).fill('/assets/img/room-icons.svg#film-and-theatre'));
    expect(film.querySelector('.room-empty h2').textContent).toBe(t('roomInvitations.film-and-theatre.question'));
    expect(film.querySelector('.room-empty a').pathname).toBe('/en/rooms/film-and-theatre/blocks/new');
    expect(film.querySelector('.room-date')).toBeNull();
    const letters = room('letters-unsent', { earlierDate: '2025-03-16' }).document;
    expect(letters.querySelector('.room-history').pathname).toBe('/rooms/letters-unsent/2025-03-16');
    expect(letters.querySelector('.room-empty a').textContent).not.toContain(t('roomDashboard.first'));
    expect(room('physics', { hasKnownPosts: true }).document.querySelector('.room-empty')).toBeNull();
  });

  it('keeps both reading sections reachable, shows work alone and escapes compact excerpts', () => {
    const block = { _id: 'b', title: 'Title', creator: 'River', roomId: 'physics', lang: 'en',
      content: '&lt;script&gt;' + 'line '.repeat(500), createdAt: new Date(), status: 'locked' };
    const post = toBlockPreviewDTO(block, { plainText: true, previewChars: 220 });
    expect(post.excerptParts.map(part => part.text).join(' ').length).toBeLessThanOrEqual(221);
    expect(post.truncated).toBeTrue();
    const working = { inProgressBlocks: [{ ...post, status: 'in-progress' }], inProgressPeriod: 1 };
    const only = room('physics', working).document;
    expect(only.querySelector('.room-empty')).toBeNull();
    expect(only.querySelector('.badge-draft')).not.toBeNull();
    const win = room('physics', { ...working, lockedBlocks: [post], lockedPeriod: 'all' });
    const doc = win.document;
    expect(doc.querySelectorAll('.room-list:not([hidden])').length).toBe(2);
    expect(doc.querySelector('.room-excerpt script')).toBeNull();
    expect(doc.querySelector('.room-post h3 a').pathname).toBe('/rooms/physics/blocks/b');
    run(win, 'room-reading');
    expect(doc.getElementById('inprogress-tab').hidden).toBeTrue();
    doc.querySelector('[href="#inprogress-tab"]').click();
    expect(doc.getElementById('locked-tab').hidden).toBeTrue();
    expect(doc.querySelector('[aria-current=location]').hash).toBe('#inprogress-tab');
    win.close();
  });

  it('keeps the guide heading separate and all entry points in reading order', () => {
    const guides = ['Light cones', 'Spacetime', 'Orbits', 'Energy'].map((label, i) => ({
      label, entryPoint: { id: String(i), roomId: 'physics', role: i ? 'companion' : 'pillar',
        lang: 'es', title: i ? label : 'What can affect what in spacetime?' }
    }));
    for (const count of [1, 2, 3, 4]) {
      const win = room('physics', { roomEditorialClusters: guides.slice(0, count) });
      const panel = win.document.querySelector('.room-guides');
      expect(panel.querySelector('h2').textContent).toBe(t('roomDashboard.editorial.heading'));
      const links = [...panel.querySelectorAll('ul > li > a')];
      expect(links.length).toBe(count);
      links.forEach((link, i) => {
        expect(link.pathname).toBe('/rooms/physics/blocks/' + i);
        expect(link.querySelector('.room-guide-title').lang).toBe('es');
        expect(link.querySelector('small').textContent).toBe(i
          ? t('roomDashboard.editorial.roleNames.companion')
          : 'Light cones · ' + t('roomDashboard.editorial.roleNames.pillar'));
      });
      win.close();
    }
  });

  function excerptDoc(content, previewChars = 220) {
    const post = toBlockPreviewDTO({ _id: 'p', roomId: 'physics', title: 'Gravity', content },
      { plainText: true, previewChars });
    const win = room('physics', { lockedBlocks: [post], lockedPeriod: 'all' });
    const paragraph = win.document.querySelector('.room-excerpt');
    win.close();
    return paragraph;
  }

  it('passes complete MathJax tokens across the cutoff with TeX escapes intact', () => {
    const force = '\\[\\vec F_{ij} \\;=\\; -\\,G\\,\\frac{m_i m_j}{r_{ij}^3}\\,\\vec r_{ij}\\]';
    const doc = excerptDoc('Before '.repeat(30) + force + ' after');
    expect(doc.querySelector('.room-math').textContent).toBe(force);
    expect(doc.textContent.endsWith(force)).toBeTrue();
    const mixed = excerptDoc('Here **is** \\(x_1\\), $y$ and $$z^2$$ with \\\\[a+b\\\\].');
    expect([...mixed.querySelectorAll('.room-math')].map(el => el.textContent))
      .toEqual(['\\(x_1\\)', '$y$', '$$z^2$$', '\\[a+b\\]']);
    expect(mixed.textContent).toContain('Here is \\(x_1\\), $y$');
  });

  it('matches article spacing for Markdown-escaped TeX without changing the source', () => {
    const description = String.raw`\\[ \vec F_{ij} \\;=\\; -\\,G\\,\frac{m_i m_j}{r_{ij}^3}\\,\vec r_{ij} \\]`;
    const expected = String.raw`\[ \vec F_{ij} \;=\; -\,G\,\frac{m_i m_j}{r_{ij}^3}\,\vec r_{ij} \]`;
    const block = Object.freeze({ roomId: 'physics', description, content: 'Full post' });
    const preview = toBlockPreviewDTO(block, { plainText: true, previewChars: 30 });
    expect(preview.excerptParts).toEqual([{ math: true, text: expected }]);
    expect(JSDOM.fragment(renderMarkdownContent(description)).textContent.trim()).toBe(expected);
    expect(excerptDoc(expected).textContent).toBe(expected);
    expect(excerptDoc(String.raw`$a\\!b\\:c$ and $$d\\,e\\;f$$`).textContent)
      .toBe(String.raw`$a\!b\:c$ and $$d\,e\;f$$`);
  });

  it('preserves TeX row breaks, longer slash runs and literal spacing commands in code', () => {
    const matrix = String.raw`\[\begin{matrix}1&2\\3&4\\[2pt]5&6\end{matrix}\]`;
    const aligned = String.raw`$$\begin{aligned}x&=1\\y&=2\\\,z&=3\end{aligned}$$`;
    expect(excerptDoc(matrix).textContent).toBe(matrix);
    expect(excerptDoc(aligned).textContent).toBe(aligned);
    const literal = String.raw`\\; and \\,`;
    expect(excerptDoc('`' + literal + '`').textContent).toBe(literal);
  });

  it('stops before incomplete or oversized equations and escapes the contents', () => {
    for (const formula of ['\\[unfinished', '$$unfinished', '$x' + 'a'.repeat(4500), '\\(' + 'b'.repeat(500) + '\\)']) {
      expect(excerptDoc('Before ' + formula).textContent).toBe('Before…');
    }
    const doc = excerptDoc('Tickets cost $5 or $10. ' + '\x60$x$\x60 and \\(a < b\\) or $<img src=x>$.');
    expect(doc.querySelectorAll('.room-math').length).toBe(2);
    expect(doc.querySelector('.mathjax_ignore').textContent).toContain('$5 or $10. $x$');
    expect(doc.querySelector('img')).toBeNull();
  });

  it('keeps translated writing readable when the byline or banner is unavailable', async () => {
    const block = toBlockPreviewDTO({
      _id: 'translation', groupId: 'family', title: 'A translated post', status: 'locked',
      lang: 'es', roomId: 'physics', originalAuthor: 'River', originalBlock: 'original',
      bannerImage: { kind: 'image', url: '/missing.jpg' },
      content: '| A | B |\n|---|---|\n| $x$ | $y$ |\n' + 'more '.repeat(5000)
    }, { plainText: true, previewChars: 220 });
    const win = room('physics', { lockedBlocks: [block], lockedPeriod: 'all' });
    const doc = win.document;
    expect(doc.querySelector('.room-byline').textContent).toBe(t('layout.anonymousAuthor'));
    expect(doc.querySelector('.translation-attribution a:last-child').pathname).toBe('/rooms/physics/blocks/original');
    expect(doc.querySelector('.room-excerpt').textContent.length).toBeLessThanOrEqual(221);
    run(win, 'banner-images');
    await new Promise(resolve => doc.addEventListener('DOMContentLoaded', resolve, { once: true }));
    doc.querySelector('.room-post img').dispatchEvent(new win.Event('error'));
    expect(doc.querySelector('.room-post figure').hidden).toBeTrue();
    win.close();
  });

  it('bounds long index navigation and preserves the selected sort', () => {
    const html = view('archive/index')({
      t, uiLang: 'en', uiPath: path => '/en' + path, uiPathFor: () => '/en/rooms/physics/index',
      roomId: 'physics', roomName: 'Physics', sortKey: 'title', dir: 'asc',
      currentPage: 501, totalPages: 1001, blocks: []
    });
    const doc = new JSDOM(html).window.document;
    expect(doc.querySelector('.pagination [aria-current]').textContent).toBe('501');
    const links = [...doc.querySelectorAll('.pagination a')];
    expect(links.length).toBe(8);
    expect(links.every(a => a.href.includes('?sort=title&dir=asc&page='))).toBeTrue();
    expect(links.some(a => a.href.endsWith('page=1001'))).toBeTrue();
  });

  it('keeps star state and focus on failed saves and does not submit guest actions', async () => {
    for (const user of [null, { id: '1', username: 'River' }]) {
      const win = room('physics', { user });
      const doc = win.document;
      win.fetch = jasmine.createSpy('fetch').and.resolveTo({ ok: false });
      win.showLoginModal = jasmine.createSpy('showLoginModal');
      run(win, 'star-room');
      await new Promise(resolve => doc.addEventListener('DOMContentLoaded', resolve, { once: true }));
      const button = doc.querySelector('.star-btn');
      button.focus();
      button.click();
      await new Promise(resolve => win.setTimeout(resolve, 0));
      expect(doc.activeElement).toBe(button);
      expect(button.getAttribute('aria-pressed')).toBe('false');
      expect(button.hasAttribute('aria-busy')).toBeFalse();
      if (user) {
        expect(win.fetch).toHaveBeenCalledTimes(1);
        expect(doc.querySelector('.room-star-status').textContent).toBe(t('modals.errors.starToggleFail'));
      } else {
        expect(win.fetch).not.toHaveBeenCalled();
        expect(win.showLoginModal).toHaveBeenCalledWith('actions.starRoom');
      }
      win.close();
    }
  });

  it('never invites an archived contribution and permits only removal of an existing star', async () => {
    const closed = room('france').document;
    expect(closed.querySelector('.room-empty, .room-write, .star-btn, .room-idea, .room-invitation, .room-illustration, [href*="france/blocks/new"]')).toBeNull();
    expect(closed.querySelector('.nav-create').pathname).toBe('/en/create');
    const win = room('france', {
      isStarred: true, user: { id: '1', username: 'River' },
      earlierDate: '2025-01-01', suggestedRoom: byId('geography-and-travel')
    });
    const doc = win.document;
    expect(doc.querySelector('.room-history').pathname).toBe('/rooms/france/2025-01-01');
    expect(doc.querySelector('.room-closed a').pathname).toBe('/en/rooms/geography-and-travel');
    win.i18nT = t;
    win.fetch = jasmine.createSpy('fetch').and.resolveTo({ ok: true, json: async () => ({ starredRooms: [] }) });
    run(win, 'star-room');
    await new Promise(resolve => doc.addEventListener('DOMContentLoaded', resolve, { once: true }));
    doc.querySelector('.star-btn').click();
    await new Promise(resolve => win.setTimeout(resolve, 0));
    expect(JSON.parse(win.fetch.calls.first().args[1].body)).toEqual({ roomId: 'france', action: 'unstar' });
    expect(doc.querySelector('.star-btn')).toBeNull();
    expect(doc.activeElement).toBe(doc.querySelector('main h1'));
    win.close();
  });
});
