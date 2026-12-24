import { createCliffRenderer, orthographicRay, projectCliffPoint, rayFromCliffPoint } from './forest-cliff-renderer.js';
import { forestBuildingFacing } from './forest-building-pieces.js';
import { SPATIAL_TERRAIN_STEP } from './forest-spatial-study-ground.js';
import { SPATIAL_MAX_SPAN, SPATIAL_MIN_MEMBER_LENGTH } from './forest-spatial-construction.js';
import { ownerOrbitGroundWindow } from './owner-forest-orbit-ground.js';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const pointOnRay = ({ origin, direction }, t) => ({
  x: origin.x + direction.x * t, y: origin.y + direction.y * t, z: origin.z + direction.z * t
});
const subtract = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const pointerIn = bounds => event => ({ x: event.clientX - bounds.left, y: event.clientY - bounds.top });

export const OWNER_FOREST_ORBIT_DISTANCE = 235;
export const OWNER_FOREST_ORBIT_FOCUS_HEIGHT = 40;
const PLAN_YAW = Math.PI / 4;
const PLAN_ELEVATION = 40 * Math.PI / 180;

export function ownerPlanView(canvas, focus, ground, yaw = PLAN_YAW, zoom = 1) {
  // Ease out on narrow screens so the areas beside the player stay usable.
  // Keep framing stable as nearby actions and construction controls appear.
  const narrow = clamp((480 - canvas.clientWidth) / 200, 0, 1);
  const scale = clamp((0.7 + narrow * 0.08) * zoom, 0.45, 1.25);
  const height = canvas.clientHeight * scale;
  // Ground depth changes by cot(elevation) per vertical unit on screen.
  // Leave room for crowns above the foreground and the dock's framing shift.
  const halfDepth = 600 + height / (2 * Math.tan(PLAN_ELEVATION));
  const camera = forestSpatialOrbit(focus, ground, yaw, PLAN_ELEVATION, halfDepth);
  camera.orthographicHeight = height;
  camera.planFar = 2 * halfDepth;
  return { camera, dockHeight: Math.min(canvas.clientHeight * 0.2, 72 + narrow * 40) };
}

export function spatialPlaneHit(ray, z) {
  if (Math.abs(ray.direction.z) < 0.0001) return null;
  const t = (z - ray.origin.z) / ray.direction.z;
  return ray.plan || t >= 0 && t <= ray.limit ? { ...pointOnRay(ray, t), z } : null;
}

export function spatialGroundHit(ray, ground, referenceZ) {
  if (ray.plan) {
    // Plan rays can start well above the local terrain. Iterate the height field
    // from the working elevation so the result matches the existing plan view.
    let z = referenceZ;
    for (let i = 0; i < 10; i++) {
      const point = spatialPlaneHit(ray, z);
      if (!point) return null;
      const sample = ground(point.x, point.y);
      if (!sample) return null;
      if (Math.abs(sample.z - z) < 0.45) return { ...point, z: sample.z };
      z = sample.z;
    }
    return null;
  }
  let above = null;
  for (let t = 0; t <= ray.limit; t += 6) {
    const p = pointOnRay(ray, t), sample = ground(p.x, p.y);
    if (!sample) { above = null; continue; }
    if (p.z > sample.z) { above = t; continue; }
    if (above === null) continue;
    let low = above, high = t;
    for (let i = 0; i < 8; i++) {
      const mid = (low + high) / 2, candidate = pointOnRay(ray, mid);
      const elevation = ground(candidate.x, candidate.y)?.z;
      if (elevation === undefined) return null;
      if (candidate.z > elevation) low = mid;
      else high = mid;
    }
    const hit = pointOnRay(ray, high);
    return { ...hit, z: ground(hit.x, hit.y).z };
  }
  return null;
}

function triangleDepth(ray, { corners, normal }) {
  const divisor = dot(normal, ray.direction);
  if (Math.abs(divisor) < 0.0001) return Infinity;
  const t = dot(normal, subtract(corners[0], ray.origin)) / divisor;
  if (!ray.plan && (t < 0 || t > ray.limit)) return Infinity;
  const hit = pointOnRay(ray, t);
  return corners.every((corner, i) => dot(normal,
    cross(subtract(corners[(i + 1) % 3], corner), subtract(hit, corner))) >= -0.001) ? t : Infinity;
}

function surfaceHit(ray, surfaces) {
  const depth = Math.min(...surfaces.flatMap(surface => surface.faces ?? [surface]).map(surface => triangleDepth(ray, surface.normal ? surface : {
    ...surface, normal: cross(subtract(surface.corners[1], surface.corners[0]), subtract(surface.corners[2], surface.corners[0]))
  })));
  return Number.isFinite(depth) ? pointOnRay(ray, depth) : null;
}

