import { queryOwnerTerrain as queryTerrainProof, sampleOwnerTerrain as sampleTerrainProof } from '../../public/js/owner-forest-terrain-authority.js';
import { ownerForestCellsAround } from '../../public/js/owner-forest-scene.js';
import { buildForestOwnerTerrainRegionService } from '../../server/services/forestOwnerTerrainRegion.js';
import { buildForestOwnerTerrainRegionRouteHandler, privateForestApiResponse } from '../../server/api/v1/forest.js';
import { ForestAuthoredMutationError } from '../../server/services/forestAuthoredObjectMutation.js';
import { buildForestAuthoredReturnDestinationService } from '../../server/services/forestAuthoredReturnDestination.js';
import { buildForestAuthoredObjectReadService } from '../../server/services/forestAuthoredObjectRead.js';
import { buildForestAuthoredInspectionRouteHandler, buildForestAuthoredMutationRouteHandler, requireForestAuthoredMutationOrigin } from '../../server/api/v1/forest.js';
import { ForestOwnerTreeInspectionError } from '../../server/services/forestOwnerTreeInspection.js';
// Isolated Firefox BiDi walkthrough; no database connection or real account.
// Start Firefox with --headless --no-remote --profile /tmp/forest-return-firefox
// --remote-debugging-port 9224, then run this script with Node 24.
// Set FOREST_TREE_REVIEW=true with FOREST_RETURN_SCREENSHOT_DIR for Plan and Orbit grove captures.
// Set FOREST_BRIDGE_REVIEW=true with FOREST_TERRAIN_GENERATION=4 and FOREST_RETURN_SCREENSHOT_DIR for both bridge approaches at three angles.
// Set FOREST_PRESENTATION=true to check embedded and expanded forest rotation.
// Set FOREST_TOUCH_ORBIT=true for two-thumb walking, camera drag and pinch.
// Set FOREST_TANSY_BROWSER=true to walk through the owner 3D traveler encounter.
// Set FOREST_SPATIAL_OWNER_BROWSER=true with FOREST_TERRAIN_GENERATION=4 for construction and elevated traversal.
/* global WebSocket */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import express from 'express';
import pug from 'pug';
import { buildForestOwnerSceneBootstrapService } from '../../server/services/forestOwnerSceneBootstrap.js';
import { buildForestOwnerReturnDestinationService } from '../../server/services/forestOwnerReturnDestination.js';
import { buildForestRouteHandler } from '../../server/routes/forest.js';
import { buildForestTravelerRouteHandler } from '../../server/api/v1/forestTraveler.js';
import { forestWritingReturn } from '../../server/middleware/forestWritingReturn.js';
import { initI18n } from '../../server/services/i18n.js';
import { uiPrefixAndLangContext } from '../../server/middleware/uiPrefix.js';
import { DEFAULT_HOME_DESIGN } from '../../public/js/forest-construction-design.js';
import { buildForestHomesteadRouteHandler } from '../../server/api/v1/forestHomestead.js';
import { buildForestHomesteadApplication } from '../../server/services/forestHomesteadApplication.js';
import { buildForestHomesteadService } from '../../server/services/forestHomestead.js';
import { buildForestHomesteadGeography } from '../../server/services/forestHomesteadGeography.js';
import { randomUUID } from 'node:crypto';
import { generateForestTreeAssetV3 } from '../../server/services/forestTreeGeneratorV3.js';
import { encodeForestSceneAssets, FOREST_ASSET_TRANSPORT_RASTER } from '../../server/services/forestSceneAssetTransport.js';
import { DECIDUOUS_PHENOTYPE, LANTERNWOOD_PHENOTYPE, HIGHLAND_CONIFER_PHENOTYPE } from '../../server/services/forest/v3/phenotype.js';

const OWNER = '507f1f77bcf86cd799439011';
const TREE = '22222222-2222-4222-8222-222222222222';
const FOREST = '11111111-1111-4111-8111-111111111111';
const MARKER = '33333333-3333-4333-8333-333333333333';
const PLACE = '55555555-5555-4555-8555-555555555555';
const POST = '/rooms/general/blocks/507f1f77bcf86cd799439013';
const target = { id: TREE, worldX: -1500, worldY: 1500, collisionRadius: 20, scale: 1, assetKey: 'fixture-tree' };
const manifest = { status: 'ready', placements: [target], page: { nextCursor: null } };
let orbitGrove;
function orbitGroveAssets() {
  orbitGrove ??= [DECIDUOUS_PHENOTYPE, LANTERNWOOD_PHENOTYPE, HIGHLAND_CONIFER_PHENOTYPE].map((phenotype, i) => {
    const asset = generateForestTreeAssetV3({ id: phenotype.id }, { seed: 101, phenotype, includeSpatial: true });
    const placement = { ...target, id: [PLACE, TREE, MARKER][i], assetKey: asset.cacheKey,
      worldX: target.worldX + (i - 1) * 104, worldY: target.worldY + (i === 1 ? 0 : -24) };
    return { placement, asset };
  });
  return orbitGrove;
}
const inspection = {
  status: 'ready', tree: { id: TREE, recordRevision: 1, phenotypeId: 'open-crown-deciduous', creationSeason: 'spring' },
  writing: { title: 'Remembered writing', path: POST, lang: 'en', createdAt: '2026-04-10T10:00:00Z' },
  translations: [{ title: 'Remembered writing', path: POST, lang: 'en' }], page: { nextCursor: null }
};
const terrainGeneration = process.env.FOREST_TERRAIN_GENERATION === '4' ? 4 : 3;
const serveOnly = process.env.FOREST_TERRAIN_SERVE_ONLY === 'true';
const terrainSeed = process.env.FOREST_TERRAIN_SEED || 'abcdefghijklmnopqrstuvwxyzABCDEF';
if (!/^[A-Za-z0-9_-]{32,80}$/.test(terrainSeed)) throw new Error('Invalid terrain fixture seed.');
const terrainActivation = { schemaVersion: 1, generationVersion: terrainGeneration,
  activationId: '77777777-7777-4777-8777-777777777777', revision: 1,
  state: 'active', phase: 'ready', cursor: null };
const terrainProtections = [
  { id: 'entrance', x: 0, y: 0, radius: 80 },
  { id: `tree:${TREE}`, x: target.worldX, y: target.worldY, radius: 56 },
  { id: `marker:${MARKER}`, x: -1420, y: 1500, radius: 45 },
  { id: `marker:${PLACE}`, x: -1580, y: 1500, radius: 45 }
];
const travelerFacts = {};
const terrainWorld = () => ({
  schemaVersion: 1, forestId: FOREST, ownerUserId: OWNER, worldRole: 'primary', status: 'active',
  worldSeed: terrainSeed, placementPolicyVersion: 1,
  environmentPolicyVersion: 1, environmentSchemaVersion: 1, worldGenerationVersion: 1,
  reconciliation: { state: 'idle' }, ...(scenario.startsWith('terrain') ? { terrain: terrainActivation } : {}),
  ...(scenario === 'terrain-orbit-tansy' ? travelerFacts : {})
});
const readTerrainFixture = async ({ bounds }) => queryTerrainProof({
  seed: terrainWorld().worldSeed, bounds, records: terrainProtections, generationVersion: terrainGeneration });
// The spatial walkthrough uses the real command, accounting and geography services.
// Only database operations are replaced by isolated, session-shaped fixtures.
let construction, playBuild;
const fixtureQuery = value => ({ session() { return this; }, lean: async () => globalThis.structuredClone(value) });
const emptyRows = { find: () => ({ sort: () => ({ limit: () => fixtureQuery([]) }) }) };
const eligible = id => id === OWNER;
const constructionApplication = buildForestHomesteadApplication({
  enabled: eligible, spatialEnabled: eligible,
  service: buildForestHomesteadService({
    enabled: () => true, independentEnabled: eligible,
    transactionRunner: work => work({}), acquireFence: async () => {},
    DeletionModel: { exists: () => fixtureQuery(null) }, HomeModel: { findOne: () => fixtureQuery(null) },
    WorldModel: {
      findOne: () => fixtureQuery({ ...terrainWorld(), construction, playBuild }),
      async updateOne(filter, { $set }) {
        assert.equal(filter.ownerUserId, OWNER);
        assert.equal(filter.forestId, FOREST);
        if ($set.playBuild) {
          assert.equal($set.playBuild.revision, (playBuild?.revision ?? 0) + 1);
          playBuild = globalThis.structuredClone($set.playBuild);
          return { matchedCount: 1 };
        }
        assert.equal($set.construction.revision, (construction?.revision ?? 0) + 1);
        construction = globalThis.structuredClone($set.construction);
        return { matchedCount: 1 };
      }
    },
    ...buildForestHomesteadGeography({ TreeModel: emptyRows, MarkerModel: emptyRows,
      readGarden: async () => null, readTerrain: readTerrainFixture })
  })
});
async function addSpatialPiece(action, fields) {
  const id = randomUUID();
  await constructionApplication.mutate({ ownerUserId: OWNER, command: {
    action: 'spatial-edit', forestId: FOREST, operationId: randomUUID(), expectedRevision: construction?.revision ?? 0,
    terrainToken: `${terrainActivation.activationId}:1`, edit: { action, id, ...fields }
  } });
  return id;
}
async function buildSpatialFixture() {
  const ramp = [], front = [], back = [];
  for (const y of [-36, 36]) {
    const post = await addSpatialPiece('establish', { point: { x: 138, y, z: 0 }, height: 24 });
    front.push(`${post}/top`);
    ramp.push(`${await addSpatialPiece('extend', { from: `${post}/top`, point: { x: 75, y, z: 0 }, grounded: true })}/end`);
    back.push(`${await addSpatialPiece('establish', { point: { x: 203, y, z: 0 }, height: 24 })}/top`);
  }
  await addSpatialPiece('span', { corners: [ramp[0], ramp[1], front[1], front[0]] });
  const deck = await addSpatialPiece('span', { corners: [front[0], front[1], back[1], back[0]] });
  await addSpatialPiece('bench', { point: { x: 176, y: 0, z: 24 }, rotation: 0, support: deck });
}
const terrainPredicate = async ({ world, position }) => {
  if (!world?.terrain) return () => true;
  const scene = await readTerrainFixture({ bounds: { minX: position.worldX - 120,
    maxX: position.worldX + 120, minY: position.worldY - 120, maxY: position.worldY + 120 } });
  return p => sampleTerrainProof(scene, { x: p.worldX, y: p.worldY }, p.radius).walkable;
};
const resolveReturnDestination = buildForestOwnerReturnDestinationService({
  ForestWritingTreeModel: { findOne: () => ({ lean: async () => ({ placement: target }) }) },
  inspectTree: async () => inspection,
  readManifest: async () => manifest, terrainPredicate
});
const marker = { objectId: MARKER, ownerUserId: OWNER, forestId: FOREST, schemaVersion: 2,
  identityVersion: 1, state: 'active', kind: 'personal-marker',
  placement: { worldX: -1420, worldY: 1500 }, placementIndex: { version: 1, cellX: -2, cellY: 2 },
  writingLink: { version: 1, writingTreeId: TREE }, creationFingerprint: { version: 2, digest: 'A'.repeat(43) },
  appearance: { id: 'quiet-waymarker', version: 1 }, recordRevision: 1,
  worldVersionEvidence: { ownerWorldSchemaVersion: 1, placementPolicyVersion: 1,
    environmentPolicyVersion: 1, environmentSchemaVersion: 1, worldGenerationVersion: 1 },
  createdAt: new Date('2026-11-03T12:00:00Z'), changedAt: new Date('2026-11-03T12:00:00Z'),
  removedAt: null, purgeEligibleAt: null };
const placeMarker = { ...marker, objectId: PLACE, schemaVersion: 1,
  placement: { worldX: -1580, worldY: 1500 }, placementIndex: { version: 1, cellX: -3, cellY: 2 },
  creationFingerprint: { version: 1, digest: 'A'.repeat(43) } };
