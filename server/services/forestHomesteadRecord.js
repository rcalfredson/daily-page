import { spatialBuildTimber, validSpatialBuild } from '../../public/js/forest-spatial-construction.js';
import { POST_HEIGHTS, STRUCTURE_COST, STRUCTURE_LIMIT, STRUCTURE_MAX_SPAN,
  coveringProblem, postProblem, structureTimber, validStructureFooting } from '../../public/js/forest-structure.js';
import { validateConstructionDesign, constructionCartCost } from '../../public/js/forest-construction-design.js';
import { validateHomeLayout } from '../../public/js/forest-home-reservations.js';
import { validForestCompanion } from '../../public/js/forest-companion.js';
import { ORCHARD_STAGES, ORCHARD_FORK_DISTANCES, ORCHARD_BRANCH_DISTANCES, ORCHARD_FORK_CANDIDATES,
  ORCHARD_BRANCH_CANDIDATES, ORCHARD_DYE_PALETTES, availableOrchardDyes, orchardForkFits, orchardHomeAreaContains,
  orchardStarterTreeId, orchardTrees } from '../../public/js/forest-orchard.js';
import { ORCHARD_SPUR_LENGTHS, PROVISIONER_SIDES, preservingHearth, provisionerSite,
  quinceTreeIsMature } from '../../public/js/forest-orchard-outing.js';
import { validRockyEdge } from '../../public/js/forest-rocky-edge.js';
import { validVillageGoods } from './forestVillageGoods.js';
import { QUINCE_JAM } from '../../public/js/forest-village-goods.js';
import { FOREST_BUILDING_LIMIT, FOREST_BUILDING_PIECES, forestBuildingPositionValid,
  forestBuildingTimber } from '../../public/js/forest-building-pieces.js';

export const HOMESTEAD_RECEIPT_LIMIT = 64;
export const HOMESTEAD_MATERIAL_CAPACITY = Object.freeze({ timber: 96, cloth: 24 });
export const hasHomesteadCart = record => record?.cartDesign != null;
export const canDriveHomesteadCart = record => hasHomesteadCart(record)
  && (record.schemaVersion !== 3 || record.companion?.stage === 'joined');
export const HOMESTEAD_UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const fields = ['schemaVersion', 'ownerUserId', 'forestId', 'layoutId', 'homeId', 'cartId', 'layout',
  'homeDesign', 'cartDesign', 'parking', 'holdings', 'cartCommitment', 'catalogVersion', 'revision', 'receipts', 'changedAt'];
const exact = (o, keys) => o && typeof o === 'object' && !Array.isArray(o)
  && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));
const materials = o => exact(o, ['timber', 'cloth']) && Object.entries(o).every(([k, v]) =>
  Number.isSafeInteger(v) && v >= 0 && v <= HOMESTEAD_MATERIAL_CAPACITY[k]);
export const validHomesteadParking = o => exact(o, ['worldX', 'worldY', 'heading'])
  && [o.worldX, o.worldY, o.heading].every(Number.isFinite)
  && Math.abs(o.worldX) <= 1e9 && Math.abs(o.worldY) <= 1e9 && Math.abs(o.heading) <= Math.PI;

export const validOrchardPoint = point => exact(point, ['x', 'y']) && [point.x, point.y]
  .every(n => Number.isSafeInteger(n) && Math.abs(n) <= 1e9);

export const validOrchardTreeId = id => typeof id === 'string'
  && (id === orchardStarterTreeId(0) || id === orchardStarterTreeId(1) || HOMESTEAD_UUID.test(id));
const planted = stage => stage === 'planted' || stage === 'harvested';
const validTimestamp = value => Number.isSafeInteger(value) && Number.isFinite(new Date(value).getTime());

function validOrchardTrees(orchard) {
  const { trees, stages } = orchard;
  const hasRipeningDay = tree => Object.hasOwn(tree, 'ripensOn');
  if (!Array.isArray(trees) || ![...trees].every(tree =>
    tree && exact(tree, ['id', 'branch', 'point', 'stage', 'pickedDay',
      ...['ripensOn', 'ripensAt', 'pickedAt'].filter(field => Object.hasOwn(tree, field))])
    && validOrchardTreeId(tree.id)
    && [0, 1].includes(tree.branch) && validOrchardPoint(tree.point) && planted(tree.stage)
    && (HOMESTEAD_UUID.test(tree.id) || tree.id === orchardStarterTreeId(tree.branch))
    && (tree.pickedDay === null || tree.branch === 0 && tree.stage === 'harvested' && Number.isSafeInteger(tree.pickedDay))
    && (!Object.hasOwn(tree, 'ripensAt') || tree.branch === 0 && !hasRipeningDay(tree) && validTimestamp(tree.ripensAt))
    && (!Object.hasOwn(tree, 'pickedAt') || tree.branch === 0 && tree.stage === 'harvested' && tree.pickedDay === null
      && validTimestamp(tree.pickedAt) && quinceTreeIsMature(tree, tree.pickedAt))
    && (!hasRipeningDay(tree) || tree.branch === 0 && HOMESTEAD_UUID.test(tree.id)
      && Number.isSafeInteger(tree.ripensOn) && (tree.pickedDay === null || tree.pickedDay >= tree.ripensOn)))
    || new Set(trees.map(tree => tree.id)).size !== trees.length) return false;
  return stages.every((stage, branch) => {
    const starter = trees.find(tree => tree.id === orchardStarterTreeId(branch));
    return planted(stage) ? starter?.stage === stage : !starter;
  });
}

