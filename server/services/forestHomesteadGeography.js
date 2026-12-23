import { spatialFootprintClear, spatialGeometry } from '../../public/js/forest-spatial-construction.js';
import { coveringCorners, coveringFootprint, structureClear } from '../../public/js/forest-structure.js';
import ForestWritingTree from '../db/models/ForestWritingTree.js';
import ForestAuthoredObject from '../db/models/ForestAuthoredObject.js';
import { validateTree, validateMarker } from './forestAuthoredPlacement.js';
import { readForestGardenStore } from './forestGardenStore.js';
import { readForestOwnerTerrain } from './forestOwnerTerrain.js';
import { ownerTerrainSurfaceHeight, sampleOwnerTerrain } from '../../public/js/owner-forest-terrain-authority.js';
import { cartPoseClear, cartDismount, discIntersectsRectangle } from '../../public/js/forest-cart-motion.js';
import { constructionHomeFootprint, DEFAULT_CART_DESIGN } from '../../public/js/forest-construction-design.js';
import { amberClearingStone, amberClearingStoneFootprint } from '../../public/js/forest-amber-clearing.js';
import { orchardCairnBlocks, orchardRoad, orchardTreeBlocks, orchardTrees, orchardPlacementAllowed, ORCHARD_FORK_CANDIDATES,
  ORCHARD_BRANCH_CANDIDATES, ORCHARD_CAIRN_ADVANCE, ORCHARD_CAIRN_RADIUS, ORCHARD_PLANTING_RADIUS } from '../../public/js/forest-orchard.js';
import { forestBuildingSiteAllowed, forestStructureSiteAllowed, homePlacementAllowed, orchardPlantingSpace } from '../../public/js/forest-home-reservations.js';
import { FOREST_BUILDING_PIECES, forestBuildingClear, forestBuildingFootprint } from '../../public/js/forest-building-pieces.js';
import { orchardGroundAllows, planForestOrchard } from './forestOrchardPlanner.js';
import { hearthFits, hearthObstacleDiscs, outingBounds, planWalledOrchard, provisionerBounds, provisionerFits,
  walledOrchardBounds } from './forestOrchardOutingPlanner.js';
import { outingBlocks, outingReservations, reservationsAllow, PROVISIONER_SIDES, preservingHearth, provisionerSite,
  walledOrchardSite } from '../../public/js/forest-orchard-outing.js';
import { ROCKY_EDGE_BOUNDS, rockyEdgeGeometry } from '../../public/js/forest-rocky-edge.js';
import { rockyCliffOverlaps } from '../../public/js/forest-rocky-cliff.js';
import { planRockyCliff, planRockyEdge } from './forestRockyEdgePlanner.js';
import { planHomeCartSite } from './forestHomeSitePlanner.js';
import { ForestHomesteadError } from './forestHomesteadRecord.js';
import { fencePreservesAccess } from './forestFenceAccess.js';

const fail = () => { throw new ForestHomesteadError('HOME_GEOGRAPHY_UNAVAILABLE'); };
function withHearthObstacles(land, { layout, village }) {
  return village ? { ...land, obstacles: [...land.obstacles,
    ...hearthObstacleDiscs(preservingHearth(layout, village.provisionerSide))] } : land;
}
function withPlantedTrees(land, { orchard }) {
  if (!orchard) return land;
  const trees = orchardTrees(orchard).map(({ point }) => ({ ...point, radius: ORCHARD_PLANTING_RADIUS }));
  return { ...land, obstacles: [...land.obstacles, ...trees] };
}
function withBuildingPieces(land, { pieces = [], structures = [], spatial }) {
  const existing = pieces.map(piece => ({ ...piece.point, radius: FOREST_BUILDING_PIECES[piece.kind].radius }));
  const shelters = structures.flatMap(piece => piece.kind === 'post' ? [{ ...piece.footing, radius: 16 }]
    : coveringFootprint(coveringCorners(structures, piece), 24, 20));
  const timber = spatial ? spatialGeometry(spatial) : null;
  const elevated = timber ? timber.faces.flatMap(surface => coveringFootprint(surface.corners, 24, 20)) : [];
  for (const { from, to } of timber?.members ?? []) {
    const count = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 24));
    for (let i = 0; i <= count; i++) elevated.push({ x: from.x + (to.x - from.x) * i / count,
      y: from.y + (to.y - from.y) * i / count, radius: 18 });
  }
  for (const { x, y } of spatial?.benches ?? []) elevated.push({ x, y, radius: FOREST_BUILDING_PIECES.bench.radius });
  return { ...land, obstacles: [...land.obstacles, ...existing, ...shelters, ...elevated] };
}

