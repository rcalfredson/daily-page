import { parseArgs } from 'node:util';
import { readFile, open } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parse } from 'dotenv';
import { MongoClient, BSON } from 'mongodb';
import { fingerprint, planRooms, planRollback, readCatalog } from '../lib/roomCatalog.js';
import { inspectRooms, writeChanges } from '../lib/roomInventory.js';

export function parseOptions(args) {
  const { values } = parseArgs({ args, options: {
    catalog: { type: 'string' }, rollback: { type: 'string' },
    apply: { type: 'boolean' }, backup: { type: 'string' }, digest: { type: 'string' },
    prod: { type: 'boolean' }, 'authorized-production-read': { type: 'boolean' },
    'authorized-production-write': { type: 'boolean' }, 'writers-drained': { type: 'boolean' }
  } });
  if (Boolean(values.catalog) === Boolean(values.rollback)) throw new Error('Choose --catalog <folder> or --rollback <backup>.');
  const permission = values.apply ? 'authorized-production-write' : 'authorized-production-read';
  if (values.prod && !values[permission]) throw new Error('Production requires --' + permission);
  if (!values.prod && (values['authorized-production-read'] || values['authorized-production-write'])) {
    throw new Error('Production authorization requires --prod.');
  }
  if (values.apply && (!values.backup || !values['writers-drained'] || !/^[a-f0-9]{64}$/.test(values.digest))) {
    throw new Error('Apply requires --writers-drained, --digest <reviewed digest> and --backup <new file>.');
  }
  return values;
}

async function connect(prod) {
  let uri = process.env.ROOM_REHEARSAL_URI || 'mongodb://127.0.0.1:27017/daily-page-room-rehearsal';
  if (prod) {
    if (process.env.ROOM_REHEARSAL_URI || process.env.MONGODB_TARGET || process.env.MONGODB_STAGING_URI) {
      throw new Error('Conflicting targets.');
    }
    const env = process.env.MONGO_DB_ADDR ? process.env : parse(await readFile('.env'));
    const { MONGO_DB_ADDR: host, MONGO_DB_PW: password } = env;
    if (!password || !/^[a-z0-9.-]+$/i.test(host || '')) throw new Error('Missing production configuration.');
    uri = `mongodb+srv://daily-page-admin:${password}@${host}/daily-page`;
  } else if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/daily-page-room-rehearsal$/.test(uri)) {
    throw new Error('Rehearsal requires the dedicated loopback database.');
  }
  const client = new MongoClient(uri, {
    retryWrites: false, appName: 'room-management', serverSelectionTimeoutMS: 10000,
    ...(!prod && { directConnection: true })
  });
  if (client.db().databaseName !== (prod ? 'daily-page' : 'daily-page-room-rehearsal')) {
    throw new Error('Unexpected database.');
  }
  return client.connect();
}

async function saveBackup(file, payload) {
  const handle = await open(file, 'wx', 0o600);
  try {
    await handle.writeFile(BSON.EJSON.stringify({ payload, checksum: fingerprint(payload) }));
    await handle.sync();
  } finally {
    await handle.close();
  }
}

function changedPaths(before, after, prefix = '') {
  const paths = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const left = before[key], right = after[key];
    if (left && right && typeof left === 'object' && typeof right === 'object') {
      paths.push(...changedPaths(left, right, prefix + key + '.'));
    } else if (left !== right) paths.push(prefix + key);
  }
  return paths;
}

export async function manage(client, args) {
  const db = client.db();
  const target = fingerprint([db.databaseName, client.options.srvHost || client.options.hosts.map(String)]);
  const catalog = args.catalog && await readCatalog(args.catalog);
  let saved;
  if (args.rollback) {
    const { payload, checksum } = BSON.EJSON.parse(await readFile(args.rollback, 'utf8'));
    if (payload.target !== target || checksum !== fingerprint(payload)) throw new Error('Backup checksum or target mismatch.');
    saved = payload.changes;
  }
  const inspect = async session => {
    const state = await inspectRooms(db, session);
    const changes = saved ? planRollback(saved, state) : planRooms(catalog, state);
    return { state, changes, digest: fingerprint({ target, state, changes }) };
  };
  const snapshot = () => client.withSession({ snapshot: true }, inspect);
  const { changes, state, digest } = await snapshot();
  for (const { id, before, after } of changes) {
    console.log(JSON.stringify({ id, action: !before ? 'add' : after.archived ? 'archive' : 'update',
      paths: changedPaths(before || {}, after), dependencies: state.dependencies[id] || {} }));
  }
  console.log(JSON.stringify({ database: db.databaseName, mode: args.apply ? 'apply' : 'preview',
    changes: changes.length, digest }));
  if (!args.apply || !changes.length) return;
  if (digest !== args.digest) throw new Error('Plan drift. Review a fresh preview.');
  await saveBackup(args.backup, { target, changes });
  await client.withSession(session => session.withTransaction(async () => {
    const checked = await inspect(session);
    if (checked.digest !== digest) throw new Error('Plan changed during apply.');
    await writeChanges(db, session, checked.changes);
    if ((await inspect(session)).changes.length) throw new Error('Verification failed before commit.');
  }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }));
  if ((await snapshot()).changes.length) throw new Error('Post-commit verification failed. Keep writers drained.');
  console.log('Committed and verified. Refresh all application processes before reopening writes.');
}

async function main() {
  const args = parseOptions(process.argv.slice(2));
  const client = await connect(args.prod);
  try {
    await manage(client, args);
  } finally {
    await client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.name.startsWith('Mongo') ? 'MongoDB operation failed: ' + (error.code || error.name) : error.message);
    process.exitCode = 1;
  });
}
