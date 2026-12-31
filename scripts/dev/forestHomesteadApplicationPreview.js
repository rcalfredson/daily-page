// Main forest page and real APIs, with reserved local test identities.
import crypto from 'node:crypto';
import express from 'express';
import mongoose from 'mongoose';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { initMongooseConnection } from '../../server/db/mongoose.js';
import User from '../../server/db/models/User.js';
import Block from '../../server/db/models/Block.js';
import { createForestWritingTree } from '../../server/services/forestWritingTreeCreation.js';
import ForestOwnerWorld from '../../server/db/models/ForestOwnerWorld.js';
import ForestHomestead from '../../server/db/models/ForestHomestead.js';
import { buildForestOwnerTerrainActivationService } from '../../server/services/forestOwnerTerrainActivation.js';
import { ESCARPMENT_GENERATION } from '../../public/js/owner-forest-relief.js';
import { forestGarden } from '../../server/services/forestGarden.js';
import { buildForestHomesteadApplication, forestHomesteadApplication } from '../../server/services/forestHomesteadApplication.js';
import { DEFAULT_CART_DESIGN } from '../../public/js/forest-construction-design.js';
import { quincePickingDay } from '../../public/js/forest-orchard-outing.js';
import useForestAPI from '../../server/api/v1/forest.js';
import { buildForestRouteHandler } from '../../server/routes/forest.js';
import { uiPrefixAndLangContext } from '../../server/middleware/uiPrefix.js';
import { initI18n } from '../../server/services/i18n.js';

export const APPLICATION_PREVIEW_OWNER = '64b00000000000000000a097';
const ORCHARD_REVIEW_OWNER = '64b00000000000000000a0a7';
export const OUTING_REVIEW_OWNER = '64b00000000000000000a0b8';
const BARTER_REVIEW_OWNER = '64b00000000000000000a0c8';
const ESCARPMENT_REVIEW_OWNER = '64b00000000000000000a0d8';

async function prepareEscarpment(ownerUserId) {
  const advance = buildForestOwnerTerrainActivationService({ activationEnabled: () => true });
  let terrain = await advance({ ownerUserId, action: 'start', generationVersion: ESCARPMENT_GENERATION });
  while (terrain.phase !== 'ready') terrain = await advance({ ownerUserId, action: 'step' });
  if (terrain.state !== 'active') await advance({ ownerUserId, action: 'publish' });
}

async function prepareOrchardReview(ownerUserId, barterReview) {
  let day = quincePickingDay() - 2;
  const application = barterReview ? buildForestHomesteadApplication({ clock: () => new Date(day * 86_400_000) })
    : forestHomesteadApplication;
  let record = await application.read({ ownerUserId });
  async function save(action, extra = {}) {
    record = await application.mutate({ ownerUserId, command: { action,
      operationId: crypto.randomUUID(), forestId: record.forestId,
      expectedRevision: record.revision, terrainToken: record.terrainToken, ...extra } });
  }
  if (!record.established) {
    const { site } = await application.suggest({ ownerUserId });
    await save('establish', { site });
  }
  if (!record.starterSuppliesClaimed) await save('supplies');
  if (!record.cartDesign) await save('cart', { design: DEFAULT_CART_DESIGN });
  if (!record.companion) await save('companion', { encounter: 'meet' });
  if (record.companion.stage === 'acquainted') await save('companion', { encounter: 'invite' });
  if (!barterReview || record.village?.batches >= 2) return;
  const side = { provisionerSide: record.orchard?.outing?.provisionerSide ?? record.provisionerSide };
  if (!record.orchard?.outing) await save('orchard-outing', side);
  // Prepare two earlier batches for the reserved owner through the ordinary harvest and craft rules.
  while ((record.village?.batches ?? 0) < 2) {
    const pickedDay = record.village?.pickedAt == null ? record.village?.pickedDay : quincePickingDay(record.village.pickedAt);
    day = Math.max(day, (pickedDay ?? day - 1) + 1);
    if (!record.village?.carryingQuince) {
      if (!record.village?.cleanJar) await save('village-set-jar', side);
      await save('village-pick-quince', side);
    }
    await save('village-make-preserves', side);
  }
}

