import { validPlayLayout } from '../../public/js/forest-play-build.js';
import { canonicalSpatialEdit, editSpatialBuild, emptySpatialBuild, spatialBuildTimber } from '../../public/js/forest-spatial-construction.js';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import ForestHomestead from '../db/models/ForestHomestead.js';
import ForestOwnerWorld from '../db/models/ForestOwnerWorld.js';
import AccountDeletionRequest from '../db/models/AccountDeletionRequest.js';
import { acquireForestLedgerFence } from './forestLedgerFence.js';
import { validateForestAuthoredOwnerWorld } from './forestAuthoredObjectMutation.js';
import { assertForestTerrainPlacementReady } from './forestOwnerTerrain.js';
import { forestTerrainDescriptor } from './forestOwnerTerrainRegion.js';
import { DEFAULT_HOME_DESIGN, DEFAULT_CART_DESIGN, validateConstructionDesign,
  HOME_DESIGN_OPTIONS, CART_DESIGN_OPTIONS, TANSY_CART_FRAME } from '../../public/js/forest-construction-design.js';
import { homeLayoutFromPlan } from '../../public/js/forest-home-reservations.js';
import { advanceCompanionEncounter, COMPANION_ENCOUNTERS } from '../../public/js/forest-companion.js';
import { ORCHARD_ACTIONS, ORCHARD_DYE_PALETTES, availableOrchardDyes, orchardStarterTreeId } from '../../public/js/forest-orchard.js';
import { ROCKY_CLIFF_VERSION } from '../../public/js/forest-rocky-edge.js';
import { PROVISIONER_SIDES, QUINCE_CALENDAR_ACTIONS, QUINCE_FIRST_GROWTH_MS, VILLAGE_ACTIONS, grownQuinceIsRipe,
  quinceIsRipe, quinceTreeIsMature, validQuinceTimeZone } from '../../public/js/forest-orchard-outing.js';
import { addPreserves, applyVillageGoodsCommand, GOODS_ARGUMENTS, transferCounterItem, validGoodsCommand,
  villageGoodsView } from './forestVillageGoods.js';
import { QUINCE_JAM } from '../../public/js/forest-village-goods.js';
import { replaceConstructionCommitment, checkConstructionRevision } from './forestConstructionAccounting.js';
import { FOREST_BUILDING_LIMIT, FOREST_BUILDING_PIECES, forestBuildingPositionValid,
  forestBuildingTimber } from '../../public/js/forest-building-pieces.js';
import { POST_HEIGHTS, STRUCTURE_MAX_SPAN, editStructure, structureTimber, validStructureFooting }
  from '../../public/js/forest-structure.js';
import { validateWorldConstruction, validateHomestead, HOMESTEAD_RECEIPT_LIMIT, HOMESTEAD_MATERIAL_CAPACITY,
  HOMESTEAD_UUID, validHomesteadParking, validOrchardPoint, validOrchardTreeId, orchardWithTreeRecords,
  ForestHomesteadError, homesteadCartCost,
  hasHomesteadCart, canDriveHomesteadCart } from './forestHomesteadRecord.js';

const fail = code => { throw new ForestHomesteadError(code); };
const goodsChanged = () => fail('HOME_GOODS_CHANGED');
const pieceFields = {
  'piece-place': ['kind', 'point', 'rotation'],
  'piece-move': ['pieceId', 'point', 'rotation'],
  'piece-pack': ['pieceId'],
  'piece-transfer-item': ['pieceId', 'item', 'direction'],
  'fence-place-run': ['panels'],
  'fence-pack-run': ['pieceIds']
};
const structureFields = {
  'structure-post': ['x', 'y', 'height'],
  'structure-covering': ['attachments'],
  'structure-move': ['pieceId', 'x', 'y', 'height'],
  'structure-pack': ['pieceId']
};
const validStructureAttachments = refs => Array.isArray(refs) && refs.length === 3
  && refs.every(ref => ref && Object.keys(ref).length === 2 && ref.point === 'top'
    && typeof ref.pieceId === 'string' && HOMESTEAD_UUID.test(ref.pieceId));
