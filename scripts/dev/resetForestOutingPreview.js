import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { initMongooseConnection } from '../../server/db/mongoose.js';
import User from '../../server/db/models/User.js';
import Block from '../../server/db/models/Block.js';
import AccountDeletionRequest from '../../server/db/models/AccountDeletionRequest.js';
import ForestOwnerWorld from '../../server/db/models/ForestOwnerWorld.js';
import ForestHomestead from '../../server/db/models/ForestHomestead.js';
import ForestGarden from '../../server/db/models/ForestGarden.js';
import ForestWritingTree from '../../server/db/models/ForestWritingTree.js';
import ForestAuthoredObject from '../../server/db/models/ForestAuthoredObject.js';
import ForestAuthoredRegionRevision from '../../server/db/models/ForestAuthoredRegionRevision.js';
import ForestAuthoredResetOperation from '../../server/db/models/ForestAuthoredResetOperation.js';
import ForestOwnerGroupReconciliationJob from '../../server/db/models/ForestOwnerGroupReconciliationJob.js';
import ForestTerrainProtection from '../../server/db/models/ForestTerrainProtection.js';
import { acquireForestLedgerFence } from '../../server/services/forestLedgerFence.js';
import { buildForestOwnerTerrainActivationService } from '../../server/services/forestOwnerTerrainActivation.js';
import { createForestWritingTree } from '../../server/services/forestWritingTreeCreation.js';
import { RELIEF_GENERATION } from '../../public/js/owner-forest-relief.js';
import { queryOwnerTerrain } from '../../public/js/owner-forest-terrain-authority.js';
import { ownerTerrainAccessBounds, validateOwnerTerrainAccess } from '../../public/js/owner-forest-terrain-access.js';
import { createHomesteadApplicationPreview, OUTING_REVIEW_OWNER } from './forestHomesteadApplicationPreview.js';

const ownerUserId = OUTING_REVIEW_OWNER;
const args = process.argv.slice(2);
if (args.length !== 1 || !['--write', '--finish'].includes(args[0]) || process.env.NODE_ENV === 'production'
  || ['1', 'true', 'yes', 'on'].includes(String(process.env.USE_PRODUCTION_DB).trim().toLowerCase())) {
  throw new Error('Use --write to reset the reserved Walled Orchard test forest, or --finish to resume preparation');
}

function freshSeed() {
  const records = [{ id: 'entrance', x: 0, y: 0, radius: 80 }];
  for (let attempt = 0; attempt < 16; attempt++) {
    const seed = crypto.randomBytes(32).toString('base64url');
    const query = bounds => queryOwnerTerrain({ generationVersion: RELIEF_GENERATION, seed, records, bounds });
    const [entrance] = query({ minX: 0, maxX: 0, minY: 0, maxY: 0 }).protections;
    if (validateOwnerTerrainAccess(query(ownerTerrainAccessBounds(entrance)), entrance)) return seed;
  }
  throw new Error('Could not prepare a reachable entrance. The current save was kept.');
}

async function replaceWorld(worldSeed) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await acquireForestLedgerFence({ ownerUserId, session });
      if (await AccountDeletionRequest.exists({ ownerUserId, status: { $in: ['processing', 'completed'] } }).session(session)) {
        throw new Error('Reserved preview identity unavailable');
      }
      const world = await ForestOwnerWorld.findOne({ ownerUserId, worldRole: 'primary' }).session(session).lean();
      if (!world) throw new Error('Reserved preview forest is missing');
      const scope = { ownerUserId, forestId: world.forestId };
      for (const Model of [ForestHomestead, ForestGarden, ForestAuthoredObject, ForestAuthoredRegionRevision,
        ForestAuthoredResetOperation, ForestWritingTree, ForestTerrainProtection]) await Model.deleteMany(scope, { session });
      await ForestOwnerGroupReconciliationJob.deleteMany({ ownerUserId }, { session });
      await ForestOwnerWorld.deleteOne(scope, { session });
      await ForestOwnerWorld.create([{ ownerUserId, forestId: crypto.randomUUID(),
        worldSeed, placementPolicyVersion: 1,
        environmentPolicyVersion: 1, environmentSchemaVersion: 1, worldGenerationVersion: 1,
        nextCandidateSlot: 0, placementRevision: 1 }], { session });
    });
  } finally { await session.endSession(); }
}

try {
  await initMongooseConnection({ useProductionDb: false, quiet: true });
  if (mongoose.connection.name !== 'daily-page-test'
    || !await User.exists({ _id: ownerUserId, username: 'forest_walled_orchard_review' })) {
    throw new Error('Reserved preview identity unavailable');
  }
  if (args[0] === '--write') {
    await replaceWorld(freshSeed());
    console.log('Replaced the reserved preview forest. Preparing terrain and rebuilding from the retained posts.');
  }
  const advance = buildForestOwnerTerrainActivationService({ activationEnabled: () => true });
  let terrain = await advance({ ownerUserId, action: 'start', generationVersion: RELIEF_GENERATION });
  while (terrain.phase !== 'ready') terrain = await advance({ ownerUserId, action: 'step' });
  await advance({ ownerUserId, action: 'publish' });
  await createHomesteadApplicationPreview({ outingReview: true });
  const groups = await Block.distinct('groupId', { userId: ownerUserId, status: 'locked',
    visibility: 'public', authorshipState: 'live' });
  for (const translationGroupId of groups) {
    await createForestWritingTree({ ownerUserId, translationGroupId: String(translationGroupId) });
  }
  const trees = await ForestWritingTree.countDocuments({ ownerUserId });
  console.log(`Reserved Walled Orchard preview ready on terrain generation ${terrain.generationVersion} with ${trees} writing trees.`);
} finally { await mongoose.disconnect(); }
