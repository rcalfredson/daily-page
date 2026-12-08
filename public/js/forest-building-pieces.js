import { OWNER_FOREST_COORDINATE_LIMIT } from './owner-forest-scene.js';
import { WILD_LANTERNBELL } from './forest-garden-rules.js';
import { discIntersectsRectangle } from './forest-cart-motion.js';
import { QUINCE_JAM } from './forest-village-goods.js';

export const FOREST_BUILDING_PIECES = Object.freeze({
  bench: Object.freeze({ label: 'Timber bench', timber: 6, radius: 24 }),
  fence: Object.freeze({ label: 'Fence panel', timber: 2, radius: 32 }),
  counter: Object.freeze({ label: 'Timber counter', timber: 8, radius: 26, accepts: QUINCE_JAM })
});

export const FOREST_BUILDING_LIMIT = 40;
export const FOREST_BENCH_SEAT = Object.freeze({ forward: 1, bottom: 8, depth: 15, height: 4 });
export const FOREST_FENCE_POST_HEIGHT = 25;
export const FOREST_COUNTER_SURFACE_HEIGHT = 24;
const FENCE_HALF_LENGTH = 26, FENCE_HALF_WIDTH = 4;
const samePoint = (a, b) => a.x === b.x && a.y === b.y;

export function forestBuildingPositionValid(point, rotation) {
  return point && Object.keys(point).length === 2
    && [point.x, point.y].every(value => Number.isSafeInteger(value) && Math.abs(value) <= OWNER_FOREST_COORDINATE_LIMIT - 64)
    && Number.isInteger(rotation) && rotation >= 0 && rotation < 4;
}

export function forestFenceRectangle({ point, rotation }) {
  const extent = FENCE_HALF_LENGTH + FENCE_HALF_WIDTH;
  const x = rotation % 2 ? FENCE_HALF_WIDTH : extent;
  const y = rotation % 2 ? extent : FENCE_HALF_WIDTH;
  return { minX: point.x - x, maxX: point.x + x, minY: point.y - y, maxY: point.y + y };
}

function fenceOffsets(rotation) {
  return rotation % 2 ? { x: 0, y: FENCE_HALF_LENGTH } : { x: FENCE_HALF_LENGTH, y: 0 };
}

function buildingDisc({ kind, point: { x, y } }) {
  return { worldX: x, worldY: y, radius: FOREST_BUILDING_PIECES[kind].radius };
}

export function forestBuildingFootprint(piece) {
  const { x, y } = piece.point;
  if (piece.kind === 'bench') return [buildingDisc(piece)];
  if (piece.kind === 'counter') {
    // Cover the tabletop's corners without exceeding the terrain sampler's 24-unit radius limit.
    return [-4, 4].map(offset => ({ worldX: x + (piece.rotation % 2 ? 0 : offset),
      worldY: y + (piece.rotation % 2 ? offset : 0), radius: 22 }));
  }
  const axis = fenceOffsets(piece.rotation);
  // Overlapping discs cover the panel from post to post, including its corners.
  return Array.from({ length: 11 }, (_, i) => ({
    worldX: x + axis.x * (i - 5) / 5, worldY: y + axis.y * (i - 5) / 5, radius: 6
  }));
}

function ends({ point, rotation }) {
  const { x, y } = fenceOffsets(rotation);
  return [{ x: point.x - x, y: point.y - y }, { x: point.x + x, y: point.y + y }];
}

export function snapForestFence(pieces, piece) {
  let best = { point: piece.point, distance: 14 };
  for (const neighbor of pieces || []) {
    if (neighbor.kind !== 'fence' || neighbor.id === piece.id) continue;
    for (const target of ends(neighbor)) for (const tip of ends(piece)) {
      const dx = target.x - tip.x, dy = target.y - tip.y;
      const distance = Math.hypot(dx, dy);
      if (distance < best.distance) best = { point: { x: piece.point.x + dx, y: piece.point.y + dy }, distance };
    }
  }
  return best.point;
}

function fenceOverlap(a, b) {
  const left = forestFenceRectangle(a), right = forestFenceRectangle(b);
  if (left.maxX <= right.minX || right.maxX <= left.minX || left.maxY <= right.minY || right.maxY <= left.minY) return false;
  // Both straight runs and corners may share exactly one end post.
  return ends(a).filter(p => ends(b).some(q => samePoint(p, q))).length !== 1;
}

export function forestBuildingFits(pieces, candidate) {
  if (candidate.kind !== 'fence') return forestBuildingClear(pieces, buildingDisc(candidate), candidate.id);
  const rect = forestFenceRectangle(candidate);
  return !pieces?.some(piece => piece.id !== candidate.id && (piece.kind === 'fence'
    ? fenceOverlap(piece, candidate) : discIntersectsRectangle(buildingDisc(piece), rect)));
}