const panelPlacement = ({ point, rotation }) => ({ point: { x: point.x, y: point.y }, rotation });
const unsupported = async () => fail('HOME_INTEGRATION_NOT_READY');
async function transact(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await work(session); });
    return result;
  } finally { await session.endSession(); }
}
export function canonicalHomesteadCommand(input) {
  const fields = ['action', 'operationId', 'forestId', 'expectedRevision', 'terrainToken'];
  const spatial = input?.action === 'spatial-edit' ? canonicalSpatialEdit(input.edit) : null;
  if (input?.action === 'play-save') {
    if (!validPlayLayout(input.layout) || typeof input.operationId !== 'string' || typeof input.forestId !== 'string') fail('HOME_INVALID_INPUT');
    fields.push('layout');
  }
  if (spatial) fields.push('edit');
  if (['home', 'cart'].includes(input?.action)) fields.push('design');
  if (input?.action === 'park') fields.push('parking');
  if (input?.action === 'companion') fields.push('encounter');
  const plantSavedQuince = input?.action === 'orchard-plant-saved-quince';
  const hasTreeId = plantSavedQuince
    || ['orchard-harvest', 'village-pick-grown-quince'].includes(input?.action) && Object.hasOwn(input, 'treeId');
  if (hasTreeId) fields.push('treeId');
  if (['orchard-collect', 'orchard-plant'].includes(input?.action)
    || input?.action === 'orchard-harvest' && !hasTreeId) fields.push('branch');
  if (plantSavedQuince || input?.action === 'orchard-plant' && Object.hasOwn(input, 'plot')) fields.push('plot');
  if (input?.action === 'orchard-outing' || VILLAGE_ACTIONS.includes(input?.action)) fields.push('provisionerSide');
  const goodsAction = Object.hasOwn(GOODS_ARGUMENTS, input?.action);
  if (goodsAction) fields.push('provisionerSide', ...GOODS_ARGUMENTS[input.action]);
  const pieceAction = Object.hasOwn(pieceFields, input?.action);
  if (pieceAction) fields.push(...pieceFields[input.action]);
  const structureAction = Object.hasOwn(structureFields, input?.action);
  if (structureAction) fields.push(...structureFields[input.action]);
  if (input?.action === 'establish' && Object.hasOwn(input, 'site')) fields.push('site');
  if (QUINCE_CALENDAR_ACTIONS.includes(input?.action) && Object.hasOwn(input, 'timeZone')) fields.push('timeZone');
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || !['play-save', 'establish', 'supplies', 'home', 'cart', 'park', 'recover', 'companion', 'orchard-outing', 'rocky-edge', 'rocky-cliff', ...ORCHARD_ACTIONS,
      ...VILLAGE_ACTIONS].includes(input.action) && !goodsAction && !pieceAction && !structureAction && !spatial
    || Object.keys(input).length !== fields.length || fields.some(f => !Object.hasOwn(input, f))
    || !HOMESTEAD_UUID.test(input.operationId) || !HOMESTEAD_UUID.test(input.forestId)
    || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 || input.expectedRevision >= Number.MAX_SAFE_INTEGER
    || !(input.terrainToken === null || typeof input.terrainToken === 'string'
      && /^[a-f0-9-]{36}:1$/.test(input.terrainToken))
    || fields.includes('design') && !validateConstructionDesign(input.action, input.design)
    || fields.includes('parking') && !validHomesteadParking(input.parking)
    || fields.includes('branch') && ![0, 1].includes(input.branch)
    || hasTreeId && !validOrchardTreeId(input.treeId)
    || plantSavedQuince && !HOMESTEAD_UUID.test(input.treeId)
    || fields.includes('plot') && !validOrchardPoint(input.plot)
    || fields.includes('provisionerSide') && !PROVISIONER_SIDES.includes(input.provisionerSide)
    || fields.includes('timeZone') && !validQuinceTimeZone(input.timeZone)
    || goodsAction && !validGoodsCommand(input)
    || input.action === 'piece-transfer-item' && (input.item !== QUINCE_JAM || !['stock', 'take'].includes(input.direction))
    || fields.includes('height') && (!POST_HEIGHTS.includes(input.height) || !validStructureFooting(input.x, input.y))
    || fields.includes('attachments') && !validStructureAttachments(input.attachments)
    || fields.includes('kind') && (typeof input.kind !== 'string' || !Object.hasOwn(FOREST_BUILDING_PIECES, input.kind))
    || fields.includes('pieceId') && (typeof input.pieceId !== 'string' || !HOMESTEAD_UUID.test(input.pieceId))
    || fields.includes('pieceIds') && (!Array.isArray(input.pieceIds) || !input.pieceIds.length
      || input.pieceIds.length > FOREST_BUILDING_LIMIT || new Set(input.pieceIds).size !== input.pieceIds.length
      || input.pieceIds.some(id => typeof id !== 'string' || !HOMESTEAD_UUID.test(id)))
    || fields.includes('point') && !forestBuildingPositionValid(input.point, input.rotation)
    || fields.includes('panels') && (!Array.isArray(input.panels) || !input.panels.length
      || input.panels.length > FOREST_BUILDING_LIMIT
      || input.panels.some(panel => !panel || typeof panel !== 'object' || Object.keys(panel).length !== 2
        || !Object.hasOwn(panel, 'point') || !Object.hasOwn(panel, 'rotation')
        || !forestBuildingPositionValid(panel.point, panel.rotation)))
    || fields.includes('site') && (!input.site || Object.keys(input.site).length !== 2
      || !['x', 'y'].every(key => Number.isSafeInteger(input.site[key]) && Math.abs(input.site[key]) <= 3600))
    || fields.includes('encounter') && !COMPANION_ENCOUNTERS.includes(input.encounter)) fail('HOME_INVALID_INPUT');
  const command = Object.fromEntries(fields.map(f => [f, input[f]]));
  if (spatial) command.edit = spatial;
  if (command.design) command.design = Object.fromEntries(['version', ...Object.keys(input.action === 'home'
    ? HOME_DESIGN_OPTIONS : CART_DESIGN_OPTIONS)].map(k => [k, input.design[k]]));
  if (command.parking) command.parking = Object.fromEntries(['worldX', 'worldY', 'heading'].map(k => [k, input.parking[k]]));
  if (command.site) command.site = { x: input.site.x, y: input.site.y };
  if (command.plot) command.plot = { x: input.plot.x, y: input.plot.y };
  if (command.point) command.point = { x: input.point.x, y: input.point.y };
  if (command.attachments) command.attachments = command.attachments.map(({ pieceId, point }) => ({ pieceId, point }));
  if (command.panels) command.panels = command.panels.map(panelPlacement);
  if (command.pieceIds) command.pieceIds = [...command.pieceIds];
  return command;
}

