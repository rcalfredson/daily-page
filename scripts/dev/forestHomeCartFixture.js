// Isolated owner-template study. No database connection, credentials or persistent mutations.
import express from 'express';
import { buildForestHomesteadRouteHandler } from '../../server/api/v1/forestHomestead.js';
import { requireForestAuthoredMutationOrigin } from '../../server/api/v1/forest.js';
import pug from 'pug';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { createHomeStudyFixture, planHomeCartSite, STUDY_SEEDS } from '../lib/forestHomeCartStudy.js';
import { queryOwnerTerrain } from '../../public/js/owner-forest-terrain-authority.js';
import { ownerForestCellsAround } from '../../public/js/owner-forest-scene.js';
import { buildForestOwnerSceneBootstrapService } from '../../server/services/forestOwnerSceneBootstrap.js';
import { buildForestOwnerTerrainRegionService } from '../../server/services/forestOwnerTerrainRegion.js';
import { buildForestOwnerTerrainRegionRouteHandler } from '../../server/api/v1/forest.js';
import { buildForestRouteHandler } from '../../server/routes/forest.js';
import { generateForestTreeAssetV3 } from '../../server/services/forestTreeGeneratorV3.js';
import { encodeForestSceneAssets } from '../../server/services/forestSceneAssetTransport.js';
import { initI18n } from '../../server/services/i18n.js';
import { uiPrefixAndLangContext } from '../../server/middleware/uiPrefix.js';
import { registerSpatialStudy } from '../lib/forestSpatialStudy.js';
import { SPATIAL_LANDSCAPE_VERSION } from '../../public/js/forest-spatial-study-ground.js';
import { editStructure, STRUCTURE_TIMBER } from '../../public/js/forest-structure.js';

const OWNER = '64b00000000000000000a093';
const FOREST = 'a9300000-0000-4000-8000-000000000001';
const ACTIVATION = 'a9300000-0000-4000-8000-000000000002';

