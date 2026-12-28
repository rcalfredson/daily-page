// A support answers height at a point. Terrain can supply that function without a mesh.
export const GROUND_SUPPORT = 'ground';
export const SPACE_BODY_HEIGHT = 36;
const EPSILON = 0.001;
const at = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
export const spaceDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const feetInSpace = player => ({ x: player.worldX, y: player.worldY, z: player.worldZ ?? 0,
  support: player.support ?? GROUND_SUPPORT, radius: player.radius ?? 12 });

export function triangleGeometry(id, corners) {
  const [a, b, c] = corners;
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const ac = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
  const normal = { x: ab.y * ac.z - ab.z * ac.y, y: ab.z * ac.x - ab.x * ac.z, z: cross(a, b, c) };
  const magnitude = Math.hypot(normal.x, normal.y, normal.z);
  return magnitude >= EPSILON ? { id, corners, normal, area: magnitude / 2 } : null;
}

export function triangleSupport(id, corners) {
  const [a, b, c] = corners;
  const determinant = cross(a, b, c);
  if (Math.abs(determinant) < EPSILON) return null;
  const dx = ((b.z - a.z) * (c.y - a.y) - (c.z - a.z) * (b.y - a.y)) / determinant;
  const dy = ((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) / determinant;
  const plane = (x, y) => a.z + (x - a.x) * dx + (y - a.y) * dy;
  return {
    id, corners, slope: Math.hypot(dx, dy), plane,
    height(x, y) {
      const p = { x, y };
      return corners.every((corner, i) => cross(corner, corners[(i + 1) % 3], p) * Math.sign(determinant) >= -EPSILON)
        ? plane(x, y) : null;
    }
  };
}

export function supportsIntersect(a, b) {
  // Clip the two horizontal outlines. Height difference is linear over the resulting polygon.
  let polygon = a.corners;
  const sign = Math.sign(cross(...b.corners));
  for (const [i, start] of b.corners.entries()) {
    const end = b.corners[(i + 1) % 3];
    const input = polygon;
    polygon = [];
    for (const [j, point] of input.entries()) {
      const next = input[(j + 1) % input.length];
      const d = sign * cross(start, end, point), e = sign * cross(start, end, next);
      if (d >= 0) polygon.push(point);
      if ((d >= 0) !== (e >= 0)) polygon.push(at(point, next, d / (d - e)));
    }
  }
  const area = polygon.slice(2).reduce((sum, p, i) => sum + cross(polygon[0], polygon[i + 1], p), 0);
  if (Math.abs(area) < EPSILON) return false;
  const differences = polygon.map(p => a.plane(p.x, p.y) - b.plane(p.x, p.y));
  return Math.min(...differences) < 3 && Math.max(...differences) > -3;
}

export function memberBlocksBody({ from, to, radius: thickness = 3 }, { x, y, z, radius, height }) {
  const dz = to.z - from.z;
  const low = z + 4 - thickness, high = z + height + thickness;
  if (Math.max(from.z, to.z) <= low || Math.min(from.z, to.z) >= high) return false;
  const bounds = dz ? [(low - from.z) / dz, (high - from.z) / dz].sort((a, b) => a - b) : [0, 1];
  const dx = to.x - from.x, dy = to.y - from.y;
  const t = ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy || 1);
  const p = at(from, to, Math.min(1, bounds[1], Math.max(0, bounds[0], t)));
  return Math.hypot(x - p.x, y - p.y) < radius + thickness;
}

function footprint(x, y, radius) {
  return [{ x, y }, ...Array.from({ length: 8 }, (_, index) => ({
    x: x + Math.cos(index * Math.PI / 4) * radius,
    y: y + Math.sin(index * Math.PI / 4) * radius
  }))];
}

// Clip a steep face to the body's height before testing its footprint.
// This also covers vertical walls whose projection is just a line.
function barrierBlocksBody({ corners }, { x, y, z, height, radius }) {
  let polygon = corners;
  for (const level of [z + 4, z + height]) {
    const input = polygon;
    polygon = [];
    for (const [i, a] of input.entries()) {
      const b = input[(i + 1) % input.length];
      const inside = p => level === z + 4 ? p.z > level : p.z < level;
      if (inside(a)) polygon.push(a);
      if (inside(a) !== inside(b)) polygon.push(at(a, b, (level - a.z) / (b.z - a.z)));
    }
    if (!polygon.length) return false;
  }
  let positive = false, negative = false;
  for (const [i, a] of polygon.entries()) {
    const b = polygon[(i + 1) % polygon.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(a.x + dx * t - x, a.y + dy * t - y) < radius + 1) return true;
    const side = cross(a, b, { x, y });
    if (side > 0) positive = true;
    if (side < 0) negative = true;
  }
  return positive !== negative;
}

