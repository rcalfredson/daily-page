import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { SUPPORTED_UI_LANGS as languages } from '../../server/services/localeContext.js';

const fields = ['name', 'description', 'topic'];
const validKey = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const normalized = (text, lang) => text.normalize('NFKC').toLocaleLowerCase(lang).replace(/\s+/gu, ' ');

function sorted(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(sorted);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])]));
}

export function fingerprint(value) {
  return createHash('sha256').update(JSON.stringify(sorted(value))).digest('hex');
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function keysMatch(obj, keys, label) {
  check(obj && fingerprint(Object.keys(obj).sort()) === fingerprint([...keys].sort()), 'Unexpected fields in ' + label);
}

function label(value, key) {
  check(typeof value === 'string' && value && value === value.trim() && !/[\r\n]/.test(value),
    'Missing or malformed translation: ' + key);
  return value;
}

// JSON.parse silently keeps the last occurrence of a repeated key. Count object
// members outside quoted strings and compare with the parsed tree before planning.
export function parseCatalogFile(text, file) {
  let members = 0;
  const parsed = JSON.parse(text, (_, value) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) members += Object.keys(value).length;
    return value;
  });
  const separators = text.replace(/"(?:[^"\\]|\\.)*"/gu, '').split(':').length - 1;
  check(members === separators, 'Duplicate key in ' + file);
  return parsed;
}

export async function readCatalog(folder) {
  const read = async key => parseCatalogFile(await readFile(path.join(folder, key + '.json'), 'utf8'), key);
  const manifest = await read('manifest');
  const locales = {};
  for (const lang of languages) locales[lang] = await read(lang);
  validateCatalog(manifest, locales);
  return { manifest, locales };
}

export function validateCatalog(manifest, locales) {
  const { rooms, version } = manifest;
  keysMatch(manifest, ['rooms', 'version', ...(manifest.completeInventory === true ? ['completeInventory'] : [])], 'manifest');
  check(version === 1 && rooms && Object.keys(rooms).length, 'Invalid manifest');
  const active = [];
  const topics = new Set();
  for (const [id, rule] of Object.entries(rooms)) {
    check(validKey.test(id) && !['overview', 'archive', 'index', 'constructor'].includes(id), 'Invalid room ID: ' + id);
    const retiring = rule.action === 'archive';
    keysMatch(rule, ['action', retiring ? 'suggest' : 'topic', ...(rule.expected ? ['expected', 'baseline'] : [])], id);
    if (rule.expected) {
      check(rule.action !== 'add' && /^[a-f0-9]{64}$/.test(rule.expected), 'Invalid source fingerprint: ' + id);
      keysMatch(rule.baseline, ['blocks', 'stars', 'pages', 'writing', 'quests'], id + ' baseline');
      check(Object.values(rule.baseline).every(n => Number.isSafeInteger(n) && n >= 0), 'Invalid baseline: ' + id);
    }
    if (retiring) {
      check(typeof rule.suggest === 'string' && ['add', 'update'].includes(rooms[rule.suggest]?.action), 'Invalid destination: ' + id);
    } else {
      check(['update', 'add'].includes(rule.action) && validKey.test(rule.topic) && typeof rule.topic === 'string',
        'Invalid action/topic: ' + id);
      active.push(id);
      topics.add(rule.topic);
    }
  }
  keysMatch(locales, languages, 'locales');
  for (const lang of languages) {
    const bundle = locales[lang];
    keysMatch(bundle, ['rooms', 'topics'], lang);
    keysMatch(bundle.topics, topics, lang + ' topics');
    keysMatch(bundle.rooms, active, lang + ' rooms');
    const names = new Set();
    const labels = new Set();
    for (const [key, text] of Object.entries(bundle.topics)) {
      labels.add(normalized(label(text, lang + '/' + key), lang));
    }
    check(labels.size === topics.size, 'Duplicate topic label: ' + lang);
    for (const id of active) {
      const entry = bundle.rooms[id];
      keysMatch(entry, ['name', 'description'], lang + '/' + id);
      label(entry.description, lang + '/' + id);
      names.add(normalized(label(entry.name, lang + '/' + id), lang));
    }
    check(names.size === active.length, 'Duplicate room name: ' + lang);
  }
}

