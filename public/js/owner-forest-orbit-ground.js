import { sampleOwnerForestEnvironment } from './owner-forest-environment.js';
import { riverLakeHash } from './forest-river-lake.js';

const TILE_SIZE = 480;
const TILE_RADIUS = 2;
const STEP = 24;
const GRASS = [0.43, 0.52, 0.34];
const UPLAND = [0.49, 0.49, 0.38];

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

export function buildOwnerOrbitGroundTile(tile, worldSeed, heightAt) {
  const steps = TILE_SIZE / STEP;
  const side = steps + 1;
  const samples = Array.from({ length: side ** 2 }, (_, index) => {
    const u = (index % side) * STEP, v = Math.floor(index / side) * STEP;
    const x = tile.x + u, y = tile.y + v;
    const habitat = sampleOwnerForestEnvironment({ worldSeed, worldX: x, worldY: y });
    const rockiness = Math.max(0, Math.min(1, (habitat.rockinessPermille - 350) / 370));
    const broad = Math.sin(x / 105 + Math.cos(y / 74)) * Math.cos(y / 137 + x / 190);
    const mottling = Math.sin((x + y) / 38) * Math.cos(y / 31);
    const grain = riverLakeHash(`${worldSeed}:ground:${x}:${y}`);
    const light = 0.98 + broad * 0.11 + mottling * 0.036 + (grain - 0.5) * 0.023;
    const color = GRASS.map((green, channel) => (green + (UPLAND[channel] - green) * rockiness) * light);
    return { point: [u, heightAt({ worldX: x, worldY: y }), v], color };
  });
  const vertices = new Float32Array(steps ** 2 * 36);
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
  return vertices;
}
