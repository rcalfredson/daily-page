import { intersectsCovering } from './forest-structure.js';
import { FOREST_BUILDING_PIECES } from './forest-building-pieces.js';
import { createForestSpace, GROUND_SUPPORT, spaceDistance, supportsIntersect, triangleGeometry, triangleSupport } from './forest-space.js';

export const SPATIAL_REACH = 175;
const MAX_LENGTH = 190;
const WORLD_LIMIT = 999_980_000;
const MEMBER_COST = 2, SURFACE_COST = 3, BENCH_COST = FOREST_BUILDING_PIECES.bench.timber;
export const emptySpatialBuild = (timber = 120) => ({ joints: [], members: [], surfaces: [], benches: [], timber, revision: 0 });

export function spatialGeometry(build) {
  const joints = new Map(build.joints.map(point => [point.id, point]));
  const faces = build.surfaces.map(surface => triangleGeometry(surface.id, surface.corners.map(id => joints.get(id)))).filter(Boolean);
  return {
    joints, faces,
    members: build.members.map(member => ({ ...member, from: joints.get(member.ends[0]), to: joints.get(member.ends[1]) })),
    surfaces: faces.map(face => triangleSupport(face.id, face.corners)).filter(Boolean)
  };
}
const footprintGeometry = new WeakMap();
export function spatialFootprintClear(build, { worldX: x, worldY: y, radius }) {
  if (!build) return true;
  let geometry = footprintGeometry.get(build);
  if (!geometry) { geometry = spatialGeometry(build); footprintGeometry.set(build, geometry); }
  const { members, surfaces } = geometry;
  return members.every(({ from, to }) => {
    const dx = to.x - from.x, dy = to.y - from.y;
    const t = Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - from.x - dx * t, y - from.y - dy * t) > radius + 3;
  }) && surfaces.every(surface => !intersectsCovering({ x, y }, surface.corners, radius))
    && build.benches.every(bench => Math.hypot(x - bench.x, y - bench.y) > radius + FOREST_BUILDING_PIECES.bench.radius);
}

export const spatialBuildTimber = build => build
  ? [...build.members, ...build.surfaces, ...build.benches].reduce((sum, piece) => sum + piece.cost, 0) : 0;

export const spatialBenchBody = bench => ({ ...bench, radius: FOREST_BUILDING_PIECES.bench.radius, height: 14 });
export function spatialBuildSpace(build, ground, obstacles) {
  return createForestSpace({ ...spatialGeometry(build), ground, objects: build.benches.map(spatialBenchBody), obstacles });
}

const validPosition = p => p && [p.x, p.y, p.z].every(n => Number.isSafeInteger(n) && Math.abs(n) < WORLD_LIMIT);
const distinct = (ids, size) => Array.isArray(ids) && ids.length === size && new Set(ids).size === size;

function timberIntersects(a, b) {
  const shared = a.ends.find(id => b.ends.includes(id));
  if (shared) {
    const joint = a.ends[0] === shared ? a.from : a.to;
    const left = a.ends[0] === shared ? a.to : a.from;
    const right = b.ends[0] === shared ? b.to : b.from;
    const dot = (left.x - joint.x) * (right.x - joint.x) + (left.y - joint.y) * (right.y - joint.y)
      + (left.z - joint.z) * (right.z - joint.z);
    return dot / (spaceDistance(joint, left) * spaceDistance(joint, right)) > 0.999;
  }
  const { from, to } = b;
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const count = Math.ceil(spaceDistance(a.from, a.to) / 3);
  for (let i = 0; i <= count; i++) {
    const k = i / count;
    const x = a.from.x + (a.to.x - a.from.x) * k;
    const y = a.from.y + (a.to.y - a.from.y) * k;
    const z = a.from.z + (a.to.z - a.from.z) * k;
    const t = Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy + (z - from.z) * dz)
      / (dx * dx + dy * dy + dz * dz)));
    if (Math.hypot(x - from.x - dx * t, y - from.y - dy * t, z - from.z - dz * t) < 5) return true;
  }
  return false;
}