// Only fields owned by this operation change. Preserve earlier search terms across revisions.
function activeDocument(id, old, topic, locales) {
  const room = { ...old, _id: id, archived: false };
  delete room.suggestedRoomId;
  const aliases = { ...old?.aliases_i18n };
  for (const field of fields) {
    const map = { ...old?.[field + '_i18n'] };
    for (const lang of languages) {
      const bundle = locales[lang];
      map[lang] = field === 'topic' ? bundle.topics[topic] : bundle.rooms[id][field];
      if (field === 'name') {
        const history = aliases[lang] ?? [];
        check(Array.isArray(history), 'Invalid aliases: ' + id + '/' + lang);
        const prior = [old?.name_i18n?.[lang], lang === 'en' && old?.name].filter(Boolean);
        const terms = new Set([...history, ...prior].map(term => label(term, id + '/' + lang)));
        terms.delete(map[lang]);
        if (terms.size) aliases[lang] = [...terms];
        else delete aliases[lang];
      }
    }
    room[field] = map.en;
    room[field + '_i18n'] = map;
  }
  if (Object.keys(aliases).length) room.aliases_i18n = aliases;
  else delete room.aliases_i18n;
  return room;
}

function assertAvailable(id, refs, adding) {
  const keys = ['blocks', 'stars', 'quests', 'writing', 'sessions', 'links', ...(adding ? ['pages'] : [])];
  const blockers = keys.filter(key => refs?.[key]);
  check(!blockers.length, id + ' has dependencies: ' + blockers.join(', '));
}

export function planRooms({ manifest, locales }, { rooms, dependencies }) {
  const current = new Map(rooms.map(room => [room._id, room]));
  const changes = [];
  if (manifest.completeInventory) {
    for (const id of current.keys()) {
      check(Object.hasOwn(manifest.rooms, id), 'Unexpected room in inventory: ' + id);
    }
  }
  for (const [id, rule] of Object.entries(manifest.rooms)) {
    const before = current.get(id) ?? null;
    const adding = rule.action === 'add';
    check(adding || before, 'Missing room: ' + id);
    const after = rule.action === 'archive'
      ? { ...before, archived: true, suggestedRoomId: rule.suggest }
      : activeDocument(id, adding ? null : before, rule.topic, locales);
    const refs = dependencies[id];
    if (rule.action === 'archive') assertAvailable(id, refs, false);
    if (fingerprint(before) === fingerprint(after)) continue;
    if (adding) {
      // A rollback parks new IDs in place, never deleting them.
      check(!before || fingerprint(before) === fingerprint({ ...after, archived: true }), 'ID collision: ' + id);
      assertAvailable(id, refs, true);
    } else if (rule.expected) {
      check(rule.action !== 'add' && /^[a-f0-9]{64}$/.test(rule.expected), 'Invalid source fingerprint: ' + id);
      for (const [key, count] of Object.entries(rule.baseline)) {
        check((refs?.[key] || 0) === count, 'Inventory drift: ' + id + '/' + key);
      }
      check(fingerprint([before.name, before.description, before.topic]) === rule.expected,
        'Source metadata differs from inventory: ' + id);
    }
    changes.push({ id, before, after });
    current.set(id, after);
  }
  validateDestinations(current);
  for (const lang of languages) {
    const names = new Set();
    for (const room of current.values()) {
      if (room.archived) continue;
      const key = normalized(room.name_i18n?.[lang] || room.name || room._id, lang);
      check(!names.has(key), 'Name collision: ' + lang + '/' + room._id);
      names.add(key);
    }
  }
  return changes;
}

function validateDestinations(current) {
  for (const room of current.values()) {
    if (!room.archived || !room.suggestedRoomId) continue;
    const destination = current.get(room.suggestedRoomId);
    check(destination && !destination.archived, 'Unavailable destination: ' + room._id);
  }
}

export function planRollback(saved, { rooms, dependencies }) {
  const changes = [];
  const current = new Map(rooms.map(room => [room._id, room]));
  for (const { id, before, after } of saved) {
    check(id === after._id && (!before || id === before._id), 'Inconsistent backup ID');
    const live = current.get(id);
    const restore = before || { ...after, archived: true };
    if (fingerprint(live ?? null) === fingerprint(restore)) continue;
    check(live && fingerprint(live) === fingerprint(after), 'Rollback conflict: ' + id);
    if (restore.archived) assertAvailable(id, dependencies[id], false);
    changes.push({ id, before: live, after: restore });
    current.set(id, restore);
  }
  validateDestinations(current);
  return changes;
}
