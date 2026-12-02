// Local relief in forest coordinates. The renderer and both clearance checks
// sample the same triangles, including their steep faces.
const STEP = 8;
export const CLIFF_LIMITS = Object.freeze({ left: 8, right: 296, low: -120, high: 120 });
const TURN_ANGLES = [0, -22, 22, -43, 43, -65, 65, -84, 84];
export const ROCKY_CLIFF_LAYOUTS = TURN_ANGLES.length;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

export function createRockyCliff(origin, approachAngle, variant, seed) {
  const angle = approachAngle + TURN_ANGLES[variant] * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const height = 112 + (seed >>> 9) % 42;
  const bend = (seed >>> 15) % 39 - 19;
  const phase = (seed % 180) * Math.PI / 90;
  const { left, right, low, high } = CLIFF_LIMITS;
  const columns = 1 + (right - left) / STEP, rows = 1 + (high - low) / STEP;
  const samples = new Float32Array(rows * columns);
  const center = u => bend * Math.sin(Math.PI * clamp((u - 20) / 190, 0, 1));
  const world = (u, v) => ({ x: origin.x + c * u - s * v, y: origin.y + s * u + c * v });
  const local = ({ x, y }) => ({ u: c * (x - origin.x) + s * (y - origin.y),
    v: -s * (x - origin.x) + c * (y - origin.y) });
  for (let j = 0; j < rows; j++) {
    const v = low + j * STEP;
    for (let i = 0; i < columns; i++) {
      const u = left + i * STEP;
      const lateral = Math.abs(v - center(u));
      const face = 48 + 11 * Math.sin(v / 19 + phase) + 8 * Math.sin(v / 8);
      const outline = smooth((u - face) / 18) * smooth((right - u) / 28)
        * smooth((high - Math.abs(v)) / 24);
      const peak = height + 16 * Math.sin(v / 23 + phase) + 9 * Math.cos(u / 17 + phase);
      const ramp = height * smooth((u - 16) / 184);
      const inner = mix(ramp, peak, smooth((lateral - 25) / 33));
      samples[j * columns + i] = outline * inner;
      if (lateral <= 25 && u < 200) {
        samples[j * columns + i] = ramp;
      } else if (u < 200) {
        // The climbing strip rises continuously from the surrounding forest floor.
        samples[j * columns + i] = mix(ramp, samples[j * columns + i], smooth((lateral - 25) / 20));
        samples[j * columns + i] *= smooth((high - Math.abs(v)) / 12);
      }
    }
  }
  function sample(u, v) {
    if (u < left || u >= right || v < low || v >= high) return 0;
    const x = (u - left) / STEP, y = (v - low) / STEP;
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    const index = j * columns + i;
    const h0 = samples[index], h1 = samples[index + 1];
    const h2 = samples[index + columns], h3 = samples[index + columns + 1];
    return a + b <= 1 ? h0 + a * (h1 - h0) + b * (h2 - h0)
      : h3 + (1 - a) * (h2 - h3) + (1 - b) * (h1 - h3);
  }
  const path = [8, 40, 72, 104, 136, 168, 198, 226].map(u => ({ ...world(u, center(u)), label: 'Cliff trail' }));
  return { origin, angle, world, local, sample, step: STEP, path, lookout: path.at(-1) };
}

export function rockyCliffHeight(cliff, point) {
  if (!cliff) return 0;
  const { u, v } = cliff.local({ x: point.worldX, y: point.worldY });
  return cliff.sample(u, v);
}

export function rockyCliffWalkAllowed(cliff, from, to) {
  if (!cliff) return true;
  const distance = Math.hypot(to.worldX - from.worldX, to.worldY - from.worldY);
  const start = rockyCliffHeight(cliff, from), end = rockyCliffHeight(cliff, to);
  return Math.abs(end - start) <= distance * 1.32 + 0.01;
}

export function rockyCliffOverlaps(cliff, { worldX, worldY, radius = 0 }) {
  if (!cliff) return false;
  const { u, v } = cliff.local({ x: worldX, y: worldY });
  const { left, right, low, high } = CLIFF_LIMITS;
  return Math.hypot(u - clamp(u, left, right), v - clamp(v, low, high)) <= radius;
}
