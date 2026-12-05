// Local relief in forest coordinates. The renderer and both clearance checks
// sample the same triangles, including their steep faces.
const STEP = 8;
const MOUND_LIMITS = Object.freeze({ left: 8, right: 296, low: -120, high: 120 });
const BASIN_LIMITS = Object.freeze({ left: 8, right: 600, low: -224, high: 224 });
const ESCARPMENT_LIMITS = Object.freeze({ left: 0, right: 2304, low: -1280, high: 1280 });
export const RELIEF_RIM_ELEVATION = -2;
const TURN_ANGLES = [0, -22, 22, -43, 43, -65, 65, -84, 84];
export const ROCKY_CLIFF_LAYOUTS = TURN_ANGLES.length;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

export function createRockyCliff(origin, approachAngle, variant, seed, profile) {
  const long = profile === 'escarpment', hasLowland = profile === 'basin' || long;
  const step = long ? 16 : STEP;
  const angle = approachAngle + TURN_ANGLES[variant] * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const height = 112 + (seed >>> 9) % 42;
  const bend = (seed >>> 15) % 39 - 19;
  const phase = (seed % 180) * Math.PI / 90;
  const limits = long ? ESCARPMENT_LIMITS : hasLowland ? BASIN_LIMITS : MOUND_LIMITS;
  const { left, right, low, high } = limits;
  const columns = 1 + (right - left) / step, rows = 1 + (high - low) / step;
  const samples = new Float32Array(rows * columns);
  const center = u => bend * Math.sin(Math.PI * clamp((u - 20) / 190, 0, 1));
  const world = (u, v) => ({ x: origin.x + c * u - s * v, y: origin.y + s * u + c * v });
  const local = ({ x, y }) => ({ u: c * (x - origin.x) + s * (y - origin.y),
    v: -s * (x - origin.x) + c * (y - origin.y) });
  const rimAt = v => 155 + (long ? 65 * Math.sin(v / 370 + phase) : 0)
    + 12 * Math.sin(v / 41 + phase) + 7 * Math.sin(v / 17)
    + 32 * (v / high) ** 2;
  const creekAt = v => 365 + 43 * Math.sin(v / 125 + phase) + 18 * Math.sin(v / 51);
  const depth = 195 + (seed >>> 9) % 49;
  const basinHeight = (u, v) => {
    const lip = rimAt(v);
    const drop = smooth((u - lip) / 24);
    const sides = smooth((high - Math.abs(v)) / (long ? 435 + 50 * Math.sin(u / 260 + phase)
      : 90 + 24 * Math.sin(u / 109 + phase) + v / 12));
    const farSlope = smooth((right - u) / (long ? 520 : 196 + 30 * Math.sin(v / 57 + phase)));
    const relief = 12 * Math.sin(u / 51 + v / 75) + 8 * Math.sin(v / 31 + phase);
    const channel = 5 * smooth(1 - Math.abs(u - creekAt(v)) / 23);
    return -(depth + relief + channel) * drop * sides * farSlope;
  };
  for (let j = 0; j < rows; j++) {
    const v = low + j * step;
    for (let i = 0; i < columns; i++) {
      const u = left + i * step;
      if (hasLowland) {
        samples[j * columns + i] = basinHeight(u, v);
        continue;
      }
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
    const x = (u - left) / step, y = (v - low) / step;
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    const index = j * columns + i;
    const h0 = samples[index], h1 = samples[index + 1];
    const h2 = samples[index + columns], h3 = samples[index + columns + 1];
    return a + b <= 1 ? h0 + a * (h1 - h0) + b * (h2 - h0)
      : h3 + (1 - a) * (h2 - h3) + (1 - b) * (h1 - h3);
  }
  const lookoutSide = bend * 2;
  const creekHalfLength = long ? 1088 : 168;
  const floorTrees = [];
  if (hasLowland) {
    let randomState = seed;
    const random = () => (randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0) / 0x100000000;
    for (let v = low + 30; v < high - 30; v += 59) {
      for (let u = 235; u < right - 88; u += 72) {
        const x = u + 54 * random(), y = v + 45 * random(), height = 42 + 48 * random();
        const floor = sample(x, y);
        const slope = Math.hypot(sample(x + 8, y) - floor, sample(x, y + 8) - floor);
        if (random() < .26 || floor > -58 || slope > 8 || Math.abs(x - creekAt(y)) < 30) continue;
        floorTrees.push({ ...world(x, y), elevation: floor, height });
      }
    }
  }
  const lowland = hasLowland ? { rimAt, creekAt, creekHalfLength, floorTrees,
    view: { ...world(creekAt(lookoutSide), lookoutSide), elevation: sample(creekAt(lookoutSide), lookoutSide) } } : null;
  const path = hasLowland ? [
    { ...world(8, 0), label: 'Cliff trail' },
    { ...world(51, -lookoutSide * .7), label: 'Cliff trail' },
    { ...world(86, lookoutSide - 20), label: 'Rim trail' },
    { ...world(rimAt(lookoutSide) - (long ? 30 : 21), lookoutSide), label: 'Overlook' }
  ] : [8, 40, 72, 104, 136, 168, 198, 226].map(u => ({ ...world(u, center(u)), label: 'Cliff trail' }));
  return { origin, angle, profile, limits, world, local, sample, step, path, lowland, lookout: path.at(-1) };
}

export function rockyCliffHeight(cliff, point) {
  if (!cliff) return 0;
  const { u, v } = cliff.local({ x: point.worldX, y: point.worldY });
  return cliff.sample(u, v);
}

export function rockyCliffWalkAllowed(cliff, from, to) {
  if (!cliff) return true;
  if (cliff.lowland) {
    // The basin is visible from the rim. Keep a traveler's full footprint on upper ground.
    const { u, v } = cliff.local({ x: to.worldX, y: to.worldY });
    const radius = to.radius ?? 0;
    if ([[u, v], [u + radius, v], [u - radius, v], [u, v + radius], [u, v - radius]]
      .some(([x, y]) => cliff.sample(x, y) < RELIEF_RIM_ELEVATION)) return false;
  }
  const distance = Math.hypot(to.worldX - from.worldX, to.worldY - from.worldY);
  const start = rockyCliffHeight(cliff, from), end = rockyCliffHeight(cliff, to);
  return Math.abs(end - start) <= distance * 1.32 + 0.01;
}

export function rockyCliffOverlaps(cliff, { worldX, worldY, radius = 0 }) {
  if (!cliff) return false;
  const { u, v } = cliff.local({ x: worldX, y: worldY });
  const { left, right, low, high } = cliff.limits;
  return Math.hypot(u - clamp(u, left, right), v - clamp(v, low, high)) <= radius;
}