function packFenceRun(next, pieceIds) {
  if (next.starterSuppliesClaimed === false) fail('HOME_SUPPLIES_REQUIRED');
  const ids = new Set(pieceIds);
  const pieces = next.pieces || [];
  const packed = pieces.filter(piece => ids.has(piece.id) && piece.kind === 'fence');
  if (packed.length !== ids.size) fail('HOME_PIECE_CHANGED');
  const remaining = pieces.filter(piece => !ids.has(piece.id));
  next.holdings = replaceConstructionCommitment({ holdings: next.holdings,
    previousCommitment: { timber: forestBuildingTimber(packed) }, nextCost: {},
    capacity: HOMESTEAD_MATERIAL_CAPACITY,
    otherCommitments: { ...next.cartCommitment, timber: (next.cartCommitment?.timber ?? 0) + forestBuildingTimber(remaining) + structureTimber(next.structures) + spatialBuildTimber(next.spatial) } }).holdings;
  next.pieces = remaining;
}

async function changeBuildingPiece(next, command, placementAllowed) {
  if (next.starterSuppliesClaimed === false) fail('HOME_SUPPLIES_REQUIRED');
  next.pieces ??= [];
  const placing = command.action === 'piece-place', packing = command.action === 'piece-pack';
  const index = next.pieces.findIndex(piece => piece.id === (placing ? command.operationId : command.pieceId));
  if (placing ? index !== -1 : index === -1) fail('HOME_PIECE_CHANGED');
  if (placing && next.pieces.length >= FOREST_BUILDING_LIMIT) fail('HOME_PIECE_LIMIT');
  const old = next.pieces[index];
  if (command.action === 'piece-transfer-item') {
    if (FOREST_BUILDING_PIECES[old.kind].accepts !== command.item) goodsChanged();
    transferCounterItem(next.village, old, command.item, command.direction, goodsChanged);
    return;
  }
  const piece = placing ? { id: command.operationId, kind: command.kind,
    timber: FOREST_BUILDING_PIECES[command.kind].timber } : { ...old };
  if (placing || packing) {
    const otherTimber = (next.cartCommitment?.timber ?? 0) + forestBuildingTimber(next.pieces) + structureTimber(next.structures) + spatialBuildTimber(next.spatial) - (old?.timber ?? 0);
    next.holdings = replaceConstructionCommitment({ holdings: next.holdings,
      previousCommitment: old ? { timber: old.timber } : {}, nextCost: packing ? {} : { timber: piece.timber },
      capacity: HOMESTEAD_MATERIAL_CAPACITY, otherCommitments: { ...next.cartCommitment, timber: otherTimber } }).holdings;
  }
  if (packing) {
    if (old.item) transferCounterItem(next.village, old, old.item, 'take', goodsChanged);
    next.pieces.splice(index, 1);
    return;
  }
  Object.assign(piece, { point: command.point, rotation: command.rotation });
  if (!await placementAllowed(piece)) fail('HOME_PIECE_BLOCKED');
  if (placing) next.pieces.push(piece);
  else next.pieces[index] = piece;
}

