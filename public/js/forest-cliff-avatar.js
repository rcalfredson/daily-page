import { FOREST_HUMANOID_PROFILES, paintForestHumanoid } from './forest-humanoid.js';

export const CLIFF_AVATAR_SIZE = 64;
export const CLIFF_AVATAR_FEET = 54;
const outline = Number.parseInt(FOREST_HUMANOID_PROFILES.player.outline.slice(1), 16);
const isInk = (pixels, i) => (pixels[i] * 65536 + pixels[i + 1] * 256 + pixels[i + 2]) === outline;

export function softenCliffAvatarInk({ data, width, height }) {
  // Keep the original alpha mask and every interior color. Extend the nearest
  // painted material to the pixels used for hard ink in the top-down view.
  const original = data.slice();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (!original[i + 3] || !isInk(original, i)) continue;
    const fill = nearestPaint(original, width, height, x, y);
    if (fill === -1) {
      data[i] = 90;
      data[i + 1] = 85;
      data[i + 2] = 71;
    } else {
      for (let channel = 0; channel < 3; channel++) data[i + channel] = original[fill + channel] * 0.96;
    }
  }
}

function nearestPaint(pixels, width, height, x, y) {
  for (let distance = 1; distance <= 4; distance++) {
    for (let dy = -distance; dy <= distance; dy++) {
      const row = y + dy;
      if (row < 0 || row >= height) continue;
      const dx = distance - Math.abs(dy);
      for (const column of [x - dx, x + dx]) {
        if (column < 0 || column >= width) continue;
        const offset = (row * width + column) * 4;
        if (pixels[offset + 3] && !isInk(pixels, offset)) return offset;
      }
    }
  }
  return -1;
}

const FRAME_ANGLE = Math.PI / 4;

export function cliffAvatarFacing({ motion, gesture }, yaw) {
  const angle = (gesture?.facingRadians ?? motion.facingRadians) - yaw - Math.PI / 2;
  const normalized = Math.atan2(Math.sin(angle), Math.cos(angle));
  const sector = Math.round(normalized / FRAME_ANGLE);
  return ((sector + 8) % 8) * FRAME_ANGLE;
}

export function paintCliffAvatar(context, { motion, gesture, reducedMotion }, facing, seated = false) {
  context.clearRect(0, 0, CLIFF_AVATAR_SIZE, CLIFF_AVATAR_SIZE);
  paintForestHumanoid(context, CLIFF_AVATAR_SIZE / 2, CLIFF_AVATAR_FEET, {
    motion: { ...motion, facingRadians: facing },
    gesture: gesture && { ...gesture, facingRadians: facing },
    reducedMotion,
    resting: seated,
    shadow: false,
    angledPortraits: true
  });
  if (seated) context.clearRect(0, CLIFF_AVATAR_FEET - 10, CLIFF_AVATAR_SIZE, 20);
  const frame = context.getImageData(0, 0, CLIFF_AVATAR_SIZE, CLIFF_AVATAR_SIZE);
  softenCliffAvatarInk(frame);
  context.putImageData(frame, 0, 0);
}
