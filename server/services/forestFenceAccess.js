import { forestFencesClear } from '../../public/js/forest-building-pieces.js';

const STEP = 8, REACH = 128, WIDTH = REACH * 2 / STEP + 1;
const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Compare walkable connections before and after the panel within a bounded neighborhood.
export function fencePreservesAccess(piece, pieces, groundClear) {
  const { x, y } = piece.point;
  const nearby = (pieces || []).filter(other => other.kind === 'fence' && other.id !== piece.id
    && Math.abs(other.point.x - x) <= REACH + 40 && Math.abs(other.point.y - y) <= REACH + 40);
  const ground = new Map();
  const point = (column, row) => ({ worldX: x - REACH + column * STEP,
    worldY: y - REACH + row * STEP, radius: 11 });
  function wasClear(disc) {
    const key = `${disc.worldX}:${disc.worldY}`;
    if (!ground.has(key)) ground.set(key, groundClear(disc) && forestFencesClear(nearby, disc));
    return ground.get(key);
  }
  function partition(clear) {
    const labels = new Int16Array(WIDTH * WIDTH).fill(-1);
    const exits = [];
    for (let start = 0; start < labels.length; start++) {
      if (labels[start] !== -1 || !clear(point(start % WIDTH, Math.floor(start / WIDTH)))) continue;
      const label = exits.length;
      const queue = [start];
      labels[start] = label;
      let reachesEdge = false;
      for (let i = 0; i < queue.length; i++) {
        const column = queue[i] % WIDTH, row = Math.floor(queue[i] / WIDTH);
        if (column === 0 || row === 0 || column === WIDTH - 1 || row === WIDTH - 1) reachesEdge = true;
        for (const [dx, dy] of DIRECTIONS) {
          const nextColumn = column + dx, nextRow = row + dy;
          if (nextColumn < 0 || nextRow < 0 || nextColumn >= WIDTH || nextRow >= WIDTH) continue;
          const next = nextRow * WIDTH + nextColumn;
          if (labels[next] !== -1 || !clear(point(nextColumn, nextRow))
            || !clear(point(column + dx / 2, row + dy / 2))) continue;
          labels[next] = label;
          queue.push(next);
        }
      }
      exits.push(reachesEdge);
    }
    return { labels, exits };
  }

  const before = partition(wasClear);
  const after = partition(disc => wasClear(disc) && forestFencesClear([piece], disc));
  const remainingRoutes = new Map();
  for (let i = 0; i < after.labels.length; i++) {
    const oldRoute = before.labels[i], newRoute = after.labels[i];
    if (newRoute < 0 || !before.exits[oldRoute]) continue;
    // Preserve an exit from every previously accessible pocket and keep the
    // connected stretches of the neighborhood's perimeter joined.
    if (!after.exits[newRoute] || remainingRoutes.has(oldRoute) && remainingRoutes.get(oldRoute) !== newRoute) return false;
    remainingRoutes.set(oldRoute, newRoute);
  }
  return true;
}
