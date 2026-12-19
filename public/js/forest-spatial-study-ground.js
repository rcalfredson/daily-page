import { sampleOwnerForestEnvironment } from './owner-forest-environment.js';
import { rockyEdgeSeed } from './forest-rocky-edge.js';

export const SPATIAL_LANDSCAPE_VERSION = 1;
export const SPATIAL_TERRAIN_STEP = 24;
const WORLD_EDGE = 1800;
const smooth = value => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const clearingGrade = x => Math.max(0, Math.min(24, (x + 120) / 5));

// Keep the grade beneath the original building and ramp studies.
export function spatialStudyGround(x, y) {
  if (Math.abs(x) > WORLD_EDGE || Math.abs(y) > WORLD_EDGE) return null;
  return { z: clearingGrade(x), placeable: true };
}

export function createSpatialStudyLandscape(seed, { legacyGrade = false, writingTrees = [] } = {}) {
  const random = (channel, x, y) => rockyEdgeSeed(`spatial-landscape-v1:${seed}:${channel}:${x}:${y}`) / 0x100000000;
  const environment = (x, y) => sampleOwnerForestEnvironment({ worldSeed: seed, worldX: Math.round(x), worldY: Math.round(y) });
  const vertices = new Map(), cells = new Map(), pigments = new Map();
  const relief = (x, y, size, channel) => {
    const column = Math.floor(x / size), row = Math.floor(y / size);
    const fx = smooth(x / size - column), fy = smooth(y / size - row);
    return mix(mix(random(channel, column, row), random(channel, column + 1, row), fx),
      mix(random(channel, column, row + 1), random(channel, column + 1, row + 1), fx), fy);
  };
  function vertex(x, y) {
    const key = `${x}:${y}`;
    if (!vertices.has(key)) {
      const blend = smooth((Math.hypot(x, y) - 520) / 280);
      const rock = blend && environment(x, y).rockinessPermille / 1000;
      const rise = (relief(x, y, 440, 'hills') - 0.45) * (55 + 82 * rock)
        + (relief(x, y, 156, 'ridges') - 0.5) * (10 + 25 * rock);
      vertices.set(key, clearingGrade(x) + blend * rise);
    }
    return vertices.get(key);
  }
  function elevation(x, y) {
    if (legacyGrade || Math.hypot(x, y) <= 480) return clearingGrade(x);
    const step = SPATIAL_TERRAIN_STEP;
    const left = Math.floor(x / step) * step, top = Math.floor(y / step) * step;
    const u = (x - left) / step, v = (y - top) / step;
    // Match the diagonal used by the terrain mesh.
    const a = vertex(left, top), b = vertex(left, top + step), c = vertex(left + step, top);
    const d = vertex(left + step, top + step);
    return u + v <= 1 ? a + (c - a) * u + (b - a) * v : d + (b - d) * (1 - u) + (c - d) * (1 - v);
  }
  function ground(x, y) {
    return Math.abs(x) <= WORLD_EDGE && Math.abs(y) <= WORLD_EDGE ? { z: elevation(x, y), placeable: true } : null;
  }
  function pigment(x, y) {
    const key = `${x}:${y}`;
    if (!pigments.has(key)) {
      const rock = environment(x, y).rockinessPermille / 1000;
      const value = 0.94 + 0.12 * relief(x, y, 150, 'ground color');
      pigments.set(key, [mix(.32, .56, rock), .51 - .04 * rock, mix(.30, .37, rock)].map(channel => channel * value));
    }
    return pigments.get(key);
  }
  const featureCell = 72;
  const fixedTrees = writingTrees.map(tree => ({ x: tree.worldX, y: tree.worldY }));
  function featuresInCell(column, row) {
    const key = `${column}:${row}`;
    if (cells.has(key)) return cells.get(key);
    const features = [];
    for (const [index, kind] of ['tree', 'stone', 'grass', 'grass', 'grass'].entries()) {
      const id = `${kind}:${column}:${row}:${index}`;
      const x = (column + 0.08 + 0.84 * random(id + ':x', column, row)) * featureCell;
      const y = (row + 0.08 + 0.84 * random(id + ':y', column, row)) * featureCell;
      const biome = environment(x, y);
      const rocky = biome.rockinessPermille / 1000;
      const edge = smooth((Math.hypot(x, y) - 520) / 215);
      const chance = kind === 'grass' ? 0.22 + 0.4 * edge
        : edge * (kind === 'tree' ? biome.treeDensityPermille / 1000 * 0.67 : rocky * 0.32);
      if (random(id + ':presence', column, row) >= chance) continue;
      if (kind === 'tree' && fixedTrees.some(tree => Math.hypot(tree.x - x, tree.y - y) < 39)) continue;
      const size = random(id + ':size', column, row);
      const height = kind === 'tree' ? 45 + 42 * size : kind === 'stone' ? 8 + 11 * size : 3 + 4 * size;
      const radius = kind === 'tree' ? height * 0.065 : kind === 'stone' ? 7 + 9 * size : 0;
      const color = kind === 'tree' ? [mix(.22, .32, rocky), .43 - rocky * .065, .27 + rocky * .07]
        : kind === 'stone' ? [.52, .51, .45] : [.47, .55, .31];
      features.push({ id, kind, x, y, z: elevation(x, y), height, radius, color });
    }
    cells.set(key, features);
    return features;
  }
  function features({ minX, minY, maxX, maxY }) {
    const result = [];
    for (let x = Math.floor(minX / featureCell); x <= Math.floor(maxX / featureCell); x++) {
      for (let y = Math.floor(minY / featureCell); y <= Math.floor(maxY / featureCell); y++) {
        result.push(...featuresInCell(x, y).filter(p => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY));
      }
    }
    return result;
  }
  const obstacles = () => [
    ...features({ minX: -WORLD_EDGE, minY: -WORLD_EDGE, maxX: WORLD_EDGE, maxY: WORLD_EDGE }).filter(feature => feature.radius),
    ...writingTrees.map(({ id, worldX: x, worldY: y, collisionRadius: radius }) => ({ id, x, y, z: elevation(x, y), radius, height: 70 }))
  ];
  return { ground, elevation, pigment, features, obstacles, writingTrees };
}
