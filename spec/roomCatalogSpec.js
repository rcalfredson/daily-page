import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { SUPPORTED_UI_LANGS } from '../server/services/localeContext.js';
import { fingerprint, parseCatalogFile, planRollback, planRooms, readCatalog, validateCatalog } from '../scripts/lib/roomCatalog.js';
import { writeChanges } from '../scripts/lib/roomInventory.js';
import { parseOptions } from '../scripts/rooms/manageRooms.js';

describe('M1E directory', () => {
  it('keeps 51 active IDs, ten topics, translations and distinct symbols in sync', async () => {
    const { manifest, locales } = await readCatalog('config/rooms/m1e');
    expect(manifest.completeInventory).toBeTrue();
    const rules = Object.values(manifest.rooms);
    expect(rules.filter(r => r.action === 'add').length).toBe(16);
    expect(rules.filter(r => r.action === 'update').length).toBe(35);
    expect(rules.filter(r => r.action === 'archive').length).toBe(31);
    expect(rules.filter(r => r.expected).length).toBe(66);
    expect(Object.keys(locales).length).toBe(25);
    expect(Object.keys(locales.en.topics).length).toBe(10);
    expect(locales.en.rooms['food-stories'].name).toBe('Food & Cooking');
    expect(locales.en.rooms['tales-of-the-unexpected'].name).toBe('Fiction');
    for (const lang of SUPPORTED_UI_LANGS) {
      const messages = JSON.parse(readFileSync(`i18n/${lang}/roomDashboard.json`, 'utf8'));
      expect(messages.roomDashboard.archived).toBeTruthy();
    }
    const svg = new JSDOM(readFileSync('public/assets/img/room-icons.svg', 'utf8'), { contentType: 'image/svg+xml' });
    const symbols = [...svg.window.document.querySelectorAll('symbol')];
    expect(symbols.map(s => s.id).sort()).toEqual(Object.keys(locales.en.rooms).sort());
    expect(new Set(symbols.map(s => s.querySelector('path').getAttribute('d'))).size).toBe(51);
    svg.window.close();
  });
});

describe('room plans', () => {
  let catalog, state;
  const apply = changes => ({ ...state, rooms: changes.map(change => ({ ...change.after })) });

  beforeEach(() => {
    const old = { _id: 'stories', name: 'Old title', name_i18n: { es: 'Antes' }, extra: { keep: true } };
    state = {
      rooms: [old, { _id: 'old', name: 'Archive', topic: 'Original' }],
      dependencies: { old: { pages: 3 } }
    };
    catalog = {
      manifest: { version: 1, completeInventory: true, rooms: {
        stories: { action: 'update', topic: 'arts', expected: fingerprint([old.name, old.description, old.topic]),
          baseline: { blocks: 0, stars: 0, pages: 0, writing: 0, quests: 0 } },
        art: { action: 'add', topic: 'arts' },
        old: { action: 'archive', suggest: 'art' }
      } },
      locales: Object.fromEntries(SUPPORTED_UI_LANGS.map(lang => [lang, {
        topics: { arts: 'Arts' },
        rooms: {
          stories: { name: 'Fiction', description: 'Short stories.' },
          art: { name: 'Painting', description: 'Portraits.' }
        }
      }]))
    };
    validateCatalog(catalog.manifest, catalog.locales);
  });

  it('preserves history, aliases and unknown fields and supports repeat apply, rollback and reactivation', () => {
    const batch = planRooms(catalog, state);
    const live = apply(batch);
    expect(live.rooms[0].aliases_i18n).toEqual({ en: ['Old title'], es: ['Antes'] });
    expect(live.rooms[0].extra).toEqual({ keep: true });
    expect(live.rooms[2]).toEqual({ ...state.rooms[1], archived: true, suggestedRoomId: 'art' });
    expect(planRooms(catalog, live)).toEqual([]);
    const restored = apply(planRollback(batch, live));
    expect(restored.rooms).toEqual([state.rooms[0], { ...live.rooms[1], archived: true }, state.rooms[1]]);
    expect(planRollback(batch, restored)).toEqual([]);
    expect(apply(planRooms(catalog, restored))).toEqual(live);
  });

  it('rejects duplicate keys without misreading quoted text', () => {
    const json = JSON.stringify({ name: 'A "subject": two meanings.' });
    expect(parseCatalogFile(json, 'en')).toEqual(JSON.parse(json));
    expect(() => parseCatalogFile('{"a":1,"a":2}', 'manifest')).toThrowError(/Duplicate key/);
  });

  it('refuses incomplete translations, normalized duplicates and archived destinations', () => {
    const validate = () => validateCatalog(catalog.manifest, catalog.locales);
    catalog.locales.es.rooms.art.name = 'ＦＩＣＴＩＯＮ';
    expect(validate).toThrowError(/Duplicate room/);
    delete catalog.locales.es.rooms.art;
    expect(validate).toThrowError(/es rooms/);
    catalog.manifest.rooms.old.suggest = 'old';
    expect(validate).toThrowError(/destination/);
  });

  it('distinguishes blank pages from writing and rejects dependencies even after preview', () => {
    const batch = planRooms(catalog, state);
    for (const key of ['blocks', 'stars', 'quests', 'writing', 'sessions', 'links']) {
      state.dependencies.old = { [key]: 1 };
      expect(() => planRooms(catalog, state)).toThrowError(/dependencies/);
      state.dependencies.art = { [key]: 1 };
      expect(() => planRollback(batch, apply(batch))).toThrowError(/dependencies/);
      delete state.dependencies.art;
    }
  });

  it('stops on ID collisions, changed inventory, source edits and rollback conflicts', () => {
    const batch = planRooms(catalog, state);
    const live = apply(batch);
    live.rooms[0].name = 'Later edit';
    expect(() => planRollback(batch, live)).toThrowError(/Rollback conflict/);
    state.rooms.push({ _id: 'unknown' });
    expect(() => planRooms(catalog, state)).toThrowError(/Unexpected room/);
    state.rooms[2]._id = 'art';
    expect(() => planRooms(catalog, state)).toThrowError(/ID collision/);
    state.dependencies.stories = { stars: 1 };
    expect(() => planRooms(catalog, state)).toThrowError(/Inventory drift/);
    delete state.dependencies.stories;
    state.rooms[0].name = 'Changed';
    expect(() => planRooms(catalog, state)).toThrowError(/Source metadata/);
  });

  it('patches lifecycle fields alone on retirement', async () => {
    const updateOne = jasmine.createSpy().and.resolveTo({ matchedCount: 1 });
    const session = {};
    await writeChanges({ collection: () => ({ updateOne }) }, session, [planRooms(catalog, state)[2]]);
    expect(updateOne).toHaveBeenCalledOnceWith({ _id: 'old' },
      { $set: { archived: true, suggestedRoomId: 'art' } }, { session });
  });

  it('previews by default and separates read, write and rollback authority', () => {
    const args = ['--catalog', 'example'];
    expect(parseOptions(args).apply).toBeFalsy();
    expect(parseOptions(['--rollback', 'backup']).apply).toBeFalsy();
    expect(() => parseOptions([...args, '--rollback', 'backup'])).toThrow();
    expect(() => parseOptions([...args, '--prod'])).toThrowError(/production-read/);
    expect(() => parseOptions([...args, '--prod', '--authorized-production-read', '--apply'])).toThrowError(/production-write/);
    expect(() => parseOptions([...args, '--apply'])).toThrowError(/writers-drained/);
    expect(() => parseOptions([...args, '--authorized-production-write'])).toThrowError(/--prod/);
  });
});