export function spatialPlanView(view, bounds) {
  const scaleX = bounds.width / view.width, scaleY = bounds.height / view.height;
  return {
    scaleX, scaleY,
    pointer: pointerIn(bounds),
    project: p => ({ x: (p.x - view.x) * scaleX, y: (p.y - view.y - p.z) * scaleY, depth: -p.z }),
    ray: p => ({ origin: { x: view.x + p.x / scaleX, y: view.y + p.y / scaleY, z: 0 },
      direction: { x: 0, y: -1, z: -1 }, plan: true }),
    occluded: () => false,
    surfaceHit
  };
}

export function alignSpatialFooting(point, start, ground, footings = [], neighbors = []) {
  const tolerance = 10;
  const axes = neighbors.length ? neighbors.flatMap(neighbor => {
    const x = start.x - neighbor.x, y = start.y - neighbor.y;
    return [{ x, y, alignment: 'straight' }, { x: -y, y: x, alignment: 'corner' }];
  }) : [{ x: 1, y: 0, alignment: 'world' }, { x: 0, y: 1, alignment: 'world' }];
  const dx = point.x - start.x, dy = point.y - start.y;
  let best = { point, alignment: null }, bestDistance = Infinity;
  for (const axis of axes) {
    const length = Math.hypot(axis.x, axis.y);
    if (!length) continue;
    const x = axis.x / length, y = axis.y / length;
    const along = dx * x + dy * y;
    const distance = Math.abs(dx * y - dy * x);
    if (Math.abs(along) < SPATIAL_MIN_MEMBER_LENGTH || axis.alignment === 'straight' && along < 0
      || distance > tolerance || distance >= bestDistance) continue;
    const at = offset => {
      const px = start.x + x * offset, py = start.y + y * offset;
      const sample = ground(px, py);
      return sample?.placeable ? { x: px, y: py, z: sample.z } : null;
    };
    let target = at(along);
    let closest = tolerance;
    // Match an earlier corner's position along this direction to square off the footprint.
    for (const footing of footings) {
      const offset = (footing.x - start.x) * x + (footing.y - start.y) * y;
      const difference = Math.abs(offset - along);
      if (difference >= closest || Math.abs(offset) < SPATIAL_MIN_MEMBER_LENGTH || offset * along <= 0) continue;
      const corner = at(offset);
      if (!corner) continue;
      closest = difference;
      target = corner;
    }
    if (!target) continue;
    best = { point: target, alignment: axis.alignment };
    bestDistance = distance;
  }
  return best;
}

function memberLinks(members) {
  const links = new Map();
  for (const { id, from, to } of members) {
    for (const [joint, other] of [[from, to], [to, from]]) {
      if (!links.has(joint.id)) links.set(joint.id, []);
      links.get(joint.id).push({ id, point: other });
    }
  }
  return links;
}

export function spatialPostGuides(start, members) {
  const links = memberLinks(members);
  const neighbors = joint => links.get(joint.id) ?? [];
  const vertical = (a, b) => a.x === b.x && a.y === b.y;
  const guides = new Map();
  // Follow the wall down, across its base, then up the other post.
  const queue = [start];
  const visited = new Set([start.id]);
  for (const base of queue) {
    const onAxis = vertical(start, base);
    for (const { point } of neighbors(base)) {
      if (visited.has(point.id)) continue;
      if (vertical(base, point)) {
        if (onAxis ? point.z >= base.z : point.z <= base.z) continue;
        const rise = point.z - start.z;
        if (!onAxis && rise >= SPATIAL_MIN_MEMBER_LENGTH && rise <= SPATIAL_MAX_SPAN) {
          const distance = Math.hypot(point.x - start.x, point.y - start.y);
          if (distance < (guides.get(point.z)?.distance ?? Infinity)) {
            guides.set(point.z, { point: { x: start.x, y: start.y, z: point.z }, opposite: point, distance });
          }
        }
      } else {
        if (base.z !== point.z && !(base.grounded && point.grounded)) continue;
        const area = (base.x - start.x) * (point.y - start.y) - (base.y - start.y) * (point.x - start.x);
        if (Math.abs(area) > 1e-6) continue;
      }
      visited.add(point.id);
      queue.push(point);
    }
  }
  return [...guides.values()];
}

function groundRuns(members) {
  const links = memberLinks(members.filter(({ from, to }) => from.grounded && to.grounded));
  const direction = (a, b) => {
    const x = b.x - a.x, y = b.y - a.y;
    const length = Math.hypot(x, y);
    return { x: x / length, y: y / length };
  };
  const dotXY = (a, b) => a.x * b.x + a.y * b.y;
  function followRun(from, next) {
    const heading = direction(from, next);
    let end = next;
    for (let i = 0; i < members.length; i++) {
      const onward = links.get(end.id)?.find(({ point }) => dotXY(heading, direction(end, point)) > 1 - 1e-9);
      if (!onward) break;
      end = onward.point;
    }
    return end;
  }

  return { links, followRun, direction, dotXY };
}

