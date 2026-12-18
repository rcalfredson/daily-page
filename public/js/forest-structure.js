// Coordinates use the owner forest's horizontal x/y convention, with z reserved for elevation.
import { OWNER_FOREST_COORDINATE_LIMIT } from './owner-forest-scene.js';
export const POST_HEIGHTS = [48, 66, 84];
export const POST_RADIUS = 5;
export const STRUCTURE_REACH = 150;
export const STRUCTURE_TIMBER = 120;
export const STRUCTURE_COST = Object.freeze({ post: 2, covering: 3 });
export const STRUCTURE_MAX_SPAN = 200;
export const STRUCTURE_LIMIT = 40;
export const structureTimber = (pieces = []) => pieces.reduce((sum, piece) => sum + piece.cost, 0);
export const validStructureFooting = (x, y) => [x, y].every(value => Number.isSafeInteger(value)
  && Math.abs(value) <= OWNER_FOREST_COORDINATE_LIMIT - 256);
const MAX_EDGE = 140;
const MIN_EDGE = 28;

export function structureAttachment(pieces, ref) {
  const post = pieces.find(piece => piece.id === ref.pieceId && piece.kind === 'post');
  if (!post || ref.point !== 'top') return null;
  const { x, y, z } = post.footing;
  return { x, y, z: z + post.height };
}

export function coveringCorners(pieces, covering) {
  return covering.attachments.map(ref => structureAttachment(pieces, ref));
}

export function coveringEdges(corners, maxSpan = MAX_EDGE) {
  if (corners.length < 2) return [];
  return (corners.length === 2 ? corners.slice(0, 1) : corners).map((point, from) => {
    const to = (from + 1) % corners.length, end = corners[to];
    const length = Math.hypot(point.x - end.x, point.y - end.y, point.z - end.z);
    return { from, to, length, limit: length > maxSpan ? 'long' : length < MIN_EDGE ? 'short' : null };
  });
}

function axes(triangle) {
  return triangle.map((a, index) => {
    const b = triangle[(index + 1) % 3];
    return { x: b.y - a.y, y: a.x - b.x };
  });
}

function overlaps(a, b) {
  return [...axes(a), ...axes(b)].every(axis => {
    const project = points => points.map(p => p.x * axis.x + p.y * axis.y);
    const pa = project(a), pb = project(b);
    return Math.min(Math.max(...pa), Math.max(...pb)) > Math.max(Math.min(...pa), Math.min(...pb));
  });
}

export function insideCovering(point, corners) {
  const sides = axes(corners).map((axis, index) =>
    (point.x - corners[index].x) * axis.x + (point.y - corners[index].y) * axis.y);
  return sides.every(value => value >= 0) || sides.every(value => value <= 0);
}

function edgeDistance(point, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t);
}

export function intersectsCovering(point, corners, radius) {
  // A vertical panel projects to a finite line, with no interior.
  const [a, b, c] = corners;
  const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  return Math.abs(area) > 0.001 && insideCovering(point, corners)
    || corners.some((a, index) => edgeDistance(point, a, corners[(index + 1) % 3]) <= radius);
}

export function structureClear(pieces = [], { worldX: x, worldY: y, radius }, { postsOnly = false } = {}) {
  return pieces.every(piece => piece.kind === 'post'
    ? Math.hypot(x - piece.footing.x, y - piece.footing.y) > radius + POST_RADIUS
    : postsOnly || !intersectsCovering({ x, y }, coveringCorners(pieces, piece), radius));
}

export function coveringFootprint(corners, step = 10, radius = 8) {
  const points = [];
  const minX = Math.min(...corners.map(p => p.x)), maxX = Math.max(...corners.map(p => p.x));
  const minY = Math.min(...corners.map(p => p.y)), maxY = Math.max(...corners.map(p => p.y));
  for (let x = minX; x <= maxX + step; x += step) {
    for (let y = minY; y <= maxY + step; y += step) {
      if (intersectsCovering({ x, y }, corners, radius)) points.push({ x, y, radius });
    }
  }
  return points;
}