export function buildForestHomesteadService({ HomeModel = ForestHomestead, WorldModel = ForestOwnerWorld,
  DeletionModel = AccountDeletionRequest, transactionRunner = transact, acquireFence = acquireForestLedgerFence,
  independentEnabled = () => false, enabled = () => false, guidedStart = false, planSite = unsupported, validatePlacement = unsupported,
  orchardEnabled = () => false, planOrchard = unsupported, planOuting = unsupported, validateOrchardPlanting = unsupported,
  villageAvailable = unsupported, planEdge = unsupported, validatePiecePlacement = unsupported, validateFenceRun = unsupported, readStructureLand = unsupported, readSpatialGround = unsupported,
  clock = () => new Date(), generateId = () => crypto.randomUUID() } = {}) {
  async function authority(ownerUserId, session) {
    if (typeof ownerUserId !== 'string' || !/^[a-f0-9]{24}$/.test(ownerUserId)) fail('HOME_INVALID_INPUT');
    if (await DeletionModel.exists({ ownerUserId, status: { $in: ['processing', 'completed'] } })
      .session(session).lean()) fail('HOME_UNAVAILABLE');
    const world = await WorldModel.findOne({ ownerUserId, worldRole: 'primary' }).session(session).lean();
    validateForestAuthoredOwnerWorld(world, ownerUserId);
    return world;
  }
  async function load(scope, session) {
    const record = validateHomestead(await HomeModel.findOne(scope).session(session).lean(), scope);
    // Reads project legacy trees. The next successful mutation stores the normalized orchard.
    return record?.orchard ? { ...record, orchard: orchardWithTreeRecords(record.orchard) } : record;
  }
  async function loadState(scope, world, session) {
    if (world.schemaVersion === 2) {
      const home = await load(scope, session);
      if (!home || world.construction !== undefined) fail('HOME_UNAVAILABLE');
      return home;
    }
    const construction = validateWorldConstruction(world.construction);
    if (construction) return construction;
    if (!independentEnabled(scope.ownerUserId)) return load(scope, session);
    // Project the development allocation without writing anything until the first edit.
    return { version: 1, revision: 0, receipts: [], holdings: { ...HOMESTEAD_MATERIAL_CAPACITY },
      pieces: [], spatial: { version: 1, joints: [], members: [], surfaces: [], benches: [] } };
  }
  function view(record, world, receipt = null, replayed = false) {
    const context = { forestId: world.forestId, terrainToken: forestTerrainDescriptor(world)?.token || null,
      ...(world.tansyFrameAccepted === true ? { tansyFrameOwned: true } : {}) };
    if (!record) return { version: 1, established: false, revision: 0, ...context };
    const { _id, receipts, ...visible } = record;
    void _id; void receipts;
    if (visible.village) visible.village = villageGoodsView(visible.village);
    return { version: 1, established: Boolean(record.layout), ...globalThis.structuredClone(visible), ...context,
      operation: receipt ? { operationId: receipt.operationId, revision: receipt.revision, replayed } : null };
  }
  async function read({ ownerUserId }) {
    return transactionRunner(async session => {
      const world = await authority(ownerUserId, session);
      const record = await loadState({ ownerUserId, forestId: world.forestId }, world, session);
      const result = view(record, world);
      if (independentEnabled(ownerUserId) && world.playBuild) {
        const { revision, operationId, layout } = world.playBuild;
        result.playBuild = { revision, operationId, layout };
      }
      return result;
    });
  }
  async function mutate({ ownerUserId, command: input }) {
    const command = canonicalHomesteadCommand(input);
    if (typeof ownerUserId !== 'string' || !/^[a-f0-9]{24}$/.test(ownerUserId)) fail('HOME_INVALID_INPUT');
    if (enabled() !== true && command.action !== 'recover') fail('HOME_DISABLED');
    const goodsAction = Object.hasOwn(GOODS_ARGUMENTS, command.action);
    const villageAction = VILLAGE_ACTIONS.includes(command.action) || goodsAction;
    if ((villageAction || command.action === 'orchard-outing' || ['rocky-edge', 'rocky-cliff'].includes(command.action) || ORCHARD_ACTIONS.includes(command.action))
      && !orchardEnabled(ownerUserId)) fail('HOME_DISABLED');
    const digest = crypto.createHash('sha256').update(JSON.stringify(command)).digest('base64url');
    return transactionRunner(async session => {
      await acquireFence({ ownerUserId, session });
      const world = await authority(ownerUserId, session);
      const scope = { ownerUserId, forestId: world.forestId };
      if (command.forestId !== world.forestId) fail('HOME_FOREST_CHANGED');
      if (command.action === 'play-save') {
        if (!independentEnabled(ownerUserId)) fail('HOME_DISABLED');
        assertForestTerrainPlacementReady(world);
        if ((forestTerrainDescriptor(world)?.token || null) !== command.terrainToken) fail('HOME_TERRAIN_CHANGED');
        const last = world.playBuild;
        const { operationId, layout } = command;
        if (last?.operationId === operationId) {
          if (last.digest !== digest) fail('HOME_OPERATION_CONFLICT');
          return { revision: last.revision, operationId };
        }
        const revision = checkConstructionRevision(last?.revision ?? 0, command.expectedRevision);
        if ((last?.layout.version === 3) !== (layout.version === 3)) fail('HOME_INVALID_INPUT');
        const result = await WorldModel.updateOne({ ...scope, worldRole: 'primary', status: 'active',
          schemaVersion: world.schemaVersion, 'playBuild.revision': last?.revision ?? { $exists: false } },
        { $set: { playBuild: { revision, operationId, digest, layout } } }, { session, runValidators: true });
        if (result.matchedCount !== 1) fail('HOME_CONFLICT');
        return { revision, operationId };
      }
      const previous = await loadState(scope, world, session);
      if (!previous?.layout && command.action !== 'establish') {
        if (!previous) fail('HOME_NOT_ESTABLISHED');
        if (!independentEnabled(ownerUserId)) fail('HOME_DISABLED');
        if (command.action !== 'spatial-edit' && (!Object.hasOwn(pieceFields, command.action)
          || command.action === 'piece-transfer-item')) fail('HOME_NOT_ESTABLISHED');
      }
      const receipt = previous?.receipts.find(r => r.operationId === command.operationId);
      if (receipt) {
        if (receipt.digest !== digest) fail('HOME_OPERATION_CONFLICT');
        return view(previous, world, receipt, true);
      }
      assertForestTerrainPlacementReady(world);
      if ((forestTerrainDescriptor(world)?.token || null) !== command.terrainToken) fail('HOME_TERRAIN_CHANGED');
      const revision = checkConstructionRevision(previous?.revision || 0, command.expectedRevision);
      const time = clock();
      const { timeZone } = command;
      if (!(time instanceof Date) || !Number.isFinite(time.getTime())) fail('HOME_UNAVAILABLE');
      let next;
      if (command.action === 'establish') {
        if (previous?.layout) fail('HOME_ALREADY_ESTABLISHED');
        if (guidedStart && !command.site) fail('HOME_SITE_CHANGED');
        const layout = homeLayoutFromPlan(await planSite({ ...scope, world, session }));
        if (command.site && (command.site.x !== layout.parking.x || command.site.y !== layout.parking.y)) fail('HOME_SITE_CHANGED');
        const empty = { timber: 0, cloth: 0 };
        const budget = guidedStart ? { holdings: empty, commitment: { ...empty } }
          : replaceConstructionCommitment({ holdings: HOMESTEAD_MATERIAL_CAPACITY,
          previousCommitment: {}, nextCost: homesteadCartCost(DEFAULT_CART_DESIGN), capacity: HOMESTEAD_MATERIAL_CAPACITY });
        next = { ...scope, schemaVersion: guidedStart ? 3 : 1, catalogVersion: 1,
          layoutId: generateId(), homeId: generateId(), cartId: generateId(),
          ...(guidedStart ? { starterSuppliesClaimed: false } : {}),
          layout, homeDesign: { ...DEFAULT_HOME_DESIGN }, cartDesign: guidedStart ? null : { ...DEFAULT_CART_DESIGN },
          parking: { worldX: layout.parking.x, worldY: layout.parking.y,
            heading: Math.atan2(layout.route[1].y - layout.route[0].y, layout.route[1].x - layout.route[0].x) },
          holdings: budget.holdings, cartCommitment: budget.commitment };
        // The independent allocation exists even before the first construction save.
        if (previous) {
          const { holdings, pieces, spatial } = previous;
          Object.assign(next, { pieces, spatial, holdings: replaceConstructionCommitment({ holdings,
            previousCommitment: {}, nextCost: budget.commitment, capacity: HOMESTEAD_MATERIAL_CAPACITY,
            otherCommitments: { timber: forestBuildingTimber(pieces) + spatialBuildTimber(spatial) } }).holdings });
          if (guidedStart) next.starterSuppliesClaimed = true;
        }
      } else {
        if (!previous) fail('HOME_NOT_ESTABLISHED');
        next = globalThis.structuredClone(previous); delete next._id;
        if (command.action === 'companion') {
          next.companion = advanceCompanionEncounter(previous.companion, command.encounter, generateId);
          if (next.schemaVersion === 1) next.schemaVersion = 2;
        }
        if (command.action === 'supplies') {
          if (previous.starterSuppliesClaimed !== false) fail('HOME_SUPPLIES_UNAVAILABLE');
          next.starterSuppliesClaimed = true;
          next.holdings = { ...HOMESTEAD_MATERIAL_CAPACITY };
        }
        if (command.action === 'home') next.homeDesign = command.design;
        if (command.action === 'fence-place-run') {
          if (next.starterSuppliesClaimed === false) fail('HOME_SUPPLIES_REQUIRED');
          next.pieces ??= [];
          if (next.pieces.length + command.panels.length > FOREST_BUILDING_LIMIT) fail('HOME_PIECE_LIMIT');
          const timber = FOREST_BUILDING_PIECES.fence.timber;
          const pieces = command.panels.map(panel => ({ id: generateId(), kind: 'fence', timber, ...panel }));
          const budget = replaceConstructionCommitment({ holdings: next.holdings, previousCommitment: {},
            nextCost: { timber: pieces.length * timber }, capacity: HOMESTEAD_MATERIAL_CAPACITY,
            otherCommitments: { ...next.cartCommitment, timber: (next.cartCommitment?.timber ?? 0) + forestBuildingTimber(next.pieces) + structureTimber(next.structures) + spatialBuildTimber(next.spatial) } });
          if (!await validateFenceRun({ ...scope, world, record: previous, pieces, session })) fail('HOME_PIECE_BLOCKED');
          next.holdings = budget.holdings;
          next.pieces.push(...pieces);
        } else if (command.action === 'fence-pack-run') {
          packFenceRun(next, command.pieceIds);
        } else if (Object.hasOwn(pieceFields, command.action)) {
          await changeBuildingPiece(next, command, piece =>
            validatePiecePlacement({ ...scope, world, record: previous, piece, session }));
        }
        if (Object.hasOwn(structureFields, command.action)) {
          if (next.starterSuppliesClaimed === false) fail('HOME_SUPPLIES_REQUIRED');
          const edit = { ...command, action: command.action.slice('structure-'.length),
            id: command.pieceId ?? command.operationId };
          const pieces = previous.structures || [];
          const state = { pieces, timber: next.holdings.timber, revision: previous.revision };
          const apply = land => {
            const updated = editStructure(state, edit, land, STRUCTURE_MAX_SPAN);
            if (updated.problem) {
              throw Object.assign(new ForestHomesteadError('HOME_STRUCTURE_BLOCKED'), { problem: updated.problem });
            }
            return updated;
          };
          let updated = apply(() => true);
          if (edit.action !== 'pack') {
            const land = await readStructureLand({ ...scope, world, record: previous, pieces: updated.pieces, edit, session });
            updated = apply(land);
          }
          next.structures = updated.pieces;
          next.holdings.timber = updated.timber;
        }
        if (command.action === 'spatial-edit') {
          if (next.starterSuppliesClaimed === false) fail('HOME_SUPPLIES_REQUIRED');
          const state = { ...(previous.spatial ?? emptySpatialBuild()), timber: next.holdings.timber, revision: previous.revision };
          const edit = command.edit;
          const blocked = problem => { throw Object.assign(new ForestHomesteadError('HOME_STRUCTURE_BLOCKED'), { problem }); };
          const ground = await readSpatialGround({ ...scope, world, record: previous, build: state, edit, session });
          const updated = editSpatialBuild(state, edit, ground);
          if (updated.problem) blocked(updated.problem);
          next.spatial = { version: 1, joints: updated.joints, members: updated.members, surfaces: updated.surfaces, benches: updated.benches };
          next.holdings.timber = updated.timber;
        }
        if (command.action === 'orchard-survey') {
          if (previous.orchard) fail('HOME_ORCHARD_CHANGED');
          const site = await planOrchard({ ...scope, world, record: previous, session });
          if (!site) fail('HOME_ORCHARD_UNAVAILABLE');
          next.orchard = { site, stages: ['undiscovered', 'undiscovered'], trees: [] };
        }
        if (command.action === 'orchard-outing') {
          if (!canDriveHomesteadCart(previous)) fail('HOME_CART_NOT_READY');
          if (previous.orchard?.outing) fail('HOME_ORCHARD_CHANGED');
          const geography = { ...scope, world, record: previous, session };
          const site = previous.orchard?.site || await planOrchard(geography);
          const provisionerSide = command.provisionerSide;
          if (previous.village && previous.village.provisionerSide !== provisionerSide) fail('HOME_OUTING_UNAVAILABLE');
          const spurLength = site && await planOuting({ ...geography, site, provisionerSide });
          if (!spurLength) fail('HOME_OUTING_UNAVAILABLE');
          next.orchard ||= { site, stages: ['undiscovered', 'undiscovered'], trees: [] };
          next.orchard.outing = { version: 1, provisionerSide, spurLength };
        }
        if (['rocky-edge', 'rocky-cliff'].includes(command.action)) {
          const cliff = command.action === 'rocky-cliff';
          if (previous.rockyEdge && (!cliff || previous.rockyEdge.version === ROCKY_CLIFF_VERSION)) {
            fail('HOME_ROCKY_EDGE_CHANGED');
          }
          const site = await planEdge({ ...scope, world, record: previous, session, cliff });
          if (!site) fail('HOME_ROCKY_EDGE_UNAVAILABLE');
          next.rockyEdge = site;
        }
        if (command.action === 'orchard-collect') {
          if (previous.orchard?.stages[command.branch] !== 'undiscovered') fail('HOME_ORCHARD_CHANGED');
          next.orchard.stages[command.branch] = 'seed';
        }
        if (command.action === 'orchard-plant') {
          const { branch } = command;
          if (previous.orchard?.stages[branch] !== 'seed') fail('HOME_ORCHARD_CHANGED');
          // Old queued requests still target the saved suggestion.
          const point = command.plot || previous.orchard.site.plots[branch];
          if (!await validateOrchardPlanting({ ...scope, world, record: previous, point, session })) fail('HOME_ORCHARD_PLANTING_BLOCKED');
          next.orchard.trees.push({ id: orchardStarterTreeId(branch), branch, point, stage: 'planted', pickedDay: null,
            ...(branch === 0 ? { ripensAt: time.getTime() + QUINCE_FIRST_GROWTH_MS } : {}) });
          next.orchard.stages[branch] = 'planted';
        }
        if (command.action === 'orchard-plant-saved-quince') {
          const { treeId, plot } = command;
          if (!next.orchard?.savedQuinceSeed || next.orchard.trees.some(tree => tree.id === treeId)) fail('HOME_ORCHARD_CHANGED');
          if (!await validateOrchardPlanting({ ...scope, world, record: previous, point: plot, session })) fail('HOME_ORCHARD_PLANTING_BLOCKED');
          next.orchard.trees.push({ id: treeId, branch: 0, point: plot, stage: 'planted', pickedDay: null,
            ripensAt: time.getTime() + QUINCE_FIRST_GROWTH_MS });
          delete next.orchard.savedQuinceSeed;
        }
        if (command.action === 'orchard-harvest') {
          const id = command.treeId ?? orchardStarterTreeId(command.branch);
          const tree = next.orchard?.trees.find(candidate => candidate.id === id);
          if (tree?.stage !== 'planted' || tree.id !== orchardStarterTreeId(tree.branch)
            || !quinceTreeIsMature(tree, time)) fail('HOME_ORCHARD_CHANGED');
          tree.stage = 'harvested';
          if (tree.branch === 0) tree.pickedAt = time.getTime();
          next.orchard.stages[tree.branch] = 'harvested';
        }
        if (villageAction) {
          const { provisionerSide, action } = command;
          const establishedSide = previous.village?.provisionerSide ?? previous.orchard?.outing?.provisionerSide;
          if (!canDriveHomesteadCart(previous) || establishedSide != null && establishedSide !== provisionerSide
            || !previous.village && !await villageAvailable({ ...scope, world, record: previous, session, provisionerSide })) {
            fail('HOME_VILLAGE_UNAVAILABLE');
          }
          next.village = villageGoodsView(next.village || { version: 1, provisionerSide, cleanJar: false, batches: 0,
            carryingQuince: false, pickedDay: null });
          const village = next.village;
          if (goodsAction) {
            applyVillageGoodsCommand(next, command, time, goodsChanged);
          } else if (action === 'village-set-jar') {
            if (village.cleanJar || village.carryingQuince) fail('HOME_VILLAGE_CHANGED');
            village.cleanJar = true;
          } else if (action === 'village-pick-quince') {
            if (!previous.orchard?.outing || village.carryingQuince || !quinceIsRipe(village, time, timeZone)) {
              fail('HOME_VILLAGE_CHANGED');
            }
            village.carryingQuince = true;
            village.pickedDay = null;
            village.pickedAt = time.getTime();
          } else if (action === 'village-pick-grown-quince') {
            const id = command.treeId ?? orchardStarterTreeId(0);
            const tree = next.orchard?.trees.find(candidate => candidate.id === id);
            if (village.carryingQuince || !grownQuinceIsRipe(tree, time, timeZone)) fail('HOME_VILLAGE_CHANGED');
            village.carryingQuince = true;
            tree.stage = 'harvested';
            tree.pickedDay = null;
            tree.pickedAt = time.getTime();
          } else if (action === 'village-save-quince-seed') {
            if (!village.carryingQuince || !next.orchard || next.orchard.savedQuinceSeed) fail('HOME_VILLAGE_CHANGED');
            village.carryingQuince = false;
            next.orchard.savedQuinceSeed = true;
          } else {
            if (!village.carryingQuince) fail('HOME_VILLAGE_CHANGED');
            village.carryingQuince = false;
            village.cleanJar = false;
            village.batches++;
            addPreserves(village, goodsChanged);
          }
        }
        if (command.action === 'cart') {
          if (previous.starterSuppliesClaimed === false) fail('HOME_SUPPLIES_REQUIRED');
          if (command.design.supports === TANSY_CART_FRAME && world.tansyFrameAccepted !== true) {
            fail('HOME_CART_FRAME_NOT_OWNED');
          }
          if (Object.hasOwn(ORCHARD_DYE_PALETTES, command.design.cloth)
            && !availableOrchardDyes(previous).includes(command.design.cloth)) fail('HOME_ORCHARD_DYE_LOCKED');
          const budget = replaceConstructionCommitment({ holdings: previous.holdings,
            previousCommitment: previous.cartCommitment, nextCost: homesteadCartCost(command.design), capacity: HOMESTEAD_MATERIAL_CAPACITY,
            otherCommitments: { timber: forestBuildingTimber(previous.pieces) + structureTimber(previous.structures) + spatialBuildTimber(previous.spatial) } });
          next.cartDesign = command.design; next.holdings = budget.holdings; next.cartCommitment = budget.commitment;
        }
        if (command.action === 'park') {
          if (!canDriveHomesteadCart(previous)) fail('HOME_CART_NOT_READY');
          next.parking = command.parking;
        }
        if (command.action === 'recover' && !hasHomesteadCart(previous)) fail('HOME_CART_NOT_READY');
        if (command.action === 'recover') next.parking = { worldX: next.layout.parking.x, worldY: next.layout.parking.y,
          heading: Math.atan2(next.layout.route[1].y - next.layout.route[0].y, next.layout.route[1].x - next.layout.route[0].x) };
      }
      const committed = { operationId: command.operationId, digest, revision };
      next.revision = revision; next.changedAt = new Date(time);
      next.receipts = [...(previous?.receipts || []), committed].slice(-HOMESTEAD_RECEIPT_LIMIT);
      if (!next.layout) {
        validateWorldConstruction(next);
        const result = await WorldModel.updateOne({ ...scope, worldRole: 'primary', status: 'active', schemaVersion: 1,
          'construction.revision': previous.revision || { $exists: false } },
        { $set: { construction: next } }, { session, runValidators: true });
        if (result.matchedCount !== 1) fail('HOME_CONFLICT');
        return view(next, world, committed);
      }
      validateHomestead(next, scope);
      // Removing a fence or counter can only open space. A jar transfer leaves the footprint as it was.
      const opensSpace = command.action === 'structure-pack' || command.action === 'fence-pack-run' || (command.action === 'piece-pack'
        && previous?.pieces?.some(piece => piece.id === command.pieceId && ['fence', 'counter'].includes(piece.kind)));
      if (!opensSpace && command.action !== 'piece-transfer-item' && await validatePlacement({ ...scope, world, previous,
        next: globalThis.structuredClone(next), session }) !== true) fail('HOME_PLACEMENT_COLLISION');
      if (!previous?.layout) {
        const upgraded = await WorldModel.updateOne({ ...scope, schemaVersion: 1,
          'construction.revision': world.construction?.revision ?? { $exists: false } },
        { $set: { schemaVersion: 2 }, $unset: { construction: 1 } }, { session });
        if (upgraded.matchedCount !== 1) fail('HOME_CONFLICT');
        await HomeModel.create([next], { session });
      }
      else {
        // Document validation covers cross-field invariants; CAS and transaction fence cover concurrency.
        await new HomeModel(next).validate();
        const result = await HomeModel.replaceOne({ ...scope, revision: previous.revision }, next, { session, runValidators: true });
        if (result.matchedCount !== 1) fail('HOME_CONFLICT');
      }
      return view(next, world, committed);
    });
  }
  return { read, mutate };
}
