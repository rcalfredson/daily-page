import { triangleGeometry, triangleSupport, supportsIntersect } from './forest-space.js';

const tolerance = 0.001;
const delta = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const unit = n => {
  const length = Math.hypot(n.x, n.y, n.z);
  return length > tolerance ? { x: n.x / length, y: n.y / length, z: n.z / length } : null;
};
const turn = (a, b, c, normal) => dot(cross(delta(b, a), delta(c, a)), normal);
const inside = (p, corners, normal) => corners.every((a, i) =>
  turn(a, corners[(i + 1) % corners.length], p, normal) >= -tolerance);

export function frameWithinReach({ corners }, player, reach) {
  return corners.some((a, i) => {
    const edge = delta(corners[(i + 1) % corners.length], a);
    const offset = delta(player, a);
    const t = Math.max(0, Math.min(1, dot(offset, edge) / (dot(edge, edge) || 1)));
    return Math.hypot(offset.x - t * edge.x, offset.y - t * edge.y, offset.z - t * edge.z) <= reach;
  });
}

// Diagnose a rejected trace in selection order. Split edges can put several
// collinear joints before the first bend that defines a plane.
export function offPlaneCorner(corners) {
  const origin = corners[0];
  let normal;
  for (let i = 2; i < corners.length; i++) {
    const offset = delta(corners[i], origin);
    if (!normal) normal = unit(cross(delta(corners[1], origin), offset));
    else if (Math.abs(dot(normal, offset)) > tolerance) return i;
  }
  return -1;
}

// Keep the ordered boundary as the editable object. Only rendering, picking
// and collision need the triangles, which can change when a joint moves.
export function spatialPanel(id, corners) {
  const origin = corners[0];
  const next = i => corners[(i + 1) % corners.length];
  const sum = { x: 0, y: 0, z: 0 };
  for (const [i, a] of corners.entries()) {
    const n = cross(delta(a, origin), delta(next(i), origin));
    sum.x += n.x; sum.y += n.y; sum.z += n.z;
  }
  const normal = unit(sum);
  if (!normal || corners.some(p => Math.abs(dot(normal, delta(p, origin))) > tolerance)) return null;
  const ring = [];
  for (const [i, a] of corners.entries()) {
    const b = next(i);
    for (const p of corners) {
      if (p !== a && p !== b && Math.abs(turn(a, b, p, normal)) < tolerance
        && dot(delta(p, a), delta(p, b)) <= 0) return null;
    }
    for (let j = i + 2; j < corners.length; j++) {
      const c = corners[j], d = next(j);
      if (d !== a && turn(a, b, c, normal) * turn(a, b, d, normal) < 0
        && turn(c, d, a, normal) * turn(c, d, b, normal) < 0) return null;
    }
    if (Math.abs(turn(corners.at(i - 1), a, b, normal)) > tolerance) ring.push(a);
  }
  const faces = [];
  while (ring.length >= 3) {
    const index = ring.findIndex((b, i) => {
      const ear = [ring.at(i - 1), b, ring[(i + 1) % ring.length]];
      return turn(...ear, normal) > tolerance && !ring.some(p => !ear.includes(p) && inside(p, ear, normal));
    });
    if (index < 0) return null;
    const face = triangleGeometry(id, [ring.at(index - 1), ring[index], ring[(index + 1) % ring.length]]);
    if (!face) return null;
    faces.push(face);
    ring.splice(index, 1);
  }
  if (!faces.length) return null;
  const parts = faces.map(face => triangleSupport(id, face.corners));
  const slope = Math.hypot(normal.x, normal.y) / Math.abs(normal.z);
  const panel = { id, corners, normal, faces, slope, area: Math.hypot(sum.x, sum.y, sum.z) / 2 };
  if (slope <= 0.65 && parts.every(Boolean)) {
    panel.plane = parts[0].plane;
    panel.height = (x, y) => parts.some(part => part.height(x, y) !== null) ? panel.plane(x, y) : null;
  }
  return panel;
}

// Walk the smallest bounded opening beside each pair of coplanar edges.
// Each turn fixes a plane, so walls and floors can share the same beam.
export function spatialOpenings(members) {
  const links = new Map();
  for (const { from, to } of members) {
    for (const [a, b] of [[from, to], [to, from]]) {
      if (!links.has(a)) links.set(a, []);
      links.get(a).push(b);
    }
  }
  const found = new Map();
  for (const [bend, neighbors] of links) for (const first of neighbors) for (const third of neighbors) {
    const normal = unit(cross(delta(bend, first), delta(third, bend)));
    if (!normal) continue;
    function turnFrom(previous, current) {
      const back = delta(previous, current);
      let best = Infinity, next;
      for (const candidate of links.get(current)) {
        if (candidate === previous || Math.abs(dot(normal, delta(candidate, bend))) > tolerance) continue;
        const outgoing = delta(candidate, current);
        const angle = Math.atan2(dot(normal, cross(outgoing, back)), dot(back, outgoing));
        const clockwise = angle > 0 ? angle : angle + Math.PI * 2;
        if (clockwise < best) { next = candidate; best = clockwise; }
      }
      return next;
    }
    if (turnFrom(first, bend) !== third) continue;
    const path = [first, bend];
    let current = third;
    while (current && current !== first && !path.includes(current)) {
      const next = turnFrom(path.at(-1), current);
      path.push(current);
      current = next;
    }
    if (current !== first || turnFrom(path.at(-1), first) !== bend) continue;
    const key = path.map(p => p.id).sort().join('|');
    if (found.has(key)) continue;
    const panel = spatialPanel(key, path);
    if (panel && dot(panel.normal, normal) > 0) found.set(key, panel);
  }
  return [...found.values()];
}

export function cutsPanel(a, b, panel) {
  const distance = p => dot(delta(p, panel.corners[0]), panel.normal);
  const x = distance(a), y = distance(b);
  if (x * y >= 0 || Math.min(Math.abs(x), Math.abs(y)) < tolerance) return false;
  const t = x / (x - y);
  const hit = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
  return panel.faces.some(face => inside(hit, face.corners, panel.normal));
}

export function panelsIntersect(a, b) {
  if (a.plane && b.plane) return a.faces.some(left => b.faces.some(right =>
    supportsIntersect(triangleSupport(a.id, left.corners), triangleSupport(b.id, right.corners))));
  if (Math.abs(dot(a.normal, b.normal)) < 1 - 1e-9) {
    const crosses = (p, q) => p.corners.some((v, i) => cutsPanel(v, p.corners[(i + 1) % p.corners.length], q));
    return crosses(a, b) || crosses(b, a);
  }
  if (Math.abs(dot(a.normal, delta(a.corners[0], b.corners[0]))) >= 3) return false;
  // Separating axes in the panel plane also work for vertical triangles.
  return a.faces.some(left => b.faces.some(right => [left, right].every(({ corners }) =>
    corners.every((p, i) => {
      const axis = unit(cross(a.normal, delta(corners[(i + 1) % 3], p)));
      const l = left.corners.map(v => dot(v, axis)), r = right.corners.map(v => dot(v, axis));
      return Math.min(Math.max(...l), Math.max(...r)) - Math.max(Math.min(...l), Math.min(...r)) > tolerance;
    }))));
}
