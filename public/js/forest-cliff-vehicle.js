import { cartDefinition } from './forest-cart-motion.js';
import { forestCartPalette } from './forest-homestead-paint.js';
import { companionHarnessPose } from './forest-companion-motion.js';

const rgb = hex => [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16) / 255);
const add = (a, b) => a.map((x, i) => x + b[i]);
const unit = a => { const length = Math.hypot(...a) || 1; return a.map(x => x / length); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function beam(mesh, a, b, radius, color) {
  const axis = unit(b.map((value, i) => value - a[i]));
  const side = unit(cross(axis, Math.abs(axis[1]) < .9 ? [0, 1, 0] : [0, 0, 1]));
  const up = cross(axis, side);
  const ring = p => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, u]) =>
    add(p, side.map((x, i) => (x * s + up[i] * u) * radius)));
  const from = ring(a), to = ring(b);
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    mesh.quad(from[i], from[next], to[next], to[i], color);
  }
  mesh.quad(...to, color);
}

function cartSpace(origin, pose, elevation = 0) {
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  return (x, side, height) => [pose.worldX - origin.x + c * x - s * side, elevation + height,
    pose.worldY - origin.y + s * x + c * side];
}

export function cliffCartSeat(cart) {
  const offset = cartDefinition(cart).halfLength - 4;
  return { worldX: cart.worldX + Math.cos(cart.heading) * offset,
    worldY: cart.worldY + Math.sin(cart.heading) * offset };
}

export function paintCliffCart(mesh, origin, cart, { wheel = 0, elevation = 0, mounted = false } = {}) {
  const { halfLength: length, halfWidth: width, animalOffset } = cartDefinition(cart);
  const { design } = cart;
  const palette = forestCartPalette(design);
  const wood = palette.wood.map(rgb), cloth = palette.cloth.map(rgb);
  const at = cartSpace(origin, cart, elevation);
  const box = (x, side, height, w, h, d, color) => mesh.box(at(x, side, height), w, h, d, color, cart.heading);
  const line = (from, to, radius, color) => beam(mesh, at(...from), at(...to), radius, color);

  box(0, 0, 10, length, 5, width, wood[0]);
  box(length - 7, 0, 22, 5, 4, width - 2, wood[1]);
  for (let x = -length + 5; x < length; x += 7) line([x, -width, 15.2], [x, width, 15.2], .32, wood[2]);
  for (const side of [-1, 1]) {
    const rail = side * width;
    line([length - 4, side * 8, 11], [animalOffset, side * 8, 15], 1.7, wood[2]);
    if (design.body === 'boards') {
      box(0, rail, 14, length, 14, .9, wood[1]);
      for (const h of [19, 24]) line([-length, rail + side, h], [length, rail + side, h], .4, wood[2]);
    }
    for (const x of [-length + 2, length - 2]) line([x, rail, 13], [x, rail, 29], 1.25, wood[2]);
    line([-length, rail, 29], [length, rail, 29], 1.3, wood[3]);
    if (cart.wovenTrim) line([-length + 3, rail + side, 27], [length - 3, rail + side, 27], 1.5, rgb('#477b77'));
    for (const axle of [-length + 8, length - 8]) {
      const wheelSide = rail + side * 1.8;
      const rim = (angle, t, radius) => at(axle + Math.cos(angle) * radius, wheelSide + t,
        9.5 + Math.sin(angle) * radius);
      for (let step = 0; step < 12; step++) {
        const a = wheel + step * Math.PI / 6, b = a + Math.PI / 6;
        mesh.quad(rim(a, -.95, 9.4), rim(b, -.95, 9.4), rim(b, .95, 9.4), rim(a, .95, 9.4), wood[2]);
        for (const face of [-.95, .95]) {
          if (design.wheels === 'solid') mesh.triangle(rim(a, face, 0), rim(a, face, 9.4), rim(b, face, 9.4), wood[1]);
          else mesh.quad(rim(a, face, 7.8), rim(a, face, 9.4), rim(b, face, 9.4), rim(b, face, 7.8), wood[2]);
        }
      }
      if (design.wheels !== 'solid') {
        for (let i = 0; i < 6; i++) beam(mesh, rim(0, 0, 0), rim(wheel + i * Math.PI / 3, 0, 8.9), .55, wood[3]);
      }
      box(axle, wheelSide, 8.2, 1.5, 2.6, 1.4, wood[3]);
    }
    if (mounted) {
      line([length - 4, side * 4, 26], [length + 4, side * 4, 22], 1.7, rgb('#303139'));
      line([length + 4, side * 4, 22], [length + 5, side * 4, 16], 1.5, rgb('#303139'));
      line([length + 5, side * 4, 16], [length + 8, side * 4, 16], 1.4, rgb('#a63f38'));
    }
  }
  if (design.canopy !== 'none') {
    const rear = -length + 1, front = length - 13;
    for (const end of [rear, front]) for (const side of [-width, width]) {
      line([end, side, 28], [end, side, 50], 1.05, wood[2]);
    }
    const roof = (t, x) => at(x, (t * 2 - 1) * (width + 1.5), 50
      + (design.supports === 'bows' ? 13 * Math.sin(t * Math.PI)
        : (design.supports === 'ridge' ? 11 : 4) * (1 - Math.abs(t * 2 - 1))));
    for (let i = 0; i < 8; i++) {
      const a = i / 8, b = (i + 1) / 8;
      const middle = (rear + front) / 2;
      mesh.quad(roof(a, rear), roof(b, rear), roof(b, middle), roof(a, middle), cloth[i % 2]);
      mesh.quad(roof(a, middle), roof(b, middle), roof(b, front), roof(a, front),
        cloth[design.canopy === 'patched' && (i === 2 || i === 5) ? 2 : i % 2]);
    }
  }
}