export function forestBuildingClear(pieces, disc, ignoreId) {
  return !pieces?.some(piece => piece.id !== ignoreId && (piece.kind === 'fence'
    ? discIntersectsRectangle(disc, forestFenceRectangle(piece))
    : Math.hypot(piece.point.x - disc.worldX, piece.point.y - disc.worldY) <= FOREST_BUILDING_PIECES[piece.kind].radius + disc.radius));
}

function fenceDistance({ worldX, worldY }, rect) {
  const x = Math.max(rect.minX - worldX, worldX - rect.maxX);
  const y = Math.max(rect.minY - worldY, worldY - rect.maxY);
  return x <= 0 && y <= 0 ? Math.max(x, y) : Math.hypot(Math.max(0, x), Math.max(0, y));
}

export function forestFencesClear(pieces, disc, from) {
  return !pieces?.some(piece => {
    if (piece.kind !== 'fence') return false;
    const rect = forestFenceRectangle(piece);
    if (!discIntersectsRectangle(disc, rect)) return false;
    // With another tab's edit underfoot, the avatar can step out of the panel.
    return !from || !discIntersectsRectangle(from, rect) || fenceDistance(disc, rect) <= fenceDistance(from, rect);
  });
}

export const forestBuildingTimber = pieces => pieces?.reduce((total, piece) => total + piece.timber, 0) ?? 0;

export const forestBuildingFacing = rotation => rotation * Math.PI / 2;

export function forestBuildingEntranceClear({ worldX, worldY, radius }) {
  return Math.hypot(worldX, worldY) > 30 + radius
    && Math.hypot(worldX - WILD_LANTERNBELL.worldX, worldY - WILD_LANTERNBELL.worldY) > 20 + radius;
}

export function forestBenchParts(rotation) {
  // Local axes are sideways across the seat and forward toward the view.
  const parts = [
    { side: -14, forward: 0, bottom: 0, width: 5, depth: 12, height: 9, color: '#6e4d34' },
    { side: 14, forward: 0, bottom: 0, width: 5, depth: 12, height: 9, color: '#6e4d34' },
    { side: 0, width: 37, color: '#b7834e', ...FOREST_BENCH_SEAT },
    { side: -14, forward: -6, bottom: 10, width: 4, depth: 3, height: 12, color: '#6e4d34' },
    { side: 14, forward: -6, bottom: 10, width: 4, depth: 3, height: 12, color: '#6e4d34' },
    { side: 0, forward: -6, bottom: 18, width: 37, depth: 4, height: 6, color: '#a87448' }
  ];
  const dx = [1, 0, -1, 0][rotation], dy = [0, 1, 0, -1][rotation];
  return parts.map(({ side, forward, width, depth, ...part }) => ({
    ...part, x: forward * dx - side * dy, y: forward * dy + side * dx,
    width: dx ? depth : width, depth: dx ? width : depth
  }));
}

export function forestBuildingParts(piece, siblings = []) {
  if (piece.kind === 'bench') return forestBenchParts(piece.rotation);
  if (piece.kind === 'counter') {
    const top = FOREST_COUNTER_SURFACE_HEIGHT;
    const parts = [-16, 16].flatMap(x => [-7, 7].map(y =>
      ({ x, y, bottom: 0, width: 5, depth: 5, height: top - 4, color: '#6e4d34' })));
    parts.push({ x: 0, y: 0, bottom: top - 5, width: 44, depth: 24, height: 5, color: '#c5915b' });
    if (piece.item === QUINCE_JAM) {
      parts.push(
        { x: 0, y: 0, bottom: top, width: 7, depth: 7, height: 8, color: '#e8a83d', front: '#bd7628' },
        { x: 0, y: 0, bottom: top + 8, width: 8, depth: 8, height: 2, color: '#faf0c9', front: '#bc9a62' });
    }
    return piece.rotation % 2 ? parts.map(({ x, y, width, depth, ...part }) =>
      ({ ...part, x: -y, y: x, width: depth, depth: width })) : parts;
  }
  const vertical = piece.rotation % 2;
  const beam = (along, bottom, length, depth, height, color) => ({
    x: vertical ? 0 : along, y: vertical ? along : 0, bottom, height, color,
    width: vertical ? depth : length, depth: vertical ? length : depth
  });
  const posts = ends(piece).flatMap((point, i) => {
    if (piece.id && siblings.some(other => other.kind === 'fence' && other.id < piece.id
      && ends(other).some(end => samePoint(end, point)))) return [];
    return [beam(i === 0 ? -FENCE_HALF_LENGTH : FENCE_HALF_LENGTH, 0, 8, 8, FOREST_FENCE_POST_HEIGHT, '#735136')];
  });
  return [beam(0, 7, 52, 4, 4, '#a57547'), beam(0, 17, 52, 4, 4, '#be8d58'), ...posts];
}