export function spatialBuildProblem(build, ground, obstacles = []) {
  const { joints, members, surfaces, faces } = spatialGeometry(build);
  const points = build.joints;
  if (points.some((p, i) => points.slice(i + 1).some(other => spaceDistance(p, other) < 4))) return 'Reuse the joint already there.';
  if (points.some(p => p.grounded && (!ground(p.x, p.y)?.placeable || Math.abs(ground(p.x, p.y).z - p.z) > 0.01))) {
    return 'A footing needs stable ground.';
  }
  const support = new Map(points.filter(p => p.grounded).map(p => [p.id, 0]));
  const links = [...members.map(member => member.ends), ...build.surfaces.flatMap(({ corners }) =>
    corners.map((id, index) => [id, corners[(index + 1) % corners.length]]))];
  for (const [i, member] of members.entries()) {
    const { from, to, ends } = member;
    const length = spaceDistance(from, to);
    if (length < 12 || length > MAX_LENGTH) return 'Keep each timber between 12 and 190 units long.';
    if (members.slice(i + 1).some(other => ends.every(id => other.ends.includes(id)))) return 'There is already a timber between those joints.';
    if (members.slice(i + 1).some(other => timberIntersects(member, other))) return 'The timbers intersect away from a shared joint.';
    const count = Math.ceil(length / 4);
    for (let j = 0; j <= count; j++) {
      const t = j / count;
      const x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t, z = from.z + (to.z - from.z) * t;
      const land = ground(x, y);
      if (land?.reserved || land?.z > z + 1 || obstacles.some(o => z >= o.z - 3 && z <= o.z + o.height + 3
        && Math.hypot(o.x - x, o.y - y) < o.radius + 3)) return 'The timber hits the ground or an obstruction.';
    }
    for (const surface of surfaces) {
      const a = from.z - surface.plane(from.x, from.y), b = to.z - surface.plane(to.x, to.y);
      if (a * b >= 0 || Math.abs(a) < 0.01 || Math.abs(b) < 0.01) continue;
      const t = a / (a - b);
      if (surface.height(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t) !== null) {
        return 'A timber cuts through a surface.';
      }
    }
  }
  if (faces.length !== build.surfaces.length || faces.some(face => face.area < 80)) return 'Spread the joints farther apart.';
  if (surfaces.length !== faces.length) return 'This panel needs a walkable slope.';
  for (const [index, surface] of surfaces.entries()) {
    const corners = surface.corners;
    if (surface.slope > 0.65 || corners.some((p, i) => {
      const length = spaceDistance(p, corners[(i + 1) % corners.length]);
      return length < 12 || length > MAX_LENGTH;
    })) return 'Keep the span short and the slope walkable.';
    for (const [i, a] of corners.entries()) {
      const b = corners[(i + 1) % 3], c = corners[(i + 2) % 3];
      const count = Math.ceil(Math.max(spaceDistance(a, b), spaceDistance(a, c)) / 6);
      for (let j = 0; j <= count; j++) for (let k = 0; k <= count - j; k++) {
        const x = a.x + (b.x - a.x) * j / count + (c.x - a.x) * k / count;
        const y = a.y + (b.y - a.y) * j / count + (c.y - a.y) * k / count;
        const z = surface.plane(x, y);
        const land = ground(x, y);
        if (land?.reserved || land?.z > z + 1 || obstacles.some(o => z >= o.z - 3 && z <= o.z + o.height + 3
          && Math.hypot(o.x - x, o.y - y) < o.radius + 2)) return 'The span hits the ground or an obstruction.';
      }
    }
    if (surfaces.slice(index + 1).some(other => supportsIntersect(surface, other))) return 'These surfaces would intersect.';
  }
  // Vertical height is not a story limit. Each joint needs a short horizontal path to grounding.
  for (let pass = 0; pass < points.length; pass++) {
    let changed = false;
    for (const [a, b] of links) {
      const from = joints.get(a), to = joints.get(b);
      const cost = Math.hypot(from.x - to.x, from.y - to.y);
      for (const [start, end] of [[a, b], [b, a]]) {
        const next = (support.get(start) ?? Infinity) + cost;
        if (next < (support.get(end) ?? Infinity)) { support.set(end, next); changed = true; }
      }
    }
    if (!changed) break;
  }
  if (points.some(p => (support.get(p.id) ?? Infinity) > 260)) return 'Add a grounded support nearer to this part.';
  const space = spatialBuildSpace(build, ground, obstacles);
  for (const bench of build.benches) {
    const pose = space.place(spatialBenchBody(bench), bench.id);
    if (!pose || pose.z !== bench.z) return 'Move or pack the bench before changing its support.';
  }
  return '';
}

const exact = (o, fields) => o && typeof o === 'object' && !Array.isArray(o)
  && Object.keys(o).length === fields.length && fields.every(key => Object.hasOwn(o, key));