// Lift only foundation runs directly beneath this joint. A beam can start
// partway along a run even when there is no post under its new joint.
export function spatialFrameGuides(start, members) {
  if (start.grounded) return [];
  const all = memberLinks(members);
  const connected = new Set([start.id]);
  for (const id of connected) {
    for (const { point } of all.get(id) ?? []) connected.add(point.id);
  }
  const { followRun, direction, dotXY } = groundRuns(members);
  const guides = [];
  for (const { from, to } of members) {
    if (!from.grounded || !to.grounded || !connected.has(from.id) || start.z <= Math.max(from.z, to.z)) continue;
    const axis = direction(from, to);
    const offset = subtract(start, from);
    if (Math.abs(offset.x * axis.y - offset.y * axis.x) > 0.001
      || dotXY(offset, axis) < -0.001 || dotXY(subtract(start, to), axis) > 0.001) continue;
    for (const end of [from, to]) {
      if (Math.hypot(end.x - start.x, end.y - start.y) < 0.001) continue;
      const heading = direction(start, end);
      const occupied = all.get(start.id)?.some(({ point }) => point.z === start.z
        && dotXY(heading, direction(start, point)) > 1 - 1e-9);
      if (occupied) continue;
      const base = followRun(start, end);
      const length = Math.hypot(base.x - start.x, base.y - start.y);
      if (length < SPATIAL_MIN_MEMBER_LENGTH) continue;
      const point = length <= SPATIAL_MAX_SPAN ? { x: base.x, y: base.y, z: start.z }
        : { x: start.x + heading.x * SPATIAL_MAX_SPAN, y: start.y + heading.y * SPATIAL_MAX_SPAN, z: start.z };
      guides.push(point);
    }
  }
  return guides;
}

export function spatialRectangleCorners(start, members, ground, incoming) {
  const { links, followRun, direction, dotXY } = groundRuns(members);
  const adjacent = links.get(start.id) ?? [];
  const corners = [];
  for (const { id, point } of adjacent) {
    if (incoming && id !== incoming) continue;
    const bend = followRun(start, point);
    const reverse = direction(start, bend);
    for (const { point: next } of links.get(bend.id) ?? []) {
      if (Math.abs(dotXY(reverse, direction(bend, next))) > 1e-6) continue;
      const opposite = followRun(bend, next);
      const x = start.x + (opposite.x - bend.x), y = start.y + (opposite.y - bend.y);
      const length = Math.hypot(x - start.x, y - start.y);
      if (length < SPATIAL_MIN_MEMBER_LENGTH || length > SPATIAL_MAX_SPAN
        || adjacent.some(({ point: other }) => Math.hypot(other.x - x, other.y - y) < 0.01)) continue;
      const sample = ground(x, y);
      if (sample?.placeable) corners.push({ point: { x, y, z: sample.z }, opposite });
    }
  }
  return corners;
}

export function spatialRectangleAim(screen, cursor, target, corners) {
  let closest = null, bestDistance = Infinity;
  for (const corner of corners) {
    const p = screen.project(corner.point);
    if (!p || screen.occluded(corner.point)) continue;
    const groundDistance = Math.hypot(target.x - corner.point.x, target.y - corner.point.y);
    const screenDistance = Math.hypot(cursor.x - p.x, cursor.y - p.y);
    if (groundDistance > 26 || screenDistance > 30 && groundDistance > 10) continue;
    if (groundDistance < bestDistance) { closest = corner; bestDistance = groundDistance; }
  }
  return closest;
}

