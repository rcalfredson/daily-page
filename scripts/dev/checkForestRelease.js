// No external URI accepted. Run against a brand-new loopback replica set, never an app database.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import mongoose from 'mongoose';

const writer = '507f1f77bcf86cd799439011';
const developer = '507f1f77bcf86cd799439012';

async function run() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  const host = '127.0.0.1:' + port;
  await new Promise(resolve => socket.close(resolve));
  const replica = 'm1d-' + randomUUID();
  const dir = await mkdtemp(join(tmpdir(), 'forest-release-'));
  const db = spawn(process.env.MONGOD || 'mongod', ['--bind_ip', '127.0.0.1',
    '--port', String(port), '--replSet', replica, '--dbpath', dir, '--wiredTigerCacheSizeGB', '0.25']);
  const closed = new Promise(resolve => db.once('close', resolve));
  const uri = 'mongodb://' + host + '/forest-release-test';
  try {
    let output = '';
    await new Promise((resolve, reject) => {
      db.on('error', reject);
      db.stderr.on('data', chunk => { output += chunk; });
      db.stdout.on('data', chunk => {
        output = (output + chunk).slice(-8000);
        if (output.includes('Waiting for connections')) resolve();
      });
      closed.then(() => reject(new Error(output)));
    });
    const client = new mongoose.mongo.MongoClient(uri + '?directConnection=true');
    try {
      const admin = client.db('admin');
      assert.equal((await admin.command({ getCmdLineOpts: 1 })).parsed.storage.dbPath, dir);
      await admin.command({ replSetInitiate: { _id: replica, members: [{ _id: 0, host }] } });
    } finally { await client.close(); }

    // Each phase loads a fresh application policy, like a configuration restart.
    for (const [phase, ids] of [['defer', developer], ['grant', [writer, developer].join(',')], ['revoke', developer],
      ['closed', ''], ['resume', writer], ['delete', '']]) {
      const worker = new Worker(new URL(import.meta.url), {
        workerData: { phase, uri: uri + '?replicaSet=' + replica },
        env: { NODE_ENV: 'production', FOREST_RELEASE_STAGE: 'development', FOREST_DEVELOPMENT_OWNER_IDS: ids }
      });
      const [code] = await once(worker, 'exit');
      assert.equal(code, 0);
      console.log('PASS', phase);
    }
  } finally {
    db.kill('SIGTERM');
    await closed;
    await rm(dir, { recursive: true });
  }
}

