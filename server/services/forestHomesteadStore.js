import { spatialGeometry } from '../../public/js/forest-spatial-construction.js';
import { coveringCorners } from '../../public/js/forest-structure.js';
import { rockyCliffTerrainProtections, rockyEdgeGeometry } from '../../public/js/forest-rocky-edge.js';
import ForestHomestead from '../db/models/ForestHomestead.js';
import { validateWorldConstruction, validateHomestead, ForestHomesteadError } from './forestHomesteadRecord.js';
import { homesteadPlacementAllowed } from '../../public/js/forest-home-reservations.js';
import { FOREST_BUILDING_PIECES } from '../../public/js/forest-building-pieces.js';
import { orchardPaths, orchardTrees, orchardRoad } from '../../public/js/forest-orchard.js';
import { outingReservations, provisionerSite, villageReservations,
  walledOrchardSite } from '../../public/js/forest-orchard-outing.js';

export async function readForestHomesteadStore({ ownerUserId, world, session = null, HomeModel = ForestHomestead }) {
  if (world.schemaVersion === 1) {
    if (world.construction && world.ownerUserId !== ownerUserId) throw new ForestHomesteadError('HOME_UNAVAILABLE');
    return validateWorldConstruction(world.construction);
  }
  if (world.schemaVersion !== 2) throw new ForestHomesteadError('HOME_MIGRATION_REQUIRED');
  const scope = { ownerUserId, forestId: world.forestId };
  let query = HomeModel.findOne(scope);
  if (session) query = query.session(session);
  const home = validateHomestead(await query.lean(), scope);
  if (!home) throw new ForestHomesteadError('HOME_UNAVAILABLE');
  return home;
}

export { homesteadPlacementAllowed };

export async function inspectForestHomesteadReservation({ ownerUserId, world, session, ...candidate }) {
  return homesteadPlacementAllowed(await readForestHomesteadStore({ ownerUserId, world, session }), candidate);
}

// An explicit conservative circle cover: spacing 120, radius 120 covers corridor width 84
// (sqrt(60² + 84²) < 120); the yard grid covers every corner, not just a center sample.
// Captured ONLY into a new activation, never added to already published terrain.
export function homesteadTerrainProtections(home) {
  if (!home) return [];
  const points = [], { layout } = home;
  const prefix = layout ? `home:${home.layoutId}` : 'construction';
  const add = (x, y, radius = 120) => points.push({ id: `${prefix}:${points.length}`, x, y, radius });
  if (layout) {
    for (let x = -160; x <= 160; x += 80) for (let y = -180; y <= 180; y += 90) add(layout.home.x + x, layout.home.y + y);
    const orchard = home.orchard ? orchardPaths(layout, home.orchard.site) : [];
    for (const path of [layout.approach, layout.route, ...orchard]) for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 120);
      for (let j = 0; j <= n; j++) add(Math.round(a.x + (b.x - a.x) * j / n), Math.round(a.y + (b.y - a.y) * j / n));
    }
    for (const { point } of orchardTrees(home.orchard)) add(point.x, point.y);
  }
  for (const piece of home.pieces || []) {
    points.push({ id: `piece:${piece.id}`, ...piece.point, radius: FOREST_BUILDING_PIECES[piece.kind].radius + 12 });
  }
  function protectTriangle(corners, emit = add) {
    const midpoints = corners.map((a, index) => {
      const b = corners[(index + 1) % corners.length];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    });
    const triangles = [...corners.map((corner, index) =>
      [corner, midpoints[index], midpoints[(index + 2) % corners.length]]), midpoints];
    for (const triangle of triangles) {
      const x = Math.round(triangle.reduce((sum, p) => sum + p.x / 3, 0));
      const y = Math.round(triangle.reduce((sum, p) => sum + p.y / 3, 0));
      const radius = Math.ceil(Math.max(...triangle.map(p => Math.hypot(x - p.x, y - p.y)))) + 24;
      emit(x, y, radius);
    }
  }
  for (const piece of home.structures || []) {
    if (piece.kind === 'post') add(piece.footing.x, piece.footing.y, 30);
    else protectTriangle(coveringCorners(home.structures, piece));
  }
  if (home.spatial) {
    const { members, faces } = spatialGeometry(home.spatial);
    // Stacked floors with the same plan protect the same ground.
    const discs = new Map();
    function protect(x, y, radius) {
      const key = `${x}:${y}`;
      if (!discs.has(key) || discs.get(key).radius < radius) discs.set(key, { x, y, radius });
    }
    for (const { from, to } of members) {
      const radius = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 2) + 25;
      protect(Math.round((from.x + to.x) / 2), Math.round((from.y + to.y) / 2), radius);
    }
    for (const face of faces) protectTriangle(face.corners, protect);
    for (const { x, y } of home.spatial.benches) protect(x, y, 36);
    for (const { x, y, radius } of discs.values()) add(x, y, radius);
  }
  if (!layout) return points;
  add(Math.round(home.parking.worldX), Math.round(home.parking.worldY));
  if (home.orchard) {
    const { cairn } = orchardRoad(layout, home.orchard.site);
    add(cairn.x, cairn.y, 24);
  }
  const outing = home.orchard?.outing;
  const reservations = outing ? outingReservations(provisionerSite(layout, outing.provisionerSide),
    walledOrchardSite(layout, home.orchard.site, outing.spurLength)) : [];
  if (home.village) reservations.push(...villageReservations(layout, home.village.provisionerSide, Boolean(outing)));
  if (home.rockyEdge) {
    const edge = rockyEdgeGeometry(layout, home.orchard.site, home.rockyEdge);
    reservations.push(...edge.reservations);
    for (const p of rockyCliffTerrainProtections(edge.cliff)) add(Math.round(p.x), Math.round(p.y), p.radius);
  }
  for (const { a, b, width } of reservations) {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 120));
    for (let j = 0; j <= (a === b ? 0 : n); j++) {
      add(Math.round(a.x + (b.x - a.x) * j / n), Math.round(a.y + (b.y - a.y) * j / n),
        a === b ? Math.max(24, width) : Math.ceil(Math.hypot(60, width)) + 1);
    }
  }
  return points;
}
