import { queryOwnerTerrain } from '../public/js/owner-forest-terrain-authority.js';
import { createOwnerForestTerrainScene } from '../public/js/owner-forest-terrain-scene.js';
import { ESCARPMENT_GENERATION } from '../public/js/owner-forest-relief.js';
import { buildForestOwnerTerrainRegionService, forestTerrainDescriptor } from '../server/services/forestOwnerTerrainRegion.js';
import crypto from 'node:crypto';
import ForestHomestead from '../server/db/models/ForestHomestead.js';
import { buildForestHomesteadService, canonicalHomesteadCommand } from '../server/services/forestHomestead.js';
import { buildForestHomesteadGeography } from '../server/services/forestHomesteadGeography.js';
import { validateHomestead, homesteadCartCost, HOMESTEAD_RECEIPT_LIMIT } from '../server/services/forestHomesteadRecord.js';
import { DEFAULT_HOME_DESIGN, DEFAULT_CART_DESIGN, TANSY_CART_FRAME, studyCartDesign } from '../public/js/forest-construction-design.js';
import { cartDismount, cartPoseClear, cartSweepClear, stepForestCart } from '../public/js/forest-cart-motion.js';
import { createHomeStudyFixture, planHomeCartSite } from '../scripts/lib/forestHomeCartStudy.js';
import { availableOrchardDyes, orchardCairnBlocks, orchardPlotApproach, orchardRoad, orchardStonePassage, orchardTreeBlocks,
  orchardStarterTreeId, orchardTreeForm, orchardVariety, plantedOrchardTreeForm } from '../public/js/forest-orchard.js';
import { planForestOrchard } from '../server/services/forestOrchardPlanner.js';
import { planWalledOrchard, provisionerFits } from '../server/services/forestOrchardOutingPlanner.js';
import { readForestHomesteadStore, homesteadPlacementAllowed, homesteadTerrainProtections } from '../server/services/forestHomesteadStore.js';
import { outingBlocks, preservingHearth, provisionerSite, QUINCE_FIRST_GROWTH_MS, quincePickingDay, walledOrchardSite,
  worldPoint } from '../public/js/forest-orchard-outing.js';
import { itemCount, QUINCE_JAM, quickStepMultiplier, TANSY_OFFER, WOVEN_TRIM } from '../public/js/forest-village-goods.js';
import { forestBuildingFits, forestFencesClear, snapForestFence } from '../public/js/forest-building-pieces.js';
import { fencePreservesAccess } from '../server/services/forestFenceAccess.js';

const OWNER = '64b00000000000000000a094';
const FOREST = 'a9400000-0000-4000-8000-000000000001';
const copy = v => globalThis.structuredClone(v);
const query = value => ({ session() { return this; }, lean: async () => copy(value) });
const world = () => ({ ownerUserId: OWNER, forestId: FOREST, schemaVersion: 1, worldRole: 'primary',
  worldSeed: 'abcdefghijklmnopqrstuvwxyzABCDEF', status: 'active', placementPolicyVersion: 1,
  environmentPolicyVersion: 1, environmentSchemaVersion: 1, worldGenerationVersion: 1, reconciliation: { state: 'idle' } });
const command = (action, expectedRevision, extra = {}) => ({ action, operationId: crypto.randomUUID(),
  forestId: FOREST, expectedRevision, terrainToken: null, ...extra });
function harness(overrides = {}) {
  let record = null, chain = Promise.resolve(), abort = false;
  class HomeModel extends ForestHomestead {}
  HomeModel.findOne = () => query(record);
  HomeModel.create = jasmine.createSpy('create').and.callFake(async ([next]) => {
    await new ForestHomestead(next).validate(); record = copy(next); return [next];
  });
  HomeModel.replaceOne = jasmine.createSpy('replace').and.callFake(async (filter, next) => {
    if (record.revision !== filter.revision) return { matchedCount: 0 };
    record = copy(next); return { matchedCount: 1 };
  });
  const transactionRunner = work => {
    const pending = chain.then(async () => {
      const before = copy(record);
      try { const result = await work({}); if (abort) throw new Error('transaction abort'); return result; }
      catch (error) { record = before; throw error; }
    });
    chain = pending.catch(() => {}); return pending;
  };
  const validatePlacement = jasmine.createSpy('placement').and.resolveTo(true);
  const acquireFence = jasmine.createSpy('fence').and.resolveTo({ acquired: true });
  const options = { HomeModel, WorldModel: { findOne: () => query(world()), updateOne: async () => ({ matchedCount: 1 }) }, DeletionModel: { exists: () => query(null) },
    transactionRunner, acquireFence, enabled: () => true,
    planSite: async () => planHomeCartSite(createHomeStudyFixture({ generation: 0 })), validatePlacement, ...overrides };
  const service = buildForestHomesteadService(options);
  return { service, options, HomeModel, validatePlacement, acquireFence, record: () => copy(record),
    abort: value => { abort = value; }, corrupt: fn => { record = fn(record); } };
}
const mutate = (h, input) => h.service.mutate({ ownerUserId: OWNER, command: input });
const establish = h => mutate(h, command('establish', 0));

describe('independent owner construction', () => {
  function fresh() {
    const current = world();
    const empty = { find: () => ({ sort: () => ({ limit: () => query([]) }) }) };
    const geography = buildForestHomesteadGeography({ TreeModel: empty, MarkerModel: empty,
      amberClearingEnabled: () => true,
      readGarden: async () => ({ plants: [{ plantId: 'garden', worldX: 5200, worldY: 5100 }] }) });
    const WorldModel = {
      findOne: () => query(current),
      updateOne: jasmine.createSpy('update').and.callFake(async (filter, { $set, $unset }) => {
        expect(filter.ownerUserId).toBe(OWNER);
        expect(filter.forestId).toBe(FOREST);
        expect(filter.schemaVersion).toBe(current.schemaVersion);
        if ($set.playBuild) expect(filter['playBuild.revision']).toEqual(current.playBuild?.revision ?? { $exists: false });
        else expect(filter['construction.revision']).toEqual(current.construction?.revision ?? { $exists: false });
        Object.assign(current, copy($set));
        if ($unset?.construction) delete current.construction;
        return { matchedCount: 1 };
      })
    };
    return { ...harness({ ...geography, independentEnabled: id => id === OWNER, guidedStart: true, WorldModel }), current };
  }
  const read = h => buildForestHomesteadService(h.options).read({ ownerUserId: OWNER });
  const upright = (revision, x, y) => command('spatial-edit', revision, { edit: {
    action: 'establish', id: crypto.randomUUID(), point: { x, y, z: 0 }, height: 48
  } });
  it('preserves the assigned panel grid when saving construction', async () => {
    const h = fresh();
    const empty = { version: 3, origin: null, pieces: [], focus: -1 };
    await expectAsync(mutate(h, command('play-save', 0, { layout: empty }))).toBeRejectedWithError('HOME_INVALID_INPUT');
    h.current.playBuild = { revision: 1, layout: empty };
    const layout = { ...empty, origin: [0, 0, 0.25], focus: 0, pieces: [['floor', 0, 0, 0, 0]] };
    await mutate(h, command('play-save', 1, { layout }));
    expect((await read(h)).playBuild.layout).toEqual(layout);
    await expectAsync(mutate(h, command('play-save', 2, { layout: { ...layout, version: 2 } })))
      .toBeRejectedWithError('HOME_INVALID_INPUT');
  });

  it('saves a private play layout across home establishment without spending timber or changing the home revision', async () => {
    const h = fresh();
    const layout = { version: 1, origin: [400, 0, 0.25], focus: 0, pieces: [['floor', 0, 0, 0, 0]] };
    const first = command('play-save', 0, { layout });
    const receipt = await mutate(h, first);
    expect(receipt.revision).toBe(1);
    expect(await mutate(h, first)).toEqual(receipt);
    expect((await read(h)).playBuild.layout).toEqual(layout);
    expect(h.current.construction).toBeUndefined();
    await expectAsync(mutate(h, command('play-save', 0, { layout }))).toBeRejectedWithError('CONSTRUCTION_CONFLICT');
    await expectAsync(mutate(h, { ...first, layout: { ...layout, pieces: [['bogus', 0, 0, 0, 0]] } }))
      .toBeRejectedWithError('HOME_INVALID_INPUT');
    await expectAsync(mutate(h, { ...first, layout: { ...layout, origin: [100, 0, 0.25] } }))
      .toBeRejectedWithError('HOME_OPERATION_CONFLICT');
    const plan = await h.options.planSite({ ownerUserId: OWNER, world: h.current });
    const home = await mutate(h, command('establish', 0, { site: plan.parking }));
    expect((await read(h)).playBuild.layout).toEqual(layout);
    const empty = { version: 1, origin: null, pieces: [], focus: -1 };
    await mutate(h, command('play-save', 1, { layout: empty }));
    const now = await read(h);
    expect(now.playBuild.layout).toEqual(empty);
    expect(now.revision).toBe(home.revision);
    expect(now.holdings).toEqual(home.holdings);
    const disabled = buildForestHomesteadService({ ...h.options, independentEnabled: () => false });
    await expectAsync(disabled.mutate({ ownerUserId: OWNER, command: command('play-save', 2, { layout }) }))
      .toBeRejectedWithError('HOME_DISABLED');
    expect((await disabled.read({ ownerUserId: OWNER })).playBuild).toBeUndefined();
  });

  it('accepts signed foundation levels and rejects invalid footing lengths before changing the owner save', async () => {
    const h = fresh();
    const layout = { version: 2, origin: [0, 0, 12.25], focus: 0, pieces: [
      ['floor', 3, 0, -2, 0, [0, 8, 10, 0]], ['ramp', 3, 0, -2, 0, 1]
    ] };
    await mutate(h, command('play-save', 0, { layout }));
    const bad = { ...layout, pieces: [['floor', 3, 0, -2, 0, [0, -1, 0, 0]]] };
    await expectAsync(mutate(h, command('play-save', 1, { layout: bad }))).toBeRejectedWithError('HOME_INVALID_INPUT');
    expect((await read(h)).playBuild.layout).toEqual(layout);
  });

  it('projects one allocation, builds in distant places and protects both without publishing a home', async () => {
    const h = fresh();
    const initial = await read(h);
    expect(initial.established).toBeFalse();
    expect(initial.holdings).toEqual({ timber: 96, cloth: 24 });
    expect(h.current.construction).toBeUndefined();
    const first = upright(0, 5000, 5000);
    await mutate(h, first);
    expect((await mutate(h, first)).operation.replayed).toBeTrue();
    await expectAsync(mutate(h, upright(0, -9200, 5000))).toBeRejectedWithError('CONSTRUCTION_CONFLICT');
    await mutate(h, upright(1, -9200, 5000));
    const bench = command('piece-place', 2, { kind: 'bench', point: { x: -9100, y: 5000 }, rotation: 0 });
    await mutate(h, bench);
    const saved = await read(h);
    expect(saved.holdings.timber).toBe(86);
    expect(saved.spatial.members.length).toBe(2);
    expect(saved.receipts).toBeUndefined();
    expect(saved.established).toBeFalse();
    expect(h.record()).toBeNull();
    expect(h.current.schemaVersion).toBe(1);
    expect(h.current.construction.layout).toBeUndefined();
    const stored = await readForestHomesteadStore({ ownerUserId: OWNER, world: h.current });
    const protections = homesteadTerrainProtections(stored);
    for (const x of [5000, -9200, -9100]) {
      for (const writer of ['writing', 'garden', 'marker']) {
        expect(homesteadPlacementAllowed(stored, { writer, worldX: x, worldY: 5000 })).toBeFalse();
      }
      expect(protections.some(p => p.x === x && p.y === 5000)).toBeTrue();
    }
    await mutate(h, command('piece-pack', 3, { pieceId: bench.operationId }));
    await mutate(h, command('spatial-edit', 4, { edit: { action: 'pack', id: first.edit.id } }));
    expect((await read(h)).holdings.timber).toBe(94);
  });
  it('enforces the development gate, placement constraints, revision fence and material accounting', async () => {
    const h = fresh();
    for (const [x, y] of [[0, 0], [5200, 5100]]) {
      await expectAsync(mutate(h, upright(0, x, y))).toBeRejectedWithError('HOME_STRUCTURE_BLOCKED');
    }
    await expectAsync(mutate(h, command('supplies', 0))).toBeRejectedWithError('HOME_NOT_ESTABLISHED');
    await expectAsync(mutate(h, { ...upright(0, 600, 900), forestId: crypto.randomUUID() }))
      .toBeRejectedWithError('HOME_FOREST_CHANGED');
    expect(h.current.construction).toBeUndefined();
    await mutate(h, upright(0, 600, 900));
    const bench = command('piece-place', 1, { kind: 'bench', point: { x: 600, y: 900 }, rotation: 0 });
    await expectAsync(mutate(h, bench)).toBeRejectedWithError('HOME_PIECE_BLOCKED');
    const disabled = buildForestHomesteadService({ ...h.options, independentEnabled: () => false });
    await expectAsync(disabled.mutate({ ownerUserId: OWNER, command: bench })).toBeRejectedWithError('HOME_DISABLED');
    h.options.WorldModel.updateOne.and.resolveTo({ matchedCount: 0 });
    await expectAsync(mutate(h, upright(1, 5000, 5000))).toBeRejectedWithError('HOME_CONFLICT');
    h.current.construction.holdings.timber++;
    await expectAsync(read(h)).toBeRejectedWithError('HOME_UNAVAILABLE');
  });
  it('keeps the projected allocation usable when the clearing is the first save', async () => {
    const h = fresh();
    const plan = await h.options.planSite({ ownerUserId: OWNER, world: h.current });
    const establishFirst = command('establish', 0, { site: plan.parking });
    const home = await mutate(h, establishFirst);
    expect(home.starterSuppliesClaimed).toBeTrue();
    expect((await read(h)).holdings).toEqual({ timber: 96, cloth: 24 });
    await mutate(h, upright(1, 5000, 5000));
    expect((await mutate(h, establishFirst)).operation.replayed).toBeTrue();
    await expectAsync(mutate(h, command('supplies', 2))).toBeRejectedWithError('HOME_SUPPLIES_UNAVAILABLE');
    expect((await read(h)).holdings).toEqual({ timber: 94, cloth: 24 });
  });
  it('keeps the same pieces, revision history and budget if the optional clearing is accepted later', async () => {
    const h = fresh();
    const first = upright(0, 400, 0);
    const saved = await mutate(h, first);
    const plan = await h.options.planSite({ ownerUserId: OWNER, world: h.current });
    expect(plan.home).not.toEqual({ x: 400, y: 0 });
    const home = await mutate(h, command('establish', 1, { site: plan.parking }));
    expect(home.established).toBeTrue();
    expect(home.starterSuppliesClaimed).toBeTrue();
    expect(home.spatial).toEqual(saved.spatial);
    expect(h.current.construction).toBeUndefined();
    expect((await read(h)).holdings).toEqual(saved.holdings);
    expect((await mutate(h, first)).operation.replayed).toBeTrue();
    await expectAsync(mutate(h, command('supplies', 2))).toBeRejectedWithError('HOME_SUPPLIES_UNAVAILABLE');
  });
});

