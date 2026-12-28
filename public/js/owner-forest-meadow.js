import { terrainPointSegmentDistance } from './owner-forest-terrain.js';

// Tile-local sampling keeps the arithmetic small even at the edge of the world.
// Hash the signed lattice coordinates independently so neighboring seeds and
// adjacent rows don't produce the same runs of grass.
function random(seed, x, y) {
  let h = seed ^ Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const mix = (a, b, t) => a + (b - a) * t;
const clamp = value => Math.min(1, Math.max(0, value));
const smooth = t => t * t * (3 - 2 * t);
function patch(seed, x, y, span) {
  const i = Math.floor(x / span), j = Math.floor(y / span);
  const u = smooth(x / span - i), v = smooth(y / span - j);
  return mix(mix(random(seed, i, j), random(seed, i + 1, j), u),
    mix(random(seed, i, j + 1), random(seed, i + 1, j + 1), u), v);
}

// Keep crossings to the east for the inside test, but only measure distances
// to edges within a bank's width of this tile.
export function meadowWater(tile, size, streams) {
  const polygons = [];
  const ids = [];
  for (const stream of streams) {
    if (!stream) continue;
    for (const [index, polygon] of stream.waterPolygons.entries()) {
      const edges = [];
      let west = Infinity, east = -Infinity;
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i], b = polygon[(i + 1) % polygon.length];
        if (Math.max(a.y, b.y) < tile.y - 48 || Math.min(a.y, b.y) > tile.y + size + 48) continue;
        west = Math.min(west, a.x, b.x);
        east = Math.max(east, a.x, b.x);
        if (Math.max(a.x, b.x) >= tile.x - 48) edges.push({ a, b, near: Math.min(a.x, b.x) <= tile.x + size + 48 });
      }
      if (west > tile.x + size + 48 || east < tile.x - 48) continue;
      polygons.push(edges);
      ids.push(stream.id + ':' + index);
    }
  }
  return {
    key: ids.sort().join(','),
    distance(x, y) {
      let distance = 48;
      for (const edges of polygons) {
        let inside = false;
        for (const { a, b, near } of edges) {
          if ((a.y > y) !== (b.y > y) && x < a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y)) inside = !inside;
          if (near) distance = Math.min(distance, terrainPointSegmentDistance({ x, y }, a, b));
        }
        if (inside) return 0;
      }
      return distance;
    }
  };
}

const moss = [.235, .435, .295], meadow = [.49, .65, .305], straw = [.72, .64, .355];
const stone = [.52, .51, .395], sand = [.76, .67, .43];
export function meadowSample(seed, x, y, rockiness, water) {
  const damp = patch(seed, x, y, 540) * .68 + patch(seed + 1, x, y, 168) * .32;
  const cover = patch(seed + 2, x, y, 88) * .65 + patch(seed + 3, x, y, 42) * .35;
  const wet = clamp(damp * .8 + cover * .48 - rockiness * .19 + (1 - water / 48) * .46);
  const shade = smooth(clamp((wet - .52) * 2.5));
  const dry = smooth(clamp((.42 - wet) * 2.8));
  const gravel = rockiness * .76 * smooth(clamp((.57 - cover) * 2.4));
  const bank = 1 - smooth(clamp(water / 25));
  const light = .87 + .19 * patch(seed + 4, x, y, 60) + .1 * cover;
  const color = meadow.map((green, i) => {
    const grass = mix(mix(green, moss[i], shade), straw[i], dry);
    return mix(mix(grass, stone[i], gravel), sand[i], bank) * light;
  });
  return { color, cover, wet, gravel };
}

const flowers = [[1, .78, .17], [.99, .94, .73], [.97, .47, .38], [.69, .57, .95]];
// Append blade triangles in tile coordinates. The seventh float weights the
// wind at each tip, leaving roots fixed to the rendered terrain triangle.
export function meadowPlants(tile, seed, samples, side, step, water, clearings) {
  const vertices = [];
  for (let row = 0; row < side - 1; row++) for (let column = 0; column < side - 1; column++) {
    const index = row * side + column;
    const { cover, wet, gravel, color, point } = samples[index];
    const x = tile.x + point[0], y = tile.y + point[2];
    const roll = n => random(seed + n * 101, x, y);
    if (roll(0) > (.18 + .79 * cover) * (1 - gravel)) continue;
    const east = samples[index + 1].point[1], south = samples[index + side].point[1];
    const opposite = samples[index + side + 1].point[1];
    if (Math.max(east, south, opposite, point[1]) - Math.min(east, south, opposite, point[1]) > 10) continue;
    const bloom = patch(seed + 5, x, y, 114);
    const flower = flowers[Math.floor(patch(seed + 6, x, y, 182) * flowers.length)];
    const count = 1 + Math.floor(roll(1) * cover * 5);
    for (let i = 0; i < count; i++) {
      const n = 10 * i;
      const u = .1 + .8 * roll(n + 2), v = .1 + .8 * roll(n + 3);
      const px = x + u * step, py = y + v * step;
      const bank = water.distance(px, py);
      if (bank < 5) continue;
      const floor = u + v <= 1 ? point[1] * (1 - u - v) + east * u + south * v
        : opposite * (u + v - 1) + east * (1 - v) + south * (1 - u);
      const height = (4 + 8 * roll(n + 4)) * (bank < 28 ? 1.55 : .65 + wet * .6);
      if (clearings.some(({ minX, maxX, minY, maxY, panel }) => {
        if (px < minX || px > maxX || py < minY || py > maxY) return false;
        if (!panel) return true;
        const gap = panel.plane(px, py) - floor;
        const margin = 3 + 7 * panel.slope;
        return gap >= -margin && gap <= height + margin;
      })) continue;
      const angle = roll(n + 5) * Math.PI * 2;
      const root = color.map(c => c * .45);
      const sun = [color[0] * .74 + .29, color[1] * .82 + .26, color[2] * .68 + .045];
      const at = (dx, h, dz, tint) => vertices.push(px - tile.x + dx, floor + h, py - tile.y + dz,
        tint[0], tint[1], tint[2], -Math.max(0, h * .14));
      const flowering = bloom > .59 && roll(n + 6) < .4;
      for (let k = 0; k < 3; k++) {
        const a = angle + k * 2.1, dx = Math.cos(a), dz = Math.sin(a);
        const length = k === 0 ? height : height * .72;
        at(dx - dz * 1.6, -.35, dz + dx * 1.6, root);
        at(dx + dz * 1.6, -.35, dz - dx * 1.6, root);
        const lean = flowering && k === 0 ? 0 : 4;
        at(dx * lean, length, dz * lean, sun);
      }
      if (flowering) {
        const h = height + .6;
        for (const sign of [-1, 1]) {
          at(0, h + 1.6, 0, flower);
          at(sign * 2.3, h, 0, flower);
          at(0, h - 1.6, 0, flower);
          at(0, h, sign * 2.3, flower);
          at(-2, h, 0, flower);
          at(2, h, 0, flower);
        }
      }
    }
  }
  return vertices;
}
