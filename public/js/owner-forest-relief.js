import { riverLakeHash } from './forest-river-lake.js';
import { createRockyCliff, rockyCliffOverlaps, rockyCliffWalkAllowed } from './forest-rocky-cliff.js';

export const RELIEF_GENERATION = 5;
export const ESCARPMENT_GENERATION = 6;
export const hasRegionalRelief = version => version === RELIEF_GENERATION || version === ESCARPMENT_GENERATION;
const SPACING = 7680;

// Address formations in world coordinates. Loading districts and habitat boundaries
// do not clip a formation or change its seed.
export function createOwnerForestRelief(seed, generation = RELIEF_GENERATION) {
  const formations = new Map();
  const profileAt = (column, row) => generation === ESCARPMENT_GENERATION && (column + row) % 2 === 0
    ? 'escarpment' : 'basin';
  function formation(column, row) {
    const id = `escarpment:${column}:${row}`;
    if (!formations.has(id)) {
      const random = key => riverLakeHash(`${seed}:${id}:${key}`);
      const origin = { x: column * SPACING + 1550 + Math.round(random('x') * 400),
        y: row * SPACING + Math.round((random('y') - .5) * 100) };
      const profile = profileAt(column, row);
      const flip = profile === 'basin' && random('direction') < .5;
      const angle = (flip ? Math.PI : 0) + (random('angle') - .5) * .5;
      const shapeSeed = Math.floor(random('shape') * 0x100000000);
      const cliff = createRockyCliff(origin, angle, 0, shapeSeed, profile);
      formations.set(id, { id, seed: shapeSeed, cliff, natural: true });
      if (formations.size > 12) formations.delete(formations.keys().next().value);
    }
    return formations.get(id);
  }
  function near({ x, y }, radius = 0) {
    const column = Math.round((x - 1750) / SPACING), row = Math.round(y / SPACING);
    const long = profileAt(column, row) === 'escarpment';
    if (Math.abs(x - (column * SPACING + 1750)) > (long ? 2820 : 850) + radius
      || Math.abs(y - row * SPACING) > (long ? 1880 : 480) + radius) return null;
    const edge = formation(column, row);
    return rockyCliffOverlaps(edge.cliff, { worldX: x, worldY: y, radius }) ? edge : null;
  }
  function clear(p, radius) {
    const edge = near(p, radius);
    const pose = { worldX: p.x, worldY: p.y, radius };
    return !edge || rockyCliffWalkAllowed(edge.cliff, pose, pose);
  }
  return { near, clear };
}