export function createHomeCartStudyApp(options = {}) {
  if (process.env.NODE_ENV === 'production') throw new Error('Home/cart study is development-only.');
  const fixture = options.persistence?.fixture || createHomeStudyFixture(options);
  const spatial = options.spatial === true;
  const structural = options.structural === true || spatial;
  if (structural && !spatial) {
    [[-140, -122], [-195, -91], [-157, -198], [146, -202]].forEach(([x, y], index) => {
      const tree = { id: `shelter-grove-${index}`, x, y, radius: 35, kind: 'tree', collisionRadius: 20 };
      fixture.obstacles.push(tree);
      fixture.protections.push({ id: tree.id, x, y, radius: tree.radius });
    });
  }
  const plan = structural ? null : options.persistence?.plan || planHomeCartSite(fixture);
  const world = options.persistence?.world || { schemaVersion: 1, ownerUserId: OWNER, forestId: FOREST, worldRole: 'primary',
    status: 'active', worldSeed: fixture.seed, placementPolicyVersion: 1, environmentPolicyVersion: 1,
    environmentSchemaVersion: 1, worldGenerationVersion: 1, reconciliation: { state: 'idle' },
    ...(fixture.generation ? { terrain: { schemaVersion: 1, generationVersion: fixture.generation,
      activationId: ACTIVATION, revision: 1, state: 'active', phase: 'ready', cursor: null } } : {}) };
  const WorldModel = options.persistence?.WorldModel || { findOne: () => ({ lean: async () => world }), exists: async () => true };
  const readBootstrap = buildForestOwnerSceneBootstrapService({ ForestOwnerWorldModel: WorldModel,
    linkedCreationEnabled: () => false, resolveReturnDestination: async () => null,
    resolveMarkerReturnDestination: async () => null });
  const assets = [0, 1, 2].map(i => generateForestTreeAssetV3({ id: `home-study-tree-${i}` }, { seed: 130 + i }));
  const trees = fixture.obstacles.filter(o => o.kind === 'tree').map((o, i) => ({ id: o.id,
    worldX: o.x, worldY: o.y, collisionRadius: o.collisionRadius, scale: 1, assetKey: assets[i % assets.length].cacheKey }));
  const app = express();
  const spatialLandscape = spatial ? { version: SPATIAL_LANDSCAPE_VERSION, seed: world.worldSeed,
    writingTrees: trees.map(({ id, worldX, worldY, collisionRadius }) => ({ id, worldX, worldY, collisionRadius })) } : null;
  if (spatial) registerSpatialStudy(app, express.json({ limit: '4kb' }), requireForestAuthoredMutationOrigin, spatialLandscape);
  if (structural && !spatial) {
    let state = { pieces: [], timber: STRUCTURE_TIMBER, revision: 0 };
    const maxSpan = options.structureMaxSpan;
    const view = () => ({ ...state, maxSpan, connectedMoves: true });
    const receipts = new Map();
    const route = '/__study/structure';
    const land = ({ x, y, radius }) => Math.hypot(x, y) > 34 + radius
      && fixture.terrainAt({ worldX: x, worldY: y, radius }).placeable
      && fixture.obstacles.every(o => Math.hypot(x - o.x, y - o.y) > o.radius + radius);
    app.get(route, (req, res) => res.set('Cache-Control', 'no-store').json(view()));
    app.post(route, express.json({ limit: '4kb' }), requireForestAuthoredMutationOrigin, (req, res) => {
      res.set('Cache-Control', 'no-store');
      const command = req.body;
      if (!command || !/^[a-f0-9-]{36}$/.test(command.operationId || '')
        || !/^[a-f0-9-]{36}$/.test(command.id || '') || !Number.isSafeInteger(command.revision)) {
        return res.status(400).json({ problem: 'Invalid construction request.' });
      }
      const fingerprint = JSON.stringify(command);
      const receipt = receipts.get(command.operationId);
      if (receipt === fingerprint) return res.json(view());
      if (receipt || state.revision !== command.revision) {
        return res.status(409).json({ ...view(), problem: 'Construction changed. Review your selection and try again.' });
      }
      const updated = editStructure(state, command, land, maxSpan);
      if (updated.problem) return res.status(422).json(updated);
      state = updated;
      receipts.set(command.operationId, fingerprint);
      if (receipts.size > 64) receipts.delete(receipts.keys().next().value);
      return res.json(view());
    });
  }
  if (options.persistence) {
    app.use('/api/v1/forest/homestead', express.json({ limit: '8kb' }),
      (req, res, next) => { req.user = { id: world.ownerUserId }; next(); }, requireForestAuthoredMutationOrigin);
    const handler = buildForestHomesteadRouteHandler({ service: options.persistence.service });
    app.get('/api/v1/forest/homestead', handler); app.post('/api/v1/forest/homestead', handler);
  }
  const delivery = {};
  app.locals.studyDelivery = delivery;
  app.set('views', `${process.cwd()}/views`); app.set('view engine', 'pug');
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD'].includes(req.method)) return res.status(405).json({ code: 'STUDY_HAS_NO_SAVED_MUTATIONS' });
    if (req.path.startsWith('/api/v1/forest/')) {
      const json = res.json.bind(res);
      res.json = body => {
        const row = delivery[req.path] ||= { requests: 0, maximumBytes: 0, maximumCells: 0 };
        row.requests++; row.maximumBytes = Math.max(row.maximumBytes, Buffer.byteLength(JSON.stringify(body)));
        row.maximumCells = Math.max(row.maximumCells, String(req.query.cells || req.query.districts || '').split(',').filter(Boolean).length);
        return json(body);
      };
    }
    next();
  });
  app.use(express.static('public'));
  if (structural) {
    if (spatial) app.get('/__study/spatial-entry.js', (req, res) => res.sendFile(`${process.cwd()}/scripts/dev/forestSpatialEntry.js`));
    app.get('/__study/structure-entry.js', (req, res) => res.sendFile(`${process.cwd()}/scripts/dev/forestStructureEntry.js`));
    app.get('/__study/structure.css', (req, res) => res.sendFile(`${process.cwd()}/scripts/dev/forestStructureStudy.css`));
  }
  app.get('/__study/entry.js', (req, res) => res.sendFile(`${process.cwd()}/scripts/dev/forestHomeCartEntry.js`));
  app.get('/__study/paint.js', (req, res) => res.sendFile(`${process.cwd()}/scripts/dev/forestHomeCartPaint.js`));
  app.get('/__study/editor.js', (req, res) => res.sendFile(`${process.cwd()}/scripts/dev/forestHomeCartEditor.js`));
  app.get('/__study/render-check.js', (req, res) => res.sendFile(`${process.cwd()}/scripts/dev/forestHomeCartRenderCheck.js`));
  app.get('/__study/style.css', (req, res) => res.sendFile(`${process.cwd()}/scripts/dev/forestHomeCartStudy.css`));
  app.get('/__study/report', (req, res) => res.json({ generation: fixture.generation, occupancy: fixture.occupancy, plan, delivery }));
  app.use(uiPrefixAndLangContext); app.use(initI18n(['layout', 'nav', 'forestScene', 'forestAbout', 'blockView']));
  app.use((req, res, next) => { req.user = { id: world.ownerUserId, username: 'home_cart_study' }; next(); });
  app.get('/forest', async (req, res, next) => {
    const saved = options.persistence ? await options.persistence.service.read({ ownerUserId: world.ownerUserId }) : null;
    res.render = (view, model) => {
      if (saved?.recoveryRequired) {
        return res.status(200).send(`<h1>Your saved parking needs recovery</h1><p>Your designs and materials are still saved.</p>
          <button id="recover">Recover at home</button><p id="status" role="status"></p>
          <script type="module">import { createHomesteadClient } from '/js/forest-homestead-client.js';
          const client = createHomesteadClient({ initial: ${JSON.stringify(saved).replace(/</g, '\\u003c')},
            onChange: s => { document.getElementById('status').textContent = s.message; document.getElementById('recover').disabled = s.busy; } });
          document.getElementById('recover').onclick = async () => {
            if (client.snapshot().pending) await client.retry();
            else if (client.snapshot().status === 'stale') await client.refresh();
            else await client.save('recover');
            if (client.snapshot().status === 'saved') location.reload();
          };</script>`);
      }
      if (!structural && plan.status !== 'ready') return res.status(409).send(`<h1>No connected site in this study</h1><p>${plan.reason}</p><p>The existing world was not changed.</p><a href="/__study/report">Study report</a>`);
      const spawn = { ...model.bootstrap.spawn,
        worldX: spatial ? -96 : saved?.arrival?.worldX ?? plan?.spawn.x ?? model.bootstrap.spawn.worldX,
        worldY: spatial ? 30 : saved?.arrival?.worldY ?? plan?.spawn.y ?? model.bootstrap.spawn.worldY };
      model.bootstrap.spawn = spawn;
      model.bootstrap.delivery.initialCells = ownerForestCellsAround(spawn, 720);
      const data = { plan, generation: fixture.generation, extent: 3600,
        ...(spatialLandscape ? { spatialLandscape } : {}), ...(saved ? { saved } : {}) };
      let html = pug.renderFile(`views/${view}.pug`, { ...res.locals, ...model })
        .replace(/<script>[\s\S]*?<\/script>/g, '')
        .replace(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g,
          (tag, src) => src === '/js/owner-forest.js' ? `<script type="module" src="/__study/${spatial ? 'spatial-entry' : structural ? 'structure-entry' : 'entry'}.js"></script>` : '')
        .replace(/<link\b[^>]*href="https?:[^>]*>/g, '');
      html = html.replace('</head>', '<link rel="stylesheet" href="/__study/style.css"><link rel="stylesheet" href="/css/forest-companion.css"></head>')
        .replace('</body>', `<script type="application/json" id="home-cart-study">${JSON.stringify(data).replace(/</g, '\\u003c')}</script></body>`);
      if (structural) html = html.replace('</head>', '<link rel="stylesheet" href="/__study/structure.css"></head>');
      res.send(html);
    };
    next();
  }, buildForestRouteHandler({ readBootstrap }));
  const readTerrain = options.persistence?.readTerrain || (async ({ bounds }) => queryOwnerTerrain({ seed: fixture.seed, generationVersion: fixture.generation,
    records: fixture.protections, bounds }));
  app.get('/api/v1/forest/terrain-regions', buildForestOwnerTerrainRegionRouteHandler({
    readRegion: buildForestOwnerTerrainRegionService({ WorldModel,
      DeletionModel: { exists: () => ({ lean: async () => null }) }, readTerrain }) }));
  const selectedCells = req => {
    const cells = String(req.query.cells || '').split(',');
    if (cells.length > 9 || cells.some(c => !/^-?\d+:-?\d+$/.test(c))) throw new Error('Invalid fixture cells');
    return new Set(cells);
  };
  app.get('/api/v1/forest/regions', (req, res) => {
    const cells = selectedCells(req);
    res.json({ status: 'ready', placements: trees.filter(t => cells.has(`${Math.floor(t.worldX / 720)}:${Math.floor(t.worldY / 720)}`)),
      page: { nextCursor: null } });
  });
  app.get('/api/v1/forest/assets', async (req, res) => {
    const encoded = await encodeForestSceneAssets(assets.filter(a => String(req.query.assetKeys).split(',').includes(a.cacheKey)), 'lossless-raster');
    res.json({ status: 'ready', assets: encoded.assets });
  });
  app.get('/api/v1/forest/authored-regions', (req, res) => {
    const cells = selectedCells(req);
    res.json({ manifestVersion: 2, status: 'ready', objects: fixture.obstacles.filter(o => o.kind === 'marker'
      && cells.has(`${Math.floor(o.x / 720)}:${Math.floor(o.y / 720)}`)).map(o => ({
      objectId: o.id, kind: 'personal-marker', schemaVersion: 1, recordRevision: 1, state: 'active',
      worldX: o.x, worldY: o.y, regionId: `${Math.floor(o.x / 720)}:${Math.floor(o.y / 720)}`
    })), page: { nextCursor: null } });
  });
  app.get('/api/v1/forest/garden', (req, res) => res.json({ version: 1, revision: 1,
    acquired: true, cuttings: 0, plants: fixture.obstacles.filter(o => o.kind === 'plant' && (structural || o.id !== 'study-plant-fixed'))
      .map(o => ({ plantId: o.id, worldX: o.x, worldY: o.y, stage: 'flowering', ready: false })) }));
  app.get('/api/v1/forest/trees/:id', (req, res) => res.json({ status: 'ready',
    tree: { id: req.params.id, recordRevision: 1, phenotypeId: 'open-crown-deciduous', creationSeason: 'spring' },
    writing: { title: 'A remembered walk — study writing', path: '/study-writing', lang: 'en', createdAt: '2026-04-10T10:00:00Z' },
    translations: [], page: { nextCursor: null } }));
  app.get('/study-writing', (req, res) => res.send('<h1>A remembered walk</h1><p>Fixture writing; no account data.</p><a href="/en/forest">Return to forest study</a>'));
  app.get('/forest/writing', (req, res) => res.send('<p>Isolated study; real writing is unchanged.</p><a href="/en/forest">Return to forest study</a>'));
  return { app, fixture, plan };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const action = process.argv[2] || 'serve';
  if (action === 'report') {
    for (const generation of [0, 3, 4]) for (const seed of STUDY_SEEDS) {
      for (const occupancy of ['empty', 'mixed', 'dense', 'blocked']) {
        const r = planHomeCartSite(createHomeStudyFixture({ generation, seed, occupancy }));
        console.log(JSON.stringify({ generation, seed, occupancy, ...r }));
      }
    }
  } else if (['serve', 'structure', 'structure-wide', 'spatial'].includes(action)) {
    const structural = action !== 'serve', wider = action === 'structure-wide';
    const spatial = action === 'spatial';
    const { app, plan } = createHomeCartStudyApp({ structural, spatial, ...(wider ? { structureMaxSpan: 200 } : {}),
      generation: Number(process.env.FOREST_CART_GENERATION ?? (spatial ? 0 : 4)),
      seed: STUDY_SEEDS[Number(process.env.FOREST_CART_SEED ?? 0)], occupancy: process.env.FOREST_CART_OCCUPANCY || (spatial ? 'empty' : 'mixed') });
    const port = Number(process.env.FOREST_CART_PORT || (spatial ? 4192 : wider ? 4187 : structural ? 4186 : 4183));
    const server = app.listen(port, '127.0.0.1');
    await once(server, 'listening');
    console.log(`${structural ? 'Unsettled forest' : 'Home/cart'} study: http://127.0.0.1:${server.address().port}/en/forest`);
    if (plan) console.log(JSON.stringify(plan));
  } else throw new Error('Use forestHomeCartFixture.js serve|report|structure|structure-wide|spatial');
}
