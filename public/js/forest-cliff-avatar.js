import { paintCliffAvatarHead } from './forest-cliff-avatar-head.js';
import { FOREST_BENCH_SEAT } from './forest-building-pieces.js';
import { FOREST_HUMANOID_PROFILES, forestHumanoidGait } from './forest-humanoid.js';

const profileColors = profile => Object.fromEntries(Object.entries(profile)
  .filter(([, hex]) => typeof hex === 'string' && hex.startsWith('#'))
  .map(([part, hex]) => [part, [1, 3, 5].map(i => Math.min(1, Number.parseInt(hex.slice(i, i + 2), 16) / 235))]));
const defaultColors = profileColors(FOREST_HUMANOID_PROFILES.player);

export function paintCliffAvatar(mesh, base, { motion, gesture, reducedMotion, sitting, mounted, profile }, bootLift) {
  const colors = profile ? profileColors(profile) : defaultColors;
  const heading = gesture?.facingRadians ?? motion.facingRadians;
  const c = Math.cos(heading), s = Math.sin(heading);
  const at = (forward, side, height) => [base[0] + c * forward - s * side, base[1] + height,
    base[2] + s * forward + c * side];
  const box = (forward, side, height, depth, width, tall, color) =>
    mesh.box(at(forward, side, height), depth / 2, tall, width / 2, color, heading);

  // A square limb between two joints in the avatar's forward/height plane.
  function limb(from, to, side, width, color) {
    const dx = to[0] - from[0], dy = to[1] - from[1];
    const half = width / 2, scale = half / Math.hypot(dx, dy);
    const ring = ([x, y]) => [[-1, -1], [-1, 1], [1, 1], [1, -1]]
      .map(([along, across]) => at(x - along * dy * scale, side + across * half, y + along * dx * scale));
    const start = ring(from), end = ring(to);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      mesh.quad(start[i], end[i], end[j], start[j], color);
    }
    mesh.quad(...end, color);
    mesh.quad(start[3], start[2], start[1], start[0], color);
  }

  const seat = sitting || mounted;
  const gait = forestHumanoidGait(motion, reducedMotion || seat || Boolean(gesture));
  const hip = mounted ? 26 : sitting ? FOREST_BENCH_SEAT.bottom + FOREST_BENCH_SEAT.height + 2 : 17 + gait.bob;
  const center = sitting ? FOREST_BENCH_SEAT.forward : 0;
  const front = sitting ? center + FOREST_BENCH_SEAT.depth / 2 : 4;
  const legSide = 3.1;

  for (const side of [-1, 1]) {
    const step = side < 0 ? gait.leftForward : gait.rightForward;
    const strideLift = gait.moving ? Math.max(0, side * Math.sin(motion.stepPhase)) * (gait.running ? 3 : 2) : 0;
    const sole = bootLift && at(step + 1, side * legSide, 0);
    const lift = strideLift + (sole ? bootLift(sole[0], sole[2]) : 0);
    const ankle = seat ? [front + 3, mounted ? 17 : 2.5] : [step, 2.5 + lift];
    const knee = seat ? [front + 2.8, hip - 0.5] : [step * .55 + .55, 9 + lift * .45];
    limb([center, hip], knee, side * legSide, 4.6, colors.legs);
    limb(knee, ankle, side * legSide, 4, colors.legHighlight);
    box(ankle[0] + 1, side * legSide, ankle[1] - 2.5, 6.1, 4.4, 2.7, colors.shoes);
    box(ankle[0] + 3.6, side * legSide, ankle[1] - 2.1, 1, 3.7, 1.2, colors.shoeHighlight);
  }
  box(center, 0, hip - 1.6, 6.6, 10.8, 3.2, colors.legs);
  box(center - .2, 0, hip + .7, 8.4, 12.2, 10.4, colors.torso);
  box(center + 4, 0, hip + 1.1, .25, 1, 9.6, colors.torsoShadow);
  box(center + 4, -2.26, hip + 2.6, .2, 1, 6.5, colors.torsoHighlight);
  if (colors.patch) {
    box(center + 4.06, 2.65, hip + 4, .25, 3, 3.2, colors.outline);
    box(center + 4.23, 2.65, hip + 4.45, .16, 2.25, 2.3, colors.patch);
  }

  for (const side of [-1, 1]) {
    const swing = side < 0 ? gait.leftArm : gait.rightArm;
    const stroke = reducedMotion ? 0 : Math.sin(gesture?.phase || 0);
    const reach = gesture && side === 1 ? (gesture.type === 'scratch' ? 12 + stroke * 2 : 8 + stroke * 2) : null;
    const elbow = [center + (mounted ? 2.6 : sitting ? 1.7 : reach === null ? swing * .45 : reach * .42), hip + 5.6];
    const holdingStaff = colors.staff && side === 1;
    const hand = [center + (holdingStaff ? 3 : mounted ? 6 : sitting ? 3.6 : reach ?? swing),
      hip + (mounted ? 8 : sitting ? 3 : reach === null ? .1 : 6.8)];
    limb([center - .4, hip + 9.8], elbow, side * 7.1, 3.7, colors.torsoShadow);
    limb(elbow, hand, side * 7.1, 2.8, colors.skin);
    box(hand[0], side * 7.1, hand[1] - 1.15, 2.8, 2.8, 2.5, colors.skin);
    if (holdingStaff) {
      const staffTop = hand[1] + 4;
      box(hand[0] + .3, 8.4, 0, 1.7, 1.7, staffTop, colors.staff);
      box(hand[0] + .3, 8.4, staffTop - 1, 2.25, 2.25, 1.35, colors.patch);
    }
  }

  box(center, 0, hip + 10.3, 4.4, 4.5, 3.4, colors.skinShadow);
  paintCliffAvatarHead(mesh, center, hip + 12, at, heading, profile);
}
