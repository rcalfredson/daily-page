import { rampLayout } from './forest-ramp.js';
import { intersectsCovering } from './forest-structure.js';
import { FOREST_BUILDING_PIECES } from './forest-building-pieces.js';
import { createForestSpace, GROUND_SUPPORT, SPACE_BODY_HEIGHT, spaceDistance } from './forest-space.js';
import { spatialPanel, cutsPanel, panelsIntersect } from './forest-spatial-panels.js';

export const SPATIAL_REACH = 175;
export const SPATIAL_MIN_MEMBER_LENGTH = 12;
export const SPATIAL_MAX_SPAN = 190;
export function timberWithinReach(start, end, player) {
  const workingHeight = player.z + 24;
  if (Math.max(Math.abs(start.z - workingHeight), Math.abs(end.z - workingHeight)) > SPATIAL_REACH) return false;
  const x = end.x - start.x, y = end.y - start.y, z = end.z - start.z;
  const dx = player.x - start.x, dy = player.y - start.y, dz = workingHeight - start.z;
  const along = Math.min(1, Math.max(0, (dx * x + dy * y + dz * z) / (x * x + y * y + z * z || 1)));
  return Math.hypot(dx - along * x, dy - along * y, dz - along * z) <= SPATIAL_REACH;
}

export function timberAttachmentPoint(member, fraction) {
  const { from, to } = member;
  return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction,
    z: from.z + (to.z - from.z) * fraction };
}
const WORLD_LIMIT = 999_980_000;
const MEMBER_COST = 2, SURFACE_COST = 3, BENCH_COST = FOREST_BUILDING_PIECES.bench.timber;
export const emptySpatialBuild = (timber = 120) => ({ joints: [], members: [], surfaces: [], benches: [], timber, revision: 0 });

export function spatialGeometry(build) {
  const joints = new Map(build.joints.map(point => [point.id, point]));
  const panels = build.surfaces.map(surface => spatialPanel(surface.id, surface.corners.map(id => joints.get(id)))).filter(Boolean);
  return {
    joints, panels, faces: panels.flatMap(panel => panel.faces),
    members: build.members.map(member => ({ ...member, from: joints.get(member.ends[0]), to: joints.get(member.ends[1]) })),
    surfaces: panels.filter(panel => panel.plane),
    barriers: panels.filter(panel => !panel.plane).flatMap(panel => panel.faces)
  };
}
const footprintGeometry = new WeakMap();
export function spatialFootprintClear(build, { worldX: x, worldY: y, radius }) {
  if (!build) return true;
  let geometry = footprintGeometry.get(build);
  if (!geometry) { geometry = spatialGeometry(build); footprintGeometry.set(build, geometry); }
  const { members, faces } = geometry;
  return members.every(({ from, to }) => {
    const dx = to.x - from.x, dy = to.y - from.y;
    const t = Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - from.x - dx * t, y - from.y - dy * t) > radius + 3;
  }) && faces.every(face => !intersectsCovering({ x, y }, face.corners, radius))
    && build.benches.every(bench => Math.hypot(x - bench.x, y - bench.y) > radius + FOREST_BUILDING_PIECES.bench.radius);
}

export const spatialBuildTimber = build => build
  ? [...build.members, ...build.surfaces, ...build.benches].reduce((sum, piece) => sum + piece.cost, 0) : 0;

export const spatialBenchBody = bench => ({ ...bench, radius: FOREST_BUILDING_PIECES.bench.radius, height: 14 });
export function spatialBuildSpace(build, ground, obstacles) {
  return createForestSpace({ ...spatialGeometry(build), ground, objects: build.benches.map(spatialBenchBody), obstacles });
}

const withinWorld = n => Number.isFinite(n) && Math.abs(n) < WORLD_LIMIT;
const validJointPosition = p => p && [p.x, p.y, p.z].every(withinWorld);
const validEditPoint = (point, action) => validJointPosition(point) && Number.isSafeInteger(point.z)
  && (!['bench', 'move-bench'].includes(action) || [point.x, point.y].every(Number.isSafeInteger));
const distinct = (ids, size) => Array.isArray(ids) && ids.length === size && new Set(ids).size === size;

const validBoundary = ids => Array.isArray(ids) && ids.length >= 3 && ids.length <= 64 && distinct(ids, ids.length);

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

