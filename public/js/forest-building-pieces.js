import { OWNER_FOREST_COORDINATE_LIMIT } from './owner-forest-scene.js';
import { WILD_LANTERNBELL } from './forest-garden-rules.js';

export const FOREST_BUILDING_PIECES = Object.freeze({
  bench: Object.freeze({ label: 'Timber bench', timber: 6, radius: 24 })
});

export const FOREST_BUILDING_LIMIT = 16;
export const FOREST_BENCH_SEAT = Object.freeze({ forward: 1, bottom: 8, depth: 15, height: 4 });

export function forestBuildingPositionValid(point, rotation) {
  return point && Object.keys(point).length === 2
    && [point.x, point.y].every(value => Number.isSafeInteger(value) && Math.abs(value) <= OWNER_FOREST_COORDINATE_LIMIT - 64)
    && Number.isInteger(rotation) && rotation >= 0 && rotation < 4;
}

export function forestBuildingClear(pieces, { worldX, worldY, radius }, ignoreId) {
  return !pieces?.some(piece => piece.id !== ignoreId
    && Math.hypot(piece.point.x - worldX, piece.point.y - worldY) <= FOREST_BUILDING_PIECES[piece.kind].radius + radius);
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
