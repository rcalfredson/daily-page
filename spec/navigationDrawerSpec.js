import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import pug from 'pug';
import { SUPPORTED_UI_LANGS } from '../server/services/localeContext.js';
import { getTranslatorRuntime } from '../server/services/i18n.js';

const script = name => fs.readFileSync(`public/js/${name}.js`, 'utf8');
const drawerScript = script('navigation-drawer');

const setupDrawer = () => {
  const dom = new JSDOM(`<!doctype html>
    <html>
      <body>
        <a id="main-menu-toggle" href="#main-menu" aria-expanded="false">Menu</a>
        <nav id="main-menu" class="main-menu">
          <a id="main-menu-close" href="#main-menu-toggle">Close</a>
          <a href="/rooms">Rooms</a>
        </nav>
        <a class="backdrop" href="#main-menu-toggle" tabindex="-1"></a>
      </body>
    </html>`, {
    runScripts: 'outside-only',
    url: 'https://example.test/'
  });

  dom.window.requestAnimationFrame = (callback) => {
    callback();
    return 1;
  };
  dom.window.eval(drawerScript);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));

  return dom;
};

describe('navigation drawer', () => {
  it('opens from the toolbar and closes on Escape while restoring focus', () => {
    const dom = setupDrawer();
    const { document, KeyboardEvent, MouseEvent } = dom.window;
    const toggle = document.querySelector('#main-menu-toggle');
    const drawer = document.querySelector('#main-menu');

    toggle.focus();
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    expect(drawer.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.body.classList.contains('main-menu-open')).toBeTrue();
    expect(document.activeElement.id).toBe('main-menu-close');

    document.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      key: 'Escape'
    }));

    expect(drawer.getAttribute('aria-expanded')).toBe('false');
    expect(drawer.getAttribute('aria-hidden')).toBe('true');
    expect(document.body.classList.contains('main-menu-open')).toBeFalse();
    expect(document.activeElement).toBe(toggle);
  });

  it('closes when the backdrop is selected', () => {
    const dom = setupDrawer();
    const { document, MouseEvent } = dom.window;
    const toggle = document.querySelector('#main-menu-toggle');
    const drawer = document.querySelector('#main-menu');
    const backdrop = document.querySelector('.backdrop');

    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    expect(drawer.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('shared toolbar and drawer', () => {
  const authScript = script('auth');
  const viewer = { id: '1', username: 'River' };
  let render;
  beforeAll(async () => {
    const t = await getTranslatorRuntime('ar', ['layout', 'nav', 'notifications', 'roomsDirectory', 'roomDashboard']);
    render = (view, locals = {}) => new JSDOM(pug.renderFile(`views/${view}.pug`, {
      t, uiLang: 'ar', uiDir: 'rtl', uiPath: p => '/ar' + p, uiPathFor: lang => '/' + lang + '/rooms',
      unprefixedPath: '/rooms', topics: [], ...locals
    }), { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.test/ar/rooms' }).window;
  });

  for (const status of [200, 401, 503]) {
    it(`syncs both Create actions and mobile account links after /me returns ${status}`, async () => {
      const win = render('rooms');
      const doc = win.document;
      const links = [...doc.querySelectorAll('.nav-create')];
      expect(links.length).toBe(2);
      expect(links.every(link => link.hidden)).toBeTrue();
      win.fetch = jasmine.createSpy('fetch').and.resolveTo({ status, ok: status === 200, json: async () => viewer });
      spyOn(win.console, 'warn');
      const ready = new Promise(resolve => win.addEventListener('auth:state-changed', resolve, { once: true }));
      win.eval(authScript);
      await ready;
      expect(win.fetch).toHaveBeenCalledOnceWith('/api/v1/auth/me', { credentials: 'include' });
      for (const link of links) {
        expect(link.hidden).toBe(status !== 200);
        expect(link.pathname).toBe('/ar/create');
        expect(link.getAttribute('aria-label')).toBe('إنشاء');
      }
      const forests = [...doc.querySelectorAll('a[href="/ar/forest"]')];
      expect(forests.length).toBe(2);
      expect(forests.every(link => link.hidden === (status !== 200))).toBeTrue();
      expect(doc.querySelector('.nav-account').hidden).toBe(status !== 200);
      expect(doc.querySelector('[data-notifications-root]').hidden).toBe(status !== 200);
      expect(doc.querySelector('[data-nav-profile]').getAttribute('href'))
        .toBe(status === 200 ? '/ar/users/River' : null);
      expect(doc.querySelector('#login').hidden).toBe(status === 200);
      expect(doc.querySelector('#dashboard').hidden).toBe(status !== 200);
      expect(doc.querySelector('#logout').hidden).toBe(status !== 200);
      win.close();
    });
  }

  it('uses the localized room form on a dashboard and keeps the original guest shortcut', () => {
    for (const user of [viewer, null]) {
      const win = render('rooms/blocks-dashboard', {
        user, unprefixedPath: '/rooms/physics', room_id: 'physics', createRoomId: 'physics',
        roomMetadata: { name: 'Physics' }
      });
      const doc = win.document;
      for (const link of doc.querySelectorAll('.nav-create')) {
        expect(link.hidden).toBe(!user);
        expect(link.pathname).toBe('/ar/rooms/physics/blocks/new');
      }
      expect(doc.querySelector('.with-margins a.btn[href$="blocks/new"]').pathname).toBe('/ar/rooms/physics/blocks/new');
      win.close();
    }
  });

  it('leaves article context neutral and keeps the editor open in its own tab', () => {
    for (const preserveWriting of [true, false]) {
      const win = render('rooms', {
        user: viewer, room_id: 'physics', preserveWriting,
        unprefixedPath: '/rooms/physics/blocks/post' + (preserveWriting ? '/edit' : '')
      });
      for (const link of win.document.querySelectorAll('.nav-create')) {
        expect(link.hidden).toBeFalse();
        expect(link.pathname).toBe('/ar/create');
        expect(link.target).toBe(preserveWriting ? '_blank' : '');
        if (preserveWriting) expect(link.rel).toBe('noopener');
      }
      win.close();
    }
  });

  it('keeps public discovery, projects and login reachable without member controls', () => {
    const win = render('rooms');
    const doc = win.document;
    const visiblePaths = selector => [...doc.querySelectorAll(selector + ' a[href]')]
      .filter(link => !link.hash && !link.closest('[hidden]')).map(link => link.pathname);
    const publicPaths = ['rooms', 'quests', 'trails', 'tags', 'archive', 'archive/best-of',
      'discover/surprise', 'about', 'support', 'random'].map(p => '/ar/' + p);
    expect(visiblePaths('.nav-primary')).toEqual(publicPaths);
    expect(visiblePaths('.main-menu')).toEqual(['/ar/', '/ar/login', ...publicPaths]);
    expect(doc.querySelector('#nav-login').pathname).toBe('/ar/login');
    expect(doc.querySelector('.search-quick').pathname).toBe('/ar/search');
    win.close();
  });

  it('marks only the matching nested section, distinguishing Best Of from Archive', () => {
    for (const [path, current] of [
      ['/archive/2025/12', '/archive'], ['/archive/best-of', '/archive/best-of'],
      ['/trails/space', '/trails'], ['/forest/writing', '/forest'], ['/rooms/science', '/rooms']
    ]) {
      const win = render('rooms', { user: viewer, unprefixedPath: path });
      for (const root of ['.nav-primary', '.main-menu']) {
        const active = win.document.querySelectorAll(root + ' [aria-current="page"]');
        expect([...active].map(el => el.pathname)).withContext(path).toEqual(['/ar' + current]);
      }
      win.close();
    }
  });

  it('uses the server member directly and keeps account links separate from the viewed profile', async () => {
    const win = render('rooms', {
      user: { ...viewer, username: 'River & نور', profilePic: '/assets/img/default-pic.png' },
      profileUser: { username: 'SomeoneElse' }
    });
    win.fetch = jasmine.createSpy('fetch');
    const ready = new Promise(resolve => win.addEventListener('auth:state-changed', resolve, { once: true }));
    win.eval(authScript);
    await ready;
    expect(win.fetch).not.toHaveBeenCalled();
    const doc = win.document;
    expect(doc.querySelectorAll('[data-nav-profile]').length).toBe(2);
    for (const link of doc.querySelectorAll('[data-nav-profile]')) {
      expect(link.pathname).toBe('/ar/users/' + encodeURIComponent('River & نور'));
    }
    expect(doc.querySelectorAll('.nav-avatar img').length).toBe(0);
    expect(doc.querySelector('[data-nav-initial]').textContent).toBe('R');
    expect(doc.querySelectorAll('button[data-nav-logout]').length).toBe(2);
    win.close();
  });

  it('uses a delayed photo, falls back on image failure and updates after a dashboard upload', async () => {
    const win = render('rooms');
    win.fetch = async () => ({ ok: true, json: async () => ({ ...viewer, profilePic: '/river.png' }) });
    const ready = new Promise(resolve => win.addEventListener('auth:state-changed', resolve, { once: true }));
    win.eval(authScript);
    await ready;
    const avatars = [...win.document.querySelectorAll('.nav-avatar')];
    expect(avatars.length).toBe(3);
    for (const avatar of avatars) {
      const photo = avatar.querySelector('img');
      expect(photo.getAttribute('src')).toBe('/river.png');
      photo.dispatchEvent(new win.Event('error'));
      expect(avatar.querySelector('img')).toBeNull();
      expect(avatar.textContent).toBe('R');
    }
    win.dispatchEvent(new win.CustomEvent('profile:photo-changed', { detail: { imageUrl: '/new.png' } }));
    expect(avatars.every(a => a.querySelector('img').getAttribute('src') === '/new.png')).toBeTrue();
    win.close();
  });

  it('coordinates disclosures, returns focus on Escape and leaves unrelated details alone', () => {
    const win = render('rooms', { user: viewer });
    win.eval(script('details-autoclose'));
    const doc = win.document;
    const discover = doc.querySelector('.nav-discover');
    const account = doc.querySelector('.nav-account');
    const other = doc.createElement('details');
    doc.body.append(other);
    other.open = true;
    discover.open = true;
    discover.querySelector('a').focus();
    account.querySelector('summary').focus();
    expect(discover.open).toBeFalse();
    account.open = true;
    account.querySelector('a').focus();
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(account.open).toBeFalse();
    expect(doc.activeElement).toBe(account.querySelector('summary'));
    expect(other.open).toBeTrue();
    const language = doc.querySelector('.ui-lang-switcher');
    language.open = true;
    doc.body.dispatchEvent(new win.Event('pointerdown', { bubbles: true }));
    expect(language.open).toBeFalse();
    win.close();
  });

  it('uses the same layout decision for a long translation, focus containment and resize', async () => {
    const win = render('rooms', { user: viewer });
    const doc = win.document;
    const row = doc.querySelector('.navbar-header');
    const tools = doc.querySelector('.navbar-right');
    const trigger = doc.querySelector('#main-menu-toggle');
    const drawer = doc.querySelector('#main-menu');
    win.innerWidth = 1024;
    row.style.direction = 'rtl';
    row.style.paddingInlineEnd = '16px';
    row.getBoundingClientRect = () => ({ left: 0, right: 1024 });
    tools.getBoundingClientRect = () => ({ left: -30 });
    win.requestAnimationFrame = callback => callback();
    win.eval(drawerScript);
    await new Promise(resolve => win.addEventListener('DOMContentLoaded', resolve, { once: true }));
    trigger.click();
    expect(doc.activeElement.id).toBe('main-menu-close');
    expect(row.hasAttribute('inert')).toBeTrue();
    drawer.querySelector('.brand').focus();
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true }));
    expect(doc.activeElement.id).toBe('nav-logout-menu');
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Tab', cancelable: true }));
    expect(doc.activeElement).toBe(drawer.querySelector('.brand'));

    tools.getBoundingClientRect = () => ({ left: 16 });
    win.dispatchEvent(new win.Event('resize'));
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(row.hasAttribute('inert')).toBeFalse();
    expect(doc.activeElement).toBe(row.querySelector('.nav-primary a'));
    expect(row.closest('.site-header--nav-inline')).not.toBeNull();
    win.close();
  });

  it('preserves the article path and query and changes only the UI language', () => {
    const win = render('rooms', {
      unprefixedPath: '/rooms/physics/blocks/post', query: { trail: 'space', lang: 'ar', ui: 'ar' }
    });
    const options = win.document.querySelectorAll('.ui-lang-option');
    expect(options.length).toBe(SUPPORTED_UI_LANGS.length - 1);
    expect(options[0].getAttribute('href')).toBe('/rooms/physics/blocks/post?trail=space&ui=en');
    expect(options[0].textContent).toBe('English');
    win.close();
  });

  it('keeps theme controls synchronized after changing theme inside the drawer', async () => {
    const win = render('rooms');
    win.matchMedia = () => ({ matches: false });
    win.eval(script('theme'));
    await new Promise(resolve => win.addEventListener('DOMContentLoaded', resolve, { once: true }));
    win.document.querySelector('.main-menu [data-theme-toggle]').click();
    expect(win.localStorage.getItem('daily-page-theme')).toBe('dark');
    expect(win.document.documentElement.dataset.theme).toBe('dark');
    expect(win.document.querySelector('.navbar-right [data-theme-toggle]').getAttribute('aria-pressed')).toBe('true');
    win.close();
  });

  it('announces the full unread count while capping the visual badge and fetches it only once', async () => {
    const win = render('rooms', { user: viewer });
    win.fetch = jasmine.createSpy('fetch').and.resolveTo({ ok: true, json: async () => ({ unreadCount: 108 }) });
    win.eval(script('notifications'));
    win.eval(authScript);
    await new Promise(resolve => win.setTimeout(resolve, 0));
    expect(win.fetch).toHaveBeenCalledOnceWith('/ar/api/v1/notifications/unread-count', jasmine.any(Object));
    expect(win.document.querySelector('.notifications-badge').textContent).toBe('99+');
    const label = win.document.querySelector('.notifications-toggle').getAttribute('aria-label');
    expect(label).toContain((108).toLocaleString('ar'));
    win.close();
  });

  it('ships shared navigation labels and an unread count in every UI language', () => {
    for (const lang of SUPPORTED_UI_LANGS) {
      const { nav } = JSON.parse(fs.readFileSync(`i18n/${lang}/nav.json`, 'utf8'));
      for (const key of ['main', 'account', 'publicProfile', 'forest', 'discover', 'surpriseMe']) {
        expect(nav[key]?.trim()).withContext(lang + '.' + key).toBeTruthy();
      }
      expect(nav.unread).withContext(lang).toContain('{count}');
    }
  });
});