const pieceId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const jointId = value => typeof value === 'string' && /^[a-f0-9-]{36}\/(base|top|end)$/.test(value);
const worldsupport = value => value === GROUND_SUPPORT || pieceId(value);
const editFields = {
  establish: ['point', 'height'], connect: ['ends'], extend: ['point', 'from', 'grounded'],
  span: ['corners'], move: ['point'], bench: ['point', 'rotation', 'support'],
  'move-bench': ['point', 'rotation', 'support'], pack: []
};
export function canonicalSpatialEdit(input) {
  const fields = Object.hasOwn(editFields, input?.action) && editFields[input.action];
  if (!fields || !exact(input, ['action', 'id', ...fields])
    || !(input.action === 'move' ? jointId(input.id) : pieceId(input.id))
    || fields.includes('point') && (!exact(input.point, ['x', 'y', 'z']) || !validPosition(input.point))
    || fields.includes('height') && (!Number.isInteger(input.height) || input.height < 24 || input.height > 84)
    || fields.includes('grounded') && (typeof input.grounded !== 'boolean' || !jointId(input.from))
    || fields.includes('ends') && (!distinct(input.ends, 2) || !input.ends.every(jointId))
    || fields.includes('corners') && (!distinct(input.corners, 3) || !input.corners.every(jointId))
    || fields.includes('support') && (!worldsupport(input.support) || ![0, 1, 2, 3].includes(input.rotation))) return null;
  const command = Object.fromEntries(['action', 'id', ...fields].map(k => [k, input[k]]));
  if (command.point) command.point = { x: input.point.x, y: input.point.y, z: input.point.z };
  return command;
}

export function validSpatialBuild(build) {
  if (!exact(build, ['version', 'joints', 'members', 'surfaces', 'benches']) || build.version !== 1
    || ![build.joints, build.members, build.surfaces, build.benches].every(Array.isArray)
    || build.joints.length > 192 || build.members.length + build.surfaces.length + build.benches.length > 96) return false;
  const joints = new Set();
  for (const p of build.joints) {
    if (!exact(p, ['id', 'x', 'y', 'z', 'grounded']) || !jointId(p.id) || !validPosition({ ...p, z: Math.round(p.z) })
      || joints.has(p.id) || typeof p.grounded !== 'boolean') return false;
    joints.add(p.id);
  }
  const uniquePieces = new Set();
  for (const piece of [...build.members, ...build.surfaces, ...build.benches]) {
    if (!pieceId(piece?.id) || uniquePieces.has(piece.id)) return false;
    uniquePieces.add(piece.id);
  }
  const refsValid = (refs, length) => distinct(refs, length) && refs.every(id => joints.has(id));
  if (!build.members.every(p => exact(p, ['id', 'cost', 'ends']) && p.cost === MEMBER_COST && refsValid(p.ends, 2))
    || !build.surfaces.every(p => exact(p, ['id', 'cost', 'corners']) && p.cost === SURFACE_COST && refsValid(p.corners, 3))
    || !build.benches.every(p => exact(p, ['id', 'cost', 'x', 'y', 'z', 'support', 'rotation'])
      && p.cost === BENCH_COST && validPosition({ ...p, z: Math.round(p.z) }) && [0, 1, 2, 3].includes(p.rotation) && worldsupport(p.support)
      && (p.support === GROUND_SUPPORT || build.surfaces.some(surface => surface.id === p.support)))) return false;
  return true;
}