export function orchardWithTreeRecords(orchard) {
  if (orchard.trees) return orchard;
  const { plantings, grownQuincePickedDay, ...record } = orchard;
  void plantings; void grownQuincePickedDay;
  return { ...record, trees: orchardTrees(orchard) };
}

function validOrchard(orchard, layout) {
  const { home } = layout;
  const site = orchard?.site;
  const legacy = site?.version === 1, hasPlantings = Object.hasOwn(orchard || {}, 'plantings');
  const hasOuting = Object.hasOwn(orchard || {}, 'outing');
  const hasGrownQuincePicking = Object.hasOwn(orchard || {}, 'grownQuincePickedDay');
  const hasTrees = Object.hasOwn(orchard || {}, 'trees');
  const hasSavedQuinceSeed = Object.hasOwn(orchard || {}, 'savedQuinceSeed');
  return exact(orchard, ['site', 'stages', ...(hasPlantings ? ['plantings'] : []), ...(hasOuting ? ['outing'] : []),
    ...(hasGrownQuincePicking ? ['grownQuincePickedDay'] : []), ...(hasTrees ? ['trees'] : []),
    ...(hasSavedQuinceSeed ? ['savedQuinceSeed'] : [])])
    && (!hasSavedQuinceSeed || hasTrees && orchard.savedQuinceSeed === true)
    && (!hasOuting || exact(orchard.outing, ['version', 'provisionerSide', 'spurLength'])
      && orchard.outing.version === 1 && PROVISIONER_SIDES.includes(orchard.outing.provisionerSide)
      && provisionerSite(layout, orchard.outing.provisionerSide) && ORCHARD_SPUR_LENGTHS.includes(orchard.outing.spurLength))
    && exact(site, ['version', 'forkDistance', legacy ? 'branchDistance' : 'branchDistances', 'plots'])
    && (legacy ? ORCHARD_FORK_DISTANCES.includes(site.forkDistance) && ORCHARD_BRANCH_DISTANCES.includes(site.branchDistance)
      : site.version === 2 && ORCHARD_FORK_CANDIDATES.includes(site.forkDistance) && orchardForkFits(layout, site.forkDistance)
        && Array.isArray(site.branchDistances) && site.branchDistances.length === 2
        && [...site.branchDistances].every(distance => ORCHARD_BRANCH_CANDIDATES.includes(distance)))
    && Array.isArray(site.plots) && site.plots.length === 2
    && [...site.plots].every(p => validOrchardPoint(p) && orchardHomeAreaContains(home, p))
    && Math.hypot(site.plots[0].x - site.plots[1].x, site.plots[0].y - site.plots[1].y) >= 52
    && Array.isArray(orchard.stages) && orchard.stages.length === 2 && [...orchard.stages].every(stage => ORCHARD_STAGES.includes(stage))
    && (hasTrees ? !hasPlantings && !hasGrownQuincePicking && validOrchardTrees(orchard)
      : (!hasGrownQuincePicking || orchard.stages[0] === 'harvested' && Number.isSafeInteger(orchard.grownQuincePickedDay))
        && (hasPlantings ? Array.isArray(orchard.plantings) && orchard.plantings.length === 2
          && [...orchard.plantings].every((p, i) => planted(orchard.stages[i]) ? validOrchardPoint(p) : p === null)
          : legacy || orchard.stages.every(stage => !planted(stage))));
}

