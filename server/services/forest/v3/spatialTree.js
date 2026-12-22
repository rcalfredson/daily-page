import { createRandom, hashSeed } from './random.js';
import { DECIDUOUS_PHENOTYPE_ID, HIGHLAND_CONIFER_PHENOTYPE_ID } from './phenotype.js';

function crownStyle(phenotype, seed) {
  const random = createRandom(hashSeed(`crown:${seed}`));
  const stature = 1.24 + random() * 0.82;
  const shape = random();
  let form = 'spreading';
  if (phenotype.id === HIGHLAND_CONIFER_PHENOTYPE_ID) form = 'conifer';
  if (phenotype.id === DECIDUOUS_PHENOTYPE_ID) {
    if (shape < 0.28) form = 'willow';
    if (shape > 0.74) form = 'poplar';
  }
  return { form, stature, spread: 0.8 + random() * 0.24, warmth: (random() - 0.5) * 0.34 };
}

// Use the raster camera's horizontal axes so its familiar front reads from the south.
export function buildSpatialTree({ phenotype, seed, nodes, wood, foliage }) {
  const { groundY, cameraYaw, crown, perspectiveStrength } = phenotype;
  const cosine = Math.cos(cameraYaw);
  const sine = Math.sin(cameraYaw);
  const round = value => Math.round(value * 100) / 100;
  const { highlight, light, mid, dark, deep } = foliage.palette;

  const branches = nodes.map(node => [
    node.parentId ?? -1,
    round(node.worldX * cosine + node.worldZ * sine),
    round(groundY - node.worldY),
    round(-node.worldX * sine + node.worldZ * cosine),
    round(node.radius)
  ]);
  const foliagePieces = foliage.leaves.map(leaf => {
    // Undo the raster projection at each leaf's native depth, preserving its branch attachment.
    const perspective = 1 + leaf.depth / crown.radiusZ * perspectiveStrength;
    const shade = leaf.massLight < 0.3 || leaf.depth < -8 || leaf.tone < 0.14 ? 4
      : leaf.massLight > 0.68 && leaf.tone > 0.62 ? 0
        : leaf.massLight > 0.52 && leaf.tone > 0.42 ? 1 : 2;
    return [
      round((leaf.x - crown.centerX) / perspective),
      round(groundY - crown.centerY - (leaf.y - crown.centerY) / perspective),
      round(leaf.depth),
      round(leaf.radiusX / perspective),
      round(leaf.radiusY / perspective),
      round(-leaf.angle),
      shade
    ];
  });
  return {
    version: 1,
    crown: crownStyle(phenotype, seed),
    bark: wood.palette.mid,
    palette: [highlight, light, mid, dark, deep],
    rootFlare: [phenotype.rootFlareHeight, phenotype.rootFlareStrength],
    branches,
    foliage: foliagePieces
  };
}