export function spatialBuildProblem(build, ground, obstacles = [], preview = null) {
  // The client only has local terrain. Keep the entire support graph and all
  // intersections, but sample ground only for geometry touched by this preview.
  // Authoritative edits always sample the complete build.
  const changed = p => !preview || preview.created?.has(p.id) || p.id === preview.id || p.id.startsWith(preview.id + '/');
  const { joints, members, panels, faces } = spatialGeometry(build);
  const points = build.joints;
  if (points.some((p, i) => points.slice(i + 1).some(other => spaceDistance(p, other) < 4))) return 'Reuse the joint already there.';
  if (points.some(p => p.grounded && changed(p) && (!ground(p.x, p.y)?.placeable || Math.abs(ground(p.x, p.y).z - p.z) > 0.01))) {
    return 'A footing needs stable ground.';
  }
  const support = new Map(points.filter(p => p.grounded).map(p => [p.id, 0]));
  const links = [...members.map(member => member.ends), ...build.surfaces.flatMap(({ corners }) =>
    corners.map((id, index) => [id, corners[(index + 1) % corners.length]]))];
  for (const [i, member] of members.entries()) {
    const { from, to, ends } = member;
    const length = spaceDistance(from, to);
    if (length < SPATIAL_MIN_MEMBER_LENGTH || length > SPATIAL_MAX_SPAN) return 'Keep each timber between 12 and 190 units long.';
    if (members.slice(i + 1).some(other => ends.every(id => other.ends.includes(id)))) return 'There is already a timber between those joints.';
    if (members.slice(i + 1).some(other => timberIntersects(member, other))) return 'The timbers intersect away from a shared joint.';
    if (panels.some(panel => cutsPanel(from, to, panel))) return 'A timber cuts through a surface.';
    if (!changed(member) && !changed(from) && !changed(to)) continue;
    const count = Math.ceil(length / 4);
    for (let j = 0; j <= count; j++) {
      const t = j / count;
      const x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t, z = from.z + (to.z - from.z) * t;
      const land = ground(x, y);
      if (land?.reserved || land?.z > z + 1 || obstacles.some(o => z >= o.z - 3 && z <= o.z + o.height + 3
        && Math.hypot(o.x - x, o.y - y) < o.radius + 3)) return 'The timber hits the ground or an obstruction.';
    }
  }
  if (panels.length !== build.surfaces.length) return 'Trace a flat panel in order around its edge.';
  for (const [index, panel] of panels.entries()) {
    if (panel.area < 80) return 'Spread the joints farther apart.';
    if (panel.corners.some((p, i, corners) => {
      const length = spaceDistance(p, corners[(i + 1) % corners.length]);
      return length < SPATIAL_MIN_MEMBER_LENGTH || length > SPATIAL_MAX_SPAN;
    })) return 'Keep each panel edge between 12 and 190 units long.';
    if (panels.slice(index + 1).some(other => panelsIntersect(panel, other))) return 'These surfaces would intersect.';
  }
  for (const face of faces) {
    const { corners } = face;
    if (!changed(face) && !corners.some(changed)) continue;
    for (const [i, a] of corners.entries()) {
      const b = corners[(i + 1) % 3], c = corners[(i + 2) % 3];
      const count = Math.ceil(Math.max(spaceDistance(a, b), spaceDistance(a, c)) / 6);
      for (let j = 0; j <= count; j++) for (let k = 0; k <= count - j; k++) {
        const x = a.x + (b.x - a.x) * j / count + (c.x - a.x) * k / count;
        const y = a.y + (b.y - a.y) * j / count + (c.y - a.y) * k / count;
        const z = a.z + (b.z - a.z) * j / count + (c.z - a.z) * k / count;
        const land = ground(x, y);
        if (land?.reserved || land?.z > z + 1 || obstacles.some(o => z >= o.z - 3 && z <= o.z + o.height + 3
          && Math.hypot(o.x - x, o.y - y) < o.radius + 2)) return 'The span hits the ground or an obstruction.';
      }
    }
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
    if (bench.support === GROUND_SUPPORT && !changed(bench) && space.bodyClear(spatialBenchBody(bench), bench.id)) continue;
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
  establish: ['point', 'height'], lay: ['start', 'point'], incline: ['start', 'point'], connect: ['ends'], extend: ['point', 'from', 'grounded'],
  ramp: ['from', 'point'], join: ['attachments'],
  span: ['corners'], move: ['point'], bench: ['point', 'rotation', 'support'],
  'move-bench': ['point', 'rotation', 'support'], pack: []
};
function validAttachments(attachments, validPiece, validJoint = jointId) {
  return Array.isArray(attachments) && attachments.length === 2 && attachments.some(end => end?.member)
    && attachments.every(end => exact(end, ['joint']) && validJoint(end.joint)
      || exact(end, ['member', 'fraction', 'split']) && validPiece(end.member) && validPiece(end.split)
        && end.fraction > 0 && end.fraction < 1 && Number.isFinite(end.fraction)
      || exact(end, ['point', 'grounded']) && exact(end.point, ['x', 'y', 'z'])
        && validEditPoint(end.point, 'extend') && typeof end.grounded === 'boolean');
}
export function canonicalSpatialEdit(input) {
  const fields = Object.hasOwn(editFields, input?.action) && editFields[input.action];
  if (!fields || !exact(input, ['action', 'id', ...fields])
    || !(input.action === 'move' ? jointId(input.id) : pieceId(input.id))
    || input.action === 'ramp' && !/[a-f0-9]{4}$/.test(input.id)
    || fields.includes('point') && (!exact(input.point, ['x', 'y', 'z']) || !validEditPoint(input.point, input.action))
    || fields.includes('start') && (!exact(input.start, ['x', 'y', 'z']) || !validEditPoint(input.start, input.action))
    || fields.includes('height') && (!Number.isInteger(input.height) || input.height < 24 || input.height > 84)
    || fields.includes('grounded') && typeof input.grounded !== 'boolean'
    || fields.includes('from') && !jointId(input.from)
    || fields.includes('ends') && (!distinct(input.ends, 2) || !input.ends.every(jointId))
    || fields.includes('attachments') && !validAttachments(input.attachments, pieceId)
    || fields.includes('corners') && (!validBoundary(input.corners) || !input.corners.every(jointId))
    || fields.includes('support') && (!worldsupport(input.support) || ![0, 1, 2, 3].includes(input.rotation))) return null;
  const command = Object.fromEntries(['action', 'id', ...fields].map(k => [k, input[k]]));
  for (const key of ['point', 'start']) {
    if (command[key]) {
      const { x, y, z } = command[key];
      command[key] = { x, y, z };
    }
  }
  return command;
}

export function validSpatialBuild(build) {
  if (!exact(build, ['version', 'joints', 'members', 'surfaces', 'benches']) || build.version !== 1
    || ![build.joints, build.members, build.surfaces, build.benches].every(Array.isArray)
    || build.joints.length > 192 || build.members.length + build.surfaces.length + build.benches.length > 96) return false;
  const joints = new Set();
  for (const p of build.joints) {
    if (!exact(p, ['id', 'x', 'y', 'z', 'grounded']) || !jointId(p.id) || !validJointPosition(p)
      || joints.has(p.id) || typeof p.grounded !== 'boolean') return false;
    joints.add(p.id);
  }
  const uniquePieces = new Set();
  for (const piece of [...build.members, ...build.surfaces, ...build.benches]) {
    if (!pieceId(piece?.id) || uniquePieces.has(piece.id)) return false;
    uniquePieces.add(piece.id);
  }
  const refsValid = (refs, length) => distinct(refs, length) && refs.every(id => joints.has(id));
  if (!build.members.every(p => exact(p, ['id', 'cost', 'ends']) && [0, MEMBER_COST].includes(p.cost) && refsValid(p.ends, 2))
    || !build.surfaces.every(p => exact(p, ['id', 'cost', 'corners']) && p.cost === SURFACE_COST && validBoundary(p.corners) && p.corners.every(id => joints.has(id)))
    || !build.benches.every(p => exact(p, ['id', 'cost', 'x', 'y', 'z', 'support', 'rotation'])
      && p.cost === BENCH_COST && validEditPoint({ ...p, z: Math.round(p.z) }, 'bench') && [0, 1, 2, 3].includes(p.rotation) && worldsupport(p.support)
      && (p.support === GROUND_SUPPORT || build.surfaces.some(surface => surface.id === p.support)))) return false;
  return true;
}

// Generate ordinary editable pieces together. Intermediate cantilevers can
// exceed the support limit, so validate the complete structure in one edit.
function addRamp(next, origin, command, ground, obstacles, preview) {
  const { id, point } = command;
  if (!origin || origin.grounded || !validEditPoint(point, 'ramp')) return { problem: 'Pick a high joint.' };
  const layout = rampLayout(origin, point, SPATIAL_MAX_SPAN);
  if (layout.problem) return layout;
  const { rails, panels, feet, approach } = layout;
  for (const foot of feet) {
    const land = ground(foot.x, foot.y);
    if (!land?.placeable || Math.abs(land.z - foot.z) > 0.01) return { problem: 'Find flat ground for both corners.' };
  }
  const created = new Set();
  const ids = new Map([[origin, origin.id]]);
  const used = new Set([...next.joints, ...next.members, ...next.surfaces, ...next.benches].map(p => p.id));
  let serial = 0;
  function piece() {
    // Stable IDs for retries, including the original command ID as the first rail.
    const n = serial++;
    const key = id === 'preview' ? id + '/' + n : id.slice(0, -4)
      + ((parseInt(id.slice(-4), 16) + n) % 65536).toString(16).padStart(4, '0');
    created.add(key);
    return key;
  }
  for (const [a, b] of rails) {
    const key = piece(), joint = key + '/end';
    ids.set(b, joint);
    created.add(joint);
    next.joints.push({ ...b, id: joint, grounded: feet.includes(b) });
    next.members.push({ id: key, ends: [ids.get(a), joint], cost: MEMBER_COST });
  }
  for (const corners of panels) next.surfaces.push({ id: piece(), corners: corners.map(p => ids.get(p)), cost: SURFACE_COST });
  if ([...created].some(key => used.has(key))) return { problem: 'This ramp overlaps a saved piece.' };
  if (next.joints.length > 192 || next.members.length + next.surfaces.length + next.benches.length > 96) {
    return { problem: 'Pack a piece to make room.' };
  }
  const cost = rails.length * MEMBER_COST + panels.length * SURFACE_COST;
  if (next.timber < cost) return { problem: 'This ramp needs ' + cost + ' timber.' };
  const problem = spatialBuildProblem(next, ground, obstacles, preview ? { created } : null);
  if (problem) return { problem };
  const space = spatialBuildSpace(next, ground, obstacles);
  const z = space.elevation(GROUND_SUPPORT, approach.x, approach.y);
  const walker = { ...approach, z, radius: 12, support: GROUND_SUPPORT };
  const top = z !== null && space.bodyClear({ ...walker, height: SPACE_BODY_HEIGHT })
    && space.traverse(walker, origin.x, origin.y);
  const bottom = top && space.traverse(top, approach.x, approach.y);
  if (top?.support !== next.surfaces.at(-panels.length).id || bottom?.support !== GROUND_SUPPORT) {
    return { problem: 'Path blocked. Try another direction.' };
  }
  return { ...next, timber: next.timber - cost, revision: next.revision + 1 };
}

export function editSpatialBuild(build, command, ground, obstacles = [], { preview = false } = {}) {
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
  if (action === 'ramp') return addRamp(next, joints.get(command.from), command, ground, obstacles, preview);
  if (action === 'establish' || action === 'lay' || action === 'incline') {
    const post = action === 'establish';
    const start = post ? point : command.start;
    if (!validEditPoint(start, action) || !validEditPoint(point, action)
      || post && (!Number.isInteger(command.height) || command.height < 24 || command.height > 84)) {
      return fail(post ? 'Choose a footing and post height.' : 'Choose two timber ends.');
    }
    const base = footing(start);
    const end = post ? base && { ...base, z: Math.round(base.z + command.height) }
      : action === 'lay' ? footing(point) : point;
    if (!base || !end) return fail('A footing needs stable ground.');
    if (action === 'incline' && (start.x === end.x && start.y === end.y || end.z <= (ground(end.x, end.y)?.z ?? 0))) {
      return fail('Lift the far end above the ground or lay a ground timber.');
    }
    const first = node(base, '/base', true), second = node(end, post ? '/top' : '/end', action === 'lay');
    next.joints.push(first, second);
    next.members.push({ id, ends: [first.id, second.id], cost: MEMBER_COST });
  } else if (action === 'connect' || action === 'extend') {
    let ends = command.ends;
    if (action === 'extend') {
      if (!known([command.from]) || !validEditPoint(point, action) || typeof command.grounded !== 'boolean') return fail('Choose a joint and new end.');
      const endPoint = command.grounded ? footing(point) : point;
      if (!endPoint) return fail('A footing needs stable ground.');
      const end = node(endPoint, '/end', command.grounded);
      next.joints.push(end);
      ends = [command.from, end.id];
    } else if (!distinct(ends, 2) || !known(ends)) return fail('Choose two different joints.');
    next.members.push({ id, ends, cost: MEMBER_COST });
  } else if (action === 'join') {
    const name = value => typeof value === 'string' && value.length > 0;
    if (!validAttachments(command.attachments, name, name)) return fail('Choose two timber ends.');
    if (command.attachments[0].member && command.attachments[0].member === command.attachments[1].member) {
      return fail('There is already a timber between those points.');
    }
    const ends = [];
    for (const [index, end] of command.attachments.entries()) {
      if (end.joint) {
        if (!joints.has(end.joint)) return fail('That joint is gone.');
        ends.push(end.joint);
        continue;
      }
      let point = end.point, grounded = end.grounded;
      const member = end.member && next.members.find(piece => piece.id === end.member);
      if (end.member) {
        if (!member || id === end.split || next.members.some(piece => piece.id === end.split)
          || next.surfaces.some(piece => piece.id === end.split) || next.benches.some(piece => piece.id === end.split)) {
          return fail('Choose a timber to attach to.');
        }
        const [a, b] = member.ends.map(key => joints.get(key));
        point = timberAttachmentPoint({ from: a, to: b }, end.fraction);
        grounded = Boolean(a.grounded && b.grounded && ground(point.x, point.y)?.placeable
          && Math.abs(ground(point.x, point.y).z - point.z) <= 0.01);
        const joint = node(point, index ? '/end' : '/base', grounded);
        member.ends[1] = joint.id;
        next.members.push({ id: end.split, ends: [joint.id, b.id], cost: 0 });
        for (const surface of next.surfaces) {
          const edge = surface.corners.findIndex((key, i, corners) => {
            const other = corners[(i + 1) % corners.length];
            return key === a.id && other === b.id || key === b.id && other === a.id;
          });
          if (edge >= 0) {
            if (surface.corners.length >= 64) return fail('This panel has too many boundary joints.');
            surface.corners.splice(edge + 1, 0, joint.id);
          }
        }
        next.joints.push(joint);
        ends.push(joint.id);
        continue;
      }
      if (grounded) point = footing(point);
      if (!point) return fail('A footing needs stable ground.');
      const joint = node(point, index ? '/end' : '/base', grounded);
      next.joints.push(joint);
      ends.push(joint.id);
    }
    next.members.push({ id, ends, cost: MEMBER_COST });
  } else if (action === 'span') {
    if (!validBoundary(command.corners) || !known(command.corners)) return fail('Choose 3 to 64 different joints in order.');
    next.surfaces.push({ id, corners: [...command.corners], cost: SURFACE_COST });
  } else if (action === 'move') {
    if (!joints.has(id) || !validEditPoint(point, action)) return fail('Choose a joint and target.');
    const joint = joints.get(id);
    const moved = joint.grounded ? footing(point) : point;
    if (!moved) return fail('A footing needs stable ground.');
    Object.assign(joint, { x: moved.x, y: moved.y, z: moved.z });
  } else if (action === 'bench' || action === 'move-bench') {
    const bench = next.benches.find(piece => piece.id === id);
    if (action === 'move-bench' && !bench) return fail('That bench is gone.');
    if (!validEditPoint(point, action) || typeof command.support !== 'string'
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
  const cost = ({ establish: MEMBER_COST, lay: MEMBER_COST, incline: MEMBER_COST, connect: MEMBER_COST, extend: MEMBER_COST, join: MEMBER_COST,
    span: SURFACE_COST, bench: BENCH_COST })[action] ?? 0;
  next.timber += action === 'pack' ? existing.cost : -cost;
  if (next.timber < 0) return fail('You need more timber.');
  if (next.members.length + next.surfaces.length + next.benches.length > 96) return fail('Pack a piece to make room.');
  const problem = spatialBuildProblem(next, ground, obstacles, preview ? command : null);
  return problem ? fail(problem) : { ...next, revision: build.revision + 1 };
}

function hasGroundRoute(build, support, ground) {
  const neighbors = new Set([support]);
  const panels = spatialGeometry(build).surfaces;
  for (const id of neighbors) {
    const surface = panels.find(panel => panel.id === id);
    if (!surface) continue;
    for (const [index, a] of surface.corners.entries()) {
      const b = surface.corners[(index + 1) % surface.corners.length];
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
      if ([a, b, middle].every(p => Math.abs((ground(p.x, p.y)?.z ?? Infinity) - p.z) <= 2)) return true;
      for (const other of panels) {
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