delete placeMarker.writingLink;
let creationEnabled = false;
const createdMarkers = new Map();
const mutationRequests = [];
const ForestAuthoredObjectModel = { findOne: filter => ({ lean: async () => {
  const object = filter.objectId === MARKER ? marker : filter.objectId === PLACE ? placeMarker : createdMarkers.get(filter.objectId);
  return object && (!filter.state || object.state === filter.state)
    && (!filter.recordRevision || object.recordRevision === filter.recordRevision) ? globalThis.structuredClone(object) : null;
} }) };
const resolveMarkerReturnDestination = buildForestAuthoredReturnDestinationService({
  ForestAuthoredObjectModel, readManifest: async () => manifest, terrainPredicate
});
const readBootstrap = buildForestOwnerSceneBootstrapService({
  ForestOwnerWorldModel: { findOne: () => ({ lean: async () => terrainWorld() }) }, resolveReturnDestination, resolveMarkerReturnDestination, linkedCreationEnabled: () => creationEnabled
});
const app = express();
app.set('views', `${process.cwd()}/views`);
app.set('view engine', 'pug');
app.use(express.static('public'));
app.get('/dev/terrain-style-review', (req, res) => res.sendFile(`${process.cwd()}/scripts/dev/forestTerrainStyleReview.html`));
app.use(express.json());
app.use('/api/v1/forest', privateForestApiResponse);
// Include the production prefix guard: testing handlers alone missed GETs being rejected.
app.use('/api/v1/forest/authored-objects', requireForestAuthoredMutationOrigin);
app.use(uiPrefixAndLangContext);
app.use(initI18n(['layout', 'nav', 'forestScene', 'blockView']));
app.use((req, res, next) => { req.user = { id: OWNER, username: 'fixture' }; req.authSession = { _id: OWNER }; next(); });
let scenario = 'normal';
let requests = [];
app.get('/forest', (req, res, next) => {
  scenario = req.query.fixture || (serveOnly ? 'terrain' : 'normal');
  creationEnabled = scenario.startsWith('create');
  if (creationEnabled) { createdMarkers.clear(); mutationRequests.length = 0; }
  requests = [];
  // Use the full production template, but keep unrelated scripts and remote assets out of QA.
  res.render = (view, model) => {
    if (scenario.startsWith('terrain-orbit')) Object.assign(model, {
      homesteadEnabled: true, structureEnabled: true, spatialEnabled: req.query.legacy !== '1'
    });
    // Camera-only fixtures use the real production template, movement, terrain and region API.
    // Their temporary spawn is never persisted and adds no production navigation endpoint.
    if (terrainGeneration === 4 && (scenario.startsWith('terrain-camera-') || scenario === 'terrain-orbit-bridge')) {
      const scene = queryTerrainProof({ seed: terrainSeed, generationVersion: 4,
        bounds: { minX: 0, maxX: 0, minY: 0, maxY: 0 }, records: terrainProtections });
      const f = scene.features.find(f => f.stream);
      if (!f) throw new Error('Camera fixture needs an accepted water system.');
      const stream = f.stream;
      let p;
      if (scenario.endsWith('bridge')) p = f.bridges[1];
      else if (scenario.endsWith('lake')) {
        const edge = stream.outlet.outline[80], center = stream.outlet;
        const length = Math.hypot(edge.x - center.x, edge.y - center.y);
        p = { x: edge.x + (edge.x - center.x) / length * 30, y: edge.y + (edge.y - center.y) / length * 30 };
      } else {
        const i = scenario.endsWith('inlet') ? 142 : 80;
        const edge = stream.channels[0].outline[i], center = stream.points[i];
        const length = Math.hypot(edge.x - center.x, edge.y - center.y);
        p = { x: edge.x + (edge.x - center.x) / length * 30, y: edge.y + (edge.y - center.y) / length * 30 };
      }
      if (!sampleTerrainProof(queryTerrainProof({ seed: terrainSeed, generationVersion: 4,
        records: terrainProtections, bounds: { minX: p.x, maxX: p.x, minY: p.y, maxY: p.y } }), p, 11).walkable) {
        throw new Error('Camera fixture spawn is obstructed.');
      }
      model.bootstrap.spawn = { ...model.bootstrap.spawn, worldX: Math.round(p.x), worldY: Math.round(p.y) };
      delete model.bootstrap.returnDestination;
      model.bootstrap.delivery.initialCells = ownerForestCellsAround(model.bootstrap.spawn, model.bootstrap.spatialIndex.cellSize);
    }
    let html = pug.renderFile(`${process.cwd()}/views/${view}.pug`, { ...res.locals, ...model })
      .replace(/<script>[\s\S]*?<\/script>/g, '')
      .replace(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g, (tag, src) => src === '/js/owner-forest.js' ? tag : '')
      .replace(/<link\b[^>]*href="https?:[^>]*>/g, '');
    if (serveOnly) html = html.replace(/(<body\b[^>]*>)/, `$1<aside style="padding:12px;background:#263e31;color:#eee" role="note">Development fixture · no account data or durable writes · generation ${terrainGeneration}. Camera stops: ${
      ['bend', 'bridge', 'inlet', 'lake'].map(stop => `<a style="color:#dce9c7;margin-right:12px" href="/en/forest?fixture=terrain-camera-${stop}">${stop}</a>`).join('')
    }<a style="color:#dce9c7" href="/en/forest?returnTree=${TREE}">writing grove</a></aside>`);
    res.send(html);
  };
  next();
}, buildForestRouteHandler({ readBootstrap: options => readBootstrap({
  ...options, ...(scenario === 'terrain-orbit-tansy' ? { includeTraveler: true } : {})
}) }));
app.post('/api/v1/forest/traveler', buildForestTravelerRouteHandler({
  enabled: () => scenario === 'terrain-orbit-tansy',
  WorldModel: { updateOne: async ({ forestId }, { $set }) => {
    if (forestId !== FOREST) return { matchedCount: 0 };
    Object.assign(travelerFacts, $set);
    return { matchedCount: 1 };
  } }
}));
let clearingLookups = 0;
app.get('/api/v1/forest/homestead', (req, res, next) => {
  const terrainToken = `${terrainActivation.activationId}:1`;
  if (scenario === 'terrain-orbit-tansy' && req.query.site === '1') {
    if (++clearingLookups === 1) return res.sendStatus(503);
    return res.json({ forestId: FOREST, terrainToken, site: { x: 72, y: 0 } });
  }
  next();
});
const constructionRoute = buildForestHomesteadRouteHandler({ service: constructionApplication });
app.all('/api/v1/forest/homestead', requireForestAuthoredMutationOrigin, (req, res, next) =>
  ['terrain-orbit-spatial', 'terrain-orbit-tansy'].includes(scenario) ? constructionRoute(req, res) : next());
app.get('/api/v1/forest/homestead', (req, res, next) => {
  if (scenario === 'terrain-orbit-home') {
    const parking = { x: -1660, y: 1590 };
    const record = {
      version: 1, schemaVersion: 3, established: true, starterSuppliesClaimed: true,
      ownerUserId: OWNER, forestId: FOREST, revision: 1, homeDesign: DEFAULT_HOME_DESIGN, cartDesign: null,
      layout: { version: 1, home: { x: -1660, y: 1500 }, parking,
        approach: [{ x: -1800, y: 1590 }, parking], route: [parking, { x: -1660, y: 1800 }] },
      parking: { worldX: parking.x, worldY: parking.y, heading: Math.PI / 2 },
      holdings: { timber: 96, cloth: 24 }, cartCommitment: { timber: 0, cloth: 0 },
      terrainToken: `${terrainActivation.activationId}:1`
    };
    return res.json(record);
  }
  if (!scenario.startsWith('terrain-orbit')) return next();
  const terrainToken = `${terrainActivation.activationId}:1`;
  return res.json({ version: 1, established: false, forestId: FOREST, terrainToken });
});
app.get('/api/v1/forest/garden', (_req, res, next) => {
  if (!scenario.startsWith('terrain-orbit')) return next();
  return res.json({ version: 1, acquired: false, cuttings: 0, plants: [] });
});
app.get('/api/v1/forest/terrain-regions', (req, res, next) => {
  if (scenario === 'terrain-failed') return res.sendStatus(503);
  return next();
}, buildForestOwnerTerrainRegionRouteHandler({ readRegion: buildForestOwnerTerrainRegionService({
  WorldModel: { findOne: () => ({ lean: async () => terrainWorld() }), exists: async () => true },
  DeletionModel: { exists: () => ({ lean: async () => null }) }, readTerrain: readTerrainFixture
}) }));
app.get('/api/v1/forest/regions', async (req, res) => {
  if (scenario === 'delayed') await new Promise(resolve => setTimeout(resolve, 700));
  const cells = String(req.query.cells).split(',');
  requests.push(cells);
  const atTarget = cells.includes('-3:2');
  if (scenario === 'terrain-orbit-spatial' && cells.includes('-1:0')) {
    const { placement } = orbitGroveAssets()[1];
    return res.json({ ...manifest, placements: [{ ...placement, worldX: -34, worldY: 44 }] });
  }
  if (scenario === 'terrain-orbit-grove' && atTarget) {
    return res.json({ ...manifest, placements: orbitGroveAssets().map(({ placement }) => placement) });
  }
  if (atTarget && scenario === 'failed-load') return res.sendStatus(503);
  return res.json(atTarget && scenario !== 'missing' ? manifest : { ...manifest, placements: [] });
});
app.get('/api/v1/forest/assets', async (req, res) => {
  if (['terrain-orbit-grove', 'terrain-orbit-spatial'].includes(scenario)) {
    const keys = new Set(String(req.query.assetKeys).split(','));
    const visuals = orbitGroveAssets().filter(({ asset }) => keys.has(asset.cacheKey)).map(({ asset }) => asset);
    const { assets } = await encodeForestSceneAssets(visuals, FOREST_ASSET_TRANSPORT_RASTER);
    return res.json({ status: 'ready', assets });
  }
  return res.json({ status: 'ready', assets: [{
    cacheKey: 'fixture-tree', dimensions: { width: 96, height: 96 },
    anchor: { x: 48, y: 80 }, bounds: { x: 0, y: 0, width: 96, height: 96 },
    layers: [{ id: 'fixture', runs: Array.from({ length: 75 }, (_, y) => ({
      x: y < 50 ? 10 : 43, y, width: y < 50 ? 76 : 10, color: y < 50 ? '#438449' : '#62432f'
    })) }]
  }] });
});
app.get('/api/v1/forest/authored-regions', (req, res) => res.json({ manifestVersion: 2, status: 'ready',
  objects: [marker, placeMarker, ...createdMarkers.values()].filter(object => object.state === 'active'
    && String(req.query.cells).split(',').includes(`${object.placementIndex.cellX}:${object.placementIndex.cellY}`))
    .map(object => ({ ...object, worldX: object.placement.worldX, worldY: object.placement.worldY,
      regionId: `${object.placementIndex.cellX}:${object.placementIndex.cellY}` })), page: { nextCursor: null } }));
const markerReads = buildForestAuthoredObjectReadService({ ForestAuthoredObjectModel,
  ForestOwnerWorldModel: { findOne: () => ({ lean: async () => ({ schemaVersion: 1,
    ownerUserId: OWNER, forestId: FOREST, worldRole: 'primary', status: 'active',
    worldSeed: 'abcdefghijklmnopqrstuvwxyzABCDEF', reconciliation: { state: 'idle' },
    placementPolicyVersion: 1, environmentPolicyVersion: 1, environmentSchemaVersion: 1, worldGenerationVersion: 1 }) }) },
  inspectTree: async () => {
    if (scenario === 'marker-failed') throw new Error('fixture inspection failure');
    if (scenario === 'marker-unavailable') throw new ForestOwnerTreeInspectionError('TREE_INSPECTION_NOT_FOUND', 'private');
    return inspection;
  }
});
app.get('/api/v1/forest/authored-objects/:objectId/inspection', buildForestAuthoredInspectionRouteHandler({ inspect: markerReads.inspect }));
// In-memory persistence for browser interaction only; real transaction/index evidence has its own guarded fixture.
app.put('/api/v1/forest/authored-objects/:objectId', (req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = value => {
    if (['create-lost', 'create-removed'].includes(scenario) && value.outcome === 'created') {
      if (scenario === 'create-removed') {
        const object = createdMarkers.get(value.object.objectId);
        Object.assign(object, { state: 'removed', recordRevision: 2, changedAt: new Date(),
          removedAt: new Date(), purgeEligibleAt: new Date(Date.now() + 90 * 86400000) });
      }
      creationEnabled = false;
      res.destroy(); // Committed write, lost response, then an equal retry while creation is disabled.
      return res;
    }
    return originalJson(value);
  };
  next();
}, buildForestAuthoredMutationRouteHandler({ operation: 'create', enforceRateLimit: async () => {},
  mutate: async input => {
    mutationRequests.push(globalThis.structuredClone(input));
    const existing = createdMarkers.get(input.objectId);
    if (existing) return { protocolVersion: input.protocolVersion,
      outcome: existing.state === 'removed' ? 'existing-removed' : 'existing-active', object: existing };
    if (input.writingLink && !creationEnabled) throw new ForestAuthoredMutationError('AUTHORED_WRITING_LINKS_DISABLED', 'disabled');
    const object = { ...globalThis.structuredClone(marker), objectId: input.objectId,
      schemaVersion: input.writingLink ? 2 : 1, writingLink: input.writingLink || undefined,
      placement: { worldX: input.worldX, worldY: input.worldY },
      placementIndex: { version: 1, cellX: Math.floor(input.worldX / 720), cellY: Math.floor(input.worldY / 720) },
      creationFingerprint: { version: input.writingLink ? 2 : 1, digest: 'A'.repeat(43) }
    };
    if (!input.writingLink) delete object.writingLink;
    createdMarkers.set(object.objectId, object);
    return { protocolVersion: input.protocolVersion, outcome: 'created', object };
  }
}));

app.get('/api/v1/forest/trees/:tree/inspection', (req, res) => res.json(
  scenario === 'translations' ? {
    ...inspection,
    translations: req.query.cursor ? [
      ...inspection.translations,
      { title: 'Un recuerdo', path: '/rooms/general/blocks/507f1f77bcf86cd799439014', lang: 'es' }
    ] : inspection.translations,
    page: { nextCursor: req.query.cursor ? null : 'next-page' }
  } : inspection
));
app.get('/rooms/:room/blocks/:post', forestWritingReturn, (req, res) => {
  res.send(`<h1>Remembered writing</h1>${pug.renderFile('views/partials/_forest_writing_return.pug', res.locals)}`);
});
const server = app.listen(serveOnly ? Number(process.env.FOREST_TERRAIN_REVIEW_PORT || 4179) : 0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;
if (serveOnly) {
  console.log(`Real-template terrain fixture (no account data): ${base}/en/forest?fixture=terrain-camera-inlet`);
  await new Promise(() => {});
}
const ws = new WebSocket(process.argv[2] || 'ws://127.0.0.1:9224/session');
let nextId = 0;
const pending = new Map();
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out: ${method}`)); }, 15000);
    pending.set(id, { resolve, reject, timeout });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
ws.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  const request = pending.get(message.id);
  if (!request) return;
  pending.delete(message.id);
  clearTimeout(request.timeout);
  if (message.type === 'error') request.reject(new Error(message.message));
  else request.resolve(message.result);
};
let sessionStarted = false;
try {
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  await send('session.new', { capabilities: {} });
  sessionStarted = true;
  const { context } = await send('browsingContext.create', { type: 'tab' });
  const evaluate = async (expression, awaitPromise = false) => {
    const result = await send('script.evaluate', { target: { context }, expression, awaitPromise });
    assert.equal(result.type, 'success', JSON.stringify(result));
    return result.result.value;
  };
  const waitFor = async expression => evaluate(`new Promise((resolve, reject) => {
    const start = Date.now(); const check = () => {
      if (${expression}) resolve(true);
      else if (Date.now() - start > 8000) reject(new Error('UI condition timed out'));
      else setTimeout(check, 25);
    }; check();
  })`, true);
  const navigate = url => send('browsingContext.navigate', { context, url, wait: 'complete' });
  const entranceRead = `performance.getEntriesByType('resource').some(entry => {
    const url = new URL(entry.name);
    return url.pathname === '/api/v1/forest/regions' && url.searchParams.get('cells')?.split(',').includes('0:0');
  })`;
  const capture = async name => {
    if (!process.env.FOREST_RETURN_SCREENSHOT_DIR) return;
    await evaluate(`document.documentElement.dataset.theme = 'dark'`);
    await evaluate(`document.querySelector('[data-owner-forest-viewport]').scrollIntoView({ block: 'center' })`);
    const screenshot = await send('browsingContext.captureScreenshot', { context });
    fs.mkdirSync(process.env.FOREST_RETURN_SCREENSHOT_DIR, { recursive: true });
    fs.writeFileSync(`${process.env.FOREST_RETURN_SCREENSHOT_DIR}/${name}.png`, Buffer.from(screenshot.data, 'base64'));
  };
  const assertToolbar = async () => {
    assert.equal(await evaluate(`(() => {
      const hud = document.querySelector('[data-owner-forest-dock]');
      const inspect = document.querySelector('[data-owner-forest-inspect]').getBoundingClientRect();
      const place = document.querySelector('[data-owner-forest-more]').getBoundingClientRect();
      const bounds = hud.getBoundingClientRect();
      const viewport = document.querySelector('[data-owner-forest-viewport]').getBoundingClientRect();
      return getComputedStyle(hud).display !== 'none' && inspect.height >= 44 && place.height >= 44
        && Math.abs(inspect.height - place.height) < 1
        && bounds.left >= viewport.left && bounds.right <= viewport.right;
    })()`), true, 'Nearby actions have matching touch targets and stay inside the viewport');
  };

  if (process.env.FOREST_TERRAIN_STYLE_REVIEW === 'true') {
    await send('browsingContext.setViewport', { context, viewport: { width: 1280, height: 820 }, devicePixelRatio: 1 });
    await navigate(`${base}/dev/terrain-style-review`);
    await waitFor(`document.body.dataset.ready === 'true'`);
    await capture('terrain-style-comparison');
    console.log('PASS experimental/live shared-painter style comparison rendered');
  }

  const switchView = () => evaluate(`document.querySelector('.forest-view-trigger').click();
    document.querySelector('[data-spatial-view-toggle]').click()`);
  const enterOrbit = async (locator, width, fixture = 'terrain-orbit', beforeOrbit) => {
    await send('browsingContext.setViewport', { context, viewport: { width, height: 900 }, devicePixelRatio: 1 });
    await navigate(`${base}/en/forest?${locator}&fixture=${fixture}`);
    await waitFor(`document.querySelector('.forest-spatial-view')?.hidden === false`);
    await evaluate(`document.querySelector('[data-owner-forest-viewport]').scrollIntoView({ block: 'center' });
      const later = document.querySelector('[data-homestead-start-later]');
      if (later?.getClientRects().length) later.click()`);
    await beforeOrbit?.();
    await switchView();
  };
  const orbitVisible = `document.querySelector('.forest-cliff-viewport')?.hidden === false`;

  const planVisible = `${orbitVisible} && document.querySelector('.forest-view-mode').textContent === 'Plan'`;
  if (process.env.FOREST_PRESENTATION === 'true') {
    const toggle = () => evaluate("document.querySelector('[data-forest-expand]').click()");
    const checkFit = async (width, height, expanded) => {
      await send('browsingContext.setViewport', { context, viewport: { width, height }, devicePixelRatio: 1 });
      await waitFor(`(() => {
        const viewport = document.querySelector('[data-owner-forest-viewport]');
        const rect = viewport.getBoundingClientRect();
        const header = document.querySelector('.site-header').getBoundingClientRect();
        const canvas = viewport.querySelector('.forest-cliff-viewport');
        const inside = selector => {
          const r = viewport.querySelector(selector).getBoundingClientRect();
          return r.width && r.left >= 0 && r.top >= header.bottom && r.right <= innerWidth && r.bottom <= innerHeight;
        };
        return rect.top >= header.bottom && rect.bottom <= innerHeight && canvas.width === canvas.clientWidth
          && canvas.height === canvas.clientHeight && inside('.forest-view-trigger') && inside('[data-forest-expand]')
          && inside('[data-owner-forest-more]') && (header.height === 0) === ${expanded}
          && (${expanded} ? rect.width === innerWidth && rect.height === innerHeight
            : rect.height >= innerHeight - header.height - 20);
      })()`);
      await capture(`forest-${expanded ? 'expanded' : 'page'}-${width}`);
    };
    await enterOrbit('', 402, 'terrain-orbit-home');
    await waitFor(orbitVisible);
    await checkFit(402, 874, false);
    await checkFit(667, 320, false);
    await evaluate("document.querySelector('.forest-view-trigger').click()");
    assert.ok(await evaluate(`(() => { const panel = document.querySelector(".forest-view-options");
      return panel.scrollHeight <= panel.clientHeight && panel.scrollWidth <= panel.clientWidth; })()`));
    await capture('forest-short-camera');
    await evaluate("document.querySelector('.forest-view-trigger').click()");
    await checkFit(874, 402, false);
    await toggle();
    await checkFit(874, 402, true);
    await evaluate(`document.querySelector('[data-owner-forest-more]').click();
      document.querySelector('.forest-navigation-picker summary').click();
      document.querySelector('[data-owner-forest-reset]').scrollIntoView({ block: 'nearest' })`);
    await capture('forest-expanded-navigation');
    await evaluate("document.querySelector('[data-owner-forest-more]').click()");
    await checkFit(402, 874, true);
    await navigate(`${base}/en/forest?fixture=terrain-orbit-home`);
    await waitFor(planVisible);
    await checkFit(1280, 820, true);
    assert.ok(await evaluate("!!document.querySelector('.forest-navigation-picker [data-owner-forest-reset]')"));
    await toggle();
    await checkFit(402, 874, false);
    assert.ok(await evaluate("!!document.querySelector('.owner-forest__actions [data-owner-forest-reset]')"));
    await toggle();
    await send('input.performActions', { context, actions: [{ type: 'key', id: 'keyboard',
      actions: [{ type: 'keyDown', value: '\uE00C' }, { type: 'keyUp', value: '\uE00C' }] }] });
    await waitFor(`!document.querySelector('[data-owner-forest-stage]').hasAttribute('data-immersive')`);
    console.log('PASS forest fits portrait and landscape, restores expanded view and exits to the page');
  }
  const readCamera = async () => JSON.parse(await evaluate(`(() => {
    const gl = document.querySelector('.forest-cliff-viewport').getContext('webgl');
    const program = gl.getParameter(gl.CURRENT_PROGRAM);
    const vector = key => Array.from(gl.getUniform(program, gl.getUniformLocation(program, key)));
    return JSON.stringify({ eye: vector('eye'), forward: vector('forward') });
  })()`));
  if (process.env.FOREST_TOUCH_ORBIT === 'true') {
    await enterOrbit('', 390, 'terrain-orbit-home');
    await waitFor(`${orbitVisible} && document.querySelector('.forest-view-mode').textContent === '3D'`);
    const [cx, cy] = JSON.parse(await evaluate(`(() => {
      const r = document.querySelector('[data-owner-forest-canvas]').getBoundingClientRect();
      return JSON.stringify([Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]);
    })()`));
    const gesture = (...paths) => send('input.performActions', { context, actions: paths.map(([x, y, dx, dy], i) => ({
      type: 'pointer', id: 'thumb' + i, parameters: { pointerType: 'touch' }, actions: [
        { type: 'pointerMove', x: cx + x, y: cy + y },
        // Firefox can coalesce simultaneous touch starts into one pointer event.
        ...Array.from({ length: paths.length }, (_, j) => i === j ? { type: 'pointerDown', button: 0 } : { type: 'pause', duration: 40 }),
        ...Array.from({ length: 6 }, (_, step) => paths.map((_, j) => i === j ? {
          type: 'pointerMove', x: cx + x + Math.round(dx * (step + 1) / 6),
          y: cy + y + Math.round(dy * (step + 1) / 6)
        } : { type: 'pause', duration: 24 })).flat(),
        { type: 'pause', duration: 350 },
        ...Array.from({ length: paths.length }, (_, j) => i === j ? { type: 'pointerUp', button: 0 } : { type: 'pause', duration: 40 })
      ]
    })) });
    const saved = () => evaluate(`localStorage.getItem('forest-position:${terrainSeed}')`);
    const before = await saved();
    const initial = await readCamera();
    await gesture([90, 0, -115, 36]);
    const turned = await readCamera();
    assert.notEqual(turned.forward[0], initial.forward[0]);
    assert.notEqual(turned.forward[1], initial.forward[1]);
    await gesture([80, -45, 0, -35], [80, 45, 0, 35]);
    const zoomed = await readCamera();
    assert.deepEqual(zoomed.forward, turned.forward);
    assert.ok(zoomed.eye[1] < turned.eye[1], 'Spreading fingers pulls the camera closer');
    await gesture([-85, 0, 25, 0], [85, 0, -25, 0]);
    const wider = await readCamera();
    assert.deepEqual(wider.forward, turned.forward);
    assert.ok(wider.eye[1] > zoomed.eye[1], 'Pinching across the midpoint zooms out');
    assert.equal(await saved(), before, 'Camera gestures leave the player in place');
    await gesture([-90, 0, 0, -60], [80, 0, 54, 0]);
    const walked = await readCamera();
    assert.notEqual(walked.forward[0], zoomed.forward[0]);
    await new Promise(resolve => setTimeout(resolve, 1100));
    assert.notEqual(await saved(), before, 'The movement thumb walks while the camera turns');
    await evaluate(`localStorage.removeItem('forest-position:${terrainSeed}')`);
    console.log('PASS 3D touch rotation, tilt, pinch and two-thumb walking');
  }
  if (process.env.FOREST_BRIDGE_REVIEW === 'true') {
    assert.equal(terrainGeneration, 4);
    for (const width of [1280, 390]) {
      const review = async mode => {
        await waitFor(`${orbitVisible} && document.querySelector('.forest-view-mode').textContent === '${mode}'`);
        for (let turn = 0; turn < 3; turn++) {
          if (turn) await evaluate(`document.querySelector('button[aria-label="Rotate right"]').click()`);
          await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))', true);
          await capture(`bridge-${mode}-${width}-${turn}`);
        }
      };
      await enterOrbit('', width, 'terrain-orbit-bridge', () => review('Plan'));
      await review('3D');
      await evaluate(`localStorage.removeItem('forest-position:${terrainSeed}')`);
    }
  }
  if (process.env.FOREST_SPATIAL_OWNER_BROWSER === 'true') {
    const position = `JSON.parse(localStorage.getItem('forest-position:${terrainSeed}'))`;
    const click = selector => evaluate(`document.querySelector('${selector}').click()`);
    const toolsOpen = `document.querySelector('[data-owner-forest-dock]').hasAttribute('data-spatial-open')`;
    const walk = async ms => send('input.performActions', { context, actions: [{ type: 'key', id: 'keyboard',
      actions: [{ type: 'keyDown', value: 'd' }, { type: 'pause', duration: ms }, { type: 'keyUp', value: 'd' }] }] });
    let selectedFloor = null;
    const projectWorld = async point => {
      const { x, y } = JSON.parse(await evaluate(`(async () => {
        const { buildCameraFocus, forestSpatialOrbit, ownerPlanView, OWNER_FOREST_ORBIT_DISTANCE, OWNER_FOREST_ORBIT_FOCUS_HEIGHT } = await import('/js/forest-spatial-view.js');
        const { projectCliffPoint } = await import('/js/forest-cliff-renderer.js');
        const canvas = document.querySelector('.forest-cliff-viewport');
        const rect = canvas.getBoundingClientRect();
        const dock = Math.min(rect.height * 0.65, rect.width < 700 ? 144 : 96);
        const player = { x: 0, y: 0, z: OWNER_FOREST_ORBIT_FOCUS_HEIGHT };
        const site = ${JSON.stringify(selectedFloor)};
        const focus = !site ? player : buildCameraFocus(player, site);
        const ground = () => ({ z: 0 });
        const plan = document.querySelector('.forest-view-mode').textContent === 'Plan'
          ? ownerPlanView(canvas, focus, ground) : null;
        const fit = site?.preview ? Math.min(1.15, Math.max(1, 1.2 * canvas.clientHeight / canvas.clientWidth)) : 1;
        const camera = plan?.camera ?? forestSpatialOrbit(focus, ground, Math.PI / 2, 0.45, OWNER_FOREST_ORBIT_DISTANCE * fit);
        const p = projectCliffPoint(canvas, camera, plan?.dockHeight ?? dock, ${JSON.stringify(point)});
        // Ramp choice arrows stay inside the canvas when a landing is offscreen.
        if (site?.preview) p.x = Math.max(26 / rect.width, Math.min(1 - 26 / rect.width, p.x));
        return JSON.stringify({ x: Math.round(rect.left + p.x * rect.width), y: Math.round(rect.top + p.y * rect.height) });
      })()`, true));
      return { x, y };
    };
    const tapWorld = async (point, pointerType, drag, hold = 0) => {
      const { x, y } = await projectWorld(point);
      const end = drag && await projectWorld(drag);
      await send('input.performActions', { context, actions: [{ type: 'pointer', id: pointerType,
        parameters: { pointerType }, actions: [
          { type: 'pointerMove', x, y }, { type: 'pointerDown', button: 0 },
          ...(hold ? [{ type: 'pause', duration: hold }] : []),
          ...(drag ? [{ type: 'pointerMove', ...end, duration: 160 }] : []),
          { type: 'pointerUp', button: 0 }
        ] }] });
    };
    const dragCanvas = async (pointerType, fraction) => {
      const [x, y] = JSON.parse(await evaluate(`(() => {
        const r = document.querySelector('[data-owner-forest-canvas]').getBoundingClientRect();
        return JSON.stringify([Math.round(r.left + r.width * ${fraction}), Math.round(r.top + r.height * 0.34)]);
      })()`));
      await send('input.performActions', { context, actions: [{ type: 'pointer', id: pointerType,
        parameters: { pointerType }, actions: [
          { type: 'pointerMove', x, y }, { type: 'pointerDown', button: 0 },
          { type: 'pointerMove', x: x + 60, y, duration: 160 }, { type: 'pause', duration: 220 },
          { type: 'pointerUp', button: 0 }
        ] }] });
    };
    for (const width of [1280, 390]) {
      construction = playBuild = undefined;
      if (width === 390) {
        await evaluate(`localStorage.removeItem('forest-position:${terrainSeed}')`);
        await addSpatialPiece('establish', { point: { x: 5000, y: 5000, z: 0 }, height: 48 });
      }
      const pointerType = width === 390 ? 'touch' : 'mouse';
      await enterOrbit('', width, 'terrain-orbit-spatial', async () => {
        await waitFor(planVisible);
        await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
        await capture(`owner-plan-default-${width}`);
        await tapWorld([-34, 22, 44], pointerType);
        await waitFor(`document.querySelector('[data-owner-forest-inspection-link]').getAttribute('href')?.includes('returnTree=${TREE}')`);
        await click('[data-owner-forest-inspection-close]');
      });
      await waitFor(orbitVisible);
      await tapWorld([-34, 22, 44], pointerType);
      await waitFor(`document.querySelector('[data-owner-forest-inspection-link]').getAttribute('href')?.includes('returnTree=${TREE}')`);
      await click('[data-owner-forest-inspection-close]');
      await click('[data-owner-forest-more]');
      await click('[data-forest-home-menu] summary');
      await capture('owner-home-menu-' + width);
      assert.equal(await evaluate(`(() => {
        const build = document.querySelector('[data-build-open]');
        const rect = build.getBoundingClientRect();
        return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === build;
      })()`), true, 'Build is reachable in the expanded Home menu');
      await click('[data-build-open]');
      assert.equal(await evaluate("document.querySelector('[data-build-shelter]') === null"), true);
      await click('[data-build-space]');
      await waitFor(`${toolsOpen} && ${orbitVisible}`);
      const count = "Number(document.querySelector('.play-build').dataset.floors)";
      const before = JSON.stringify(construction);
      await click('[data-play-tool="room"]');
      await tapWorld([68, 0, -32], pointerType);
      await waitFor(count + ' === 2');
      selectedFloor = { x: 68, y: -32, z: 48.25 };
      const painted = () => evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))', true);
      await painted();
      await tapWorld([68, 48, -32], pointerType);
      await waitFor(count + ' === 3');
      await click('[data-undo]');
      assert.equal(await evaluate(count), 2);
      await click('[data-redo]');
      assert.equal(await evaluate(count), 3);
      await click('[data-undo]');
      await click('[data-play-tool="wall"]');
      await painted();
      await tapWorld([68, 48, 8], pointerType);
      const status = "document.querySelector('[data-space-status]').textContent";
      await waitFor(status + ".includes('Hold to remove')");
      await painted();
      await tapWorld([68, 62, 8], pointerType);
      await waitFor(status + ".includes('Hold this wall')");
      assert.ok(await evaluate(`(() => {
        const canvas = document.querySelector('[data-owner-forest-canvas]');
        const options = { bubbles: true, cancelable: true, pointerType: 'touch' };
        const targets = [canvas, ...['[data-forest-expand] svg', '.forest-view-mode', '[data-play-tool] svg',
          '[data-undo]', '[data-redo]', '[data-play-hint]', '[data-space-done]', '[data-play-open]']
          .map(selector => document.querySelector(selector))];
        return targets.every(target => target && getComputedStyle(target).userSelect === 'none'
          && !target.dispatchEvent(new PointerEvent('contextmenu', options))
          && !target.dispatchEvent(new Event('selectstart', options)));
      })()`), 'Long presses leave the canvas and game controls unselected');
      await tapWorld([68, 62, 8], pointerType, null, 750);
      await waitFor(status + ".includes('Wall removed')");
      assert.equal(await evaluate(count), 2);
      await click('[data-undo]');
      const saved = "document.querySelector('[data-play-save]').textContent === 'Saved'";
      await waitFor(saved);
      assert.ok(playBuild.layout.pieces.some(([kind]) => kind === 'wall'));
      await click('[data-redo]');
      await waitFor(saved);
      assert.ok(!playBuild.layout.pieces.some(([kind]) => kind === 'wall'));
      await painted();
      await tapWorld([68, 48, -32], pointerType, null, 750);
      await waitFor(count + ' === 1 && ' + saved);
      assert.equal(playBuild.layout.pieces.length, 1);
      await click('[data-undo]');
      await waitFor(count + ' === 2');
      await click('[data-play-tool="slope"]');
      await painted();
      const previewRamp = async () => {
        selectedFloor = { x: 68, y: -32, z: 48.25 };
        await painted();
        await tapWorld([28, 48, -32], pointerType);
        await waitFor(status + ".includes('Tap away')");
        selectedFloor = { x: -172, y: -32, z: 48.25, preview: true };
        await painted();
        assert.equal(await evaluate(count), 2);
      };
      await waitFor(saved);
      const beforePreview = playBuild.revision;
      await previewRamp();
      await capture(`owner-ramp-choices-${width}`);
      await tapWorld([0, 48, -32], pointerType);
      await waitFor('!' + status + ".includes('Tap away')");
      assert.equal(playBuild.revision, beforePreview);
      await previewRamp();
      await tapWorld([-172, 96.25, -32], pointerType);
      await waitFor(count + ' === 3 && ' + saved);
      assert.ok(playBuild.layout.pieces.some(([kind, , , , , rise]) => kind === 'ramp' && rise === 1));
      await click('[data-undo]');
      await waitFor(count + ' === 2 && ' + saved);
      await previewRamp();
      await tapWorld([-172, 0.25, -32], pointerType);
      selectedFloor = null;
      await waitFor(count + ' === 3');
      await painted();
      await capture(`owner-spatial-target-${width}`);
      const cameraBeforeDrag = await readCamera();
      await dragCanvas(pointerType, 0.65);
      await painted();
      assert.notDeepEqual((await readCamera()).forward, cameraBeforeDrag.forward);
      assert.equal(await evaluate(count), 3);
      assert.equal(JSON.stringify(construction), before);
      await switchView();
      await waitFor(`${orbitVisible} && document.querySelector('.forest-view-mode').textContent === 'Plan'`);
      await click('.forest-view-trigger');
      await click('button[aria-label="Rotate right"]');
      await click('.forest-view-trigger');
      await painted();
      await capture(`owner-spatial-plan-${width}`);
      const planBeforeDrag = await readCamera();
      await dragCanvas(pointerType, 0.65);
      await painted();
      assert.notDeepEqual((await readCamera()).forward, planBeforeDrag.forward);
      assert.equal(await evaluate(count), 3);
      await click('[data-space-done]');
      await waitFor(`!(${toolsOpen}) && ${planVisible}`);
      await painted();
      await capture(`owner-plan-explore-${width}`);
      await waitFor("document.querySelector('[data-play-open]').getClientRects().length > 0");
      await click('[data-play-open]');
      await waitFor(`${toolsOpen} && ${planVisible}`);
      await switchView();
      await waitFor(`${orbitVisible} && document.querySelector('.forest-view-mode').textContent === '3D'`);
      await click('[data-space-done]');
      await waitFor(`!(${toolsOpen}) && ${orbitVisible}`);
      await waitFor(saved);
      assert.equal(playBuild.layout.version, 2);
      assert.ok(playBuild.layout.pieces.some(([kind, , , level]) => kind === 'tower' && level === 8));
      assert.ok(playBuild.layout.pieces.some(([kind, , , , , rise]) => kind === 'ramp' && rise === -1));
      await enterOrbit('', width, 'terrain-orbit-spatial', () => waitFor(planVisible));
      await waitFor(orbitVisible);
      assert.equal(await evaluate(count), 3, 'Saved floors return from the owner record');
      await painted();
      const playerCamera = await readCamera();
      await click('[data-play-open]');
      await waitFor(toolsOpen);
      await painted();
      assert.deepEqual(await readCamera(), playerCamera, 'Opening Build keeps the camera on the player');
      const [x, y, z] = playBuild.layout.origin;
      await tapWorld([x - 90, z + 33, y], pointerType);
      await painted();
      const selectedCamera = await readCamera();
      assert.notDeepEqual(selectedCamera, playerCamera, 'Selecting a ramp frames the work site');
      selectedFloor = { x: x - 240, y, z };
      await tapWorld([x - 90, z + 33, y], pointerType, null, 750);
      await waitFor(status + ".includes('Ramp removed') && " + saved);
      await painted();
      assert.deepEqual(await readCamera(), selectedCamera, 'Removing a ramp preserves stationary framing');
      assert.equal(await evaluate(count), 3, 'Removing a ramp keeps its landing');
      assert.ok(!playBuild.layout.pieces.some(([kind]) => kind === 'ramp'));
      selectedFloor = null;
      const revision = playBuild.revision;
      if (pointerType === 'touch') await dragCanvas(pointerType, 0.2);
      else await walk(300);
      await waitFor(`${position}?.worldX > 0 && ${toolsOpen}`);
      await new Promise(resolve => setTimeout(resolve, 350));
      const walkingCamera = await readCamera();
      assert.ok(walkingCamera.eye[0] > playerCamera.eye[0]);
      assert.deepEqual(walkingCamera.forward, playerCamera.forward);
      assert.equal(playBuild.revision, revision);
      await click('[data-space-done]');
      await painted();
      assert.deepEqual(await readCamera(), walkingCamera, 'Walking already returned the camera to the avatar');
      await evaluate(`localStorage.removeItem('forest-position:${terrainSeed}')`);
      // Compact worlds extend by one incline, then place a separate landing.
      playBuild = { revision: 1, layout: { version: 3, origin: [0, 0, 0.25],
        focus: 0, pieces: [['floor', 0, 0, 0, 0]] } };
      await enterOrbit('', width, 'terrain-orbit-spatial', () => waitFor(planVisible));
      await waitFor(orbitVisible);
      await click('[data-play-open]');
      await waitFor(toolsOpen);
      await click('[data-play-tool="slope"]');
      await painted();
      await tapWorld([0, 0.25, 0], pointerType);
      selectedFloor = { x: 0, y: 0, z: 0.25 };
      await painted();
      await tapWorld([-20, 0.25, 0], pointerType);
      await waitFor(status + ".includes('Floor to land') && " + saved);
      assert.equal(await evaluate(count), 1);
      assert.equal(playBuild.layout.pieces[1][0], 'short-ramp');
      selectedFloor = { x: -40, y: 0, z: 6.25 };
      await click('[data-play-tool="tile"]');
      await painted();
      await tapWorld([-60, 12.25, 0], pointerType);
      await waitFor(count + ' === 2 && ' + saved);
      assert.deepEqual(playBuild.layout.pieces[2].slice(0, 4), ['floor', -2, 0, 2]);
      // Cap the landing from a wall without adding a tower.
      selectedFloor = { x: -80, y: 0, z: 12.25 };
      await click('[data-play-tool="wall"]');
      await painted();
      await tapWorld([-80, 12.25, 20], pointerType);
      await waitFor(saved);
      await click('[data-play-tool="tile"]');
      await painted();
      await tapWorld([-80, 36.25, 20], pointerType);
      await waitFor(status + ".includes('at wall top')");
      selectedFloor = { x: -80, y: 20, z: 36.25 };
      await painted();
      await tapWorld([-80, 60.25, 0], pointerType);
      await waitFor(count + ' === 3 && ' + saved);
      assert.deepEqual(playBuild.layout.pieces.at(-1), ['floor', -2, 0, 10, 0]);
      selectedFloor = null;
      // Give the separate traversal fixture an unobstructed approach.
      playBuild = undefined;
      await buildSpatialFixture();
      await enterOrbit('', width, 'terrain-orbit-spatial', () => waitFor(planVisible));
      await waitFor(orbitVisible);
      for (let step = 0; step < 18 && !await evaluate(`${position}?.worldZ >= 24`); step++) await walk(280);
      await waitFor(`${position}?.worldZ === 24 && ${position}.support !== 'ground'`)
        .catch(async error => { throw new Error(await evaluate(`JSON.stringify(${position})`), { cause: error }); });
      await capture(`owner-spatial-standing-${width}`);
      const sit = '[data-space-sit]';
      await waitFor(`document.querySelector('${sit}')?.getClientRects().length > 0`);
      await click(sit);
      await waitFor(`document.querySelector('${sit}').textContent === 'Stand up' && ${orbitVisible}`);
      await capture(`owner-spatial-seat-${width}`);
      await click(sit);
      await enterOrbit('', width, 'terrain-orbit-spatial', () => waitFor(planVisible));
      await waitFor(orbitVisible);
      assert.ok(construction.spatial.benches.length);
      await waitFor(`document.querySelector('${sit}')?.getClientRects().length > 0`);
      const priorRevision = construction.revision;
      await click('[data-space-pack-bench]');
      await waitFor(toolsOpen);
      await click('[data-space-done]');
      assert.equal(construction.revision, priorRevision);
    }
    await evaluate(`localStorage.removeItem('forest-position:${terrainSeed}')`);
    await navigate(`${base}/en/forest?fixture=terrain-orbit-home`);
    await waitFor(planVisible);
    await click('.forest-view-trigger');
    await click('button[aria-label="Zoom in"]');
    await click('.forest-view-trigger');
    await evaluate("document.querySelector('[data-owner-forest-viewport]').focus()");
    // The navigation arrow reports camera rotation independently of the rendered scene.
    await waitFor(`document.querySelector('[data-forest-navigation-destination] option[value="home"]')`);
    await evaluate(`document.querySelector('[data-forest-navigation-destination]').value = 'home';
      document.querySelector('[data-forest-navigation-destination]').dispatchEvent(new Event('change'));
      document.querySelector('[data-forest-navigation-go]').click()`);
    const bearing = "parseFloat(document.querySelector('[data-forest-navigation-arrow]').style.transform.slice(7))";
    await waitFor(`Number.isFinite(${bearing})`);
    const center = JSON.parse(await evaluate(`(() => {
      const r = document.querySelector('.forest-cliff-viewport').getBoundingClientRect();
      return JSON.stringify([Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2 - 75)]);
    })()`));
    for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const start = { x: center[0] + 84 * x, y: center[1] + 84 * y };
      const end = { x: start.x - 28 * y, y: start.y + 28 * x };
      const before = await evaluate(bearing);
      for (const clockwise of [true, false]) {
        await send('input.performActions', { context, actions: [{ type: 'pointer', id: 'mouse',
          parameters: { pointerType: 'mouse' }, actions: [
            { type: 'pointerMove', ...(clockwise ? start : end) }, { type: 'pointerDown', button: 0 },
            { type: 'pointerMove', ...(clockwise ? end : start), duration: 120 }, { type: 'pointerUp', button: 0 }
          ] }] });
        await waitFor(clockwise ? `${bearing} > ${before} + 5` : `Math.abs(${bearing} - ${before}) < 1`);
      }
    }
    console.log('PASS Plan rotates clockwise and counterclockwise from all four sides');
    await walk(340);
    await waitFor(`${position}?.worldX > 0 && ${position}.worldY < 0 && ${planVisible}`);
    await enterOrbit('forestView=classic', 1280, 'terrain-orbit-home', async () => {
      assert.equal(await evaluate("document.querySelector('.forest-view-mode').textContent"), '2D');
      assert.equal(await evaluate(orbitVisible), false);
    });
    await waitFor(orbitVisible);
    await navigate(`${base}/en/forest?fixture=terrain-orbit-home&legacy=1`);
    await waitFor(`document.querySelector('[data-build-open]')?.hidden === false`);
    await click('[data-owner-forest-more]');
    await click('[data-forest-home-menu] summary');
    await click('[data-build-open]');
    await waitFor(`document.querySelector('[data-build-shelter]')?.getClientRects().length > 0`);
    assert.equal(await evaluate("document.querySelector('[data-build-space]') === null"), true);
    console.log('PASS Shelter is available only when spatial construction is off');
    console.log('PASS owner orbit inspects a generated writing tree, saves and restores floors and ramps, traverses a deck, sits and restores elevated position');
    await evaluate(`localStorage.removeItem('forest-position:${terrainSeed}')`);
  }

  if (process.env.FOREST_TANSY_BROWSER === 'true') {
    construction = playBuild = undefined;
    const position = `JSON.parse(localStorage.getItem('forest-position:${terrainSeed}'))`;
    const travelerControl = name => `[data-forest-traveler-${name}]`;
    const travelerOpen = `document.querySelector('${travelerControl('dialog')}').open`;
    const talkVisible = `!document.querySelector('${travelerControl('talk')}').hidden`;
    const viewportSelector = '[data-owner-forest-viewport]';
    const viewportFocused = `document.activeElement.matches('${viewportSelector}')`;
    const click = selector => evaluate(`document.querySelector('${selector}').click()`);
    const holdKeys = (keys, duration = 50) => send('input.performActions', { context,
      actions: [{ type: 'key', id: 'keyboard', actions: [
        ...keys.map(value => ({ type: 'keyDown', value })), { type: 'pause', duration },
        ...keys.map(value => ({ type: 'keyUp', value }))
      ] }] });
    const touch = async (selector, dx = 0, dy = 0) => {
      // Let Firefox present changed dialogue controls before sending the next tap.
      if (!dx && !dy) await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))', true);
      const { x, y } = JSON.parse(await evaluate(`(() => {
        const rect = document.querySelector('${selector}').getBoundingClientRect();
        return JSON.stringify({ x: Math.round(rect.left + rect.width * ${dx || dy ? 0.25 : 0.5}), y: Math.round(rect.top + rect.height / 2) });
      })()`));
      await send('input.performActions', { context, actions: [{ type: 'pointer', id: 'touch',
        parameters: { pointerType: 'touch' }, actions: [
          { type: 'pointerMove', x, y }, { type: 'pointerDown', button: 0 },
          ...(dx || dy ? [{ type: 'pointerMove', x: x + dx, y: y + dy, duration: 70 }, { type: 'pause', duration: 240 }] : []),
          { type: 'pointerUp', button: 0 }
        ] }] });
    };
    for (const width of [1280, 390, 320]) {
      const mobile = width < 600;
      if (mobile) await evaluate(`localStorage.removeItem('forest-position:${terrainSeed}')`);
      await enterOrbit('', width, 'terrain-orbit-tansy', async () => {
        await waitFor(planVisible);
        const states = await evaluate(`new Promise(resolve => {
          const canvas = document.querySelector('[data-owner-forest-canvas]');
          const cursors = new Set([getComputedStyle(canvas).cursor]);
          const observer = new MutationObserver(() => cursors.add(getComputedStyle(canvas).cursor));
          observer.observe(canvas.parentElement, { attributes: true, attributeFilter: ['class'] });
          setTimeout(() => { observer.disconnect(); resolve(JSON.stringify([...cursors])); }, 180);
        })`, true);
        assert.deepEqual(JSON.parse(states), ['grab'], 'The Plan canvas keeps its normal cursor before a clearing is claimed');
        assert.equal(await evaluate(`document.querySelector('[data-build-open]').hidden`), false);
      });
      await waitFor(orbitVisible);
      if (mobile) {
        const more = '[data-owner-forest-more]';
        const clearing = '[data-homestead-start-action]';
        const clearingVisible = `document.querySelector('${clearing}').getClientRects().length > 0`;
        assert.equal(await evaluate(clearingVisible), false, 'The clearing offer uses no scene space while More is closed');
        await touch(more);
        await capture('owner-menu-' + width);
        await touch('.forest-navigation-picker summary');
        await touch('[data-forest-home-menu] summary');
        await waitFor(clearingVisible);
        await waitFor(`document.querySelector('[data-build-open]').getClientRects().length > 0`);
        assert.equal(await evaluate("document.querySelector('.forest-navigation-picker').open"), false);
        assert.equal(await evaluate(`document.querySelector('${clearing}').innerText`), 'Find a home clearing');
        if (width === 390) {
          await capture('clearing-in-more-390');
          await touch(clearing);
          await waitFor(`document.querySelector('[data-homestead-start-copy]').innerText.includes('Could not look') && ${clearingVisible}`);
          await touch(clearing);
          await waitFor(`!(${clearingVisible}) && ${viewportFocused}`);
          await touch(more);
          await touch('[data-forest-home-menu] summary');
          assert.equal(await evaluate(`document.querySelector('${clearing}').innerText`), 'Make my clearing');
        }
        await touch(more);
        await waitFor(`!(${clearingVisible})`);
      }
      assert.equal(await evaluate(talkVisible), false, 'Tansy starts outside conversation range');
      await waitFor(`document.querySelector('[data-forest-navigation-destination] option[value="tansy"]')`);
      await evaluate(`const destination = document.querySelector('[data-forest-navigation-destination]');
        destination.value = 'tansy'; destination.dispatchEvent(new Event('change'));`);
      await click('[data-forest-navigation-go]');
      let dx, dy;
      for (let step = 0; step < 18 && !await evaluate(talkVisible); step++) {
        const bearing = await evaluate(`document.querySelector('[data-forest-navigation-arrow]').getAttribute('aria-label')`);
        dx = Number(bearing.includes('east')) - Number(bearing.includes('west'));
        dy = Number(bearing.includes('south')) - Number(bearing.includes('north'));
        if (mobile) await touch('[data-owner-forest-canvas]', dx * 65, dy * 65);
        else await holdKeys([dx > 0 ? 'd' : dx < 0 ? 'a' : null, dy > 0 ? 's' : dy < 0 ? 'w' : null].filter(Boolean), 260);
      }
      await waitFor(talkVisible);
      // Walking positions are persisted at most once per second.
      await new Promise(resolve => setTimeout(resolve, 1100));
      const before = JSON.parse(await evaluate(`JSON.stringify(${position})`));
      await capture(`tansy-orbit-${width}`);
      if (mobile) await touch(travelerControl('talk'));
      else await holdKeys(['t']);
      await waitFor(`${travelerOpen} && ${orbitVisible}`);
      const greeting = await evaluate(`document.querySelector('${travelerControl('line')}').textContent`);
      assert.match(greeting, width === 320 ? /canopy inspector/ : /Name’s Tansy Rook/);
      await capture(`tansy-orbit-dialogue-${width}`);
      if (mobile) {
        const metrics = JSON.parse(await evaluate(`(() => {
          const dialog = document.querySelector('${travelerControl('dialog')}');
          const height = dialog.getBoundingClientRect().height;
          const buttons = [...dialog.querySelectorAll('button')].filter(button => button.getClientRects().length);
          return JSON.stringify({ fraction: height / dialog.parentElement.clientHeight,
            fits: dialog.scrollHeight <= dialog.clientHeight && dialog.scrollWidth <= dialog.clientWidth,
            labels: buttons.map(button => button.innerText),
            rows: new Set(buttons.slice(1).map(button => button.offsetTop)).size,
            targets: buttons.every(button => button.offsetHeight >= 44 && button.offsetWidth >= 44) });
        })()`));
        assert.ok(metrics.fraction <= 0.45 && metrics.fits, JSON.stringify(metrics));
        assert.deepEqual(metrics.labels, width === 390
          ? ['Leave', 'Ask about her cart', 'Ask about nearby trails', 'Ask where fruit grows']
          : ['Leave', 'Ask about nearby trails', 'Ask where fruit grows', 'Take the frame']);
        assert.equal(metrics.targets, true);
        assert.ok(metrics.rows <= 2, 'Greeting choices fit in two rows');
      } else {
        assert.equal(await evaluate(`document.querySelector('${travelerControl('ask')}').innerText`), 'Did you make that canopy?');
      }
      const retreatKeys = [dx > 0 ? 'a' : dx < 0 ? 'd' : null, dy > 0 ? 'w' : dy < 0 ? 's' : null].filter(Boolean);
      if (width === 1280) {
        await holdKeys(retreatKeys, 300);
        assert.deepEqual(JSON.parse(await evaluate(`JSON.stringify(${position})`)), before, 'Dialogue pauses walking');
        await holdKeys(['\uE00C']);
        await waitFor(`!(${travelerOpen}) && ${orbitVisible} && ${viewportFocused}`);
        await switchView();
        await waitFor(planVisible);
        await holdKeys(['t']);
        await waitFor(`${travelerOpen} && ${planVisible}`);
        await capture(`owner-plan-tansy-${width}`);
        await holdKeys(['\uE00C']);
        await waitFor(`!(${travelerOpen}) && ${viewportFocused}`);
        await switchView();
        await waitFor(orbitVisible);
      } else {
        await touch(travelerControl('road'));
        await waitFor(`document.querySelector('${travelerControl('line')}').innerText.includes('Amber Clearing')`);
        await touch(travelerControl('exit'));
        if (width === 390) {
          await waitFor(`!(${travelerOpen}) && ${viewportFocused}`);
          await touch(travelerControl('talk'));
          await waitFor(travelerOpen);
          await touch(travelerControl('ask'));
          await waitFor(`document.querySelector('${travelerControl('line')}').innerText.includes('Every patch')`);
          await touch(travelerControl('finish'));
        }
      }
      await waitFor(`!(${travelerOpen}) && ${orbitVisible} && ${viewportFocused}`);
      if (mobile) await touch('[data-owner-forest-canvas]', -dx * 65, -dy * 65);
      else await holdKeys(retreatKeys, 300);
      await waitFor(`(${before.worldX} - ${position}.worldX) * ${dx} +
        (${before.worldY} - ${position}.worldY) * ${dy} > 4 && ${orbitVisible}`);
    }
    assert.equal(travelerFacts.tansyIntroduced, true);
    console.log('PASS owner orbit dialogue, saved introduction, compact touch controls and Build before claiming a clearing');
  }

  const reviewTrees = process.env.FOREST_TREE_REVIEW === 'true';
  const reviewOrbit = process.env.FOREST_ORBIT_BROWSER === 'true';
  const tap = async (point, pointerType, turn = 0) => {
    const { x, y } = JSON.parse(await evaluate(`(async () => {
      const { forestSpatialOrbit, OWNER_FOREST_ORBIT_DISTANCE, OWNER_FOREST_ORBIT_FOCUS_HEIGHT } = await import('/js/forest-spatial-view.js');
      const { projectCliffPoint } = await import('/js/forest-cliff-renderer.js');
      const { spawn } = JSON.parse(document.querySelector('#owner-forest-bootstrap').textContent).returnDestination;
      const canvas = document.querySelector('.forest-cliff-viewport');
      const rect = canvas.getBoundingClientRect();
      const dock = Math.min(rect.height * 0.65, rect.width < 700 ? 144 : 96);
      const camera = forestSpatialOrbit({ x: spawn.worldX, y: spawn.worldY, z: OWNER_FOREST_ORBIT_FOCUS_HEIGHT },
        () => ({ z: 0 }), Math.PI / 2 + ${turn}, 0.45, OWNER_FOREST_ORBIT_DISTANCE);
      const projected = projectCliffPoint(canvas, camera, dock, ${JSON.stringify(point)});
      return JSON.stringify({ x: Math.round(rect.left + projected.x * rect.width), y: Math.round(rect.top + projected.y * rect.height) });
    })()`, true));
    await send('input.performActions', { context, actions: [{ type: 'pointer', id: pointerType,
      parameters: { pointerType }, actions: [
        { type: 'pointerMove', x, y }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }
      ] }] });
  };
  if (reviewTrees) {
    const reduced = await send('script.addPreloadScript', { functionDeclaration: `() => {
      const native = window.matchMedia.bind(window);
      window.matchMedia = query => {
        const media = native(query);
        if (query.includes('prefers-reduced-motion')) Object.defineProperty(media, 'matches', { value: true });
        return media;
      };
    }` });
    for (const width of [1280, 390]) {
      const name = `grove-${width}`;
      await enterOrbit(`returnTree=${TREE}`, width, 'terrain-orbit-grove', async () => {
        await waitFor(planVisible);
        await capture(`${name}-plan`);
      });
      await waitFor(`${orbitVisible} && document.querySelector('.forest-view-mode').textContent === '3D'`);
      await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))', true);
      await capture(`${name}-orbit`);
      await tap([target.worldX, 14, target.worldY], width === 390 ? 'touch' : 'mouse');
      await waitFor(`document.querySelector('[data-owner-forest-inspection-link]').getAttribute('href')?.includes('returnTree=${TREE}')`);
    }
    console.log('PASS Pixel Woodland writing trees in Plan and Orbit');
    await send('script.removePreloadScript', { script: reduced.script });
  }
  if (reviewOrbit) {
    await enterOrbit(`returnTree=${TREE}`, 1280);
    await waitFor(orbitVisible);
    const seam = JSON.parse(await evaluate(`(async () => {
      const { createCliffRenderer } = await import('/js/forest-cliff-renderer.js');
      const { forestSpatialOrbit } = await import('/js/forest-spatial-view.js');
      const { ownerOrbitGroundWindow } = await import('/js/owner-forest-orbit-ground.js');
      const { createForestHumanoidMotion } = await import('/js/forest-humanoid.js');
      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:absolute;left:-1000px;width:400px;height:300px';
      document.body.append(canvas);
      const renderer = createCliffRenderer(canvas);
      const gl = canvas.getContext('webgl');
      const bufferData = gl.bufferData.bind(gl);
      let uploads = 0;
      gl.bufferData = (target, data, usage) => {
        if (usage === gl.STATIC_DRAW && data.length) uploads++;
        bufferData(target, data, usage);
      };
      const height = ({ worldX, worldY }) => 18 * Math.sin(worldX / 140) + 11 * Math.sin(worldY / 90);
      const player = { worldX: 0, worldY: 80 };
      const pose = { reducedMotion: true, motion: createForestHumanoidMotion() };
      const paint = worldX => {
        const { origin, tiles } = ownerOrbitGroundWindow({ worldX, worldY: player.worldY });
        const cliff = {
          origin, limits: { left: 0, right: 0, low: 0, high: 0 },
          local: p => ({ u: p.x - origin.x, v: p.y - origin.y }),
          sample: (u, v) => height({ worldX: u + origin.x, worldY: v + origin.y })
        };
        const edge = { natural: true, cliff };
        renderer.build(edge, 48, [], [], 'orbit-seam', [], undefined, {
          owner: { terrain: { streams: [], bridges: [] } }, groundTiles: tiles, reliefHeight: height,
          members: [], panels: [], benches: []
        });
        const camera = forestSpatialOrbit({ x: player.worldX, y: player.worldY, z: 40 }, () => ({ z: 0 }), 1.7, 0.45, 235);
        camera.eye[0] -= origin.x;
        camera.eye[2] -= origin.y;
        renderer.render(edge, player, camera, pose, {});
        const pixels = new Uint8Array(canvas.width * canvas.height * 4);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return pixels;
      };
      const west = paint(-1), initialUploads = uploads;
      const east = paint(1);
      canvas.remove();
      const solid = west.filter((value, i) => i % 4 === 3 && value === 255).length;
      const changed = east.filter((value, i) => Math.abs(west[i] - value) > 2).length;
      return JSON.stringify({ initialUploads, changed, solid, added: uploads - initialUploads });
    })()`, true));
    assert.equal(seam.initialUploads, 25);
    assert.equal(seam.added, 5, 'One crossing uploads only the entering strip of ground');
    assert.ok(seam.solid > 10000 && seam.changed === 0, `Overlapping ground survives camera rebasing ${JSON.stringify(seam)}`);
    console.log('PASS the terrain stays visually stable across a signed orbit origin shift with five new tile uploads');
    await evaluate(`document.querySelector('.forest-view-trigger').click()`);
    const sceneFrame = () => send('browsingContext.captureScreenshot', { context });
    const frame = await sceneFrame();
    await evaluate(`document.querySelector('button[aria-label="Rotate right"]').click();
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`, true);
    assert.notEqual((await sceneFrame()).data, frame.data, 'Orbit changes the rendered view');
    await evaluate(`document.querySelector('button[aria-label="Rotate left"]').click();
      document.querySelector('.forest-view-trigger').click()`);
    await tap([-1500, 55, 1500], 'mouse');
    await waitFor(`document.querySelector('[data-owner-forest-inspection-link]').getAttribute('href')?.includes('returnTree=${TREE}')`);
    const post = await evaluate(`document.querySelector('[data-owner-forest-inspection-link]').getAttribute('href')`);
    await navigate(base + post);
    const back = await evaluate(`document.querySelector('.block-forest-return a').getAttribute('href')`);
    assert.equal(back, `/en/forest?returnTree=${TREE}`);
    await navigate(base + back);
    await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
    assert.equal(await evaluate(`document.querySelector('.forest-spatial-view') === null`), true);
    await enterOrbit(`returnMarker=${MARKER}`, 390);
    await waitFor(orbitVisible);
    await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
    await evaluate(`document.querySelector('.forest-view-trigger').click();
      for (let i = 0; i < 3; i++) document.querySelector('button[aria-label="Rotate right"]').click();
      document.querySelector('.forest-view-trigger').click();
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`, true);
    await tap([-1420, 24, 1500], 'touch', 0.72);
    await waitFor(`document.querySelector('[data-owner-forest-marker-writing-link]').getAttribute('href')?.includes('returnMarker=${MARKER}')`);
    await evaluate(`document.querySelector('[data-owner-forest-marker-close]').click()`);
    const position = `JSON.parse(localStorage.getItem('forest-position:${terrainSeed}'))`;
    await send('input.performActions', { context, actions: [{ type: 'key', id: 'keyboard', actions: [
      { type: 'keyDown', value: '\uE014' }, { type: 'pause', duration: 500 }, { type: 'keyUp', value: '\uE014' }
    ] }] });
    await waitFor(`${position}?.worldX > -1405`);
    assert.ok(await evaluate(`${position}.worldY > 1528`), 'Walking follows the rotated camera');
    await navigate(`${base}/en/forest?fixture=terrain-orbit`);
    await waitFor(`document.querySelector('[data-owner-forest-status]').textContent.includes('1 writing trees')`);
    assert.ok(requests[0].includes('-3:2'), 'Ordinary reentry loads the last walking position');
    const preload = await send('script.addPreloadScript', { functionDeclaration: `() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl' ? null : getContext.call(this, type, ...args);
      };
    }` });
    await enterOrbit(`returnTree=${TREE}`, 1280);
    await waitFor(`document.querySelector('.forest-spatial-view [role="status"]').textContent.includes('unavailable')`);
    assert.equal(await evaluate(orbitVisible), false);
    await evaluate(`document.querySelector('[data-owner-forest-inspect]').click()`);
    await waitFor(`document.querySelector('[data-owner-forest-inspection-link]').getAttribute('href')?.includes('returnTree=${TREE}')`);
    await send('script.removePreloadScript', { script: preload.script });
    await evaluate(`localStorage.removeItem('forest-position:${terrainSeed}')`);
    await enterOrbit(`returnTree=${TREE}`, 1280, 'terrain-orbit-home');
    await waitFor(orbitVisible);
    await evaluate(`document.querySelector('[data-build-open]').click();
      document.querySelector('[data-build-space]').click()`);
    await waitFor(`document.querySelector('[data-owner-forest-dock]').hasAttribute('data-spatial-open') && ${orbitVisible}`);
    await evaluate(`document.querySelector('[data-space-done]').click()`);
    await waitFor(orbitVisible);
    console.log('PASS the Timber tools open and close in the owner orbit');
    const windPreload = await send('script.addPreloadScript', { functionDeclaration: `() => {
      const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
      let reduced = false;
      Object.defineProperty(motion, 'matches', { get: () => reduced });
      const nativeMatch = window.matchMedia.bind(window);
      window.matchMedia = query => query === motion.media ? motion : nativeMatch(query);
      window.reduceGroveMotion = () => { reduced = true; motion.dispatchEvent(new Event('change')); };
      const wind = window.groveWind = { frames: 0, uploads: 0 };
      const uniforms = new WeakSet();
      const { getUniformLocation, uniform3fv, bufferData } = WebGLRenderingContext.prototype;
      WebGLRenderingContext.prototype.getUniformLocation = function (program, name) {
        const location = getUniformLocation.call(this, program, name);
        if (location && name === 'windPhase') uniforms.add(location);
        return location;
      };
      WebGLRenderingContext.prototype.uniform3fv = function (location, data) {
        if (uniforms.has(location)) wind.frames++;
        return uniform3fv.call(this, location, data);
      };
      WebGLRenderingContext.prototype.bufferData = function (target, data, usage) {
        if (usage === this.STATIC_DRAW) wind.uploads++;
        return bufferData.call(this, target, data, usage);
      };
    }` });
    await enterOrbit(`returnTree=${TREE}`, 1440, 'terrain-orbit-grove', () => capture('writing-trees-plan'));
    await waitFor(orbitVisible);
    await waitFor(`window.groveWind.frames >= 8`);
    const windFrame = (await sceneFrame()).data;
    const uploads = await evaluate('window.groveWind.uploads');
    const frames = await evaluate('window.groveWind.frames');
    await waitFor(`window.groveWind.frames >= ${frames + 12}`);
    assert.ok((await sceneFrame()).data !== windFrame, 'Idle 3D foliage moves with the wind');
    assert.equal(await evaluate('window.groveWind.uploads'), uploads, 'Wind does not rebuild static geometry');
    await capture('writing-trees-orbit');
    const { placement, asset } = orbitGroveAssets()[1];
    const [, x, height, depth] = asset.spatial.branches.find(branch => branch[2] > 24);
    await tap([placement.worldX + x, height, placement.worldY + depth], 'mouse');
    await waitFor(`document.querySelector('[data-owner-forest-inspection-link]').getAttribute('href')?.includes('returnTree=${TREE}')`);
    if (process.env.FOREST_RETURN_SCREENSHOT_DIR) {
      await evaluate(`document.querySelector('[data-owner-forest-inspection-close]').click();
        document.querySelector('.forest-view-trigger').click();
        for (let i = 0; i < 4; i++) document.querySelector('button[aria-label="Rotate right"]').click();
        document.querySelector('.forest-view-trigger').click();
        new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`, true);
      await capture('writing-trees-orbit-turned');
    }
    await evaluate(`window.reduceGroveMotion();
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`, true);
    const resting = await evaluate('window.groveWind.frames');
    await evaluate(`new Promise(resolve => setTimeout(() => resolve(true), 500))`, true);
    assert.equal(await evaluate('window.groveWind.frames'), resting, 'Reduced motion stops wind updates');
    await send('script.removePreloadScript', { script: windPreload.script });
    console.log('PASS 3D wind moves foliage on idle frames, reuses the mesh and respects reduced motion');
    console.log('PASS the generated 3D writing tree opens the same post as its 2D sprite');
    console.log('PASS owner orbit camera, mouse tree inspection, writing return, touch marker inspection, walking resume and 2D fallback');
  }

  if (terrainGeneration === 4) {
    const preload = await send('script.addPreloadScript', { functionDeclaration: `() => {
      const nativeMatch = window.matchMedia.bind(window);
      window.matchMedia = query => {
        const result = nativeMatch(query);
        if (query === '(prefers-reduced-motion: reduce)') Object.defineProperty(result, 'matches', { value: true });
        return result;
      };
    }` });
    await navigate(`${base}/en/forest?fixture=terrain-camera-lake`);
    await waitFor(`document.querySelector('[data-owner-forest-status]').textContent.includes('discovered')`);
    const frozen = await evaluate(`document.querySelector('[data-owner-forest-canvas]').toDataURL()`);
    await new Promise(resolve => setTimeout(resolve, 900));
    assert.equal(await evaluate(`document.querySelector('[data-owner-forest-canvas]').toDataURL()`), frozen,
      'Reduced-motion owner scene freezes the lake surface');
    await send('script.removePreloadScript', { script: preload.script });
    console.log('PASS reduced-motion lake rendering remains static on the production scene');
  }

  for (const width of [1280, 390]) {
    await send('browsingContext.setViewport', { context, viewport: { width, height: 900 }, devicePixelRatio: 1 });
    await navigate(`${base}/en/forest?returnTree=${TREE}&fixture=terrain`);
    await waitFor(`document.querySelector('[data-owner-forest-status]').textContent.includes('discovered')`);
    assert.equal(await evaluate(`JSON.parse(document.getElementById('owner-forest-bootstrap').textContent).bootstrapVersion`), 4);
    const evidence = JSON.parse(await evaluate(`(async () => {
      const { createOwnerForestTerrainScene, ownerTerrainDistrictsAround } = await import('/js/owner-forest-terrain-scene.js');
      const bootstrap = JSON.parse(document.getElementById('owner-forest-bootstrap').textContent);
      const terrain = createOwnerForestTerrainScene({ descriptor: bootstrap.terrain });
      const origin = { worldX: -1500, worldY: 1500, radius: 11 };
      await terrain.ensure(origin);
      const url = new URL(bootstrap.terrain.regionPath, location.origin);
      url.searchParams.set('districts', ownerTerrainDistrictsAround(origin).map(d => d.cellX + ':' + d.cellY).join(',')); url.searchParams.set('token', bootstrap.terrain.token);
      const response = await fetch(url); const result = await response.json();
      const area = (result.features || result.districts).find(d => d.stream);
      const b = area.bridges ? area.bridges[1] : area.bridge; const pond = area.stream.outlet;
      await terrain.ensure({ worldX: pond.x, worldY: pond.y });
      const pondSurface = terrain.sample({ worldX: pond.x, worldY: pond.y });
      await terrain.ensure({ worldX: b.x, worldY: b.y });
      return JSON.stringify({ private: response.headers.get('cache-control').includes('no-store'),
        pondBlocked: pondSurface.surface === 'water' && !pondSurface.walkable,
        bridgeClear: terrain.sample({ worldX: b.x, worldY: b.y }).walkable,
        elevated: terrain.elevation({ worldX: b.x, worldY: b.y }) > 0 });
    })()`, true));
    assert.deepEqual(evidence, { private: true, pondBlocked: true, bridgeClear: true, elevated: true });
    await capture(`live-terrain-${width}`);
    console.log(`PASS live terrain route, private geometry, pond collision and elevated crossing at ${width}px`);
    if (terrainGeneration === 4) for (const stop of ['bend', 'bridge', 'inlet', 'lake']) {
      await navigate(`${base}/en/forest?fixture=terrain-camera-${stop}`);
      await waitFor(`document.querySelector('[data-owner-forest-status]').textContent.includes('discovered')`);
      await capture(`regional-${stop}-${width}`);
      if (stop === 'lake') {
        const first = await evaluate(`document.querySelector('[data-owner-forest-canvas]').toDataURL()`);
        await new Promise(resolve => setTimeout(resolve, 900));
        const later = await evaluate(`document.querySelector('[data-owner-forest-canvas]').toDataURL()`);
        assert.notEqual(first, later, 'Lake surface animates on the real owner scene');
      }
    }
  }

  for (const width of [1280, 390]) {
    await send('browsingContext.setViewport', { context, viewport: { width, height: 900 }, devicePixelRatio: 1 });
    await navigate(`${base}/en/forest?returnTree=${TREE}`);
    await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
    assert.ok(requests.some(cells => cells.includes('-3:2')), 'Loads the target neighborhood');
    assert.equal(await evaluate(`document.activeElement.matches('[data-owner-forest-viewport]')`), true,
      'Movement surface receives focus automatically on entry');
    await send('input.performActions', { context, actions: [{ type: 'key', id: 'keyboard', actions: [
      { type: 'keyDown', value: 'e' }, { type: 'keyUp', value: 'e' }
    ] }] });
    await waitFor(`!document.querySelector('[data-owner-forest-inspection-content]').hidden`);
    assert.equal(await evaluate(`document.querySelector('[data-owner-forest-translations-wrap]').hidden`), true,
      'The selected post is not repeated as its own translation');
    assert.equal(await evaluate(`document.activeElement.matches('[data-owner-forest-inspection-close]')`), true);
    if (process.env.FOREST_RETURN_SCREENSHOT_DIR) {
      await evaluate(`document.documentElement.dataset.theme = 'dark'`);
      await evaluate(`document.querySelector('[data-owner-forest-viewport]').scrollIntoView({ block: 'center' })`);
      const screenshot = await send('browsingContext.captureScreenshot', { context });
      fs.mkdirSync(process.env.FOREST_RETURN_SCREENSHOT_DIR, { recursive: true });
      fs.writeFileSync(`${process.env.FOREST_RETURN_SCREENSHOT_DIR}/forest-inspection-${width}.png`, Buffer.from(screenshot.data, 'base64'));
    }
    const link = await evaluate(`document.querySelector('[data-owner-forest-inspection-link]').getAttribute('href')`);
    assert.equal(link, `/en${POST}?from=forest&returnTree=${TREE}`);
    await navigate(base + link);
    const back = await evaluate(`document.querySelector('.block-forest-return a').getAttribute('href')`);
    assert.equal(back, `/en/forest?returnTree=${TREE}`);
    await navigate(base + back);
    await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
    assert.equal(await evaluate(`document.activeElement.matches('[data-owner-forest-viewport]')`), true,
      'Returning from writing focuses the movement surface');
    await evaluate(`document.querySelector('[data-owner-forest-reset]').click()`);
    // Reset must request entrance cells, even though a return destination remains in bootstrap.
    await waitFor(`document.querySelector('[data-owner-forest-nearby]').hidden
      && document.querySelector('[data-owner-forest-status]').textContent.includes('discovered')`);
    await waitFor(entranceRead);
    assert.ok(requests.some(cells => cells.includes('0:0')), 'Reset loads the ordinary entrance');
    console.log(`PASS ${width}px keyboard inspection, post link, tree return, entrance reset`);
  }
  for (const width of [1280, 390]) {
    await send('browsingContext.setViewport', { context, viewport: { width, height: 900 }, devicePixelRatio: 1 });
    await navigate(`${base}/en/forest?returnMarker=${MARKER}`);
    await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
    await assertToolbar();
    await capture(`marker-toolbar-${width}`);
    assert.equal(await evaluate(`document.activeElement.matches('[data-owner-forest-viewport]')`), true);
    await send('input.performActions', { context, actions: [{ type: 'key', id: 'keyboard', actions: [
      { type: 'keyDown', value: 'e' }, { type: 'keyUp', value: 'e' }
    ] }] });
    await waitFor(`!document.querySelector('[data-owner-forest-marker-writing]').hidden`);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.owner-forest__hud-actions')).display`), 'none');
    assert.equal(await evaluate(`document.getElementById('owner-forest-marker-title').textContent`), 'Remembered writing');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-owner-forest-marker-writing-link]')).display`), 'inline-flex');
    await capture(`marker-writing-${width}`);

    assert.equal(await evaluate(`document.activeElement.matches('[data-owner-forest-marker-close]')`), true);
    const post = await evaluate(`document.querySelector('[data-owner-forest-marker-writing-link]').getAttribute('href')`);
    assert.equal(post, `/en${POST}?from=forest&returnMarker=${MARKER}`);
    await navigate(base + post);
    const back = await evaluate(`document.querySelector('.block-forest-return a').getAttribute('href')`);
    assert.equal(back, `/en/forest?returnMarker=${MARKER}`);
    await navigate(base + back);
    await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
    await evaluate(`document.querySelector('[data-owner-forest-inspect]').click()`);
    await waitFor(`!document.querySelector('[data-owner-forest-marker-writing]').hidden`);
    assert.ok(await evaluate(`document.querySelector('[data-owner-forest-marker-writing-title]').textContent === 'Remembered writing'`));
    await evaluate(`document.querySelector('[data-owner-forest-marker-close]').click()`);
    assert.equal(await evaluate(`document.activeElement.matches('[data-owner-forest-viewport]')`), true);
    console.log(`PASS ${width}px linked-marker inspection, writing link, marker return and focus`);
  }
  for (const width of [1280, 390]) {
    await send('browsingContext.setViewport', { context, viewport: { width, height: 900 }, devicePixelRatio: 1 });
    await navigate(`${base}/en/forest?returnMarker=${PLACE}`);
    await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
    await assertToolbar();
    await evaluate(`document.querySelector('[data-owner-forest-inspect]').click()`);
    await waitFor(`!document.querySelector('[data-owner-forest-marker-inspection]').hidden`);
    assert.equal(await evaluate(`document.getElementById('owner-forest-marker-title').textContent`), 'A place you marked');
    assert.equal(await evaluate(`document.querySelector('[data-owner-forest-marker-list]').hidden`), true);
    assert.equal(await evaluate(`document.querySelector('[data-owner-forest-marker-writing]').hidden`), true);
    assert.equal(await evaluate(`document.querySelector('[data-owner-forest-marker-description]').textContent`), 'A reminder of a place you want to find again.');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.owner-forest__hud-actions')).display`), 'none');
    await capture(`marker-place-${width}`);
    await evaluate(`document.querySelector('[data-owner-forest-marker-close]').click()`);
    await assertToolbar();
    assert.equal(await evaluate(`document.activeElement.matches('[data-owner-forest-viewport]')`), true);
    console.log(`PASS ${width}px place-marker presentation, matching nearby actions, hidden inspection toolbar and close focus`);
  }
  for (const width of [1280, 390]) {
    await send('browsingContext.setViewport', { context, viewport: { width, height: 900 }, devicePixelRatio: 1 });
    await navigate(`${base}/en/forest?returnTree=${TREE}&fixture=create-lost`);
    await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
    await evaluate(`document.querySelector('[data-owner-forest-inspect]').click()`);
    await waitFor(`!document.querySelector('[data-owner-forest-mark-writing]').disabled`);
    await evaluate(`document.querySelector('[data-owner-forest-mark-writing]').click()`);
    await waitFor(`!document.querySelector('[data-owner-forest-placement-save]').disabled`);
    assert.equal(await evaluate(`document.querySelector('[data-owner-forest-placement-writing-title]').textContent`), 'Remembered writing');
    assert.equal(await evaluate(`document.activeElement.matches('[data-owner-forest-viewport]')`), true);
    await evaluate(`document.querySelector('[data-owner-forest-placement-save]').click()`);
    await waitFor(`document.querySelector('[data-owner-forest-sync-status]').hidden`);
    assert.equal(mutationRequests.length, 2, 'Lost response retries once');
    assert.deepEqual(mutationRequests[0], mutationRequests[1], 'Retry retains exact id, link and placement');
    assert.equal(mutationRequests[0].protocolVersion, 2);
    assert.deepEqual(mutationRequests[0].writingLink, { version: 1, writingTreeId: TREE });
    assert.equal(createdMarkers.size, 1);
    assert.equal(creationEnabled, false, 'Committed retry recovers while creation is disabled');
    const id = mutationRequests[0].objectId;
    await navigate(`${base}/en/forest?returnMarker=${id}`);
    await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
    await evaluate(`document.querySelector('[data-owner-forest-inspect]').click()`);
    await waitFor(`!document.querySelector('[data-owner-forest-marker-writing]').hidden`);
    const link = await evaluate(`document.querySelector('[data-owner-forest-marker-writing-link]').getAttribute('href')`);
    assert.equal(link, `/en${POST}?from=forest&returnMarker=${id}`);
    await navigate(base + link);
    const back = await evaluate(`document.querySelector('.block-forest-return a').getAttribute('href')`);
    assert.equal(back, `/en/forest?returnMarker=${id}`);
    await navigate(base + back);
    await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
    assert.equal(await evaluate(`document.activeElement.matches('[data-owner-forest-viewport]')`), true);
    console.log(`PASS ${width}px selected-writing creation, lost-response retry with gate off, inspection and post return`);
  }
  await navigate(`${base}/en/forest?returnTree=${TREE}&fixture=create-removed`);
  await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
  await evaluate(`document.querySelector('[data-owner-forest-inspect]').click()`);
  await waitFor(`!document.querySelector('[data-owner-forest-mark-writing]').disabled`);
  await evaluate(`document.querySelector('[data-owner-forest-mark-writing]').click()`);
  await waitFor(`!document.querySelector('[data-owner-forest-placement-save]').disabled`);
  await evaluate(`document.querySelector('[data-owner-forest-placement-save]').click()`);
  await waitFor(`document.querySelector('[data-owner-forest-sync-status]').hidden`);
  assert.equal(mutationRequests.length, 2);
  assert.equal([...createdMarkers.values()].filter(object => object.state === 'active').length, 0);
  assert.equal(await evaluate(`document.querySelector('[data-owner-forest-authored-status-copy]').textContent`),
    await evaluate(`JSON.parse(document.getElementById('owner-forest-copy').textContent).markers.removedElsewhere`));
  console.log('PASS lost-response retry observes a concurrent removal without reviving the marker');
  await navigate(`${base}/en/forest?returnTree=${TREE}&fixture=create-range`);
  await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
  await evaluate(`document.querySelector('[data-owner-forest-inspect]').click()`);
  await waitFor(`!document.querySelector('[data-owner-forest-mark-writing]').disabled`);
  await evaluate(`document.querySelector('[data-owner-forest-mark-writing]').click()`);
  await send('input.performActions', { context, actions: [{ type: 'key', id: 'keyboard', actions: [
    { type: 'keyDown', value: '\uE015' }, { type: 'pause', duration: 1600 }, { type: 'keyUp', value: '\uE015' }
  ] }] });
  await waitFor(`document.querySelector('[data-owner-forest-placement-save]').disabled`);
  assert.ok((await evaluate(`document.querySelector('[data-owner-forest-placement-status]').textContent`)).includes('closer'));
  await evaluate(`document.querySelector('[data-owner-forest-placement-cancel]').click()`);
  await navigate(`${base}/en/forest`);
  await waitFor(`!document.querySelector('[data-owner-forest-place-marker]').disabled`);
  assert.equal(await evaluate(`document.querySelector('[data-owner-forest-mark-writing]').hidden`), true);
  await evaluate(`document.querySelector('[data-owner-forest-more]').click()`);
  assert.equal(await evaluate(`document.querySelector('[data-owner-forest-more-panel]').hidden`), false);
  await evaluate(`document.querySelector('.forest-navigation-picker').open = true; document.querySelector('[data-owner-forest-place-marker]').click()`);
  await waitFor(`!document.querySelector('[data-owner-forest-placement-save]').disabled`);
  await evaluate(`document.querySelector('[data-owner-forest-placement-save]').click()`);
  await waitFor(`document.querySelector('[data-owner-forest-sync-status]').hidden`);
  assert.equal(mutationRequests.at(-1).protocolVersion, 1);
  assert.equal(mutationRequests.at(-1).writingLink, undefined);
  console.log('PASS source-range preview and ordinary marker creation with linked creation disabled');
  await navigate(`${base}/en/forest?returnMarker=${MARKER}&fixture=marker-unavailable`);
  await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
  await evaluate(`document.querySelector('[data-owner-forest-inspect]').click()`);
  await waitFor(`document.querySelector('[data-owner-forest-marker-writing-status]').textContent.includes('cannot be opened')`);
  assert.equal(await evaluate(`document.querySelector('[data-owner-forest-marker-writing]').hidden`), true);
  assert.equal(await evaluate(`document.querySelector('[data-owner-forest-marker-move]').disabled`), false);
  console.log('PASS unavailable writing preserves the marker place and management controls');
  await navigate(`${base}/en/forest?returnMarker=${MARKER}&fixture=marker-failed`);
  await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
  await evaluate(`document.querySelector('[data-owner-forest-inspect]').click()`);
  await waitFor(`document.querySelector('[data-owner-forest-marker-writing-status]').textContent === JSON.parse(document.getElementById('owner-forest-copy').textContent).markers.inspectionUnavailable`);
  assert.equal(await evaluate(`document.querySelector('[data-owner-forest-marker-writing]').hidden`), true);
  assert.equal(await evaluate(`document.querySelector('[data-owner-forest-marker-move]').disabled`), false);
  console.log('PASS marker read failures show a retry message without claiming the tree source is absent');
  await navigate(`${base}/en/forest?returnTree=${TREE}&fixture=translations`);
  await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
  await evaluate(`document.querySelector('[data-owner-forest-inspect]').click()`);
  await waitFor(`!document.querySelector('[data-owner-forest-inspection-content]').hidden`);
  assert.equal(await evaluate(`document.querySelector('[data-owner-forest-translations-wrap]').hidden`), false);
  await evaluate(`document.querySelector('[data-owner-forest-translations-more]').click()`);
  await waitFor(`document.querySelectorAll('[data-owner-forest-translations] a').length === 1`);
  assert.ok((await evaluate(`document.querySelector('[data-owner-forest-translations]').textContent`)).includes('Un recuerdo'));
  await evaluate(`document.querySelector('[data-owner-forest-inspection-close]').click()`);
  assert.equal(await evaluate(`document.activeElement.matches('[data-owner-forest-viewport]')`), true);
  console.log('PASS translation pagination excludes the current post and closing restores game focus');
  await navigate(`${base}/en/forest?returnTree=${TREE}&fixture=delayed`);
  await evaluate(`document.querySelector('[data-owner-forest-reset]').focus()`);
  await waitFor(`!document.querySelector('[data-owner-forest-nearby]').hidden`);
  assert.equal(await evaluate(`document.activeElement.matches('[data-owner-forest-reset]')`), true);
  console.log('PASS delayed regional load does not steal focus from another control');
  for (const fixture of ['missing', 'failed-load']) {
    await navigate(`${base}/en/forest?returnTree=${TREE}&fixture=${fixture}`);
    await waitFor(`document.querySelector('[data-owner-forest-status]').textContent === '0 writing trees discovered nearby.'`);
    await waitFor(entranceRead);
    assert.ok(requests.some(cells => cells.includes('0:0')), `${fixture} falls back to entrance`);
    console.log(`PASS ${fixture} falls back to entrance`);
  }
} finally {
  if (sessionStarted) await send('session.end');
  ws.close();
  await new Promise(resolve => server.close(resolve));
}