export function buildForestHomesteadGeography({ TreeModel = ForestWritingTree, MarkerModel = ForestAuthoredObject,
  readGarden = readForestGardenStore, readTerrain = readForestOwnerTerrain, amberClearingEnabled = () => false } = {}) {
  async function geography({ ownerUserId, world, session }, bounds) {
    const scope = { ownerUserId, forestId: world.forestId };
    const filter = { ...scope,
      'placementIndex.cellX': { $gte: Math.floor((bounds.minX - 150) / 720), $lte: Math.floor((bounds.maxX + 150) / 720) },
      'placementIndex.cellY': { $gte: Math.floor((bounds.minY - 150) / 720), $lte: Math.floor((bounds.maxY + 150) / 720) } };
    async function rows(Model, extra) {
      const result = await Model.find({ ...filter, ...extra }).sort({ _id: 1 }).limit(2049).session(session).lean();
      if (!Array.isArray(result) || result.length > 2048) fail();
      return result;
    }
    // Mongo sessions do not support parallel operations in a transaction.
    const trees = await rows(TreeModel, {}), markers = await rows(MarkerModel, { state: 'active' });
    const garden = await readGarden({ ...scope, session });
    const obstacles = trees.map(t => ({ id: t.writingTreeId, kind: 'tree', x: t.placement.worldX,
      y: t.placement.worldY, radius: validateTree(t, scope) + 16, collisionRadius: validateTree(t, scope) }));
    for (const m of markers) {
      validateMarker(m, scope);
      obstacles.push({ id: m.objectId, kind: 'marker', x: m.placement.worldX, y: m.placement.worldY, radius: 26, collisionRadius: 9 });
    }
    for (const p of garden?.plants || []) obstacles.push({ id: p.plantId, kind: 'plant', x: p.worldX, y: p.worldY, radius: 26, collisionRadius: 9 });
    const scenes = new Map();
    if (world.terrain) {
      for (let x = Math.floor(bounds.minX / 1920); x <= Math.floor(bounds.maxX / 1920); x++) {
        for (let y = Math.floor(bounds.minY / 1920); y <= Math.floor(bounds.maxY / 1920); y++) {
          if (scenes.size >= 25) fail();
          scenes.set(`${x}:${y}`, await readTerrain({ ownerUserId, world, session,
            bounds: { minX: x * 1920, maxX: x * 1920, minY: y * 1920, maxY: y * 1920 } }));
        }
      }
    }
    const terrainAt = (p, withElevation = false) => {
      if (!world.terrain) return { walkable: true, placeable: true };
      const column = Math.floor(p.worldX / 1920), row = Math.floor(p.worldY / 1920);
      const scene = scenes.get(`${column}:${row}`);
      if (!scene) return { walkable: false, placeable: false };
      const point = { x: p.worldX, y: p.worldY };
      const sample = sampleOwnerTerrain(scene, point, p.radius);
      if (!withElevation) return sample;
      const bridge = sample.surface === 'bridge'
        ? sample.bridge ?? scene.districts.find(d => d.column === column && d.row === row)?.bridge : null;
      return { ...sample, z: ownerTerrainSurfaceHeight(point, bridge, scene.relief) };
    };
    return { obstacles, terrainAt };
  }
  async function planSite(args) {
    const landscape = await geography(args, { minX: -3600, maxX: 3600, minY: -3600, maxY: 3600 });
    const plan = planHomeCartSite(args.world.construction ? withBuildingPieces(landscape, args.world.construction) : landscape);
    if (plan.status !== 'ready') throw new ForestHomesteadError('HOME_SITE_UNAVAILABLE');
    return plan;
  }
  async function planOrchard({ record, ...args }) {
    const end = record.layout.route.at(-1), home = record.layout.home;
    const reach = Math.max(...ORCHARD_FORK_CANDIDATES) + ORCHARD_CAIRN_ADVANCE + ORCHARD_CAIRN_RADIUS;
    const behind = -Math.min(...ORCHARD_FORK_CANDIDATES) + 120;
    const across = Math.max(...ORCHARD_BRANCH_CANDIDATES) + 240;
    const previous = record.layout.route.at(-2);
    const dx = Math.sign(end.x - previous.x), dy = Math.sign(end.y - previous.y);
    const road = await geography(args, {
      minX: Math.min(end.x - dx * behind, end.x + dx * reach) - Math.abs(dy) * across,
      maxX: Math.max(end.x - dx * behind, end.x + dx * reach) + Math.abs(dy) * across,
      minY: Math.min(end.y - dy * behind, end.y + dy * reach) - Math.abs(dx) * across,
      maxY: Math.max(end.y - dy * behind, end.y + dy * reach) + Math.abs(dx) * across
    });
    const yard = await geography(args, { minX: home.x - 220, maxX: home.x + 220, minY: home.y - 180, maxY: home.y + 180 });
    return planForestOrchard(record.layout, record.parking, withBuildingPieces(withHearthObstacles(road, record), record),
      withBuildingPieces(yard, record));
  }
  async function validateOrchardPlanting({ record, point, ...args }) {
    if (!orchardPlantingSpace(record, point)) return false;
    const land = await geography(args, { minX: point.x - 40, maxX: point.x + 40, minY: point.y - 40, maxY: point.y + 40 });
    return orchardGroundAllows(land, point);
  }
  async function validatePiecePlacement({ record, piece, ...args }, readLand = geography) {
    const { x, y } = piece.point;
    const fence = piece.kind === 'fence';
    const radius = fence ? 144 : FOREST_BUILDING_PIECES[piece.kind].radius;
    if (!forestBuildingSiteAllowed(record, piece)) return false;
    const stone = record.layout && amberClearingEnabled(args.ownerUserId)
      && amberClearingStoneFootprint(amberClearingStone(record.layout.route));
    const footprint = forestBuildingFootprint(piece);
    if (stone && footprint.some(disc => discIntersectsRectangle(disc, stone))) return false;
    try {
      const land = await readLand(args, { minX: x - radius, maxX: x + radius, minY: y - radius, maxY: y + radius });
      const occupied = withPlantedTrees(land, record).obstacles;
      if (!footprint.every(p => land.terrainAt(p).placeable && occupied.every(o =>
        Math.hypot(o.x - p.worldX, o.y - p.worldY) > p.radius + o.radius))) return false;
      if (fence) {
        const clear = fixedHomesteadClear(record, amberClearingEnabled(args.ownerUserId));
        if (!fencePreservesAccess(piece, record.pieces, p => land.terrainAt(p).walkable && clear(p)
          && structureClear(record.structures, p, { postsOnly: true })
          && spatialFootprintClear(record.spatial, p)
          && land.obstacles.every(o => Math.hypot(o.x - p.worldX, o.y - p.worldY) > o.collisionRadius + p.radius))) {
          throw new ForestHomesteadError('HOME_PIECE_ACCESS_BLOCKED');
        }
      }
      return true;
    } catch (error) {
      if (error.code === 'HOME_GEOGRAPHY_UNAVAILABLE') return false;
      throw error;
    }
  }
  async function readStructureLand({ record, pieces, edit, ...args }) {
    const points = pieces.filter(piece => piece.id === edit.id
      || piece.attachments?.some(ref => ref.pieceId === edit.id))
      .flatMap(piece => piece.kind === 'post' ? [piece.footing] : coveringCorners(pieces, piece));
    const land = await geography(args, outingBounds(points, 24));
    const occupied = withPlantedTrees(land, record).obstacles;
    const fixedClear = fixedHomesteadClear(record, amberClearingEnabled(args.ownerUserId));
    return ({ x, y, radius }) => {
      const p = { worldX: x, worldY: y, radius };
      return forestStructureSiteAllowed(record, p) && fixedClear(p) && land.terrainAt(p).placeable
        && spatialFootprintClear(record.spatial, p)
        && occupied.every(o => Math.hypot(x - o.x, y - o.y) > radius + o.radius);
    };
  }
  async function readSpatialGround({ record, build, edit, ...args }) {
    const zones = new Map(), size = 1920;
    const placements = [edit?.point, edit?.start, ...(edit?.attachments ?? []).map(end => end.point)].filter(Boolean);
    const positions = [...build.joints, ...build.benches, ...placements];
    for (const { x, y } of positions) {
      // Each member and panel is at most 190 units across. This apron includes its
      // full extent, even when its joints are in different spatial regions.
      const cx = Math.floor(x / size), cy = Math.floor(y / size);
      const key = `${cx}:${cy}`;
      if (zones.has(key)) continue;
      const apron = 224;
      zones.set(key, await geography(args, { minX: cx * size - apron, maxX: (cx + 1) * size + apron,
        minY: cy * size - apron, maxY: (cy + 1) * size + apron }));
    }
    const fixedClear = fixedHomesteadClear(record, amberClearingEnabled(args.ownerUserId));
    return (x, y) => {
      const cx = Math.floor(x / size), cy = Math.floor(y / size);
      const matching = zones.get(`${cx}:${cy}`);
      const land = matching ?? [...zones.entries()].find(([key]) => {
        const [ix, iy] = key.split(':').map(Number);
        return x >= ix * size - 224 && x <= (ix + 1) * size + 224
          && y >= iy * size - 224 && y <= (iy + 1) * size + 224;
      })?.[1];
      const p = { worldX: x, worldY: y, radius: 8 };
      const terrain = land?.terrainAt(p, true);
      const placeable = Boolean(terrain?.placeable && forestStructureSiteAllowed(record, p)
        && fixedClear(p) && structureClear(record.structures, p)
        && land.obstacles.every(o => Math.hypot(o.x - x, o.y - y) > o.radius + p.radius));
      return { z: terrain?.z ?? 0, placeable, reserved: !placeable, walkable: terrain?.walkable === true };
    };
  }
  async function validateFenceRun({ record, pieces, ...args }) {
    const cells = new Map();
    // Nearby panels share the same neighborhood read inside the transaction.
    const cellSize = 720, apron = 144;
    function readLand(context, bounds) {
      const x = Math.floor((bounds.minX + bounds.maxX) / (2 * cellSize)) * cellSize;
      const y = Math.floor((bounds.minY + bounds.maxY) / (2 * cellSize)) * cellSize;
      const key = `${x}:${y}`;
      if (!cells.has(key)) cells.set(key, geography(context, { minX: x - apron, maxX: x + cellSize + apron,
        minY: y - apron, maxY: y + cellSize + apron }));
      return cells.get(key);
    }
    const staged = { ...record, pieces: [...(record.pieces || [])] };
    for (const piece of pieces) {
      if (!await validatePiecePlacement({ ...args, record: staged, piece }, readLand)) return false;
      staged.pieces.push(piece);
    }
    return true;
  }
  async function checkProvisioner(args, record, side) {
    const { layout } = record;
    const bounds = provisionerBounds(layout, side);
    if (!bounds) return false;
    try {
      return provisionerFits(provisionerSite(layout, side),
        withBuildingPieces(withPlantedTrees(await geography(args, bounds), record), record));
    } catch (error) {
      if (error.code === 'HOME_GEOGRAPHY_UNAVAILABLE') return false;
      throw error;
    }
  }
  async function suggestProvisioner({ record, ...args }) {
    for (const side of PROVISIONER_SIDES) {
      if (await checkProvisioner(args, record, side)) return side;
    }
    return null;
  }
  async function villageAvailable({ record, provisionerSide, ...args }) {
    const { layout, parking, orchard } = record;
    const stall = provisionerSite(layout, provisionerSide), hearth = preservingHearth(layout, provisionerSide);
    if (!hearth) return false;
    const outing = orchard?.outing;
    const wall = outing && walledOrchardSite(layout, orchard.site, outing.spurLength);
    const walls = outingReservations(null, wall);
    if (!hearthObstacleDiscs(hearth).every(({ x, y, radius }) =>
      homePlacementAllowed(layout, { x, y, radius, writer: 'garden' })
      && (!orchard || orchardPlacementAllowed(layout, orchard, { x, y }, radius))
      && reservationsAllow(walls, { x, y }, radius))) return false;
    const newSolids = [hearth.solid, ...(outing ? [] : stall.solids)];
    if (newSolids.some(solid => Math.hypot(solid.worldX - parking.worldX, solid.worldY - parking.worldY) <= 110 + solid.radius)) {
      return false;
    }
    try {
      const land = withBuildingPieces(withPlantedTrees(await geography(args, outingBounds([stall.turn, stall.bay, stall.stall, hearth.hearth, ...hearth.walk,
        ...stall.footprint.map(({ worldX: x, worldY: y }) => ({ x, y }))], 110)), record), record);
      return (outing || provisionerFits(stall, land)) && hearthFits(hearth, stall, land);
    } catch (error) {
      if (error.code === 'HOME_GEOGRAPHY_UNAVAILABLE') return false;
      throw error;
    }
  }
  async function planOuting({ record, site, provisionerSide, ...args }) {
    const { layout } = record;
    if (!await checkProvisioner(args, record, provisionerSide)) return null;
    const stall = provisionerSite(layout, provisionerSide);
    try {
      const land = await geography(args, walledOrchardBounds(layout, site));
      return planWalledOrchard(layout, site, stall, withBuildingPieces(withPlantedTrees(withHearthObstacles(land, record), record), record));
    } catch (error) {
      if (error.code === 'HOME_GEOGRAPHY_UNAVAILABLE') return null;
      throw error;
    }
  }
  async function planEdge({ record, cliff, ...args }) {
    if (!record.orchard?.outing || args.world.terrain?.state !== 'active') return null;
    const { fork } = orchardRoad(record.layout, record.orchard.site);
    try {
      const land = await geography(args, outingBounds([fork], ROCKY_EDGE_BOUNDS));
      return (cliff ? planRockyCliff : planRockyEdge)(record, args.world.worldSeed,
        withBuildingPieces(withHearthObstacles(land, record), record));
    } catch (error) {
      if (error.code === 'HOME_GEOGRAPHY_UNAVAILABLE') return null;
      throw error;
    }
  }
  function fixedHomesteadClear(next, enabled) {
    if (!next.layout) return () => true;
    const house = constructionHomeFootprint(next.layout.home, next.homeDesign);
    const stone = enabled ? amberClearingStoneFootprint(amberClearingStone(next.layout.route)) : null;
    const orchardRoadLayout = next.orchard ? orchardRoad(next.layout, next.orchard.site) : null;
    const orchardObstacles = orchardRoadLayout ? [
      ...orchardRoadLayout.branches.map(branch => branch.tree),
      ...orchardTrees(next.orchard).map(tree => tree.point)
    ] : [];
    const outing = next.orchard?.outing;
    const side = outing?.provisionerSide ?? next.village?.provisionerSide;
    const stall = side != null && provisionerSite(next.layout, side);
    const edge = next.rockyEdge && rockyEdgeGeometry(next.layout, next.orchard.site, next.rockyEdge);
    const outingSolids = [
      ...(stall && enabled ? stall.solids : outing ? stall.solids.slice(0, 1) : []),
      ...(outing ? walledOrchardSite(next.layout, next.orchard.site, outing.spurLength).solids : []),
      ...(edge?.solids || []),
      ...(enabled && next.village ? [preservingHearth(next.layout, side).solid] : [])
    ];
    return p => !discIntersectsRectangle(p, house) && (!stone || !discIntersectsRectangle(p, stone))
      && (!orchardRoadLayout || !orchardCairnBlocks(orchardRoadLayout.cairn, p))
      && orchardObstacles.every(tree => !orchardTreeBlocks(tree, p)) && !outingBlocks(outingSolids, p)
      && !rockyCliffOverlaps(edge?.cliff, p);
  }
  async function arrival({ next, ...args }) {
    const { worldX: x, worldY: y } = next.parking;
    const landscape = await geography(args, { minX: x - 160, maxX: x + 160, minY: y - 160, maxY: y + 160 });
    const fixedClear = fixedHomesteadClear(next, amberClearingEnabled(args.ownerUserId));
    const clear = p => Math.abs(p.worldX) + p.radius < 999_980_000 && Math.abs(p.worldY) + p.radius < 999_980_000
      && fixedClear(p) && landscape.terrainAt(p).walkable && forestBuildingClear(next.pieces, p)
      && structureClear(next.structures, p) && spatialFootprintClear(next.spatial, p)
      && landscape.obstacles.every(o => Math.hypot(o.x - p.worldX, o.y - p.worldY) > o.collisionRadius + p.radius);
    const cart = { ...next.parking, design: next.cartDesign || DEFAULT_CART_DESIGN };
    return cartPoseClear(cart, clear) ? cartDismount(cart, clear) : null;
  }
  return { planSite, planOrchard, planOuting, planEdge, suggestProvisioner, villageAvailable, validateOrchardPlanting,
    validatePiecePlacement, validateFenceRun, readStructureLand, readSpatialGround, arrival,
    validatePlacement: async args => Boolean(await arrival(args)) };
}
