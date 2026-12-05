import { RELIEF_RIM_ELEVATION } from './forest-rocky-cliff.js';

const shadingCache = new WeakMap();
const rimCache = new WeakMap();
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

const DAMP_BANK = [75, 91, 71];
const GRAVEL = [101, 107, 84];
const SHALLOW_WATER = [70, 116, 114];
const DEEP_WATER = [39, 96, 106];

function channelSection(cliff, v) {
  const { creekAt, creekHalfLength } = cliff.lowland;
  const endDistance = creekHalfLength - Math.abs(v);
  if (endDistance <= 0) return null;
  const center = creekAt(v), height = cliff.sample(center, v);
  const upstream = cliff.sample(creekAt(v - 12), v - 12);
  const downstream = cliff.sample(creekAt(v + 12), v + 12);
  const grade = Math.abs(downstream - upstream) / 24;
  const depth = smooth((-height - 42) / 75);
  const openWater = depth * (1 - .81 * smooth((grade - .25) / 1.35));
  const taper = smooth(endDistance / 53);
  const bends = 1.7 * Math.sin(v / 27) + 1.2 * Math.cos(v / 15);
  const width = (mix(3, 10, openWater) + bends * openWater) * taper;
  return { center, height, width, moisture: taper * smooth((-height - 24) / 68),
    water: openWater * taper };
}

function shadeCreek(pixels, i, section, distance, height, shade) {
  const { width, moisture, water } = section;
  const floorFit = 1 - smooth((height - section.height - 2) / 11);
  const damp = moisture * smooth(1 - (distance - width) / 10) * floorFit;
  const wet = water * smooth((width + 2 - distance) / 5) * floorFit;
  const gravel = water * smooth(1 - Math.abs(distance - width) / 6);
  const depth = water * smooth(1 - distance / Math.max(1, width));
  for (let channel = 0; channel < 3; channel++) {
    const bank = mix(DAMP_BANK[channel], GRAVEL[channel], gravel) + shade;
    const blue = mix(SHALLOW_WATER[channel], DEEP_WATER[channel], depth) + shade * .4;
    pixels[i + channel] = mix(mix(pixels[i + channel], bank, damp * .54), blue, wet * .91);
  }
}

function reliefShading(ctx, cliff) {
  if (shadingCache.has(cliff)) return shadingCache.get(cliff);
  const { left, right, low, high } = cliff.limits;
  const step = cliff.step / 2;
  const canvas = ctx.canvas.ownerDocument.createElement('canvas');
  canvas.width = Math.ceil((right - left) / step);
  canvas.height = Math.ceil((high - low) / step);
  const cache = canvas.getContext('2d');
  const pixels = cache.createImageData(canvas.width, canvas.height);
  const cos = Math.cos(cliff.angle), sin = Math.sin(cliff.angle);
  const ground = cliff.lowland ? [63, 88, 70] : [116, 107, 83];
  const stone = [116, 108, 87];
  for (let row = 0; row < canvas.height; row++) {
    const v = low + (row + .5) * step;
    const section = cliff.lowland && channelSection(cliff, v);
    for (let column = 0; column < canvas.width; column++) {
      const u = left + (column + .5) * step, h = cliff.sample(u, v);
      const depth = cliff.lowland ? -h : h;
      if (depth < 1) continue;
      const du = (cliff.sample(u + 4, v) - cliff.sample(u - 4, v)) / 8;
      const dv = (cliff.sample(u, v + 4) - cliff.sample(u, v - 4)) / 8;
      const grade = Math.hypot(du, dv);
      // A fixed world-space light makes cuts readable at every orientation.
      const light = (cos * (du + dv) + sin * (du - dv)) * 22 / (1 + grade);
      const exposed = clamp((grade - .48) / .9);
      const shade = 8 * Math.sin(h / 9 + v / 62) * exposed + light;
      const i = 4 * (row * canvas.width + column);
      for (let channel = 0; channel < 3; channel++) {
        pixels.data[i + channel] = mix(ground[channel], stone[channel], exposed) + shade;
      }
      const distance = section ? Math.abs(u - section.center) : Infinity;
      if (section && distance < section.width + 10) shadeCreek(pixels.data, i, section, distance, h, shade);
      pixels.data[i + 3] = 245 * clamp(depth / 33);
    }
  }
  cache.putImageData(pixels, 0, 0);
  shadingCache.set(cliff, canvas);
  return canvas;
}

function makeRim(cliff) {
  const { low, high, left } = cliff.limits;
  let connected = false;
  const path = new window.Path2D();
  for (let v = low; v <= high; v += 8) {
    let a = left, b = cliff.lowland.creekAt(v);
    if (cliff.sample(b, v) > -60) { connected = false; continue; }
    // Trace the threshold used by movement, before its body-radius clearance is added.
    for (let i = 0; i < 13; i++) {
      const u = (a + b) / 2;
      if (cliff.sample(u, v) >= RELIEF_RIM_ELEVATION) a = u;
      else b = u;
    }
    const p = cliff.world(b, v);
    path[connected ? 'lineTo' : 'moveTo'](p.x, p.y);
    connected = true;
  }
  return path;
}

function paintRim(ctx, cliff) {
  if (!rimCache.has(cliff)) rimCache.set(cliff, makeRim(cliff));
  const rim = rimCache.get(cliff);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(51,52,38,.86)';
  ctx.lineWidth = 3.6;
  ctx.stroke(rim);
  ctx.strokeStyle = '#aca27d';
  ctx.lineWidth = 1.2;
  ctx.stroke(rim);
}

export function paintCliffMap(ctx, camera, cliff) {
  const visible = (point, margin) => point.x >= camera.x - margin && point.x <= camera.x + camera.width + margin
    && point.y >= camera.y - margin && point.y <= camera.y + camera.height + margin;
  const { right, high } = cliff.limits;
  if (!visible(cliff.origin, Math.hypot(right, high))) return;
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  ctx.save();
  ctx.translate(cliff.origin.x, cliff.origin.y);
  ctx.rotate(cliff.angle);
  ctx.imageSmoothingEnabled = true;
  const { left, low } = cliff.limits;
  ctx.drawImage(reliefShading(ctx, cliff), left, low, right - left, high - low);
  ctx.restore();
  if (cliff.lowland) {
    paintRim(ctx, cliff);
    for (const { x, y, height } of cliff.lowland.floorTrees) {
      if (!visible({ x, y }, 28)) continue;
      const radius = height * .17;
      ctx.beginPath();
      ctx.ellipse(x + radius * .25, y + radius * .25, radius * 1.2, radius * .8, .55, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(22,42,33,.36)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fillStyle = '#48664e';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - radius * .23, y - radius * .24, radius * .69, 0, 2 * Math.PI);
      ctx.fillStyle = '#607c59';
      ctx.fill();
    }
  }
  ctx.restore();
}
