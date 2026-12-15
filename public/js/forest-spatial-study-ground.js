// An exposed natural slope meets the flat clearing where player geometry begins.
export function spatialStudyGround(x, y) {
  if (Math.abs(x) > 1800 || Math.abs(y) > 1800) return null;
  return { z: Math.max(0, Math.min(24, (x + 120) / 5)), placeable: true };
}