describe('transactional homestead authority', () => {
  it('requires explicit enablement and integrated planning/placement before publishing anything', async () => {
    const disabled = harness({ enabled: () => false });
    await expectAsync(establish(disabled)).toBeRejectedWithError('HOME_DISABLED');
    expect(disabled.acquireFence).not.toHaveBeenCalled();
    const missingPlanner = harness({ planSite: undefined });
    await expectAsync(establish(missingPlanner)).toBeRejectedWithError('HOME_INTEGRATION_NOT_READY');
    const missingPlacement = harness({ validatePlacement: undefined });
    await expectAsync(establish(missingPlacement)).toBeRejectedWithError('HOME_INTEGRATION_NOT_READY');
    expect(missingPlanner.record()).toBeNull(); expect(missingPlacement.record()).toBeNull();
  });
  it('reads absent homes without creating records and retains readable state when disabled', async () => {
    const h = harness(); expect((await h.service.read({ ownerUserId: OWNER })).established).toBeFalse();
    expect(h.HomeModel.create).not.toHaveBeenCalled(); await establish(h);
    const disabled = buildForestHomesteadService({ ...h.options, enabled: () => false });
    expect((await disabled.read({ ownerUserId: OWNER })).established).toBeTrue();
    const recovered = await disabled.mutate({ ownerUserId: OWNER, command: command('recover', 1) });
    expect(recovered.revision).toBe(2); expect(recovered.holdings).toEqual(h.record().holdings);
    await expectAsync(disabled.mutate({ ownerUserId: OWNER,
      command: command('home', 2, { design: DEFAULT_HOME_DESIGN }) })).toBeRejectedWithError('HOME_DISABLED');
  });
  it('establishes stable distinct identities, server-planned geography, and one bounded material grant', async () => {
    const h = harness(), first = await establish(h);
    expect(first.revision).toBe(1); expect(new Set([first.layoutId, first.homeId, first.cartId]).size).toBe(3);
    expect(first.holdings.timber + first.cartCommitment.timber).toBe(96);
    expect(first.holdings.cloth + first.cartCommitment.cloth).toBe(24);
    expect(first.receipts).toBeUndefined();
    expect(h.acquireFence).toHaveBeenCalled(); expect(h.validatePlacement).toHaveBeenCalledTimes(1);
    const read = await buildForestHomesteadService(h.options).read({ ownerUserId: OWNER });
    expect(read.cartId).toBe(first.cartId); expect(read.layout).toEqual(first.layout);
    await expectAsync(mutate(h, command('establish', 1))).toBeRejectedWithError('HOME_ALREADY_ESTABLISHED');
  });
  it('places and moves a bench off the homestead and returns its timber exactly once', async () => {
    const empty = { find: () => ({ sort: () => ({ limit: () => ({ session: () => query([]) }) }) }) };
    const { validatePiecePlacement } = buildForestHomesteadGeography({ TreeModel: empty, MarkerModel: empty,
      readGarden: async () => ({ plants: [{ plantId: 'test', worldX: 5000, worldY: 5100 }] }) });
    const h = harness({ validatePiecePlacement });
    const initial = await establish(h);
    const point = { x: 5000, y: 5000 };
    const place = command('piece-place', initial.revision, { kind: 'bench', point, rotation: 0 });
    await expectAsync(mutate(h, { ...place, point: { x: 5000, y: 5100 } })).toBeRejectedWithError('HOME_PIECE_BLOCKED');
    expect(h.record().holdings).toEqual(initial.holdings);
    const saved = await mutate(h, place);
    expect(saved.pieces).toEqual([{ id: place.operationId, kind: 'bench', point, rotation: 0, timber: 6 }]);
    expect(saved.holdings.timber).toBe(initial.holdings.timber - 6);
    expect((await mutate(h, place)).operation.replayed).toBeTrue();
    expect(homesteadPlacementAllowed(saved, { worldX: point.x, worldY: point.y })).toBeFalse();
    expect(homesteadTerrainProtections(saved)).toContain(jasmine.objectContaining({ id: `piece:${place.operationId}`, ...point }));
    const withCart = await mutate(h, command('cart', saved.revision, { design: DEFAULT_CART_DESIGN }));
    expect(withCart.holdings).toEqual(saved.holdings);
    const moved = await mutate(h, command('piece-move', withCart.revision,
      { pieceId: place.operationId, point: { x: 5000, y: 4988 }, rotation: 3 }));
    expect(moved.pieces[0]).toEqual({ ...saved.pieces[0], point: { x: 5000, y: 4988 }, rotation: 3 });
    expect(moved.holdings).toEqual(saved.holdings);
    expect((await h.service.read({ ownerUserId: OWNER })).pieces).toEqual(moved.pieces);
    const pack = command('piece-pack', moved.revision, { pieceId: place.operationId });
    expect((await mutate(h, pack)).pieces).toEqual([]);
    expect((await mutate(h, pack)).holdings).toEqual(initial.holdings);
    await expectAsync(mutate(h, command('piece-pack', moved.revision + 1, { pieceId: place.operationId })))
      .toBeRejectedWithError('HOME_PIECE_CHANGED');
  });
  it('checks elevated construction against active terrain and existing ground reservations', async () => {
    const empty = { find: () => ({ sort: () => ({ limit: () => ({ session: () => query([]) }) }) }) };
    const seed = createHomeStudyFixture({ generation: 4 }).seed;
    const worldWithTerrain = { ...world(), worldSeed: seed, terrain: { generationVersion: 4 } };
    const { readSpatialGround } = buildForestHomesteadGeography({
      TreeModel: empty, MarkerModel: empty, readGarden: async () => ({ plants: [{ worldX: 5000, worldY: 5000 }] }),
      readTerrain: async ({ bounds }) => queryOwnerTerrain({ seed, bounds, generationVersion: 4, records: [] })
    });
    const record = await establish(harness());
    const ground = await readSpatialGround({ record, world: worldWithTerrain, ownerUserId: OWNER, session: {},
      build: { joints: [{ x: 5000, y: 5000 }], benches: [] } });
    expect(ground(5000, 5000).reserved).toBeTrue();
    expect(ground(7000, 7000).reserved).toBeTrue();
    const clearPlots = [4780, 4820, 4860, 4900, 5100, 5140, 5180].filter(x => ground(x, 5000).placeable);
    expect(clearPlots.length).toBeGreaterThan(0);
  });
  it('saves a footing at the elevation streamed to the owner camera', async () => {
    const terrainToken = `${FOREST}:1`;
    const activeWorld = { ...world(), terrain: { schemaVersion: 1, generationVersion: ESCARPMENT_GENERATION,
      activationId: FOREST, revision: 1, state: 'active', phase: 'ready', cursor: null } };
    const readTerrain = async ({ bounds }) => queryOwnerTerrain({
      seed: activeWorld.worldSeed, bounds, generationVersion: ESCARPMENT_GENERATION, records: []
    });
    const readRegion = buildForestOwnerTerrainRegionService({ readTerrain,
      WorldModel: { findOne: () => query(activeWorld), exists: async () => true },
      DeletionModel: { exists: () => query(null) } });
    const terrain = createOwnerForestTerrainScene({ descriptor: forestTerrainDescriptor(activeWorld),
      fetchRegion: async url => {
        const params = new URL(url, 'https://forest.test').searchParams;
        return copy(await readRegion({ ownerUserId: OWNER, token: params.get('token'),
          districts: params.get('districts').split(',').map(key => {
            const [cellX, cellY] = key.split(':').map(Number);
            return { cellX, cellY };
          }) }));
      } });
    const point = { worldX: 1856, worldY: 808, radius: 8 };
    await terrain.ensure(point);
    const height = terrain.reliefHeight(point);
    expect(height).toBeLessThan(-1);
    expect(terrain.sample(point).placeable).toBeTrue();
    const empty = { find: () => ({ sort: () => ({ limit: () => ({ session: () => query([]) }) }) }) };
    const { readSpatialGround } = buildForestHomesteadGeography({
      TreeModel: empty, MarkerModel: empty, readGarden: async () => null, readTerrain
    });
    const h = harness({ readSpatialGround, WorldModel: { findOne: () => query(activeWorld), updateOne: async () => ({ matchedCount: 1 }) } });
    const home = await mutate(h, command('establish', 0, { terrainToken }));
    const edit = { action: 'establish', id: crypto.randomUUID(), point: { x: point.worldX, y: point.worldY, z: 0 }, height: 48 };
    await expectAsync(mutate(h, command('spatial-edit', home.revision, { terrainToken, edit })))
      .toBeRejectedWithError('HOME_STRUCTURE_BLOCKED');
    edit.point.z = Math.round(height);
    const saved = await mutate(h, command('spatial-edit', home.revision, { terrainToken, edit }));
    expect(saved.spatial.joints[0].z).toBeCloseTo(height, 8);
  });
  it('reloads and refunds a vertical panel as one ordered boundary', async () => {
    const h = harness({ readSpatialGround: async () => () => ({ z: 0, placeable: true }) });
    let current = await establish(h);
    const save = async edit => {
      current = await mutate(h, command('spatial-edit', current.revision, { edit }));
    };
    const a = crypto.randomUUID(), b = crypto.randomUUID(), id = crypto.randomUUID();
    await save({ action: 'establish', id: a, point: { x: 5000, y: 5000, z: 0 }, height: 48 });
    await save({ action: 'establish', id: b, point: { x: 5120, y: 5000, z: 0 }, height: 48 });
    const timber = current.holdings.timber;
    const corners = [a + '/base', b + '/base', b + '/top', a + '/top'];
    await save({ action: 'span', id, corners });
    const reloaded = await h.service.read({ ownerUserId: OWNER });
    expect(reloaded.spatial.surfaces).toEqual([{ id, corners, cost: 3 }]);
    await save({ action: 'pack', id });
    expect(current.holdings.timber).toBe(timber);
  });
  it('commits elevated space and its bench through the same revision and timber ledger', async () => {
    const h = harness({ readSpatialGround: async () => () => ({ z: 0, placeable: true }) });
    const before = await establish(h);
    let current = before;
    const save = async edit => {
      const intent = command('spatial-edit', current.revision, edit ? { edit } : {});
      current = await mutate(h, intent);
      return intent;
    };
    const uuid = () => crypto.randomUUID();
    const corners = [];
    for (const [x, y] of [[5000, 5000], [5120, 5000], [5000, 5120]]) {
      const id = uuid();
      await save({ action: 'establish', id, point: { x, y, z: 0 }, height: 48 });
      corners.push(id + '/top');
    }
    const panel = uuid(), bench = uuid();
    await save({ action: 'span', id: panel, corners });
    const place = await save({ action: 'bench', id: bench, point: { x: 5030, y: 5030, z: 48 }, support: panel, rotation: 1 });
    expect(current.holdings.timber).toBe(before.holdings.timber - 15);
    expect((await mutate(h, place)).operation.replayed).toBeTrue();
    expect((await h.service.read({ ownerUserId: OWNER })).spatial.benches[0].z).toBe(48);
    expect(homesteadPlacementAllowed(current, { worldX: 5050, worldY: 5050 })).toBeFalse();
    const committed = h.record();
    await expectAsync(mutate(h, command('spatial-edit', current.revision, { edit: { action: 'pack', id: panel } })))
      .toBeRejectedWithError('HOME_STRUCTURE_BLOCKED');
    expect(h.record()).toEqual(committed);
    await save({ action: 'pack', id: bench });
    expect(current.holdings.timber).toBe(before.holdings.timber - 9);
    const cart = await mutate(h, command('cart', current.revision, { design: DEFAULT_CART_DESIGN }));
    expect(cart.holdings).toEqual(current.holdings);
  });
  it('replays and reloads a foundation built from bare ground with fractional joint coordinates', async () => {
    const h = harness({ readSpatialGround: async () => () => ({ z: 0, placeable: true }) });
    const before = await establish(h);
    const first = crypto.randomUUID(), second = crypto.randomUUID();
    const edits = [
      { action: 'lay', id: first, start: { x: 5000, y: 5000, z: 0 }, point: { x: 5060, y: 5021, z: 0 } },
      { action: 'extend', id: second, from: first + '/end', point: { x: 5093, y: 5032.55, z: 0 }, grounded: true }
    ];
    let current = before;
    let lastIntent;
    for (const edit of edits) {
      lastIntent = command('spatial-edit', current.revision, { edit });
      current = await mutate(h, lastIntent);
    }

    expect((await mutate(h, lastIntent)).operation.replayed).toBeTrue();
    const reloaded = await h.service.read({ ownerUserId: OWNER });
    expect(reloaded.spatial.joints).toEqual([
      { id: first + '/base', x: 5000, y: 5000, z: 0, grounded: true },
      { id: first + '/end', x: 5060, y: 5021, z: 0, grounded: true },
      { id: second + '/end', x: 5093, y: 5032.55, z: 0, grounded: true }
    ]);
    expect(reloaded.holdings.timber).toBe(before.holdings.timber - 4);
  });

  it('saves a shelter with the shared timber ledger and validates both connected roofs together', async () => {
    const empty = { find: () => ({ sort: () => ({ limit: () => ({ session: () => query([]) }) }) }) };
    const geography = buildForestHomesteadGeography({
      TreeModel: empty, MarkerModel: empty,
      readGarden: async () => ({ plants: [{ worldX: 5200, worldY: 5200 }] })
    });
    const h = harness({ guidedStart: true, ...geography,
      planSite: async () => planHomeCartSite(createHomeStudyFixture({ generation: 0 })) });
    await expectAsync(mutate(h, command('structure-post', 0, { x: 5000, y: 5000, height: 48 })))
      .toBeRejectedWithError('HOME_NOT_ESTABLISHED');
    const plan = await h.options.planSite();
    let home = await mutate(h, command('establish', 0, { site: plan.parking }));
    const save = async (action, extra = {}) => {
      const edit = command(action, home.revision, extra);
      home = await mutate(h, edit);
      return edit;
    };
    const post = (x, y, height = 48) => ({ x, y, height });
    await expectAsync(mutate(h, command('structure-post', home.revision, post(5000, 5000))))
      .toBeRejectedWithError('HOME_SUPPLIES_REQUIRED');
    await save('supplies');
    await save('piece-place', { kind: 'bench', point: { x: 4900, y: 5000 }, rotation: 1 });
    const blockedPost = point => mutate(h, command('structure-post', home.revision, point));
    await expectAsync(blockedPost(post(4900, 5000))).toBeRejectedWithError('HOME_STRUCTURE_BLOCKED');
    await expectAsync(blockedPost(post(5200, 5200))).toBeRejectedWithError('HOME_STRUCTURE_BLOCKED');
    const ids = [];
    for (const [x, y] of [[5000, 5000], [5070, 5000], [5000, 5060], [5070, 5060]]) {
      ids.push((await save('structure-post', post(x, y))).operationId);
    }
    const [a, b, c, d] = ids;
    const cover = (...corners) => ({ attachments: corners.map(pieceId => ({ pieceId, point: 'top' })) });
    const first = await save('structure-covering', cover(a, b, c));
    await save('structure-covering', cover(b, c, d));
    expect(home.holdings.timber).toBe(76);
    expect(home.cartDesign).toBeNull();
    expect(homesteadPlacementAllowed(home, { worldX: 5030, worldY: 5030 })).toBeFalse();
    const protections = homesteadTerrainProtections(home);
    expect(protections).toContain(jasmine.objectContaining({ x: 5000, y: 5000 }));
    for (const x of [5000, 5020, 5040, 5070]) for (const y of [5000, 5030, 5060]) {
      expect(protections.some(p => Math.hypot(x - p.x, y - p.y) <= p.radius - 8)).toBeTrue();
    }
    const before = h.record();
    await expectAsync(mutate(h, command('structure-move', home.revision, { pieceId: b, ...post(5400, 5000) })))
      .toBeRejectedWithError('HOME_STRUCTURE_BLOCKED');
    await expectAsync(mutate(h, command('structure-pack', home.revision, { pieceId: b })))
      .toBeRejectedWithError('HOME_STRUCTURE_BLOCKED');
    expect(h.record()).toEqual(before);
    await save('structure-move', { pieceId: b, ...post(5080, 5000, 66) });
    expect(home.structures.slice(-2)).toEqual(before.structures.slice(-2));
    const pack = await save('structure-pack', { pieceId: first.operationId });
    expect(home.holdings.timber).toBe(79);
    expect((await mutate(h, pack)).operation.replayed).toBeTrue();
    expect((await h.service.read({ ownerUserId: OWNER })).structures).toEqual(home.structures);
    await save('cart', { design: DEFAULT_CART_DESIGN });
    expect(home.holdings.timber + home.cartCommitment.timber).toBe(79);
    await save('piece-pack', { pieceId: home.pieces[0].id });
    expect(home.holdings.timber + home.cartCommitment.timber).toBe(85);
  });
  it('lets the owner build a fence off the homestead while preserving an exit', async () => {
    const empty = { find: () => ({ sort: () => ({ limit: () => ({ session: () => query([]) }) }) }) };
    const { validatePiecePlacement } = buildForestHomesteadGeography({ TreeModel: empty, MarkerModel: empty,
      readGarden: async () => null });
    const h = harness({ validatePiecePlacement });
    let home = await establish(h), lastPlacement;
    const x = 5100, y = 5100;
    for (const [dx, dy, rotation] of [
      [-26, -52, 0], [26, -52, 0], [-52, -26, 1], [-52, 26, 1],
      [52, -26, 1], [52, 26, 1], [-26, 52, 0]
    ]) {
      lastPlacement = command('piece-place', home.revision, { kind: 'fence', point: { x: x + dx, y: y + dy }, rotation });
      home = await mutate(h, lastPlacement);
    }
    expect(home.pieces.length).toBe(7);
    expect((await mutate(h, lastPlacement)).operation.replayed).toBeTrue();
    expect((await h.service.read({ ownerUserId: OWNER })).pieces).toEqual(home.pieces);
    const close = command('piece-place', home.revision, { kind: 'fence', point: { x: x + 26, y: y + 52 }, rotation: 0 });
    await expectAsync(mutate(h, close)).toBeRejectedWithError('HOME_PIECE_ACCESS_BLOCKED');
    expect(h.record().holdings).toEqual(home.holdings);
    expect(h.record().revision).toBe(home.revision);
    h.validatePlacement.and.resolveTo(false);
    const packed = await mutate(h, command('piece-pack', home.revision, { pieceId: lastPlacement.operationId }));
    expect(packed.pieces.length).toBe(6);
    expect(packed.holdings.timber).toBe(home.holdings.timber + 2);
  });
  it('validates an entire fence draft and commits its timber and panels exactly once', async () => {
    const empty = { find: jasmine.createSpy('find').and.callFake(() =>
      ({ sort: () => ({ limit: () => ({ session: () => query([]) }) }) })) };
    const { validateFenceRun } = buildForestHomesteadGeography({ TreeModel: empty, MarkerModel: empty,
      readGarden: async () => null });
    const h = harness({ validateFenceRun });
    const initial = await establish(h);
    const panels = [
      { point: { x: 5050, y: 5050 }, rotation: 0 },
      { point: { x: 5102, y: 5050 }, rotation: 0 }
    ];
    const invalid = command('fence-place-run', initial.revision, { panels: [panels[0], panels[0]] });
    await expectAsync(mutate(h, invalid)).toBeRejectedWithError('HOME_PIECE_BLOCKED');
    expect(h.record().pieces).toBeUndefined();
    expect(h.record().holdings).toEqual(initial.holdings);
    empty.find.calls.reset();
    const input = command('fence-place-run', initial.revision, { panels });
    const saved = await mutate(h, input);
    expect(empty.find).toHaveBeenCalledTimes(2); // One neighborhood for both panels, one read per collection.
    expect(saved.pieces.map(({ point, rotation }) => ({ point, rotation }))).toEqual(panels);
    expect(saved.holdings.timber).toBe(initial.holdings.timber - 4);
    expect(saved.revision).toBe(initial.revision + 1);
    const replay = await mutate(h, input);
    expect(replay.operation.replayed).toBeTrue();
    expect(replay.pieces).toEqual(saved.pieces);
    expect(replay.holdings).toEqual(saved.holdings);
    const pieceIds = saved.pieces.map(piece => piece.id);
    await expectAsync(mutate(h, command('fence-pack-run', saved.revision, {
      pieceIds: [pieceIds[0], crypto.randomUUID()]
    }))).toBeRejectedWithError('HOME_PIECE_CHANGED');
    expect(() => canonicalHomesteadCommand(command('fence-pack-run', saved.revision, {
      pieceIds: [pieceIds[0], pieceIds[0]]
    }))).toThrowError('HOME_INVALID_INPUT');
    expect(h.record().pieces).toEqual(saved.pieces);
    expect(h.record().holdings).toEqual(saved.holdings);
    const removal = command('fence-pack-run', saved.revision, { pieceIds });
    h.validatePlacement.and.resolveTo(false);
    const packed = await mutate(h, removal);
    expect(packed.pieces).toEqual([]);
    expect(packed.holdings).toEqual(initial.holdings);
    expect(packed.revision).toBe(saved.revision + 1);
    const packedAgain = await mutate(h, removal);
    expect(packedAgain.operation.replayed).toBeTrue();
    expect(packedAgain.holdings).toEqual(initial.holdings);
  });
  it('accepts a perimeter corner beside the planned cart lane and protects the lane itself', async () => {
    const empty = { find: () => ({ sort: () => ({ limit: () => ({ session: () => query([]) }) }) }) };
    const { validateFenceRun } = buildForestHomesteadGeography({ TreeModel: empty, MarkerModel: empty,
      readGarden: async () => null });
    const h = harness({ validateFenceRun });
    const initial = await establish(h);
    h.corrupt(record => ({ ...record, layout: { ...record.layout, home: { x: 0, y: 400 }, parking: { x: 0, y: 490 },
      approach: [{ x: 0, y: -70 }, { x: -200, y: -70 }, { x: -200, y: 490 }, { x: 0, y: 490 }],
      route: [{ x: 0, y: 490 }, { x: 0, y: 1390 }, { x: 1200, y: 1390 }] },
    parking: { worldX: 851, worldY: -132, heading: 0 } }));
    const panels = [
      { point: { x: -120, y: 381 }, rotation: 1 },
      { point: { x: -120, y: 433 }, rotation: 1 },
      { point: { x: -94, y: 459 }, rotation: 0 }
    ];
    const existing = [
      { point: { x: -94, y: 251 }, rotation: 0 },
      { point: { x: -120, y: 277 }, rotation: 1 },
      { point: { x: -120, y: 329 }, rotation: 1 }
    ];
    const saved = await mutate(h, command('fence-place-run', initial.revision, { panels: existing }));
    const built = await mutate(h, command('fence-place-run', saved.revision, { panels }));
    expect(built.pieces.map(({ point, rotation }) => ({ point, rotation }))).toEqual([...existing, ...panels]);
    await expectAsync(mutate(h, command('fence-place-run', built.revision, {
      panels: [{ point: { x: 0, y: 580 }, rotation: 0 }]
    }))).toBeRejectedWithError('HOME_PIECE_BLOCKED');
  });
  it('checks the entire fence footprint against terrain, including the far post', async () => {
    const empty = { find: () => ({ sort: () => ({ limit: () => ({ session: () => query([]) }) }) }) };
    const { validatePiecePlacement } = buildForestHomesteadGeography({ TreeModel: empty, MarkerModel: empty,
      readGarden: async () => null, readTerrain: async () => ({
        generationVersion: 4, districts: [{ column: 2, row: 2, boulders: [], featureId: 'flat' }],
        features: [{ id: 'flat', bridges: [] }], relief: { clear: p => p.x < 5124 }
      }) });
    const home = await establish(harness());
    const args = { ownerUserId: OWNER, world: { ...world(), terrain: {} }, record: home };
    const piece = { kind: 'fence', point: { x: 5100, y: 5100 }, rotation: 0 };
    expect(await validatePiecePlacement({ ...args, piece })).toBeFalse();
    expect(await validatePiecePlacement({ ...args, piece: { ...piece, rotation: 1 } })).toBeTrue();
  });
  it('maps one rocky edge without replacing an orchard or parking and replays an equal retry', async () => {
    const clear = { obstacles: [], terrainAt: () => ({ walkable: true, placeable: true }) };
    const edge = { version: 1, offset: 0, angle: 62, distance: 400, seed: 23 };
    const planEdge = jasmine.createSpy('plan edge').and.resolveTo(edge);
    const h = harness({ orchardEnabled: () => true, planEdge,
      planOrchard: async ({ record }) => planForestOrchard(record.layout, record.parking, clear, clear),
      planOuting: async () => 580 });
    const home = await establish(h);
    const outing = await mutate(h, command('orchard-outing', home.revision, { provisionerSide: 1 }));
    const input = command('rocky-edge', outing.revision);
    const mapped = await mutate(h, input);
    expect(mapped.rockyEdge).toEqual(edge);
    expect(mapped.orchard).toEqual(outing.orchard);
    expect(mapped.parking).toEqual(outing.parking);
    expect((await mutate(h, input)).operation.replayed).toBeTrue();
    expect(planEdge).toHaveBeenCalledTimes(1);
    await expectAsync(mutate(h, command('rocky-edge', mapped.revision))).toBeRejectedWithError('HOME_ROCKY_EDGE_CHANGED');
  });
  it('can prepare the basin during forest entry without changing the old rocky-edge choice', async () => {
    const clear = { obstacles: [], terrainAt: () => ({ walkable: true, placeable: true }) };
    const edge = { version: 1, offset: 0, angle: 62, distance: 400, seed: 23 };
    const cliff = { ...edge, version: 3, cliff: 0 };
    const planEdge = jasmine.createSpy('plan edge').and.callFake(async options => options.cliff ? cliff : edge);
    const h = harness({ orchardEnabled: () => true, planEdge,
      planOrchard: async ({ record }) => planForestOrchard(record.layout, record.parking, clear, clear),
      planOuting: async () => 580 });
    const home = await establish(h);
    const outing = await mutate(h, command('orchard-outing', home.revision, { provisionerSide: 1 }));
    const pass = await mutate(h, command('rocky-edge', outing.revision));
    const input = command('rocky-cliff', pass.revision);
    const prepared = await mutate(h, input);
    expect(prepared.rockyEdge).toEqual(cliff);
    expect(prepared.orchard).toEqual(pass.orchard);
    expect(prepared.parking).toEqual(pass.parking);
    expect((await mutate(h, input)).operation.replayed).toBeTrue();
    expect(planEdge).toHaveBeenCalledTimes(2);
    await expectAsync(mutate(h, command('rocky-cliff', prepared.revision))).toBeRejectedWithError('HOME_ROCKY_EDGE_CHANGED');
  });
  it('saves an orchard tree away from home and unlocks its canopy dye after harvest', async () => {
    const clear = { obstacles: [], terrainAt: () => ({ walkable: true, placeable: true }) };
    const empty = { find: () => ({ sort: () => ({ limit: () => ({ session: () => query([]) }) }) }) };
    const { validateOrchardPlanting } = buildForestHomesteadGeography({ TreeModel: empty, MarkerModel: empty,
      readGarden: async () => null });
    let now = new Date('2026-12-03T23:45:00Z');
    const h = harness({ orchardEnabled: () => true, villageAvailable: async () => true, clock: () => now,
      planOrchard: async ({ record }) => planForestOrchard(record.layout, record.parking, clear, clear),
      validateOrchardPlanting });
    const initial = await establish(h);
    const opened = await mutate(h, command('orchard-survey', initial.revision));
    expect(opened.layout).toEqual(initial.layout);
    const { fork, branches } = orchardRoad(opened.layout, opened.orchard.site);
    expect(new Set(branches.map(({ tree }) => `${tree.x}:${tree.y}`)).size).toBe(2);
    expect(homesteadPlacementAllowed(opened, { worldX: fork.x, worldY: fork.y })).toBeFalse();
    const [quince, damson] = [orchardVariety(FOREST, 0), orchardVariety(FOREST, 1)];
    const paint = (revision, dye) => mutate(h, command('cart', revision, { design: { ...initial.cartDesign, cloth: dye } }));
    await expectAsync(paint(opened.revision, quince.dye)).toBeRejectedWithError('HOME_ORCHARD_DYE_LOCKED');
    await expectAsync(mutate(h, command('orchard-plant', opened.revision, { branch: 0 }))).toBeRejectedWithError('HOME_ORCHARD_CHANGED');
    const collect = command('orchard-collect', opened.revision, { branch: 0 });
    const seed = await mutate(h, collect);
    expect((await mutate(h, collect)).operation.replayed).toBeTrue();
    const wrong = command('orchard-plant', seed.revision, { branch: 0, plot: initial.layout.parking });
    await expectAsync(mutate(h, wrong)).toBeRejectedWithError('HOME_ORCHARD_PLANTING_BLOCKED');
    await expectAsync(mutate(h, command('orchard-plant', seed.revision, { branch: 0, plot: branches[0].tree })))
      .toBeRejectedWithError('HOME_ORCHARD_PLANTING_BLOCKED');
    expect(h.record().orchard.stages[0]).toBe('seed');
    const offered = seed.orchard.site.plots[0];
    const plot = { x: initial.layout.home.x - 805, y: initial.layout.home.y - 687 };
    const plant = command('orchard-plant', seed.revision, { branch: 0, plot });
    const planted = await mutate(h, plant);
    expect((await mutate(h, plant)).operation.replayed).toBeTrue();
    const tree = { id: orchardStarterTreeId(0), branch: 0, point: plot, stage: 'planted', pickedDay: null,
      ripensAt: now.getTime() + QUINCE_FIRST_GROWTH_MS };
    expect(planted.orchard.trees).toEqual([tree]);
    expect(planted.orchard.site.plots[0]).toEqual(offered);
    expect(homesteadPlacementAllowed(planted, { worldX: plot.x, worldY: plot.y })).toBeFalse();
    const pick = command('orchard-harvest', planted.revision, { treeId: tree.id });
    now = new Date(tree.ripensAt - 1);
    await expectAsync(mutate(h, pick)).toBeRejectedWithError('HOME_ORCHARD_CHANGED');
    now = new Date(tree.ripensAt);
    const harvested = await mutate(h, pick);
    expect(availableOrchardDyes(harvested)).toEqual([quince.dye]);
    expect(harvested.orchard.trees).toEqual([{ ...tree, stage: 'harvested', pickedAt: now.getTime() }]);
    expect(harvested.village).toBeUndefined();
    await expectAsync(mutate(h, command('village-pick-grown-quince', harvested.revision, { provisionerSide: -1 })))
      .toBeRejectedWithError('HOME_VILLAGE_CHANGED');
    await expectAsync(paint(harvested.revision, damson.dye)).toBeRejectedWithError('HOME_ORCHARD_DYE_LOCKED');
    const cart = await paint(harvested.revision, quince.dye);
    expect(cart.cartDesign.cloth).toBe(quince.dye);
    expect(cart.holdings).toEqual(initial.holdings);
    const reloaded = await h.service.read({ ownerUserId: OWNER });
    expect(reloaded.orchard.stages).toEqual(['harvested', 'undiscovered']);
    expect(reloaded.orchard.trees).toEqual(harvested.orchard.trees);
  });

  it('lets an existing planted quince supply jam, with its own daily harvest and one fruit in the Satchel', async () => {
    const clear = { obstacles: [], terrainAt: () => ({ walkable: true, placeable: true }) };
    let now = new Date('2026-12-03T23:45:00Z');
    const h = harness({ orchardEnabled: () => true, villageAvailable: async () => true, planOuting: async () => 580,
      clock: () => now, planOrchard: async ({ record }) => planForestOrchard(record.layout, record.parking, clear, clear) });
    const initial = await establish(h), side = { provisionerSide: -1 };
    const mapped = await mutate(h, command('orchard-survey', initial.revision));
    const plot = { x: initial.layout.home.x - 805, y: initial.layout.home.y - 687 };
    const previousPicking = quincePickingDay(now) - 1;
    const legacy = { site: mapped.orchard.site, stages: ['harvested', 'undiscovered'],
      plantings: [plot, null], grownQuincePickedDay: previousPicking };
    h.corrupt(record => ({ ...record, orchard: legacy }));
    let saved = await h.service.read({ ownerUserId: OWNER });
    const tree = { id: orchardStarterTreeId(0), branch: 0, point: plot, stage: 'harvested', pickedDay: previousPicking };
    expect(saved.orchard.trees).toEqual([tree]);
    expect(plantedOrchardTreeForm(FOREST, tree)).toEqual(orchardTreeForm(FOREST, 0, 'yard'));
    expect(h.record().orchard).toEqual(legacy);
    const calendar = { ...side, timeZone: 'America/New_York' };
    const next = async (action, args = side) => { saved = await mutate(h, command(action, saved.revision, args)); };
    const pick = command('village-pick-grown-quince', saved.revision, calendar);
    saved = await mutate(h, pick);
    expect(saved.orchard.trees).toEqual([{ ...tree, pickedDay: null, pickedAt: now.getTime() }]);
    expect(h.record().orchard.trees).toEqual(saved.orchard.trees);
    expect(h.record().orchard.plantings).toBeUndefined();
    expect(saved.village).toEqual(jasmine.objectContaining({ carryingQuince: true, pickedDay: null }));
    expect((await mutate(h, pick)).operation.replayed).toBeTrue();
    expect((await h.service.read({ ownerUserId: OWNER })).village.carryingQuince).toBeTrue();
    await next('village-make-preserves');
    expect(itemCount(saved.village, 'satchel', QUINCE_JAM)).toBe(1);
    await expectAsync(next('village-pick-grown-quince', calendar)).toBeRejectedWithError('HOME_VILLAGE_CHANGED');
    await next('orchard-outing');
    await next('village-pick-quince', calendar);
    const wildPickedAt = now.getTime();
    expect(saved.village.pickedAt).toBe(wildPickedAt);
    now = new Date('2026-12-04T00:00:00Z');
    await next('village-make-preserves');
    await expectAsync(next('village-pick-grown-quince', calendar)).toBeRejectedWithError('HOME_VILLAGE_CHANGED');
    await expectAsync(next('village-pick-quince', calendar)).toBeRejectedWithError('HOME_VILLAGE_CHANGED');
    now = new Date('2026-12-04T05:00:00Z');
    await next('village-pick-grown-quince', calendar);
    expect(saved.orchard.trees).toEqual([{ ...tree, pickedDay: null, pickedAt: now.getTime() }]);
    expect(saved.village.pickedAt).toBe(wildPickedAt);
    await next('village-make-preserves');
    await next('village-pick-quince', calendar);
    expect(saved.village.pickedAt).toBe(now.getTime());
    expect(availableOrchardDyes(saved)).toEqual([orchardVariety(FOREST, 0).dye]);
  });

  it('targets individual quince trees and keeps the dye unlock shared across them', async () => {
    const clear = { obstacles: [], terrainAt: () => ({ walkable: true, placeable: true }) };
    const now = new Date('2026-12-03T12:00:00Z');
    const h = harness({ orchardEnabled: () => true, villageAvailable: async () => true, clock: () => now,
      planOrchard: async ({ record }) => planForestOrchard(record.layout, record.parking, clear, clear) });
    const initial = await establish(h);
    const mapped = await mutate(h, command('orchard-survey', initial.revision));
    const starter = { id: orchardStarterTreeId(0), branch: 0, point: mapped.orchard.site.plots[0],
      stage: 'harvested', pickedDay: quincePickingDay(now) - 1 };
    const second = { ...starter, id: crypto.randomUUID(), point: { x: starter.point.x + 600, y: starter.point.y - 400 }, pickedDay: null };
    h.corrupt(record => ({ ...record, orchard: { ...record.orchard, stages: ['harvested', 'undiscovered'], trees: [starter, second] } }));
    const pick = (revision, treeId) => mutate(h, command('village-pick-grown-quince', revision, { provisionerSide: -1, treeId }));
    await expectAsync(pick(mapped.revision, crypto.randomUUID())).toBeRejectedWithError('HOME_VILLAGE_CHANGED');
    const pickedSecond = await pick(mapped.revision, second.id);
    expect(pickedSecond.orchard.trees).toEqual([starter, { ...second, pickedAt: now.getTime() }]);
    await expectAsync(pick(pickedSecond.revision, starter.id)).toBeRejectedWithError('HOME_VILLAGE_CHANGED');
    const jam = await mutate(h, command('village-make-preserves', pickedSecond.revision, { provisionerSide: -1 }));
    const pickedStarter = await pick(jam.revision, starter.id);
    expect(pickedStarter.orchard.trees.map(tree => tree.pickedAt)).toEqual([now.getTime(), now.getTime()]);
    expect(availableOrchardDyes(pickedStarter)).toEqual([orchardVariety(FOREST, 0).dye]);
    expect(homesteadPlacementAllowed(pickedStarter, worldPoint(second.point))).toBeFalse();
    expect(homesteadTerrainProtections(pickedStarter).some(point => point.x === second.point.x && point.y === second.point.y))
      .toBeTrue();
  });

  it('spends a quince on a seed, plants another tree, and propagates again from its fruit', async () => {
    const clear = { obstacles: [], terrainAt: () => ({ walkable: true, placeable: true }) };
    const empty = { find: () => ({ sort: () => ({ limit: () => ({ session: () => query([]) }) }) }) };
    const { validateOrchardPlanting } = buildForestHomesteadGeography({ TreeModel: empty, MarkerModel: empty,
      readGarden: async () => null });
    let now = new Date('2026-12-03T23:45:00Z');
    const h = harness({ orchardEnabled: () => true, villageAvailable: async () => true, validateOrchardPlanting,
      clock: () => now, planOrchard: async ({ record }) => planForestOrchard(record.layout, record.parking, clear, clear) });
    const initial = await establish(h), side = { provisionerSide: -1 };
    const mapped = await mutate(h, command('orchard-survey', initial.revision));
    const starter = { id: orchardStarterTreeId(0), branch: 0, point: mapped.orchard.site.plots[0],
      stage: 'harvested', pickedDay: quincePickingDay(now) - 1 };
    h.corrupt(record => ({ ...record, orchard: { ...record.orchard, stages: ['harvested', 'undiscovered'], trees: [starter] } }));
    let saved = await mutate(h, command('village-pick-grown-quince', mapped.revision, { ...side, treeId: starter.id }));
    const saveSeed = command('village-save-quince-seed', saved.revision, side);
    saved = await mutate(h, saveSeed);
    expect(saved.village.carryingQuince).toBeFalse();
    expect(saved.orchard.savedQuinceSeed).toBeTrue();
    expect((await mutate(h, saveSeed)).operation.replayed).toBeTrue();
    await expectAsync(mutate(h, command('village-make-preserves', saved.revision, side)))
      .toBeRejectedWithError('HOME_VILLAGE_CHANGED');
    const treeId = crypto.randomUUID();
    await expectAsync(mutate(h, command('orchard-plant-saved-quince', saved.revision, { treeId, plot: starter.point })))
      .toBeRejectedWithError('HOME_ORCHARD_PLANTING_BLOCKED');
    expect(h.record().orchard.savedQuinceSeed).toBeTrue();
    const plot = { x: starter.point.x + 600, y: starter.point.y - 400 };
    const plant = command('orchard-plant-saved-quince', saved.revision, { treeId, plot });
    saved = await mutate(h, plant);
    expect(saved.orchard.savedQuinceSeed).toBeUndefined();
    expect((await mutate(h, plant)).operation.replayed).toBeTrue();
    expect((await h.service.read({ ownerUserId: OWNER })).orchard.trees).toEqual(saved.orchard.trees);
    const ripensAt = now.getTime() + QUINCE_FIRST_GROWTH_MS;
    expect(saved.orchard.trees[1]).toEqual({ id: treeId, branch: 0, point: plot,
      stage: 'planted', pickedDay: null, ripensAt });
    await expectAsync(mutate(h, command('orchard-harvest', saved.revision, { treeId }))).toBeRejectedWithError('HOME_ORCHARD_CHANGED');
    now = new Date('2026-12-04T05:00:00Z');
    await expectAsync(mutate(h, command('village-pick-grown-quince', saved.revision, { ...side, treeId })))
      .toBeRejectedWithError('HOME_VILLAGE_CHANGED');

    now = new Date(ripensAt);
    saved = await mutate(h, command('village-pick-grown-quince', saved.revision, { ...side, treeId }));
    expect(saved.village.carryingQuince).toBeTrue();
    expect(saved.orchard.trees[1]).toEqual(jasmine.objectContaining({ stage: 'harvested', pickedAt: now.getTime() }));
    saved = await mutate(h, command('village-save-quince-seed', saved.revision, side));
    expect(saved.orchard.savedQuinceSeed).toBeTrue();
    await expectAsync(mutate(h, command('orchard-plant-saved-quince', saved.revision, { treeId, plot: { x: plot.x + 400, y: plot.y } })))
      .toBeRejectedWithError('HOME_ORCHARD_CHANGED');
    saved = await mutate(h, command('orchard-plant-saved-quince', saved.revision,
      { treeId: crypto.randomUUID(), plot: { x: plot.x + 400, y: plot.y } }));
    expect(saved.orchard.trees.length).toBe(3);
    expect(availableOrchardDyes(saved)).toEqual([orchardVariety(FOREST, 0).dye]);
  });

  it('can take the fork before Amber Clearing and size each branch independently', () => {
    const layout = { version: 1, home: { x: 400, y: 0 }, parking: { x: 400, y: 90 },
      approach: [{ x: 0, y: 90 }, { x: 400, y: 90 }], route: [{ x: 400, y: 90 }, { x: 1600, y: 90 }, { x: 1600, y: 990 }] };
    const clear = { obstacles: [], terrainAt: () => ({ walkable: true, placeable: true }) };
    const roadLand = { ...clear, terrainAt: ({ worldX: x, worldY: y }) => ({
      walkable: y <= 990 && x <= 2050, placeable: y <= 990 && x <= 2050
    }) };
    const site = planForestOrchard(layout, { worldX: 400, worldY: 90 }, roadLand, clear);
    expect(site.forkDistance).toBeLessThan(0);
    expect(site.branchDistances[0]).toBeLessThan(site.branchDistances[1]);
    expect(orchardRoad(layout, site).extendsAmber).toBeFalse();
  });

  it('preserves planted trees and the old route in legacy orchard records', async () => {
    const h = harness();
    const initial = await establish(h);
    const site = { version: 1, forkDistance: 840, branchDistance: 490,
      plots: [{ x: initial.layout.home.x + 125, y: initial.layout.home.y - 54 },
        { x: initial.layout.home.x + 125, y: initial.layout.home.y - 106 }] };
    h.corrupt(record => ({ ...record, orchard: { site, stages: ['planted', 'seed'] } }));
    const read = await h.service.read({ ownerUserId: OWNER });
    expect(read.orchard.site).toEqual(site);
    expect(read.orchard.trees).toEqual([{ id: orchardStarterTreeId(0), branch: 0, point: site.plots[0], stage: 'planted', pickedDay: null }]);
    expect(homesteadPlacementAllowed(read, { worldX: site.plots[0].x, worldY: site.plots[0].y })).toBeFalse();
    expect(orchardRoad(read.layout, site).extendsAmber).toBeTrue();
  });

  it('adds a reserved outing to an unmapped home, with one quince claim shared by both sources', async () => {
    const clear = { obstacles: [], terrainAt: () => ({ walkable: true, placeable: true }) };
    const h = harness({ orchardEnabled: () => true,
      planOrchard: async ({ record }) => planForestOrchard(record.layout, record.parking, clear, clear),
      planOuting: async ({ record: { layout }, site, provisionerSide }) => {
        const stall = provisionerSite(layout, provisionerSide);
        return provisionerFits(stall, clear) && planWalledOrchard(layout, site, stall, clear);
      } });
    const initial = await establish(h);
    const remember = command('orchard-outing', initial.revision, { provisionerSide: -1 });
    const opened = await mutate(h, remember);
    expect(opened.layout).toEqual(initial.layout);
    expect(opened.parking).toEqual(initial.parking);
    expect((await mutate(h, remember)).operation.replayed).toBeTrue();
    const { site, outing } = opened.orchard;
    const stall = provisionerSite(opened.layout, outing.provisionerSide);
    const wall = walledOrchardSite(opened.layout, site, outing.spurLength);
    for (const point of [stall.bay, wall.apron, wall.tree, wall.opening]) {
      expect(homesteadPlacementAllowed(opened, worldPoint(point))).toBeFalse();
      expect(homesteadTerrainProtections(opened).some(p => Math.hypot(p.x - point.x, p.y - point.y) <= p.radius)).toBeTrue();
    }
    const cart = { ...DEFAULT_CART_DESIGN, supports: TANSY_CART_FRAME };
    const drive = ({ a, b }, solids) => {
      const heading = Math.atan2(b.y - a.y, b.x - a.x);
      const from = { ...worldPoint(a), heading, design: cart }, to = { ...worldPoint(b), heading, design: cart };
      const passable = p => !outingBlocks(solids, p);
      const midpoint = { ...from, worldX: (a.x + b.x) / 2, worldY: (a.y + b.y) / 2 };
      expect(cartPoseClear(to, passable)).toBeTrue();
      expect(cartSweepClear(from, midpoint, passable)).toBeTrue();
      expect(cartSweepClear(midpoint, to, passable)).toBeTrue();
      expect(cartDismount(to, passable)).not.toBeNull();
      expect(cartSweepClear(to, { ...to, heading: heading + Math.PI }, passable)).toBeTrue();
    };
    drive(stall.road, stall.solids);
    drive(wall.road, wall.solids);
    expect(outingBlocks(wall.solids, worldPoint(wall.opening, 11))).toBeFalse();
    expect(outingBlocks(wall.solids, worldPoint(wall.stones[0], 11))).toBeTrue();
    const collected = await mutate(h, command('orchard-collect', opened.revision, { branch: 0 }));
    await expectAsync(mutate(h, command('orchard-collect', collected.revision, { branch: 0 })))
      .toBeRejectedWithError('HOME_ORCHARD_CHANGED');
    expect((await h.service.read({ ownerUserId: OWNER })).orchard).toEqual(collected.orchard);
  });

  it('keeps a saved orchard and its harvest when an outing cannot fit or is disabled', async () => {
    const h = harness({ orchardEnabled: () => true, planOuting: async () => null });
    const initial = await establish(h);
    const site = { version: 1, forkDistance: 840, branchDistance: 490,
      plots: [{ x: initial.layout.home.x + 125, y: initial.layout.home.y - 54 },
        { x: initial.layout.home.x + 125, y: initial.layout.home.y - 106 }] };
    h.corrupt(record => ({ ...record, orchard: { site, stages: ['harvested', 'seed'] } }));
    const before = h.record();
    const remember = command('orchard-outing', initial.revision, { provisionerSide: -1 });
    await expectAsync(mutate(h, remember)).toBeRejectedWithError('HOME_OUTING_UNAVAILABLE');
    expect(h.record()).toEqual(before);
    const gated = buildForestHomesteadService({ ...h.options, orchardEnabled: () => false });
    await expectAsync(gated.mutate({ ownerUserId: OWNER, command: remember })).toBeRejectedWithError('HOME_DISABLED');
    const open = buildForestHomesteadService({ ...h.options, planOuting: async () => 580 });
    const saved = await open.mutate({ ownerUserId: OWNER, command: remember });
    expect(saved.orchard.site).toEqual(site);
    expect(saved.orchard.stages).toEqual(before.orchard.stages);
    expect(availableOrchardDyes(saved)).toEqual(availableOrchardDyes(before));
  });

  it('saves a hearth before mapping, then keeps each daily batch in the Satchel without spending the seed', async () => {
    const empty = { find: () => ({ sort: () => ({ limit: () => ({ session: () => query([]) }) }) }) };
    const geography = buildForestHomesteadGeography({ TreeModel: empty, MarkerModel: empty,
      readGarden: async () => null, amberClearingEnabled: () => true });
    let now = new Date('2026-11-24T23:45:00Z');
    const h = harness({ ...geography, orchardEnabled: () => true, clock: () => now,
      planSite: async () => planHomeCartSite(createHomeStudyFixture({ generation: 0 })) });
    const initial = await establish(h), side = { provisionerSide: -1 };
    const setJar = command('village-set-jar', initial.revision, side);
    const prepared = await mutate(h, setJar);
    expect(prepared.orchard).toBeUndefined();
    expect((await h.service.read({ ownerUserId: OWNER })).village.cleanJar).toBeTrue();
    expect((await mutate(h, setJar)).operation.replayed).toBeTrue();
    const hearth = preservingHearth(initial.layout, side.provisionerSide);
    expect(homesteadPlacementAllowed(prepared, worldPoint(hearth.hearth))).toBeFalse();
    expect(homesteadPlacementAllowed(prepared, worldPoint(hearth.walk.at(-1)))).toBeFalse();
    expect(homesteadTerrainProtections(prepared).some(p => p.x === hearth.hearth.x && p.y === hearth.hearth.y)).toBeTrue();
    const stall = provisionerSite(initial.layout, side.provisionerSide);
    const heading = Math.atan2(stall.bay.y - stall.turn.y, stall.bay.x - stall.turn.x);
    const ridge = { ...DEFAULT_CART_DESIGN, supports: TANSY_CART_FRAME };
    const turn = { ...worldPoint(stall.turn), heading, design: ridge };
    const bay = { ...turn, ...worldPoint(stall.bay) };
    const clear = p => !outingBlocks([...stall.solids, hearth.solid], p);
    expect(cartSweepClear(turn, bay, clear)).toBeTrue();
    expect(cartSweepClear(bay, { ...bay, heading: heading + Math.PI }, clear)).toBeTrue();
    expect(cartDismount(bay, clear)).not.toBeNull();
    await expectAsync(mutate(h, command('village-pick-quince', prepared.revision, side)))
      .toBeRejectedWithError('HOME_VILLAGE_CHANGED');
    await expectAsync(mutate(h, command('orchard-outing', prepared.revision, { provisionerSide: 1 })))
      .toBeRejectedWithError('HOME_OUTING_UNAVAILABLE');
    const mapped = await mutate(h, command('orchard-outing', prepared.revision, side));
    const picked = await mutate(h, command('village-pick-quince', mapped.revision, side));
    expect(picked.village).toEqual(jasmine.objectContaining({ carryingQuince: true, cleanJar: true, pickedAt: now.getTime() }));
    expect(picked.orchard).toEqual(mapped.orchard);
    const make = command('village-make-preserves', picked.revision, side);
    const first = await mutate(h, make);
    expect((await mutate(h, make)).village.batches).toBe(1);
    expect(first.village).toEqual(jasmine.objectContaining({ carryingQuince: false, cleanJar: false, batches: 1 }));
    await expectAsync(mutate(h, command('village-pick-quince', first.revision, side)))
      .toBeRejectedWithError('HOME_VILLAGE_CHANGED');
    now = new Date('2026-11-25T00:00:00Z');
    const secondPicking = await mutate(h, command('village-pick-quince', first.revision, side));
    now = new Date('2026-11-26T00:00:00Z');
    await expectAsync(mutate(h, command('village-pick-quince', secondPicking.revision, side)))
      .toBeRejectedWithError('HOME_VILLAGE_CHANGED');
    const second = await mutate(h, command('village-make-preserves', secondPicking.revision, side));
    expect(second.village.batches).toBe(2);
    expect(itemCount(second.village, 'satchel', QUINCE_JAM)).toBe(2);
    expect(second.orchard).toEqual(mapped.orchard);
    expect(second.parking).toEqual(initial.parking);
    const disabled = buildForestHomesteadService({ ...h.options, orchardEnabled: () => false });
    await expectAsync(disabled.mutate({ ownerUserId: OWNER, command: command('village-set-jar', second.revision, side) }))
      .toBeRejectedWithError('HOME_DISABLED');
  });

  it('lets an old shelf jar and a new batch be eaten and traded in one visit, with duplicate-safe saves', async () => {
    const clear = { obstacles: [], terrainAt: () => ({ walkable: true, placeable: true }) };
    let now = new Date('2026-11-25T14:00:00Z');
    const h = harness({ orchardEnabled: () => true, villageAvailable: async () => true, planOuting: async () => 580,
      clock: () => now, planOrchard: async ({ record }) => planForestOrchard(record.layout, record.parking, clear, clear) });
    const initial = await establish(h), side = { provisionerSide: -1 };
    await mutate(h, command('orchard-outing', initial.revision, side));
    h.corrupt(record => ({ ...record, village: { version: 1, ...side, batches: 2, cleanJar: false,
      carryingQuince: false, pickedDay: quincePickingDay(now) - 1 } }));
    let saved = await h.service.read({ ownerUserId: OWNER });
    expect(itemCount(saved.village, 'stall-shelf', QUINCE_JAM)).toBe(1);
    expect(itemCount(saved.village, 'satchel', QUINCE_JAM)).toBe(0);
    const next = async (action, extra = {}) => { saved = await mutate(h, command(action, saved.revision, { ...side, ...extra })); };
    const move = (item, from, to) => next('village-move-item', { item, from, to });
    await next('village-pick-quince');
    await next('village-make-preserves');
    expect(itemCount(saved.village, 'stall-shelf', QUINCE_JAM)).toBe(1);
    await move(QUINCE_JAM, 'stall-shelf', 'satchel');
    expect(itemCount(saved.village, 'satchel', QUINCE_JAM)).toBe(2);
    await expectAsync(move(QUINCE_JAM, 'stall-shelf', 'satchel')).toBeRejectedWithError('HOME_GOODS_CHANGED');
    await move(QUINCE_JAM, 'satchel', 'stand');
    await expectAsync(move(QUINCE_JAM, 'satchel', 'stand')).toBeRejectedWithError('HOME_GOODS_CHANGED');
    const offer = { offer: TANSY_OFFER.id };
    await expectAsync(next('village-barter', offer)).toBeRejectedWithError('HOME_GOODS_CHANGED');
    await next('village-arrange', { arrangement: 'barter-mat' });
    expect((await h.service.read({ ownerUserId: OWNER })).village.goods.stand).toEqual({ [QUINCE_JAM]: 1 });
    await move(QUINCE_JAM, 'stand', 'satchel');
    await expectAsync(next('village-barter', offer)).toBeRejectedWithError('HOME_GOODS_CHANGED');
    await move(QUINCE_JAM, 'satchel', 'stand');
    const eat = command('village-eat', saved.revision, { ...side, item: QUINCE_JAM });
    saved = await mutate(h, eat);
    const expiry = now.getTime() + 20_000;
    now = new Date(now.getTime() + 5000);
    expect((await mutate(h, eat)).village.effects['quick-step']).toBe(expiry);
    await expectAsync(next('village-eat', { item: QUINCE_JAM })).toBeRejectedWithError('HOME_GOODS_CHANGED');
    const barter = command('village-barter', saved.revision, { ...side, ...offer });
    saved = await mutate(h, barter);
    expect((await mutate(h, barter)).operation.replayed).toBeTrue();
    expect(itemCount(saved.village, 'satchel', WOVEN_TRIM)).toBe(1);
    await expectAsync(next('village-barter', offer)).toBeRejectedWithError('HOME_GOODS_CHANGED');
    await move(WOVEN_TRIM, 'satchel', 'cart-trim');
    await move(WOVEN_TRIM, 'cart-trim', 'satchel');
    await move(WOVEN_TRIM, 'satchel', 'cart-trim');
    const reloaded = await buildForestHomesteadService(h.options).read({ ownerUserId: OWNER });
    expect(reloaded.village).toEqual(jasmine.objectContaining({ goods: { 'cart-trim': { [WOVEN_TRIM]: 1 } },
      standArrangement: 'barter-mat', acceptedOffers: [TANSY_OFFER.id], effects: { 'quick-step': expiry } }));
    expect(quickStepMultiplier(reloaded.village, expiry - 1)).toBe(1.25);
    expect(quickStepMultiplier(reloaded.village, expiry)).toBe(1);
  });

  it('stocks and moves a forest counter, then returns its jar and timber exactly once when packed', async () => {
    const clear = { obstacles: [], terrainAt: () => ({ walkable: true, placeable: true }) };
    const empty = { find: () => ({ sort: () => ({ limit: () => ({ session: () => query([]) }) }) }) };
    const { validatePiecePlacement } = buildForestHomesteadGeography({ TreeModel: empty, MarkerModel: empty,
      readGarden: async () => null });
    const h = harness({ validatePiecePlacement, orchardEnabled: () => true, planOuting: async () => 580, villageAvailable: async () => true,
      clock: () => new Date('2026-11-25T14:00:00Z'),
      planOrchard: async ({ record }) => planForestOrchard(record.layout, record.parking, clear, clear) });
    const initial = await establish(h), side = { provisionerSide: -1 };
    const place = command('piece-place', initial.revision, { kind: 'counter', point: { x: 5000, y: 5000 }, rotation: 0 });
    let saved = await mutate(h, place);
    const item = { pieceId: place.operationId, item: QUINCE_JAM };
    const transfer = direction => command('piece-transfer-item', saved.revision, { ...item, direction });
    await expectAsync(mutate(h, transfer('stock'))).toBeRejectedWithError('HOME_GOODS_CHANGED');
    for (const action of ['orchard-outing', 'village-set-jar', 'village-pick-quince', 'village-make-preserves']) {
      saved = await mutate(h, command(action, saved.revision, side));
    }
    const stock = transfer('stock');
    saved = await mutate(h, stock);
    expect(saved.pieces[0].item).toBe(QUINCE_JAM);
    expect(itemCount(saved.village, 'satchel', QUINCE_JAM)).toBe(0);
    const duplicate = h.record();
    duplicate.village.goods.satchel = { [QUINCE_JAM]: 1 };
    expect(() => validateHomestead(duplicate, { ownerUserId: OWNER, forestId: FOREST })).toThrowError('HOME_UNAVAILABLE');
    expect((await mutate(h, stock)).operation.replayed).toBeTrue();
    await expectAsync(mutate(h, transfer('stock'))).toBeRejectedWithError('HOME_GOODS_CHANGED');
    const move = command('piece-move', saved.revision, { pieceId: item.pieceId, point: { x: 5120, y: 5040 }, rotation: 1 });
    saved = await mutate(h, move);
    const reloaded = await buildForestHomesteadService(h.options).read({ ownerUserId: OWNER });
    expect(reloaded.pieces[0]).toEqual(jasmine.objectContaining({ point: move.point, rotation: 1, item: QUINCE_JAM }));
    saved = await mutate(h, transfer('take'));
    expect(saved.pieces[0].item).toBeUndefined();
    expect(itemCount(saved.village, 'satchel', QUINCE_JAM)).toBe(1);
    saved = await mutate(h, transfer('stock'));
    const pack = command('piece-pack', saved.revision, { pieceId: item.pieceId });
    saved = await mutate(h, pack);
    expect(saved.pieces).toEqual([]);
    expect(saved.holdings).toEqual(initial.holdings);
    expect(itemCount(saved.village, 'satchel', QUINCE_JAM)).toBe(1);
    expect((await mutate(h, pack)).village).toEqual(saved.village);
  });

  it('does not add an orchard when either branch or the home plots lack safe ground', async () => {
    const clear = { obstacles: [], terrainAt: () => ({ walkable: true, placeable: true }) };
    const blocked = { obstacles: [], terrainAt: () => ({ walkable: false, placeable: false }) };
    const h = harness();
    const { layout, parking } = await establish(h);
    expect(planForestOrchard(layout, parking, blocked, clear)).toBeNull();
    expect(planForestOrchard(layout, parking, clear, blocked)).toBeNull();
    await expectAsync(mutate(h, command('orchard-survey', 1))).toBeRejectedWithError('HOME_DISABLED');
  });

  it('guides a cart to the open side on each approach to the split stone', () => {
    const road = { end: { x: 1600, y: 990 }, fork: { x: 1600, y: 1830 } };
    expect(orchardStonePassage(road, { worldX: 1640, worldY: 820 }, false))
      .toEqual({ worldX: 1563, worldY: 850, label: 'Trail' });
    expect(orchardStonePassage(road, { worldX: 1640, worldY: 1150 }, true))
      .toEqual({ worldX: 1563, worldY: 1120, label: 'Trail' });
    expect(orchardStonePassage(road, { worldX: 1555, worldY: 820 }, false))
      .toEqual({ worldX: 1555, worldY: 895, label: 'Trail' });
  });
  it('blocks walking into the cairn and leaves room for a full-size cart to take either branch', () => {
    const layout = { route: [{ x: 0, y: 0 }, { x: 0, y: 900 }] };
    for (const forkDistance of [840, -240]) {
      const { cairn, fork } = orchardRoad(layout, { forkDistance, branchDistance: 490 });
      const clear = p => !orchardCairnBlocks(cairn, p);
      expect(clear({ worldX: cairn.x + 26, worldY: cairn.y, radius: 11 })).toBeFalse();
      expect(clear({ worldX: cairn.x + 28, worldY: cairn.y, radius: 11 })).toBeTrue();
      for (const x of [-1, 1]) {
        let cart = { worldX: fork.x, worldY: fork.y + 30, heading: Math.PI / 2,
          design: { ...DEFAULT_CART_DESIGN, supports: TANSY_CART_FRAME } };
        let blocked = false;
        for (let frame = 0; frame < 60; frame++) {
          const step = stepForestCart(cart, { x, y: 0 }, 1 / 60, clear);
          blocked ||= step.blocked;
          cart = step.cart;
        }
        expect(blocked).toBeFalse();
        expect(cart.worldX * x).toBeGreaterThan(120);
      }
    }
  });
  it('lets a walker step out of a newly planted tree while keeping its trunk solid', () => {
    const tree = { x: 0, y: 0 }, next = { worldX: 12, worldY: 0, radius: 11 };
    expect(orchardTreeBlocks(tree, next, { worldX: 10, worldY: 0 })).toBeFalse();
    expect(orchardTreeBlocks(tree, next, { worldX: 14, worldY: 0 })).toBeTrue();
    expect(orchardTreeBlocks(tree, next)).toBeTrue();
  });
  it('guides a walker around the first tree to the farther orchard plot', () => {
    const home = { x: 400, y: 0 }, plot = { x: 525, y: -106 };
    expect(orchardPlotApproach(home, plot, { worldX: 503, worldY: -34 }))
      .toEqual({ worldX: 503, worldY: 22, label: 'Yard edge' });
    expect(orchardPlotApproach(home, plot, { worldX: 503, worldY: 22 }))
      .toEqual({ worldX: 587, worldY: 22, label: 'Yard edge' });
    expect(orchardPlotApproach(home, plot, { worldX: 583, worldY: 22 }))
      .toEqual({ worldX: 583, worldY: -106, label: 'Yard edge' });
    expect(orchardPlotApproach(home, plot, { worldX: 583, worldY: -91 })).toBeNull();
  });
  it('saves each first-visit milestone and requires Mallow’s invitation before accepting parking', async () => {
    const h = harness({ guidedStart: true });
    const { parking: site } = await h.options.planSite();
    await expectAsync(establish(h)).toBeRejectedWithError('HOME_SITE_CHANGED');
    await expectAsync(mutate(h, command('establish', 0, { site: { ...site, x: site.x + 1 } })))
      .toBeRejectedWithError('HOME_SITE_CHANGED');
    expect(h.record()).toBeNull();
    const clearing = await mutate(h, command('establish', 0, { site }));
    expect(clearing.schemaVersion).toBe(3);
    expect(clearing.cartDesign).toBeNull();
    expect(clearing.holdings).toEqual({ timber: 0, cloth: 0 });
    expect(clearing.starterSuppliesClaimed).toBeFalse();
    const design = studyCartDesign('canopy');
    await expectAsync(mutate(h, command('cart', 1, { design }))).toBeRejectedWithError('HOME_SUPPLIES_REQUIRED');
    await expectAsync(mutate(h, command('recover', 1))).toBeRejectedWithError('HOME_CART_NOT_READY');
    const supplies = command('supplies', 1), unpacked = await mutate(h, supplies);
    expect(unpacked.holdings).toEqual({ timber: 96, cloth: 24 });
    expect((await mutate(h, supplies)).operation.replayed).toBeTrue();
    await expectAsync(mutate(h, command('supplies', 2))).toBeRejectedWithError('HOME_SUPPLIES_UNAVAILABLE');
    const cart = await mutate(h, command('cart', 2, { design }));
    expect(cart.cartDesign).toEqual(design);
    expect(cart.cartCommitment).toEqual(homesteadCartCost(design));
    expect(cart.holdings).toEqual({ timber: 96 - cart.cartCommitment.timber, cloth: 24 - cart.cartCommitment.cloth });
    const park = revision => command('park', revision, { parking: cart.parking });
    await expectAsync(mutate(h, park(3))).toBeRejectedWithError('HOME_CART_NOT_READY');
    const met = await mutate(h, command('companion', 3, { encounter: 'meet' }));
    expect(met.companion.stage).toBe('acquainted');
    await expectAsync(mutate(h, park(4))).toBeRejectedWithError('HOME_CART_NOT_READY');
    await mutate(h, command('companion', 4, { encounter: 'invite' }));
    const ready = await mutate(h, park(5));
    expect(ready.companion.stage).toBe('joined');
    expect(ready.holdings).toEqual(cart.holdings);
    expect((await buildForestHomesteadService(h.options).read({ ownerUserId: OWNER })).cartId).toBe(clearing.cartId);
  });
  it('retains cart access and the saved companion stage on older clearings', async () => {
    const h = harness(), before = await establish(h);
    await mutate(h, command('companion', 1, { encounter: 'meet' }));
    const applicationService = buildForestHomesteadService({ ...h.options, guidedStart: true });
    const parked = await applicationService.mutate({ ownerUserId: OWNER, command: command('park', 2, { parking: before.parking }) });
    expect(parked.companion.stage).toBe('acquainted');
    expect(parked.cartDesign).toEqual(before.cartDesign);
    expect(parked.holdings).toEqual(before.holdings);
    expect(parked.cartCommitment).toEqual(before.cartCommitment);
  });
  it('requires ownership to fit the ridge frame and validates placement and parking as for basic supports', async () => {
    const authority = world();
    const h = harness({ WorldModel: { findOne: () => query(authority), updateOne: async () => ({ matchedCount: 1 }) } });
    const original = await establish(h);
    const design = { ...original.cartDesign, supports: TANSY_CART_FRAME };
    const fit = command('cart', original.revision, { design });
    await expectAsync(mutate(h, fit)).toBeRejectedWithError('HOME_CART_FRAME_NOT_OWNED');
    expect(h.record().cartDesign).toEqual(original.cartDesign);
    authority.tansyFrameAccepted = true;
    h.validatePlacement.and.resolveTo(false);
    await expectAsync(mutate(h, fit)).toBeRejectedWithError('HOME_PLACEMENT_COLLISION');
    h.validatePlacement.and.resolveTo(true);
    const fitted = await mutate(h, fit);
    expect(fitted.cartDesign).toEqual(design);
    expect(fitted.holdings).toEqual(original.holdings);
    const parked = await mutate(h, command('park', fitted.revision, { parking: original.parking }));
    expect(parked.cartDesign).toEqual(design);
    const read = await buildForestHomesteadService(h.options).read({ ownerUserId: OWNER });
    expect(read.cartDesign).toEqual(design);
    expect(read.tansyFrameOwned).toBeTrue();
  });
  it('canonicalizes field order and rejects forged grants, prices, identities and client layouts before transactions', async () => {
    const h = harness();
    const valid = command('home', 1, { design: { ...DEFAULT_HOME_DESIGN } });
    expect(canonicalHomesteadCommand(valid)).toEqual(canonicalHomesteadCommand({ ...valid,
      design: Object.fromEntries(Object.entries(valid.design).reverse()) }));
    for (const input of [{ ...valid, holdings: {} }, { ...valid, layout: {} }, { ...valid, ownerUserId: OWNER },
      { ...valid, price: 0 }, { ...valid, design: { ...valid.design, width: 999 } },
      { ...valid, operationId: 'invalid' }, command('park', 1, { parking: { worldX: 0, worldY: 0, heading: Infinity } })]) {
      await expectAsync(mutate(h, input)).toBeRejectedWithError('HOME_INVALID_INPUT');
    }
    expect(h.acquireFence).not.toHaveBeenCalled();
  });
  it('deduplicates a lost establishment response without minting another grant or identity', async () => {
    const h = harness(), input = command('establish', 0);
    const first = await mutate(h, input), retry = await mutate(h, input);
    expect(retry.homeId).toBe(first.homeId); expect(retry.revision).toBe(1);
    expect(retry.operation.replayed).toBeTrue(); expect(h.HomeModel.create).toHaveBeenCalledTimes(1);
  });
  it('rejects operation identity reuse with altered intent and recognizes earlier retained receipts', async () => {
    const h = harness(), initial = command('establish', 0); await mutate(h, initial);
    const edit = command('home', 1, { design: { ...DEFAULT_HOME_DESIGN, color: 'sage' } });
    await mutate(h, edit);
    await expectAsync(mutate(h, { ...edit, design: { ...edit.design, color: 'clay' } })).toBeRejectedWithError('HOME_OPERATION_CONFLICT');
    const retry = await mutate(h, initial);
    expect(retry.revision).toBe(2); expect(retry.operation.revision).toBe(1); expect(retry.operation.replayed).toBeTrue();
  });
  it('allows only one competing tab edit and preserves immutable object and site identity', async () => {
    const h = harness(), first = await establish(h);
    const results = await Promise.allSettled(['sage', 'clay'].map(color => mutate(h,
      command('home', 1, { design: { ...DEFAULT_HOME_DESIGN, color } }))));
    expect(results.filter(r => r.status === 'fulfilled').length).toBe(1);
    expect(h.record().revision).toBe(2); expect(h.record().homeId).toBe(first.homeId);
    expect(h.record().layout).toEqual(first.layout);
  });
  it('commits replacement designs and material refunds atomically, using stored commitments', async () => {
    const h = harness(); await establish(h);
    const initialCost = h.record().cartCommitment;
    const next = await mutate(h, command('cart', 1, { design: studyCartDesign('compact') }));
    expect(next.cartCommitment).toEqual(homesteadCartCost(next.cartDesign));
    expect(next.holdings.timber).toBe(96 - next.cartCommitment.timber);
    expect(next.holdings.cloth).toBe(24);
    expect(next.cartCommitment.timber).toBeLessThan(initialCost.timber);
    h.abort(true); const before = h.record();
    await expectAsync(mutate(h, command('cart', 2, { design: studyCartDesign('canopy') }))).toBeRejectedWithError('transaction abort');
    expect(h.record()).toEqual(before);
  });
  it('rolls back establishment, receipts and grants together when the transaction aborts', async () => {
    const h = harness(); h.abort(true);
    const input = command('establish', 0);
    await expectAsync(mutate(h, input)).toBeRejectedWithError('transaction abort'); expect(h.record()).toBeNull();
    h.abort(false); expect((await mutate(h, input)).revision).toBe(1);
  });
  it('validates full placement for parking/recovery and preserves the last confirmed parking on failure', async () => {
    const h = harness(), first = await establish(h);
    const parked = await mutate(h, command('park', 1, { parking: { worldX: 900.25, worldY: 90, heading: .2 } }));
    expect(parked.parking.worldX).toBe(900.25);
    h.validatePlacement.and.resolveTo(false);
    await expectAsync(mutate(h, command('recover', 2))).toBeRejectedWithError('HOME_PLACEMENT_COLLISION');
    expect(h.record().parking).toEqual(parked.parking); expect(h.record().revision).toBe(2);
    h.validatePlacement.and.resolveTo(true);
    const recovered = await mutate(h, command('recover', 2));
    expect(recovered.parking).toEqual(first.parking); expect(recovered.cartDesign).toEqual(first.cartDesign);
    expect(recovered.holdings).toEqual(first.holdings);
  });
  it('refuses unavailable sites without any partial record or grant', async () => {
    const h = harness({ planSite: async () => ({ status: 'unavailable' }) });
    await expectAsync(establish(h)).toBeRejectedWithError('HOME_SITE_UNAVAILABLE'); expect(h.record()).toBeNull();
  });
  it('bounds receipts and rejects evicted stale intent rather than treating it as a new action', async () => {
    const h = harness(), initial = command('establish', 0); await mutate(h, initial);
    for (let revision = 1; revision <= HOMESTEAD_RECEIPT_LIMIT; revision++) await mutate(h, command('recover', revision));
    expect(h.record().receipts.length).toBe(HOMESTEAD_RECEIPT_LIMIT);
    await expectAsync(mutate(h, initial)).toBeRejectedWithError('CONSTRUCTION_CONFLICT');
    expect(h.record().revision).toBe(65);
  });
  it('fences deletion, foreign forests, terrain changes and reconciliation before spending', async () => {
    for (const options of [
      { DeletionModel: { exists: () => query({}) } },
      { WorldModel: { findOne: () => query({ ...world(), reconciliation: { state: 'running' } }) } }
    ]) {
      const h = harness(options); await expectAsync(establish(h)).toBeRejected(); expect(h.record()).toBeNull();
    }
    const h = harness();
    await expectAsync(mutate(h, command('establish', 0, { forestId: crypto.randomUUID() }))).toBeRejectedWithError('HOME_FOREST_CHANGED');
    await expectAsync(mutate(h, command('establish', 0, { terrainToken: `${FOREST}:1` }))).toBeRejectedWithError('HOME_TERRAIN_CHANGED');
    expect(h.record()).toBeNull();
  });
  it('rejects unsupported or corrupt saved data rather than resetting a homestead', async () => {
    const h = harness(); await establish(h);
    const good = h.record();
    for (const changed of [{ ...good, catalogVersion: 2 }, { ...good, extra: true },
      { ...good, holdings: { timber: 96, cloth: 24 } }, { ...good, layoutId: good.cartId },
      { ...good, receipts: [...good.receipts, good.receipts[0]] }]) {
      expect(() => validateHomestead(changed, { ownerUserId: OWNER, forestId: FOREST })).toThrow();
    }
    h.corrupt(r => ({ ...r, schemaVersion: 4 }));
    await expectAsync(h.service.read({ ownerUserId: OWNER })).toBeRejectedWithError('HOME_MIGRATION_REQUIRED');
    expect(h.HomeModel.create).toHaveBeenCalledTimes(1);
  });
  it('enforces schema cross-field validation and a unique owner/forest index', async () => {
    const h = harness(); await establish(h);
    await expectAsync(new ForestHomestead(h.record()).validate()).toBeResolved();
    await expectAsync(new ForestHomestead({ ...h.record(), holdings: { timber: 0, cloth: 0 } }).validate()).toBeRejected();
    expect(ForestHomestead.schema.indexes()).toContain([{ ownerUserId: 1, forestId: 1 },
      jasmine.objectContaining({ unique: true, name: 'forest_homestead_owner' })]);
  });
  it('upgrades a legacy home only on meeting the companion, preserving construction and parking', async () => {
    const h = harness(), before = await establish(h);
    expect((await h.service.read({ ownerUserId: OWNER })).schemaVersion).toBe(1);
    expect(h.record().companion).toBeUndefined();
    const meet = command('companion', 1, { encounter: 'meet' });
    const acquainted = await mutate(h, meet);
    expect(acquainted.schemaVersion).toBe(2);
    expect(acquainted.companion.stage).toBe('acquainted');
    for (const key of ['homeId', 'cartId', 'layoutId', 'layout', 'homeDesign', 'cartDesign', 'holdings', 'cartCommitment', 'parking']) {
      expect(acquainted[key]).withContext(key).toEqual(before[key]);
    }
    const retry = await mutate(h, meet);
    expect(retry.revision).toBe(2); expect(retry.companion).toEqual(acquainted.companion);
    expect(retry.operation.replayed).toBeTrue();
    const invite = command('companion', 2, { encounter: 'invite' });
    const joined = await mutate(h, invite);
    expect(joined.companion).toEqual({ ...acquainted.companion, stage: 'joined' });
    expect((await mutate(h, invite)).revision).toBe(3);
    const restored = await buildForestHomesteadService(h.options).read({ ownerUserId: OWNER });
    expect(restored.companion).toEqual(joined.companion);
    const recovered = await mutate(h, command('recover', 3));
    expect(recovered.companion).toEqual(joined.companion);
  });
  it('rejects skipped, forged and repeated encounter transitions and rolls back failed introductions', async () => {
    const h = harness(); await establish(h);
    await expectAsync(mutate(h, command('companion', 1, { encounter: 'invite' })))
      .toBeRejectedWithError('COMPANION_ENCOUNTER_CHANGED');
    for (const extra of [{ encounter: 'feed' }, { encounter: 'meet', companion: { stage: 'joined' } }]) {
      await expectAsync(mutate(h, command('companion', 1, extra))).toBeRejectedWithError('HOME_INVALID_INPUT');
    }
    const before = h.record(); h.abort(true);
    await expectAsync(mutate(h, command('companion', 1, { encounter: 'meet' }))).toBeRejectedWithError('transaction abort');
    expect(h.record()).toEqual(before); h.abort(false);
    const results = await Promise.allSettled([1, 2].map(() => mutate(h, command('companion', 1, { encounter: 'meet' }))));
    expect(results.filter(result => result.status === 'fulfilled').length).toBe(1);
    expect(h.record().revision).toBe(2);
    await expectAsync(mutate(h, command('companion', 2, { encounter: 'meet' })))
      .toBeRejectedWithError('COMPANION_ENCOUNTER_CHANGED');
    for (const companion of [{ ...h.record().companion, stage: 'unknown' },
      { ...h.record().companion, name: '' }, { ...h.record().companion, name: 'a'.repeat(33) },
      { ...h.record().companion, id: h.record().cartId }, { ...h.record().companion, hunger: 0 }]) {
      await expectAsync(new ForestHomestead({ ...h.record(), companion }).validate()).toBeRejected();
    }
    await expectAsync(new ForestHomestead({ ...h.record(), companion: undefined }).validate()).toBeRejected();
    // Stored names survive future changes to the catalog's initial working name.
    const named = { ...h.record().companion, name: 'Thistle' };
    await expectAsync(new ForestHomestead({ ...h.record(), companion: named }).validate()).toBeResolved();
  });
});