export function coveringProblem(pieces, covering, land, maxSpan) {
  const corners = coveringCorners(pieces, covering);
  if (corners.some(point => !point) || new Set(covering.attachments.map(ref => ref.pieceId)).size !== 3) {
    return 'Choose three different post tops.';
  }
  const edges = coveringEdges(corners, maxSpan);
  const blocked = edges.find(edge => edge.limit);
  if (blocked) {
    const label = [blocked.from + 1, blocked.to + 1].sort().join(' and ');
    return blocked.limit === 'long'
      ? `Corners ${label} are too far apart. Bring them closer together.`
      : `Corners ${label} are too close. Leave more room between them.`;
  }
  const [a, b, c] = corners;
  const areaTwice = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  if (areaTwice < Math.max(...edges.map(edge => edge.length)) * 20) return 'Spread the posts out to give the covering room.';
  if (pieces.some(piece => piece.kind === 'covering' && piece.id !== covering.id
    && overlaps(corners, coveringCorners(pieces, piece)))) {
    return 'This covering would overlap another one.';
  }
  if (pieces.some(piece => piece.kind === 'post' && !covering.attachments.some(ref => ref.pieceId === piece.id)
    && intersectsCovering(piece.footing, corners, POST_RADIUS))) {
    return 'There is another post inside this covering.';
  }
  if (land && !coveringFootprint(corners).every(land)) {
    return 'The covering needs to clear trees, rocks, water and other construction.';
  }
  return '';
}

export function postProblem(pieces, footing, land) {
  if (!land({ ...footing, radius: POST_RADIUS })) return 'Choose clear, dry ground for the post.';
  if (pieces.some(piece => piece.kind === 'post'
    ? Math.hypot(piece.footing.x - footing.x, piece.footing.y - footing.y) < POST_RADIUS * 2 + 3
    : intersectsCovering(footing, coveringCorners(pieces, piece), POST_RADIUS))) {
    return 'Leave room beside the existing structure.';
  }
  return '';
}

export function planPostMove(pieces, id, footing, height, land, maxSpan) {
  const post = pieces.find(piece => piece.id === id && piece.kind === 'post');
  if (!post) return { problem: 'Choose a post to move.', pieces, coverings: [] };
  const coverings = pieces.filter(piece => piece.attachments?.some(ref => ref.pieceId === id));
  const next = pieces.map(piece => piece === post ? { ...post, footing, height } : piece);
  let problem = postProblem(pieces.filter(piece => piece !== post && !coverings.includes(piece)), footing, land);
  if (!problem) {
    for (const covering of coverings) {
      problem = coveringProblem(next, covering, land, maxSpan);
      if (problem) break;
    }
  }
  return { problem, pieces: next, coverings };
}

export function editStructure(state, command, land, maxSpan) {
  const { pieces, timber, revision } = state;
  const { action, id } = command;
  const previous = pieces.find(piece => piece.id === id);
  const reject = problem => ({ problem });
  if (action === 'pack' || action === 'move') {
    if (!previous) return reject('That piece is already gone.');
  }
  if (action === 'pack') {
    if (pieces.some(piece => piece.attachments?.some(ref => ref.pieceId === id))) {
      return reject('Pack the attached coverings before packing this post.');
    }
    return { pieces: pieces.filter(piece => piece !== previous), timber: timber + previous.cost, revision: revision + 1 };
  }
  if (action === 'move' && previous.kind !== 'post') return reject('Choose a post to move.');
  if (action !== 'move' && previous) return reject('That piece already exists.');
  if (action !== 'move' && pieces.length >= STRUCTURE_LIMIT) return reject('Pack a piece to make room for more.');
  let piece;
  if (action === 'post' || action === 'move') {
    const { x, y, height } = command;
    if (!validStructureFooting(x, y)
      || !POST_HEIGHTS.includes(height)) return reject('Choose a valid footing and height.');
    // The kit uses flat buildable land. Bridges and terrain relief are outside this kit.
    const footing = { x, y, z: 0 };
    if (action === 'move') {
      const plan = planPostMove(pieces, id, footing, height, land, maxSpan);
      return plan.problem ? reject(plan.problem) : { pieces: plan.pieces, timber, revision: revision + 1 };
    }
    const problem = postProblem(pieces, footing, land);
    if (problem) return reject(problem);
    piece = { id, kind: 'post', footing, height, cost: STRUCTURE_COST.post };
  } else if (action === 'covering') {
    const { attachments } = command;
    if (!Array.isArray(attachments) || attachments.length !== 3
      || !attachments.every(ref => ref?.point === 'top' && typeof ref.pieceId === 'string')) {
      return reject('Choose three post tops.');
    }
    piece = { id, kind: 'covering', attachments: attachments.map(({ pieceId, point }) => ({ pieceId, point })), cost: STRUCTURE_COST.covering };
    const problem = coveringProblem(pieces, piece, land, maxSpan);
    if (problem) return reject(problem);
  } else return reject('Choose a piece to build or pack.');
  if (timber < piece.cost) return reject('You need more timber.');
  return { pieces: [...pieces, piece], timber: timber - piece.cost, revision: revision + 1 };
}