export function spatialUprightAim(screen, cursor, start, height, guides = []) {
  let match = null, nearest = 16;
  for (const { point } of guides) {
    const p = screen.project(point);
    if (!p || screen.occluded(point)) continue;
    const distance = Math.hypot(cursor.x - p.x, cursor.y - p.y);
    if (distance < nearest) { match = point; nearest = distance; }
  }
  if (match) return match;
  const atHeight = rise => ({ x: start.x, y: start.y, z: start.z + rise });
  const defaultEnd = atHeight(height);
  const marker = screen.project(defaultEnd);
  if (!guides.length && marker && Math.hypot(marker.x - cursor.x, marker.y - cursor.y) <= 8) return defaultEnd;

  let low = SPATIAL_MIN_MEMBER_LENGTH, high = SPATIAL_MAX_SPAN;
  let bottom = screen.project(atHeight(low)), top = screen.project(atHeight(high));
  if (!bottom && !top) return null;
  // Keep the visible part of the axis if one end falls past a clipping plane.
  if (!bottom || !top) {
    let visible = bottom ? low : high, clipped = bottom ? high : low;
    for (let i = 0; i < 12; i++) {
      const middle = (visible + clipped) / 2;
      if (screen.project(atHeight(middle))) visible = middle;
      else clipped = middle;
    }
    if (bottom) { high = visible; top = screen.project(atHeight(high)); }
    else { low = visible; bottom = screen.project(atHeight(low)); }
  }

  const dx = top.x - bottom.x, dy = top.y - bottom.y;
  const distanceSquared = dx * dx + dy * dy;
  if (distanceSquared < 1) return null;
  const along = clamp(((cursor.x - bottom.x) * dx + (cursor.y - bottom.y) * dy) / distanceSquared, 0, 1);
  if (Math.hypot(cursor.x - bottom.x - dx * along, cursor.y - bottom.y - dy * along) > 14) return null;
  // A screen-space fraction corresponds to a different fraction in depth.
  const fraction = screen.perspective ? along * bottom.depth / ((1 - along) * top.depth + along * bottom.depth) : along;
  return atHeight(Math.round(low + fraction * (high - low)));
}

export function spatialTargetAt(screen, cursor, candidates, radius) {
  return spatialTargetsAt(screen, cursor, candidates, radius)[0];
}

export function spatialTargetsAt(screen, cursor, candidates, radius) {
  return candidates.flatMap(choice => {
    const p = screen.project(choice.point);
    if (!p) return [];
    const distance = Math.hypot(cursor.x - p.x, cursor.y - p.y);
    return distance <= radius && !screen.occluded(choice.point) ? [{ ...choice, distance, depth: p.depth }] : [];
  }).sort((a, b) => a.distance - b.distance || a.depth - b.depth || a.id.localeCompare(b.id));
}

