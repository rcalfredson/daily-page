import express from 'express';
import { JSDOM } from 'jsdom';
import pug from 'pug';
import sharp from 'sharp';
import { getTranslatorRuntime } from '../server/services/i18n.js';
import { inject } from './support/inject.js';

describe('Daily Page identity', () => {
  let t;
  beforeAll(async () => {
    t = await getTranslatorRuntime('en', ['layout', 'nav', 'forestScene', 'forestWriting', 'auth', 'signup']);
  });

  function render(view, options = {}) {
    const html = pug.renderFile('views/' + view + '.pug', {
      t, uiLang: 'en', uiPath: path => '/en' + path, uiPathFor: lang => '/' + lang,
      ...options
    });
    return new JSDOM(html).window.document;
  }

  it('keeps the home link named when only the mark fits', () => {
    for (const view of ['login', 'signup']) {
      const doc = render(view);
      for (const area of ['.navbar-header', '.main-menu']) {
        const link = doc.querySelector(area + ' a.brand');
        expect(link.getAttribute('aria-label')).toBe(t('layout.siteName'));
        expect(link.getAttribute('href')).toBe('/en/');
        const mark = link.querySelector('img.brand-mark');
        expect(mark.alt).toBe('');
        expect(mark.src).toBe('/assets/img/logo.svg?v=meridian');
        expect([mark.width, mark.height]).toEqual([30, 30]);
      }
    }
  });

  it('pairs Orchard with the existing Forest labels while retaining the global brand', () => {
    for (const view of ['index', 'writing', 'marked']) {
      const doc = render('forest/' + view, {
        user: { username: 'River' }, forestStatus: 'ready', bootstrap: {}, trees: [], markers: []
      });
      const label = doc.querySelector('main header .forest-brand');
      expect(label.textContent.trim()).toBe('Activity Forest');
      expect(label.querySelector('img[alt=""]').src).toBe('/assets/img/orchard.svg');
      expect(doc.querySelector('.main-menu a[href="/en/forest"] img[alt=""]').src)
        .toBe('/assets/img/orchard-16.svg');
      expect(doc.querySelector('.navbar-header .brand-mark').src).toContain('/assets/img/logo.svg');
    }
  });

  it('serves both layouts’ icons and the organization image with matching MIME types and sizes', async () => {
    const app = express();
    app.use(express.static('public'));
    for (const view of ['login', 'layoutMin']) {
      const doc = render(view);
      const { logo } = [...doc.querySelectorAll('script[type="application/ld+json"]')]
        .map(script => JSON.parse(script.textContent))
        .find(schema => schema['@type'] === 'Organization');
      expect(logo.url).toBe('https://dailypage.org/assets/img/logo-512.png?v=meridian');
      const social = await sharp('public' + new URL(logo.url).pathname).metadata();
      expect([social.width, social.height, social.format]).toEqual([logo.width, logo.height, 'png']);
      for (const [rel, size, type] of [
        ['icon', 16, 'image/svg+xml'], ['icon', 32, 'image/png'], ['apple-touch-icon', 180, 'image/png']
      ]) {
        const icon = doc.querySelector('link[rel="' + rel + '"][sizes="' + size + 'x' + size + '"]');
        const res = await inject(app, icon.href);
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toContain(type);
        const { width, height } = await sharp('public' + icon.href).metadata();
        expect([width, height]).toEqual([size, size]);
      }
    }
  });
});