describe('fence footprint and traversal', () => {
  const panel = (id, x, y, rotation = 0) => ({ id, kind: 'fence', point: { x, y }, rotation });
  const a = panel('a', 0, 0);
  const at = (worldX, worldY, radius = 11) => ({ worldX, worldY, radius });

  it('snaps ends and corners while keeping overlapping runs separate', () => {
    expect(snapForestFence([a], panel('b', 56, 2))).toEqual({ x: 52, y: 0 });
    expect(snapForestFence([a], panel('corner', 31, 24, 1))).toEqual({ x: 26, y: 26 });
    expect(forestBuildingFits([a], panel('b', 52, 0))).toBeTrue();
    expect(forestBuildingFits([a], panel('corner', 26, 26, 1))).toBeTrue();
    expect(forestBuildingFits([a], panel('overlap', 44, 0))).toBeFalse();
    expect(forestBuildingFits([a], panel('middle', 0, 0, 1))).toBeFalse();
  });

  it('blocks foot and swept cart movement but keeps the open gap usable', () => {
    const line = [a, panel('b', 104, 0)];
    expect(forestFencesClear(line, at(24, 10))).toBeFalse();
    expect(forestFencesClear(line, at(52, 0))).toBeTrue();
    expect(forestFencesClear(line, at(0, 10), at(0, 9))).toBeTrue();
    expect(forestFencesClear(line, at(0, 9), at(0, 10))).toBeFalse();
    const cart = x => ({ worldX: x, worldY: 95, heading: -Math.PI / 2, design: DEFAULT_CART_DESIGN });
    const crossing = x => cartSweepClear(cart(x), { ...cart(x), worldY: -95 }, disc => forestFencesClear(line, disc));
    expect(crossing(0)).toBeFalse();
    expect(crossing(52)).toBeTrue();
  });

  it('allows a detour in open ground and preserves the only crossing in a narrow corridor', () => {
    expect(fencePreservesAccess(a, [], () => true)).toBeTrue();
    expect(fencePreservesAccess(a, [], p => Math.abs(p.worldX) <= 22)).toBeFalse();
  });
});