function projectedSegmentAim(screen, cursor, from, to) {
  const a = screen.project(from), b = screen.project(to);
  if (!a || !b) return null;
  const dx = b.x - a.x, dy = b.y - a.y;
  const along = clamp(((cursor.x - a.x) * dx + (cursor.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  const fraction = screen.perspective ? along * a.depth / ((1 - along) * b.depth + along * a.depth) : along;
  return pointOnRay({ origin: from, direction: subtract(to, from) }, fraction);
}

export function spatialFrameAim(screen, cursor, start, guides) {
  let best = null, nearest = 12;
  for (const end of guides) {
    const tip = screen.project(end);
    if (!tip) continue;
    const nearTip = Math.hypot(cursor.x - tip.x, cursor.y - tip.y) <= 10;
    const point = nearTip ? end : projectedSegmentAim(screen, cursor, start, end);
    if (!point || Math.hypot(point.x - start.x, point.y - start.y) < SPATIAL_MIN_MEMBER_LENGTH
      || screen.occluded(point)) continue;
    const p = screen.project(point);
    if (!p) continue;
    const distance = Math.hypot(cursor.x - p.x, cursor.y - p.y);
    if (distance < nearest) { best = point; nearest = distance; }
  }
  return best;
}

export function spatialOpeningAt(screen, cursor, openings) {
  const ray = screen.ray(cursor);
  let closest = null, depth = Infinity;
  for (const panel of openings) {
    const t = Math.min(...panel.faces.map(face => triangleDepth(ray, face)));
    if (t < depth && !screen.occluded(pointOnRay(ray, t))) {
      closest = panel;
      depth = t;
    }
  }
  return closest;
}

export function spatialPieceAt(screen, cursor, choices) {
  return spatialPiecesAt(screen, cursor, choices)[0];
}

export function spatialPiecesAt(screen, cursor, choices) {
  const ray = screen.ray(cursor);
  const hits = [];
  for (const choice of choices) {
    let point = choice.point;
    if (choice.surface) {
      point = screen.surfaceHit(ray, [choice.surface]);
    } else if (choice.member) {
      const { from, to } = choice.member;
      point = projectedSegmentAim(screen, cursor, from, to) ?? point;
    }
    if (!point || screen.occluded(point)) continue;
    const projected = screen.project(point);
    if (!projected) continue;
    const distance = Math.hypot(cursor.x - projected.x, cursor.y - projected.y);
    if (distance <= (choice.member ? 12 : 19)) hits.push({ ...choice, hitPoint: point, distance, depth: projected.depth });
  }
  return hits.sort((a, b) => a.depth - b.depth || a.distance - b.distance);
}

export function forestSpatialOrbit(focus, ground, yaw, inclination, distance) {
  const orbitInclination = Math.max(inclination, -0.65);
  const horizontal = Math.cos(orbitInclination);
  const offset = { x: Math.cos(yaw) * horizontal, y: Math.sin(yaw) * horizontal, z: Math.sin(orbitInclination) };
  const desired = pointOnRay({ origin: focus, direction: offset }, distance);
  const eye = { ...desired, z: Math.max(desired.z, (ground(desired.x, desired.y)?.z ?? -Infinity) + 10) };
  const vertical = focus.z - eye.z;
  // The eye stops at ground clearance while the lens can keep tilting upward.
  const pitch = Math.max(-inclination, Math.atan2(vertical, Math.hypot(focus.x - eye.x, focus.y - eye.y)));
  const heading = yaw + Math.PI;
  return {
    eye: [eye.x, eye.z, eye.y],
    forward: [Math.cos(heading) * Math.cos(pitch), Math.sin(pitch), Math.sin(heading) * Math.cos(pitch)],
    right: [-Math.sin(heading), 0, Math.cos(heading)],
    up: [-Math.cos(heading) * Math.sin(pitch), Math.cos(pitch), -Math.sin(heading) * Math.sin(pitch)]
  };
}

function perspectiveView(canvas, camera, dockHeight, origin, faces, focus, anchor) {
  const bounds = canvas.getBoundingClientRect();
  const world = ([x, z, y]) => ({ x: x + origin.x, y: y + origin.y, z });
  const eye = world(camera.eye);
  const scene = {
    pointer: pointerIn(bounds),
    perspective: !camera.orthographicHeight,
    project(point) {
      const p = projectCliffPoint(canvas, camera, dockHeight, [point.x - origin.x, point.z, point.y - origin.y]);
      return p && { x: p.x * bounds.width, y: p.y * bounds.height, depth: p.depth };
    },
    ray(p) {
      if (camera.orthographicHeight) {
        const { origin, direction } = orthographicRay(canvas, camera, dockHeight, p.x / bounds.width, p.y / bounds.height);
        return { origin: world(origin), direction: { x: direction[0], y: direction[2], z: direction[1] }, limit: camera.planFar ?? 1800 };
      }
      const direction = rayFromCliffPoint(canvas, camera, dockHeight, p.x / bounds.width, p.y / bounds.height);
      return { origin: eye, direction: { x: direction[0], y: direction[2], z: direction[1] }, limit: 650 };
    },
    surfaceHit,
    occluded(point) {
      if (camera.orthographicHeight) {
        const projected = scene.project(point);
        return Boolean(projected && solids.some(face => triangleDepth(scene.ray(projected), face) < projected.depth - 2));
      }
      const direction = subtract(point, eye);
      const ray = { origin: eye, direction, limit: 1 };
      return solids.some(face => triangleDepth(ray, face) < 0.98);
    }
  };
  const fade = new Set();
  for (const point of [focus, anchor].filter(Boolean)) {
    const projected = camera.orthographicHeight && scene.project(point);
    if (projected && point === focus) scene.pivot = projected;
    const ray = projected ? scene.ray(projected) : { origin: eye, direction: subtract(point, eye), limit: 1 };
    const depth = projected ? projected.depth - 2 : 0.98;
    for (const face of faces) if (triangleDepth(ray, face) < depth) fade.add(face.id);
  }
  const solids = faces.filter(face => !fade.has(face.id));
  return { scene, fade };
}

export function createForestSpatialView(api, canvas, ground, read, landscape, { ownerScene, ownerAvailable, ownerPlan = () => false } = {}) {
  const viewport = canvas.closest('[data-owner-forest-viewport]');
  const perspective = document.createElement('canvas');
  perspective.className = 'forest-cliff-viewport';
  perspective.setAttribute('aria-hidden', 'true');
  perspective.hidden = true;
  const overlay = document.createElement('canvas');
  overlay.className = 'forest-spatial-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.hidden = true;
  canvas.after(perspective, overlay);
  const context = overlay.getContext('2d');
  const opening = document.createElement('p');
  opening.className = 'forest-spatial-opening';
  opening.setAttribute('role', 'status');
  opening.textContent = 'Opening the clearing…';
  opening.hidden = Boolean(ownerScene);
  overlay.after(opening);

  const controls = document.createElement('div');
  controls.className = 'forest-spatial-view';
  controls.hidden = true;
  controls.innerHTML = `
    <button type="button" class="forest-view-trigger" aria-expanded="false" aria-controls="forest-view-options">
      <span class="forest-view-compass" aria-hidden="true"></span>
      <span>View</span><span class="forest-view-mode"></span>
    </button>
    <section id="forest-view-options" class="forest-view-options" aria-label="Camera controls" hidden>
      <p role="status" hidden></p>
      <div class="forest-view-setting" data-view-row="rotate"><span>Rotate</span></div>
      <div class="forest-view-setting" data-view-row="tilt"><span>Tilt</span></div>
      <div class="forest-view-setting" data-view-row="zoom"><span>Zoom</span></div>
    </section>`;
  viewport.append(controls);
  const trigger = controls.querySelector('.forest-view-trigger');
  const modeLabel = controls.querySelector('.forest-view-mode');
  const options = controls.querySelector('.forest-view-options');
  const status = options.querySelector('[role="status"]');
  const rows = [...options.querySelectorAll('[data-view-row]')];

  function showOptions(open, restoreFocus = false) {
    options.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (restoreFocus) trigger.focus({ preventScroll: true });
  }
  trigger.addEventListener('click', () => showOptions(options.hidden));
  viewport.addEventListener('pointerdown', event => {
    if (!controls.contains(event.target)) showOptions(false);
  });
  viewport.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || options.hidden) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    showOptions(false, true);
  }, { capture: true });

  let renderer, active = false, yaw = Math.PI / 2, inclination = 0.45;
  let distance = ownerScene ? OWNER_FOREST_ORBIT_DISTANCE : 140;
  let planYaw = ownerScene ? PLAN_YAW : Math.PI / 3, planZoom = 1, unavailableRenderer = false;
  let sceneryKey, painted = null, lastOwnerPlan = false;
  const showingOwnerScene = () => Boolean(!unavailableRenderer && ownerAvailable() && (active || ownerPlan()));

  const button = (row, text, label, action) => {
    const element = document.createElement('button');
    element.type = 'button'; element.textContent = text; element.setAttribute('aria-label', label);
    element.title = label;
    element.addEventListener('click', action);
    row.append(element);
  };
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.dataset.spatialViewToggle = '';
  toggle.className = 'forest-view-switch';
  options.prepend(toggle);
  toggle.addEventListener('click', () => {
    if (active) close();
    else {
      try {
        renderer ??= createCliffRenderer(perspective);
        if (!renderer || !context) throw new Error('Perspective unavailable');
        active = true;
        status.hidden = true;
        refresh();
      } catch {
        unavailable();
        if (ownerScene) return;
      }
    }
    showOptions(false, !ownerScene);
    if (ownerScene) api.focus();
  });

  const adjust = (turn = 0, tilt = 0, zoom = 0) => {
    if (!active) {
      planYaw = (planYaw + turn) % (Math.PI * 2);
      if (zoom) planZoom = clamp(planZoom * Math.exp(zoom / 170), 0.6, 1.7);
      if (turn || zoom) api.requestRender();
      return;
    }
    yaw = (yaw + turn) % (Math.PI * 2);
    inclination = clamp(inclination + tilt, -1.32, 1.32);
    distance = clamp(distance + zoom, 68, 315);
    api.requestRender();
  };
  const [rotate, tilt, zoom] = rows;
  button(rotate, '↶', 'Rotate left', () => adjust(-0.24));
  button(rotate, '↷', 'Rotate right', () => adjust(0.24));
  button(tilt, '↑', 'Look up', () => adjust(0, -0.17));
  button(tilt, '↓', 'Look down', () => adjust(0, 0.17));
  button(zoom, '−', 'Zoom out', () => adjust(0, 0, 22));
  button(zoom, '+', 'Zoom in', () => adjust(0, 0, -22));

  function refresh(render = true) {
    const plan = ownerScene && !unavailableRenderer && ownerPlan();
    modeLabel.textContent = active ? '3D' : plan ? 'Plan' : '2D';
    const label = active ? (plan ? 'Switch to plan' : 'Switch to 2D') : 'Switch to 3D';
    toggle.textContent = label;
    toggle.setAttribute('aria-label', label);
    toggle.hidden = unavailableRenderer;
    viewport.classList.toggle('forest-spatial-orbit', ownerScene ? showingOwnerScene() : !unavailableRenderer);
    for (const row of rows) {
      row.hidden = unavailableRenderer || !active && (row === tilt || !plan && (ownerScene || row === zoom));
    }
    if (render) api.requestRender();
  }
  refresh(false);

  function close() {
    if (!active) return;
    active = false; painted = null;
    refresh();
  }
  function unavailable() {
    unavailableRenderer = true;
    active = false;
    painted = null;
    perspective.hidden = overlay.hidden = true;
    opening.hidden = true;
    controls.hidden = false;
    refresh();
    status.textContent = ownerScene ? '3D view is unavailable. You can keep exploring in 2D.'
      : 'Perspective is unavailable. You can keep building in plan view.';
    status.hidden = false;
    if (ownerScene) showOptions(true);
  }
  perspective.addEventListener('webglcontextlost', unavailable);
  const overScene = target => target === canvas || target === viewport;
  viewport.addEventListener('contextmenu', event => {
    if (!unavailableRenderer && (!ownerScene || showingOwnerScene())
      && event.pointerType !== 'touch' && overScene(event.target)) event.preventDefault();
  });
  viewport.addEventListener('wheel', event => {
    if (unavailableRenderer || !active && !ownerPlan()
      || ownerScene && (!ownerAvailable() || api.state().walkingBlocked)
      || event.ctrlKey || !overScene(event.target)) return;
    const unit = event.deltaMode === 1 ? 5 : event.deltaMode === 2 ? 35 : 0.25;
    adjust(0, 0, clamp(event.deltaY * unit, -36, 36));
    event.preventDefault();
  }, { passive: false });

  return {
    contains: element => controls.contains(element),
    active: () => ownerScene ? showingOwnerScene() : active,
    canDrag: () => !unavailableRenderer,
    touchOrbit: () => active && showingOwnerScene(),
    pinch(ratio) {
      if (active && showingOwnerScene()) adjust(0, 0, distance / ratio - distance);
    },
    drag(dx, dy, event) {
      if (active || !ownerScene) return adjust(-dx * 0.008, dy * 0.007);
      if (!painted?.pivot) return;
      // Measure the signed angle swept about the projected focus, including HUD framing.
      const cursor = painted.pointer(event);
      const x = cursor.x - painted.pivot.x;
      const y = cursor.y - painted.pivot.y;
      const cross = x * dy - y * dx;
      const dot = (x - dx) * x + (y - dy) * y;
      // Limit sensitivity near the pivot, where crossing it could flip the view.
      const turn = Math.atan2(cross, Math.max(dot, 48 ** 2));
      adjust(-turn);
    },
    rotation: () => unavailableRenderer ? 0 : 270 + (active ? yaw : planYaw) * 180 / Math.PI,
    direction({ x, y }) {
      if (unavailableRenderer) return { x, y };
      const angle = active ? yaw : planYaw;
      return { x: x * Math.sin(angle) + y * Math.cos(angle), y: -x * Math.cos(angle) + y * Math.sin(angle) };
    },
    key(event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return false;
      if (ownerScene && !showingOwnerScene()) return false;
      if (unavailableRenderer) return false;
      const keys = { '[': [-0.17], ']': [0.17], PageUp: [0, -0.14], PageDown: [0, 0.14],
        ',': [0, 0, -22], '.': [0, 0, 22] };
      if (!Object.hasOwn(keys, event.key)) return false;
      const [, tilt, zoom] = keys[event.key];
      if (!active && (tilt || zoom && !ownerPlan())) return false;
      adjust(...keys[event.key]);
      return true;
    },
    projection: () => painted,
    pick(event) {
      if (!painted || !ownerScene || !showingOwnerScene()) return null;
      const bounds = perspective.getBoundingClientRect();
      return renderer.pick((event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height);
    },
    paint() {
      if (ownerScene) {
        const available = ownerAvailable();
        controls.hidden = !available;
        const visible = showingOwnerScene();
        viewport.classList.toggle('forest-spatial-orbit', visible);
        const plan = Boolean(ownerPlan());
        if (plan !== lastOwnerPlan) {
          lastOwnerPlan = plan;
          refresh(false);
        }
        if (!visible) {
          perspective.hidden = overlay.hidden = true;
          painted = null;
          return false;
        }
      }
      if (unavailableRenderer) return false;
      const { player, placements, terrain, playerMotion, reducedMotion, busy } = api.state();
      if (busy && !ownerScene) {
        // Saved positions resolve asynchronously. Keep the opening state on
        // screen until the camera can draw the first frame at the arrival point.
        if (!opening.hidden) return true;
        close();
        painted = null;
        perspective.hidden = overlay.hidden = true;
        return false;
      }
      const { geometry, record, anchor, seated, paint, panelPreview } = read();
      const position = seated ? { worldX: seated.x, worldY: seated.y, worldZ: seated.z } : player;
      const extent = landscape ? 1440 : 720;
      const groundWindow = ownerScene && ownerOrbitGroundWindow(position);
      const origin = groundWindow?.origin
        ?? { x: Math.round(position.worldX / 480) * 480, y: Math.round(position.worldY / 480) * 480 };
      const bounds = groundWindow?.bounds ?? { x: origin.x - extent, y: origin.y - extent, width: extent * 2, height: extent * 2 };
      const owner = ownerScene?.(bounds, placements);
      const traveler = owner?.traveler;
      const dialogueHeight = traveler?.dialogueHeight || 0;
      if (dialogueHeight && !options.hidden) showOptions(false);
      const groundHeight = (x, y) => terrain.reliefHeight({ worldX: x, worldY: y });
      const cameraGround = owner ? (x, y) => ({ z: terrain.elevation({ worldX: x, worldY: y, radius: 0 }) || groundHeight(x, y) }) : ground;
      const avatarElevation = position.worldZ ?? (owner ? terrain.elevation(position) || terrain.reliefHeight(position) : undefined);
      const focus = { x: position.worldX, y: position.worldY,
        z: (avatarElevation ?? ground?.(position.worldX, position.worldY)?.z ?? 0)
          + (owner ? OWNER_FOREST_ORBIT_FOCUS_HEIGHT : 24) };
      if (dialogueHeight) {
        focus.x = (focus.x + traveler.tansy.worldX) / 2;
        focus.y = (focus.y + traveler.tansy.worldY) / 2;
        focus.z = (avatarElevation + cameraGround(traveler.tansy.worldX, traveler.tansy.worldY).z) / 2 + 26;
      }
      const cameraDistance = dialogueHeight ? Math.max(distance, OWNER_FOREST_ORBIT_DISTANCE) : distance;
      let camera, planDockHeight;
      if (active) {
        camera = forestSpatialOrbit(focus, cameraGround, yaw, inclination, cameraDistance);
      } else if (ownerScene) {
        ({ camera, dockHeight: planDockHeight } = ownerPlanView(canvas, focus, cameraGround, planYaw, planZoom));
      } else {
        camera = forestSpatialOrbit(focus, cameraGround, planYaw, 0.85, 570);
        camera.orthographicHeight = canvas.clientHeight * 0.9;
      }
      camera.eye = [camera.eye[0] - origin.x, camera.eye[1], camera.eye[2] - origin.y];
      const cliff = {
        origin, step: SPATIAL_TERRAIN_STEP, limits: { left: -extent, right: extent, low: -extent, high: extent },
        world: (u, v) => ({ x: u + origin.x, y: v + origin.y }),
        local: ({ x, y }) => ({ u: x - origin.x, v: y - origin.y }),
        sample: (u, v) => owner ? groundHeight(origin.x + u, origin.y + v) : landscape ? landscape.elevation(origin.x + u, origin.y + v)
          : ground(origin.x + u, origin.y + v)?.z ?? 0
      };
      const edge = { natural: true, cliff };
      // A change in hints or tools should not move an endpoint under the pointer.
      try {
        renderer ??= createCliffRenderer(perspective);
        perspective.hidden = overlay.hidden = false;
        const dockHeight = dialogueHeight ? dialogueHeight + 8
          : planDockHeight ?? Math.min(perspective.clientHeight * 0.65, perspective.clientWidth < 700 ? 144 : 96);
        const { scene, fade } = perspectiveView(perspective, camera, dockHeight, origin, geometry.faces, focus, anchor);
        const key = JSON.stringify([origin, record.revision, owner?.key ?? placements.map(p => p.id), [...fade]]);
        if (key !== sceneryKey) {
          const rocks = owner?.terrain.rocks ?? (landscape ? [] : terrain.depthItems(bounds)
            .flatMap(item => item.rock ? [item.rock] : []));
          renderer.build(edge, 48, owner?.trees ?? (landscape?.writingTrees.length ? landscape.writingTrees : placements),
            rocks, api.worldSeed, owner?.pieces, owner?.structure, {
            members: geometry.members, panels: geometry.panels, benches: record.benches, fade, landscape, owner,
            ...(groundWindow ? { groundTiles: groundWindow.tiles, reliefHeight: terrain.reliefHeight } : {})
          });
          sceneryKey = key;
        }
        const motion = seated ? { ...playerMotion, facingRadians: forestBuildingFacing(seated.rotation), speed: 0 } : playerMotion;
        if (!renderer.render(edge, position, camera, { motion, sitting: Boolean(seated), reducedMotion },
          { elevationAt: terrain.elevation, ...owner?.actors, traveler, avatarElevation, panelPreview }, dockHeight)) {
          throw new Error('Perspective unavailable');
        }
        if (overlay.width !== perspective.width || overlay.height !== perspective.height) {
          overlay.width = perspective.width; overlay.height = perspective.height;
        }
        context.setTransform(overlay.width / perspective.clientWidth, 0, 0, overlay.height / perspective.clientHeight, 0, 0);
        context.clearRect(0, 0, perspective.clientWidth, perspective.clientHeight);
        painted = scene;
        paint?.(context, scene);
        opening.hidden = true;
        controls.hidden = false;
        return true;
      } catch { unavailable(); return false; }
    }
  };
}