export function paintCliffMallow(mesh, origin, { cart, companion, mounted, gait = 0, rolling, elevationAt }) {
  if (!companion) return;
  const pose = mounted ? companionHarnessPose(cart) : companion;
  const at = cartSpace(origin, pose, elevationAt(pose));
  const coat = rgb('#9d957d'), mane = rgb('#615f4e'), muzzle = rgb('#c6b69a'), hoof = rgb('#494b40');
  const line = (from, to, radius, color) => beam(mesh, at(...from), at(...to), radius, color);
  const box = (x, side, height, w, h, d, color) => mesh.box(at(x, side, height), w, h, d, color, pose.heading);
  const phase = mounted ? gait : companion.gait;
  const walking = mounted ? rolling : companion.walking;
  box(-1, 0, 16, 13, 12, 6.8, coat);
  box(1, 0, 26, 9, 2, 5, muzzle);
  line([6, 0, 24], [11, 0, 33], 4.5, coat);
  line([8, 0, 31], [10, 0, 38], 2.6, mane);
  box(12, 0, 29, 6, 8, 4.3, coat);
  box(18, 0, 27, 4, 5, 3.7, muzzle);
  for (const side of [-1, 1]) {
    box(14.2, side * 4.3, 34.5, .75, 1.3, .22, hoof);
    line([10, side * 2.6, 36], [8, side * 2.9, 47], 1.05, mane);
  }
  for (const along of [-9, 8]) for (const side of [-5, 5]) {
    const cycle = phase + (along * side < 0 ? Math.PI : 0);
    const stride = walking ? Math.sin(cycle) * 5 : 0;
    const lift = walking ? Math.max(0, Math.cos(cycle)) * 3 : 0;
    line([along, side, 19], [along - stride * .25, side, 9], 1.55, coat);
    line([along - stride * .25, side, 9], [along + stride, side, 2 + lift], 1.15, mane);
    box(along + stride, side, lift, 1.65, 2.2, 1.35, hoof);
  }
  line([-13, 0, 25], [-18, Math.sin(phase || 0) * 1.6, 9], 1.05, mane);
  if (mounted) {
    for (const side of [-5, 5]) line([17, side * .72, 30], [4, side, 22], .6, mane);
    const cartAt = cartSpace(origin, cart, elevationAt(cart));
    for (const side of [-1, 1]) beam(mesh, at(17, side * 3.5, 30),
      cartAt(cartDefinition(cart).halfLength + 1, side * 3.5, 34), .38, mane);
  }
}
