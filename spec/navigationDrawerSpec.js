import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import pug from 'pug';
import { getTranslatorRuntime } from '../server/services/i18n.js';

const drawerScript = fs.readFileSync('public/js/navigation-drawer.js', 'utf8');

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

  const mediaListeners = [];
  dom.window.matchMedia = () => ({
    matches: true,
    addEventListener: (eventName, listener) => {
      if (eventName === 'change') mediaListeners.push(listener);
    }
  });
  dom.window.requestAnimationFrame = (callback) => {
    callback();
    return 1;
  };
  dom.window.eval(drawerScript);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));

  return { dom, mediaListeners };
};

describe('navigation drawer', () => {
  it('opens from the toolbar and closes on Escape while restoring focus', () => {
    const { dom } = setupDrawer();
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
    const { dom } = setupDrawer();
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

describe('Global Create in the shared header and drawer', () => {
  const authScript = fs.readFileSync('public/js/auth.js', 'utf8');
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
});