export class ForestHomesteadError extends Error {
  constructor(code) { super(code); this.name = 'ForestHomesteadError'; this.code = code; }
}
function validVillage(record, counterJars) {
  const { village, orchard, layout } = record;
  const goods = village?.version === 2;
  return exact(village, ['version', 'provisionerSide', 'cleanJar', 'batches', 'carryingQuince', 'pickedDay',
    ...(village && Object.hasOwn(village, 'pickedAt') ? ['pickedAt'] : []),
    ...(goods ? ['goods', 'standArrangement', 'acceptedOffers', 'effects'] : [])])
    && (goods ? validVillageGoods(village, counterJars) : village.version === 1) && PROVISIONER_SIDES.includes(village.provisionerSide)
    && preservingHearth(layout, village.provisionerSide) && canDriveHomesteadCart(record)
    && typeof village.cleanJar === 'boolean' && typeof village.carryingQuince === 'boolean'
    && Number.isSafeInteger(village.batches) && village.batches >= 0 && village.batches <= record.revision
    && (village.pickedDay === null || Boolean(orchard?.outing) && Number.isSafeInteger(village.pickedDay))
    && (!Object.hasOwn(village, 'pickedAt') || Boolean(orchard?.outing) && village.pickedDay === null && validTimestamp(village.pickedAt))
    && (!village.carryingQuince && village.batches === 0 || village.pickedDay !== null || village.pickedAt != null
      || orchardTrees(orchard).some(tree => tree.branch === 0 && (Number.isSafeInteger(tree.pickedDay) || tree.pickedAt != null)))
    && (!orchard?.outing || orchard.outing.provisionerSide === village.provisionerSide);
}
function validStructures(pieces) {
  if (!Array.isArray(pieces) || pieces.length > STRUCTURE_LIMIT) return false;
  for (const piece of pieces) {
    if (!piece || typeof piece.id !== 'string' || !HOMESTEAD_UUID.test(piece.id)
      || !Object.hasOwn(STRUCTURE_COST, piece.kind) || piece.cost !== STRUCTURE_COST[piece.kind]) return false;
    if (piece.kind === 'post') {
      if (!exact(piece, ['id', 'kind', 'cost', 'footing', 'height']) || !exact(piece.footing, ['x', 'y', 'z'])
        || piece.footing.z !== 0 || !validStructureFooting(piece.footing.x, piece.footing.y)
        || !POST_HEIGHTS.includes(piece.height)) return false;
    } else if (!exact(piece, ['id', 'kind', 'cost', 'attachments']) || !Array.isArray(piece.attachments)
      || piece.attachments.length !== 3 || new Set(piece.attachments.map(ref => ref?.pieceId)).size !== 3
      || piece.attachments.some(ref => !exact(ref, ['point', 'pieceId']) || ref.point !== 'top'
        || !pieces.some(post => post?.kind === 'post' && post.id === ref.pieceId))) return false;
  }
  if (new Set(pieces.map(piece => piece.id)).size !== pieces.length) return false;
  const posts = pieces.filter(piece => piece.kind === 'post');
  return pieces.every(piece => piece.kind === 'covering'
    ? !coveringProblem(pieces, piece, undefined, STRUCTURE_MAX_SPAN)
    : !postProblem(posts.filter(post => post !== piece), piece.footing, () => true));
}

export function validateHomestead(record, scope) {
  if (!record) return null;
  if (![1, 2, 3].includes(record.schemaVersion) || record.catalogVersion !== 1) throw new ForestHomesteadError('HOME_MIGRATION_REQUIRED');
  const onboarding = record.schemaVersion === 3;
  const hasCompanion = record.schemaVersion === 2 || onboarding && Object.hasOwn(record, 'companion');
  const hasOrchard = Object.hasOwn(record, 'orchard');
  const hasVillage = Object.hasOwn(record, 'village');
  const hasRockyEdge = Object.hasOwn(record, 'rockyEdge');
  const hasStructures = Object.hasOwn(record, 'structures');
  const hasPieces = Object.hasOwn(record, 'pieces');
  const counterJars = Array.isArray(record.pieces) ? record.pieces.filter(piece => piece?.item === QUINCE_JAM).length : 0;
  const expected = [...fields, ...(onboarding ? ['starterSuppliesClaimed'] : []), ...(hasCompanion ? ['companion'] : []),
    ...(hasOrchard ? ['orchard'] : []), ...(hasVillage ? ['village'] : []), ...(hasRockyEdge ? ['rockyEdge'] : []),
    ...(hasPieces ? ['pieces'] : []), ...(hasStructures ? ['structures'] : []),
    ...(Object.hasOwn(record, 'spatial') ? ['spatial'] : [])];
  const built = hasHomesteadCart(record);
  if (!exact(Object.fromEntries(Object.entries(record).filter(([k]) => k !== '_id')), expected)
    || onboarding && (typeof record.starterSuppliesClaimed !== 'boolean'
      || built && !record.starterSuppliesClaimed || !built && record.cartDesign !== null)
    || hasCompanion && (!validForestCompanion(record.companion)
      || [record.layoutId, record.homeId, record.cartId].includes(record.companion.id))
    || record.ownerUserId !== scope.ownerUserId || record.forestId !== scope.forestId
    || !/^[a-f0-9]{24}$/.test(record.ownerUserId) || !HOMESTEAD_UUID.test(record.forestId)
    || !['layoutId', 'homeId', 'cartId'].every(k => HOMESTEAD_UUID.test(record[k]))
    || new Set([record.layoutId, record.homeId, record.cartId]).size !== 3
    || !validateHomeLayout(record.layout) || !validateConstructionDesign('home', record.homeDesign)
    || ((!onboarding || built) && !validateConstructionDesign('cart', record.cartDesign)) || !validHomesteadParking(record.parking)
    || hasOrchard && !validOrchard(record.orchard, record.layout)
    || hasRockyEdge && (!record.orchard?.outing || !validRockyEdge(record.rockyEdge))
    || counterJars > 0 && record.village?.version !== 2
    || hasVillage && !validVillage(record, counterJars)
    || hasStructures && !validStructures(record.structures)
    || !validConstructionState(record)
    || built && Object.hasOwn(ORCHARD_DYE_PALETTES, record.cartDesign.cloth) && !availableOrchardDyes(record).includes(record.cartDesign.cloth)
    || !materials(record.holdings) || !materials(record.cartCommitment)
    || !Object.keys(HOMESTEAD_MATERIAL_CAPACITY).every(k =>
      (built || record.cartCommitment[k] === 0)
      && record.holdings[k] + record.cartCommitment[k] + (k === 'timber' ? forestBuildingTimber(record.pieces) + structureTimber(record.structures) + spatialBuildTimber(record.spatial) : 0)
        === (onboarding && !record.starterSuppliesClaimed ? 0 : HOMESTEAD_MATERIAL_CAPACITY[k]))) {
    throw new ForestHomesteadError('HOME_UNAVAILABLE');
  }
  return record;
}