async function check({ phase, uri }) {
  const { default: express } = await import('express');
  const { default: cookieParser } = await import('cookie-parser');
  const { inject } = await import('../../spec/support/inject.js');
  const { default: useBlocks } = await import('../../server/api/v1/blocks.js');
  const { default: useForest } = await import('../../server/api/v1/forest.js');
  const { createAuthSession } = await import('../../server/services/authSessions.js');
  const { processForestOwnerGroupReconciliationJobs: drain } =
    await import('../../server/services/forestOwnerGroupReconciliationQueue.js');
  const { processForestOwnerConvergenceSweeps: sweep, runForestOwnerConvergenceSweepStep } =
    await import('../../server/services/forestOwnerConvergenceSweep.js');
  const { deleteAccount } = await import('../../server/services/accountDeletion.js');
  const { cleanUpAccountDeletionForests } = await import('../../server/services/accountDeletionForestCleanup.js');
  await mongoose.connect(uri);
  const { User, Room, AuthSession, ForestGarden, ForestWritingTree: Tree, ForestOwnerWorld: World,
    ForestOwnerGroupReconciliationJob: Job } = mongoose.models;
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  const app = express();
  let body;
  app.use(cookieParser());
  app.use((req, res, next) => { req.body = body; next(); });
  useBlocks(app);
  useForest(app);
  const owned = { ownerUserId: writer };
  const snapshot = async () => {
    const rows = {};
    for (const [name, model] of Object.entries(mongoose.models)) {
      if (name.startsWith('Forest')) rows[name] = await model.find(owned).sort({ _id: 1 }).lean();
    }
    rows.fence = (await User.findById(writer)).forestLedgerFence;
    return JSON.stringify(rows);
  };
  const snapshots = mongoose.connection.collection('snapshots');
  if (phase === 'defer') {
    await Room.create({ _id: 'general', name: 'General' });
    for (const id of [writer, developer]) {
      await User.create({ _id: id, username: 'user-' + id.slice(-3), email: id + '@example.invalid',
        password: randomUUID(), disposableTestAccount: true, verified: true });
    }
  }
  async function sessionCookie(id) {
    let cookie;
    await createAuthSession({ user: await User.findById(id), res: {
      cookie(name, token) { cookie = name + '=' + token; }
    } });
    return cookie;
  }
  async function request(id, path, payload, status = 200, method = 'POST') {
    const cookie = await sessionCookie(id);
    body = payload;
    const response = await inject(app, '/api/v1/' + path, { method, headers: {
      cookie, origin: 'http://dailypage.org', 'content-type': 'application/json',
      'content-length': String(JSON.stringify(body).length)
    } });
    assert.equal(response.status, status, response.body);
    return JSON.parse(response.body);
  }
  const post = (id, extra) => request(id, 'rooms/general/blocks',
    { title: 'A woodland walk', visibility: 'unlisted', lang: 'en', requiresAuth: true, ...extra }, 201);
  const enter = status => request(writer, 'forest/garden',
    { action: 'establish', terrainToken: null, expectedRevision: 0 }, status);
  if (phase === 'defer') {
    const before = await snapshot();
    const first = await post(writer);
    await post(writer, { originalBlock: first._id, groupId: first.groupId, lang: 'es' });
    await request(writer, 'blocks/' + first._id + '/content', { content: 'Revised writing' });
    await request(writer, 'blocks/' + first._id + '/metadata', { status: 'locked' });
    const removed = await post(writer);
    await request(writer, 'blocks/' + removed._id, {}, 200, 'DELETE');
    await enter(403);
    assert.equal((await drain()).claimed, 0);
    assert.equal((await sweep()).selected, 0);
    assert.equal(await snapshot(), before);
  } else if (phase === 'grant') {
    for (const invalidation of [{ revokedAt: new Date() }, { expiresAt: new Date(0) }]) {
      const cookie = await sessionCookie(writer);
      await AuthSession.updateMany({ userId: writer }, { $set: invalidation });
      const denied = await inject(app, '/api/v1/forest/garden', { headers: { cookie } });
      assert.equal(denied.status, 401);
    }
    await enter(200);
    await request(writer, 'forest/garden', { action: 'acquire', terrainToken: null, expectedRevision: 0 });
    assert.equal(await Tree.countDocuments(owned), 0);
    assert.equal((await sweep()).completed, 1);
    assert.equal(await Tree.countDocuments(owned), 1);
    const tree = await Tree.findOne(owned);
    await request(developer, 'forest/garden', { action: 'establish', terrainToken: null, expectedRevision: 0 });
    await request(developer, 'forest/trees/' + tree.writingTreeId + '/inclusion',
      { hidden: true, expectedRevision: tree.recordRevision }, 404, 'PATCH');
    assert.equal((await Tree.findById(tree._id)).hiddenFromForest, false);
    // Leave a resumable sweep as well as a pending job across the policy change.
    await runForestOwnerConvergenceSweepStep({ ...owned, maxSteps: 1 });
    assert.equal((await World.findOne(owned)).reconciliation.state, 'running');
    await post(writer);
    assert.equal(await Job.countDocuments(owned), 1);
    await snapshots.insertOne({ data: await snapshot() });
  } else if (phase === 'revoke' || phase === 'closed') {
    await enter(403);
    await post(writer);
    if (phase === 'revoke') await post(developer);
    const expected = phase === 'revoke' ? 1 : 0;
    assert.equal((await drain({ limit: 1 })).completed, expected);
    assert.equal((await sweep({ intervalMs: 0, limit: 1 })).completed, expected);
    assert.equal(await snapshot(), (await snapshots.findOne()).data);
  } else if (phase === 'resume') {
    const before = await World.findOne(owned);
    assert.equal((await drain()).completed, 1);
    for (let i = 0; i < 2; i++) assert.equal((await sweep({ intervalMs: 0 })).completed, 1);
    assert.equal(await Tree.countDocuments(owned), 4);
    const after = await World.findOne(owned);
    assert.equal(after.worldSeed, before.worldSeed);
    assert.equal(after.forestId, before.forestId);
    assert.equal((await ForestGarden.findOne(owned)).cuttings, 1);
  } else {
    await deleteAccount({ userId: writer, disposition: 'delete', requireDisposableTestAccount: true });
    assert.equal((await cleanUpAccountDeletionForests(owned)).completed, 1);
    assert.equal(await World.countDocuments(owned), 0);
    assert.equal(await Tree.countDocuments(owned), 0);
    assert.equal(await World.countDocuments({ ownerUserId: developer }), 1);
  }
}

if (isMainThread) await run();
else await check(workerData).finally(() => mongoose.disconnect());
