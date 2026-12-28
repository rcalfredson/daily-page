import { meadowWater, meadowSample, meadowPlants } from './owner-forest-meadow.js';
import { sampleOwnerForestEnvironment } from './owner-forest-environment.js';
import { riverLakeHash } from './forest-river-lake.js';

const TILE_SIZE = 480;
export { TILE_SIZE as OWNER_GROUND_TILE_SIZE };
const TILE_RADIUS = 2;
const STEP = 24;

export function ownerOrbitGroundWindow({ worldX, worldY }) {
  const origin = { x: Math.floor(worldX / TILE_SIZE) * TILE_SIZE, y: Math.floor(worldY / TILE_SIZE) * TILE_SIZE };
  const x = origin.x - TILE_RADIUS * TILE_SIZE, y = origin.y - TILE_RADIUS * TILE_SIZE;
  const side = 2 * TILE_RADIUS + 1;
  const size = side * TILE_SIZE;
  const tiles = Array.from({ length: side ** 2 }, (_, index) => ({
    x: x + (index % side) * TILE_SIZE,
    y: y + Math.floor(index / side) * TILE_SIZE
  }));
  return { origin, bounds: { x, y, width: size, height: size }, tiles };
}

export function ownerGroundContext(tile, { terrain, home }, panels = []) {
  const water = meadowWater(tile, TILE_SIZE, terrain.streams);
  const areas = home ? [home] : [];
  for (const bridge of terrain.bridges) {
    const shadow = bridge.surfaces.find(surface => surface.role === 'shadow');
    if (!shadow) continue;
    const x = shadow.points.map(p => p.x), y = shadow.points.map(p => p.y);
    areas.push({ minX: Math.min(...x), maxX: Math.max(...x), minY: Math.min(...y), maxY: Math.max(...y) });
  }
  // Include blade lean and wind at the edge. Only nearby tiles need a new
  // buffer when a deck changes, including changes to its elevation.
  for (const panel of panels) {
    if (!panel.plane || !panel.id.startsWith('play/')) continue;
    const xs = panel.corners.map(p => p.x), ys = panel.corners.map(p => p.y);
    areas.push({ minX: Math.min(...xs) - 7, maxX: Math.max(...xs) + 7,
      minY: Math.min(...ys) - 7, maxY: Math.max(...ys) + 7, panel });
  }
  const clearings = areas.filter(a => a.maxX >= tile.x && a.minX <= tile.x + TILE_SIZE
    && a.maxY >= tile.y && a.minY <= tile.y + TILE_SIZE);
  const bounds = clearings.map(a => [a.minX, a.minY, a.maxX, a.maxY, ...(a.panel?.corners.map(p => p.z) ?? [])].join(','));
  return { water, clearings, key: [water.key, ...bounds].join('|') };
}

export function buildOwnerOrbitGroundTile(tile, worldSeed, heightAt, { water, clearings }) {
  const seed = Math.floor(riverLakeHash(worldSeed + ':meadow') * 4294967296);
  const steps = TILE_SIZE / STEP;
  const side = steps + 1;
  // The smallest habitat field spans 640 units. Interpolate it from 96-unit
  // samples so we only need 36 environment queries per tile instead of 441.
  const stride = 4, width = steps / stride + 1;
  const habitat = Array.from({ length: width ** 2 }, (_, i) => sampleOwnerForestEnvironment({
    worldSeed, worldX: tile.x + (i % width) * stride * STEP,
    worldY: tile.y + Math.floor(i / width) * stride * STEP
  }).rockinessPermille);
  function rockinessAt(column, row) {
    const left = Math.min(width - 2, Math.floor(column / stride));
    const top = Math.min(width - 2, Math.floor(row / stride));
    const i = top * width + left, u = column / stride - left, v = row / stride - top;
    const north = habitat[i] * (1 - u) + habitat[i + 1] * u;
    const south = habitat[i + width] * (1 - u) + habitat[i + width + 1] * u;
    return Math.max(0, Math.min(1, (north * (1 - v) + south * v - 350) / 370));
  }
  const samples = Array.from({ length: side ** 2 }, (_, index) => {
    const u = (index % side) * STEP, v = Math.floor(index / side) * STEP;
    const x = tile.x + u, y = tile.y + v;
    const rockiness = rockinessAt(index % side, Math.floor(index / side));
    return { point: [u, heightAt({ worldX: x, worldY: y }), v],
      ...meadowSample(seed, x, y, rockiness, water.distance(x, y)) };
  });
  const plants = meadowPlants(tile, seed, samples, side, STEP, water, clearings);
  const count = steps ** 2 * 6;
  const vertices = new Float32Array(count * 6 + plants.length);
  vertices.set(plants, count * 6);
  let offset = 0;
  function triangle(a, b, c) {
    const ab = b.point.map((value, axis) => value - a.point[axis]);
    const ac = c.point.map((value, axis) => value - a.point[axis]);
    const normal = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const light = 0.66 + 0.38 * Math.max(0, (-0.55 * normal[0] + 0.82 * normal[1] - 0.46 * normal[2])
      / (Math.hypot(...normal) * Math.hypot(0.55, 0.82, 0.46)));
    for (const { point, color } of [a, b, c]) {
      vertices.set(point, offset);
      vertices.set(color.map(channel => channel * light), offset + 3);
      offset += 6;
    }
  }
  for (let row = 0; row < steps; row++) {
    for (let column = 0; column < steps; column++) {
      const i = row * side + column;
      const a = samples[i], b = samples[i + side], c = samples[i + 1], d = samples[i + side + 1];
      triangle(a, b, c);
      triangle(c, b, d);
    }
  }
  return { vertices, count, plantCount: plants.length / 7 };
}