export async function createHomesteadApplicationPreview({ orchardReview = false, outingReview = false,
  barterReview = false, escarpmentReview = false } = {}) {
  if (process.env.NODE_ENV === 'production'
    || ['1', 'true', 'yes', 'on'].includes(String(process.env.USE_PRODUCTION_DB).toLowerCase())) throw new Error('Local test database only');
  await initMongooseConnection({ useProductionDb: false, quiet: true });
  if (mongoose.connection.name !== 'daily-page-test') throw new Error('Unexpected database');
  const ownerUserId = escarpmentReview ? ESCARPMENT_REVIEW_OWNER : barterReview ? BARTER_REVIEW_OWNER : outingReview ? OUTING_REVIEW_OWNER
    : orchardReview ? ORCHARD_REVIEW_OWNER : APPLICATION_PREVIEW_OWNER;
  const username = escarpmentReview ? 'forest_escarpment_review' : barterReview ? 'forest_barter_review' : outingReview ? 'forest_walled_orchard_review'
    : orchardReview ? 'forest_orchard_review' : 'forest_homestead_application_preview';
  const user = await User.findById(ownerUserId).lean();
  if (user && user.username !== username) throw new Error('Preview identity collision');
  if (!user) await User.create({ _id: ownerUserId, username, email: `${username}@example.test`,
    password: crypto.randomBytes(32).toString('base64url'), verified: true, forestLedgerFence: 0 });
  await ForestHomestead.init();
  process.env.FOREST_RELEASE_STAGE = 'development';
  process.env.FOREST_DEVELOPMENT_OWNER_IDS = ownerUserId;
  if (!await ForestOwnerWorld.exists({ ownerUserId, worldRole: 'primary' })) {
    await forestGarden.mutate({ ownerUserId,
      command: { action: 'establish', expectedRevision: 0, terrainToken: null } });
  }
  process.env.FOREST_HOMESTEAD_DEV_OWNER_IDS = ownerUserId;
  if (escarpmentReview) await prepareEscarpment(ownerUserId);
  if (orchardReview || outingReview || barterReview || escarpmentReview) await prepareOrchardReview(ownerUserId, barterReview && !escarpmentReview);
  // One real writing projection exercises the same renderer, inspection and return resolver.
  else {
    const blockId = '64b00000000000000000a098', groupId = '64b00000000000000000a099';
    const block = await Block.findById(blockId).lean();
    if (block && (String(block.userId) !== ownerUserId || String(block.groupId) !== groupId)) throw new Error('Preview writing identity collision');
    if (!block) await Block.create({ _id: blockId, userId: ownerUserId, creator: username,
      groupId, lang: 'en', roomId: 'daily', title: 'A first walk from home',
      status: 'locked', visibility: 'public', authorshipState: 'live', createdAt: new Date() });
    await createForestWritingTree({ ownerUserId, translationGroupId: groupId });
  }
  const app = express(); app.set('views', `${process.cwd()}/views`); app.set('view engine', 'pug');
  app.use(express.json({ limit: '8kb' })); app.use(express.static('public'));
  app.use(uiPrefixAndLangContext); app.use(initI18n(['layout', 'nav', 'forestScene', 'forestAbout', 'blockView']));
  app.use((req, res, next) => {
    req.user = { id: ownerUserId, username, verified: true }; req.authSession = { _id: ownerUserId, userId: ownerUserId }; next();
  });
  useForestAPI(app);
  app.get('/forest', buildForestRouteHandler());
  return app;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3 || process.argv[2] !== '--write') throw new Error('Use --write for this local account preview');
  const app = await createHomesteadApplicationPreview({ orchardReview: process.env.FOREST_APPLICATION_ORCHARD_REVIEW === 'true',
    outingReview: process.env.FOREST_APPLICATION_OUTING_REVIEW === 'true',
    barterReview: process.env.FOREST_APPLICATION_BARTER_REVIEW === 'true',
    escarpmentReview: process.env.FOREST_APPLICATION_ESCARPMENT_REVIEW === 'true' });
  const server = app.listen(Number(process.env.FOREST_APPLICATION_PREVIEW_PORT || 4185), '127.0.0.1');
  await once(server, 'listening');
  console.log(`Main Activity Forest integration: http://127.0.0.1:${server.address().port}/en/forest (reserved test owner; saved state retained)`);
}