export function editSpatialBuild(build, command, ground, obstacles = []) {
  const fail = problem => ({ problem });
  if (!command || typeof command.id !== 'string') return fail('Choose an edit.');
  const { action, id } = command;
  const next = globalThis.structuredClone(build);
  const joints = new Map(next.joints.map(p => [p.id, p]));
  const existing = [...next.members, ...next.surfaces, ...next.benches].find(piece => piece.id === id);
  const node = (point, suffix, grounded) => ({ x: point.x, y: point.y, z: point.z, id: id + suffix, grounded });
  const known = ids => ids.every(ref => joints.has(ref));
  const { point } = command;
  function footing(p) {
    const sample = ground(p.x, p.y);
    return sample?.placeable && Math.abs(sample.z - p.z) <= 0.501 ? { ...p, z: sample.z } : null;
  }
  if (action !== 'pack' && action !== 'move' && action !== 'move-bench' && existing) return fail('That piece already exists.');
  if (action === 'establish') {
    if (!validPosition(point) || !Number.isInteger(command.height) || command.height < 24 || command.height > 84) return fail('Choose a footing and post height.');
    const base = footing(point);
    if (!base) return fail('A footing needs stable ground.');
    const bottom = node(base, '/base', true), top = node({ ...base, z: Math.round(base.z + command.height) }, '/top', false);
    next.joints.push(bottom, top);
    next.members.push({ id, ends: [bottom.id, top.id], cost: MEMBER_COST });
  } else if (action === 'connect' || action === 'extend') {
    let ends = command.ends;
    if (action === 'extend') {
      if (!known([command.from]) || !validPosition(point) || typeof command.grounded !== 'boolean') return fail('Choose a joint and new end.');
      const endPoint = command.grounded ? footing(point) : point;
      if (!endPoint) return fail('A footing needs stable ground.');
      const end = node(endPoint, '/end', command.grounded);
      next.joints.push(end);
      ends = [command.from, end.id];
    } else if (!distinct(ends, 2) || !known(ends)) return fail('Choose two different joints.');
    next.members.push({ id, ends, cost: MEMBER_COST });
  } else if (action === 'span') {
    if (!distinct(command.corners, 3) || !known(command.corners)) return fail('Choose three different joints.');
    next.surfaces.push({ id, corners: [...command.corners], cost: SURFACE_COST });
  } else if (action === 'move') {
    if (!joints.has(id) || !validPosition(point)) return fail('Choose a joint and target.');
    const joint = joints.get(id);
    const moved = joint.grounded ? footing(point) : point;
    if (!moved) return fail('A footing needs stable ground.');
    Object.assign(joint, { x: moved.x, y: moved.y, z: moved.z });
  } else if (action === 'bench' || action === 'move-bench') {
    const bench = next.benches.find(piece => piece.id === id);
    if (action === 'move-bench' && !bench) return fail('That bench is gone.');
    if (!validPosition(point) || typeof command.support !== 'string'
      || ![0, 1, 2, 3].includes(command.rotation)) return fail('Choose a place for the bench.');
    const shape = { id, x: point.x, y: point.y, support: command.support, rotation: command.rotation, cost: BENCH_COST };
    const pose = spatialBuildSpace(next, ground, obstacles).place(spatialBenchBody(shape), id);
    if (!pose) return fail('Give the bench continuous, level support and room around it.');
    if (bench) Object.assign(bench, shape, { z: pose.z });
    else next.benches.push({ ...shape, z: pose.z });
  } else if (action === 'pack') {
    if (!existing) return fail('That piece is gone.');
    next.members = next.members.filter(piece => piece !== existing);
    next.surfaces = next.surfaces.filter(piece => piece !== existing);
    next.benches = next.benches.filter(piece => piece !== existing);
    const used = new Set([...next.members.flatMap(p => p.ends), ...next.surfaces.flatMap(p => p.corners)]);
    next.joints = next.joints.filter(p => used.has(p.id));
  } else return fail('Choose an edit.');
  const cost = ({ establish: MEMBER_COST, connect: MEMBER_COST, extend: MEMBER_COST, span: SURFACE_COST, bench: BENCH_COST })[action] ?? 0;
  next.timber += action === 'pack' ? existing.cost : -cost;
  if (next.timber < 0) return fail('You need more timber.');
  if (next.members.length + next.surfaces.length + next.benches.length > 96) return fail('Pack a piece to make room.');
  const problem = spatialBuildProblem(next, ground, obstacles);
  return problem ? fail(problem) : { ...next, revision: build.revision + 1 };
}

function hasGroundRoute(build, support, ground) {
  const neighbors = new Set([support]);
  const triangles = spatialGeometry(build).surfaces;
  for (const id of neighbors) {
    const surface = triangles.find(triangle => triangle.id === id);
    if (!surface) continue;
    for (const [index, a] of surface.corners.entries()) {
      const b = surface.corners[(index + 1) % 3];
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
      if ([a, b, middle].every(p => Math.abs((ground(p.x, p.y)?.z ?? Infinity) - p.z) <= 2)) return true;
      for (const other of triangles) {
        if (!neighbors.has(other.id) && other.corners.includes(a) && other.corners.includes(b)) neighbors.add(other.id);
      }
    }
  }
  return false;
}

export function playerCanKeepSupport(before, after, player, ground, obstacles) {
  if (!player || player.support === GROUND_SUPPORT) return true;
  const space = spatialBuildSpace(after, ground, obstacles);
  const z = space.elevation(player.support, player.x, player.y);
  return z !== null && Math.abs(z - player.z) <= 1
    && (!hasGroundRoute(before, player.support, ground) || hasGroundRoute(after, player.support, ground));
}
