// Distances along and across the path are independent of the camera.
// Leave room to step onto a flat deck before reaching the post or tripod.
export function rampLayout(origin, toe, maxSpan) {
  const dx = toe.x - origin.x, dy = toe.y - origin.y;
  const distance = Math.hypot(dx, dy);
  const length = distance - 24, drop = origin.z - toe.z;
  const at = (along, across, z) => ({
    x: origin.x + (along * dx - across * dy) / distance,
    y: origin.y + (along * dy + across * dx) / distance, z
  });
  if (drop <= 0) return { problem: 'Start higher than the ground.' };
  if (length < 24 || drop / length > 0.65) return { problem: 'Too steep. Pull farther away.' };
  const count = Math.ceil(Math.hypot(length, drop) / maxSpan);
  if (count > 2) return { problem: 'Bring the end closer for a shorter ramp.' };
  const pair = (along, z) => [-24, 24].map(side => at(along, side, z));
  const back = pair(-24, origin.z), middle = pair(0, origin.z);
  const rows = Array.from({ length: count + 1 }, (_, i) => pair(24 + length * i / count, origin.z - drop * i / count));
  const panels = [[back[0], middle[0], rows[0][0], rows[0][1], middle[1], back[1]]];
  for (let i = 1; i < rows.length; i++) panels.push([rows[i-1][0], rows[i][0], rows[i][1], rows[i-1][1]]);
  const rails = [];
  for (const side of [0, 1]) {
    rails.push([origin, middle[side]], [middle[side], back[side]], [middle[side], rows[0][side]]);
    for (let i = 1; i < rows.length; i++) rails.push([rows[i-1][side], rows[i][side]]);
  }
  return { rails, panels, feet: rows.at(-1), approach: at(distance + 12, 0, toe.z) };
}
