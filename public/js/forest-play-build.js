import { GROUND_SUPPORT, SPACE_BODY_HEIGHT } from './forest-space.js';

// Temporary experiments share only the renderer and walker with saved builds.
// The first tap fixes a local grid. History contains whole gestures.
export const BAY = 80, STOREY = 48;
const half = BAY / 2;
const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const key = p => [p.x, p.y, p.z].join(',');
const shift = (p, x, y, z = 0) => ({ x: p.x + x, y: p.y + y, z: p.z + z });
export const square = p => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => shift(p, x * half, y * half));
const side = (p, x, y) => [-1, 1].map(s => shift(p, half * (x - s * y), half * (y + s * x)));
const inRamp = (board, at) => board.parts.some(part => part.cells?.some(cell => key(cell) === key(at)));
const edgeKey = (a, b) => [key(a), key(b)].sort().join('|');

export function playTargets(board, tool) {
  const p = board.focus;
  if (!p) return [];
  const targets = [];
  const full = at => board.floors.some(f => key(f) === key(at));
  const occupied = (a, b) => board.parts.some(part => part.edge === edgeKey(a, b));
  for (const [x, y] of directions) {
    const neighbor = shift(p, x * BAY, y * BAY);
    const pos = shift(p, x * half, y * half);
    if (occupied(p, neighbor)) continue;
    if (tool === 'wall') {
      const [a, b] = side(p, x, y);
      targets.push({ pos, next: p, parts: [{ edge: edgeKey(p, neighbor), walls: [[a, b, shift(b, 0, 0, STOREY), shift(a, 0, 0, STOREY)]] }] });
    } else if (!full(neighbor) && !inRamp(board, neighbor)) {
      if (tool === 'slope') {
        const dz = p.z > board.base.z + 1 ? -STOREY : STOREY;
        // Spread the rise over two bays so feet can cross the lower seam.
        const far = shift(neighbor, x * BAY, y * BAY, dz);
        const end = shift(far, x * BAY, y * BAY);
        const [a, b] = side(p, x, y), [c, d] = side(end, -x, -y);
        const cells = [neighbor, shift(neighbor, 0, 0, dz), far, shift(far, 0, 0, -dz)];
        if (cells.some(cell => full(cell) || inRamp(board, cell)) || inRamp(board, end) || occupied(end, far)) continue;
        targets.push({ pos, next: end, parts: [{ edge: edgeKey(p, neighbor), slope: [a, b, c, d], cells, landing: end },
          { edge: edgeKey(end, far) }, ...full(end) ? [] : [{ floor: end }]] });
      } else {
        targets.push({ pos, next: neighbor, parts: [{ floor: neighbor }] });
      }
    }
  }
  if (tool === 'room') {
    const top = shift(p, 0, 0, STOREY);
    if (!full(top) && !inRamp(board, top)) targets.push({ pos: p, next: top, up: true, parts: [{ floor: top, posts: square(p) }] });
  }
  return targets;
}

export function createPlayBuild() {
  const history = [], future = [];
  const board = { parts: [], floors: [], focus: null, base: null, revision: 0 };
  function apply(step) {
    history.push(step);
    if (step.removed) board.parts.splice(step.index, 1);
    else board.parts.push(...step.parts);
    board.floors = board.parts.flatMap(part => part.floor ? [part.floor] : []);
    board.focus = step.next;
    board.base = board.floors[0];
    board.revision++;
  }
  function add(step) {
    future.length = 0;
    apply({ ...step, previous: board.focus });
  }
  function seed(p, tool) {
    const base = board.base;
    const floor = base ? shift(base, Math.round((p.x - base.x) / BAY) * BAY, Math.round((p.y - base.y) / BAY) * BAY)
      : { x: Math.round(p.x), y: Math.round(p.y), z: p.z + 0.25 };
    const existing = board.floors.find(f => key(f) === key(floor));
    if (existing) { board.focus = existing; return; }
    const ramp = board.parts.find(part => part.cells?.some(cell => key(cell) === key(floor)));
    if (ramp) { board.focus = ramp.landing; return; }
    const parts = [{ floor }];
    const top = shift(floor, 0, 0, STOREY);
    if (tool === 'room' && !inRamp(board, top) && !board.floors.some(f => key(f) === key(top))) {
      parts.push({ floor: top, posts: square(floor) });
    }
    add({ parts, next: parts.at(-1).floor });
  }
  return {
    board, add, seed,
    removeWall(wall) {
      const index = board.parts.indexOf(wall);
      if (index < 0 || !wall.walls) return;
      add({ removed: wall, index, next: board.focus });
    },
    canUndo: () => history.length > 0, canRedo: () => future.length > 0,
    undo() {
      const step = history.pop();
      if (!step) return;
      future.push(step);
      if (step.removed) board.parts.splice(step.index, 0, step.removed);
      else board.parts.splice(-step.parts.length);
      board.floors = board.parts.flatMap(part => part.floor ? [part.floor] : []);
      board.focus = step.previous;
      board.base = board.floors[0] ?? null;
      board.revision++;
    },
    redo() { if (future.length) apply(future.pop()); }
  };
}

// An edit can put a wall or post through the player. Find the shortest
// nudge reachable before the edit and clear afterwards, on the same level.
export function clearPlayOverlap(from, before, after, groundStep) {
  const clear = p => after.bodyClear({ ...p, height: SPACE_BODY_HEIGHT });
  if (clear(from)) return from;
  for (let distance = 1; distance <= half; distance++) {
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8;
      const x = from.x + distance * Math.cos(angle), y = from.y + distance * Math.sin(angle);
      const z = after.elevation(from.support, x, y);
      if (z === null || Math.abs(z - from.z) > 2) continue;
      const next = { ...from, x, y, z };
      if (!clear(next) || !before.traverse(from, x, y)) continue;
      if (from.support === GROUND_SUPPORT && !groundStep(next)) continue;
      return next;
    }
  }
  return null;
}

// Translate tiles to transient geometry only at the view boundary.
export function playRecord(saved, board) {
  if (!board.parts.length) return saved;
  const joints = new Map(), lines = new Map(), surfaces = [];
  function joint(p) {
    const id = 'play/' + key(p);
    joints.set(id, { ...p, id });
    return id;
  }
  function line(a, b) {
    const id = 'play/' + edgeKey(a, b);
    lines.set(id, { id, ends: [joint(a), joint(b)] });
  }
  function cover(corners, id) {
    surfaces.push({ id: 'play/' + id, corners: corners.map(joint) });
    corners.forEach((p, i) => line(p, corners[(i + 1) % corners.length]));
  }
  for (const part of board.parts) {
    if (part.floor) cover(square(part.floor), key(part.floor));
    if (part.posts) for (const p of part.posts) line(p, shift(p, 0, 0, STOREY));
    if (part.slope) cover(part.slope, part.edge);
    if (part.walls) for (const wall of part.walls) cover(wall, part.edge);
  }
  return { ...saved, revision: saved.revision + '/play/' + board.revision,
    joints: [...saved.joints, ...joints.values()], members: [...saved.members, ...lines.values()], surfaces: [...saved.surfaces, ...surfaces] };
}