export function createForestSpace({ ground, surfaces = [], barriers = [], members = [], objects = [], obstacles = [] }) {
  const supports = new Map(surfaces.map(surface => [surface.id, surface]));
  const terrainHeight = (x, y) => {
    const sample = ground(x, y);
    return sample?.walkable === false ? null : sample?.z ?? null;
  };
  const elevation = (support, x, y) => support === GROUND_SUPPORT ? terrainHeight(x, y)
    : supports.get(support)?.height(x, y) ?? null;
  const bodyClear = (body, ignore) => {
    const { x, y, z, radius, height } = body;
    const supportingPlane = supports.get(body.support)?.plane;
    if (barriers.some(face => barrierBlocksBody(face, body))) return false;
    if (members.some(member => {
      // A frame laid in the walking surface is underfoot, including at ramp seams.
      if (supportingPlane && [member.from, member.to].every(p => Math.abs(supportingPlane(p.x, p.y) - p.z) <= 1)) return false;
      return memberBlocksBody(member, body);
    })) return false;
    let samples;
    if (surfaces.some(surface => {
      const plane = surface.plane(x, y);
      if (Math.abs(plane - z) <= 2) return false;
      // Just beyond a sloped toe the heel can still overlap the incline.
      // Compare the step to the actual edge, not a point uphill behind it.
      if (surface.stepHeight && surface.slope && body.support === GROUND_SUPPORT) {
        const toe = Math.min(...surface.corners.map(c => c.z));
        if (plane <= toe && z >= toe - surface.stepHeight) return false;
      }
      samples ??= footprint(x, y, radius);
      return samples.some(p => {
        const h = surface.height(p.x, p.y);
        // Only sample terrain where a panel actually overlaps the body.
        if (h === null || h <= z + 4 || h >= z + height + 2) return false;
        const floor = body.support === GROUND_SUPPORT ? ground(p.x, p.y)?.z : supportingPlane?.(p.x, p.y);
        return floor == null || Math.abs(h - floor) > (surface.stepHeight || 3);
      });
    })) return false;
    return [...obstacles, ...objects].every(other => other.id === ignore
      || z >= other.z + other.height || z + height <= other.z
      || Math.hypot(x - other.x, y - other.y) >= radius + other.radius);
  };
  function nextStep(from, x, y, ignore) {
    const distance = Math.hypot(x - from.x, y - from.y);
    const candidates = [];
    for (const id of new Set([from.support, GROUND_SUPPORT, ...supports.keys()])) {
      const z = elevation(id, x, y);
      // Allow a single small lip only when changing onto or off a foundation.
      const lip = id === from.support ? 0 : Math.max(supports.get(id)?.stepHeight || 0, supports.get(from.support)?.stepHeight || 0);
      if (z === null || (id !== GROUND_SUPPORT && supports.get(id).slope > 0.65)
        || Math.abs(z - from.z) > Math.max(lip, distance * 0.65 + 0.4)) continue;
      candidates.push({ ...from, x, y, z, support: id });
    }
    // Step up a reachable incline at its toe rather than walking into its underside.
    candidates.sort((a, b) => b.z - a.z);
    for (const next of candidates) {
      if (bodyClear({ ...next, height: SPACE_BODY_HEIGHT }, ignore)) return next;
    }
    return null;
  }
  function traverse(from, x, y, ignore) {
    let position = from;
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / 2));
    for (let i = 1; i <= steps; i++) {
      position = nextStep(position, from.x + (x - from.x) * i / steps, from.y + (y - from.y) * i / steps, ignore);
      if (!position) return null;
    }
    return position;
  }
  function place({ x, y, support, radius, height }, ignore) {
    const z = elevation(support, x, y);
    if (z === null || support !== GROUND_SUPPORT && supports.get(support)?.slope > 0.08) return null;
    if (!footprint(x, y, radius).every(p => support === GROUND_SUPPORT
      ? Math.abs((ground(p.x, p.y)?.z ?? Infinity) - z) <= 2 && ground(p.x, p.y)?.placeable
      : surfaces.some(s => s.slope <= 0.08 && Math.abs((s.height(p.x, p.y) ?? Infinity) - z) <= 2))) return null;
    const pose = { x, y, z, support, radius, height };
    return bodyClear(pose, ignore) ? pose : null;
  }
  function approach(from, to, reach, ignore) {
    if (spaceDistance(from, to) > reach) return null;
    const arrived = traverse(from, to.x, to.y, ignore);
    return arrived && Math.abs(arrived.z - to.z) <= 2 ? arrived : null;
  }
  return { elevation, bodyClear, traverse, place, approach };
}