// Version-1 finishes for the house are immediately available. The initial material grant
// covers every cart; committed costs are stored separately and never recalculated for refunds.
export function homesteadCartCost(design) {
  if (!validateConstructionDesign('cart', design)) throw new ForestHomesteadError('HOME_INVALID_INPUT');
  return constructionCartCost(design);
}

function validConstructionState(record) {
  const hasPieces = Object.hasOwn(record, 'pieces');
  return !(Object.hasOwn(record, 'spatial') && !validSpatialBuild(record.spatial)
    || hasPieces && (!Array.isArray(record.pieces) || record.pieces.length > FOREST_BUILDING_LIMIT
      || [...record.pieces].some(piece => !exact(piece, ['id', 'kind', 'point', 'rotation', 'timber',
        ...(piece && Object.hasOwn(piece, 'item') ? ['item'] : [])])
        || typeof piece.id !== 'string' || !HOMESTEAD_UUID.test(piece.id)
        || typeof piece.kind !== 'string' || !Object.hasOwn(FOREST_BUILDING_PIECES, piece.kind)
        || !forestBuildingPositionValid(piece.point, piece.rotation)
        || Object.hasOwn(piece, 'item') && (typeof piece.item !== 'string' || FOREST_BUILDING_PIECES[piece.kind].accepts !== piece.item)
        || !Number.isSafeInteger(piece.timber) || piece.timber < 1)
      || new Set(record.pieces.map(piece => piece.id)).size !== record.pieces.length)
    || !Number.isSafeInteger(record.revision) || record.revision < 1
    || !Array.isArray(record.receipts) || !record.receipts.length || record.receipts.length > HOMESTEAD_RECEIPT_LIMIT
    || record.receipts.length > record.revision
    || new Set(record.receipts.map(r => r?.operationId)).size !== record.receipts.length
    || record.receipts.some((r, i) => !exact(r, ['operationId', 'digest', 'revision'])
      || !HOMESTEAD_UUID.test(r.operationId) || !/^[A-Za-z0-9_-]{43}$/.test(r.digest)
      || r.revision !== record.revision - record.receipts.length + i + 1)
    || !(record.changedAt instanceof Date) || !Number.isFinite(record.changedAt.getTime()));
}

export function validateWorldConstruction(record) {
  if (record === undefined) return null;
  if (!exact(record, ['version', 'holdings', 'pieces', 'spatial', 'revision', 'receipts', 'changedAt'])
    || record.version !== 1 || !validConstructionState(record)
    || record.pieces.some(piece => Object.hasOwn(piece, 'item'))
    || !materials(record.holdings) || record.holdings.cloth !== HOMESTEAD_MATERIAL_CAPACITY.cloth
    || record.holdings.timber + forestBuildingTimber(record.pieces) + spatialBuildTimber(record.spatial)
      !== HOMESTEAD_MATERIAL_CAPACITY.timber) throw new ForestHomesteadError('HOME_UNAVAILABLE');
  return record;
}
