import { createRockyCliff, ROCKY_CLIFF_LAYOUTS, rockyCliffOverlaps } from './forest-rocky-cliff.js';
import { FOREST_ROCK_PALETTES } from './forest-environment.js';
import { amberClearingStone } from './forest-amber-clearing.js';
import { orchardRoad } from './forest-orchard.js';
import { outingBlocks, reservationsAllow, worldPoint } from './forest-orchard-outing.js';
import { terrainPointSegmentDistance } from './owner-forest-terrain.js';

export const ROCKY_EDGE_VERSION = 1;
const ROCKY_MOUND_VERSION = 2;
export const ROCKY_CLIFF_VERSION = 3;
export const ROCKY_EDGE_TURN_RADIUS = 84;
export const ROCKY_EDGE_BOUNDS = 1560;
const WALK_WIDTH = 13;
const GAP_HALF_WIDTH = 13.5;

export function rockyEdgeSeed(value) {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  return (hash ^ (hash >>> 13)) >>> 0;
}

export function validRockyEdge(site) {
  const cliff = site?.version === ROCKY_MOUND_VERSION || site?.version === ROCKY_CLIFF_VERSION;
  return site && Object.keys(site).length === (cliff ? 6 : 5)
    && (cliff ? Number.isSafeInteger(site.cliff) && site.cliff >= 0 && site.cliff < ROCKY_CLIFF_LAYOUTS
      : site.version === ROCKY_EDGE_VERSION)
    && Number.isInteger(site.offset) && site.offset >= 0 && site.offset <= 300
    && Number.isInteger(site.angle) && Math.abs(site.angle) >= 45 && Math.abs(site.angle) <= 135
    && Number.isInteger(site.distance) && site.distance >= 335 && site.distance <= 525
    && Number.isInteger(site.seed) && site.seed >= 0 && site.seed <= 0xffffffff;
}

export function rockyEdgeGeometry(layout, orchardSite, site) {
  const { fork, cairn, route } = orchardRoad(layout, orchardSite);
  const previous = route.at(-2);
  const heading = Math.atan2(fork.y - previous.y, fork.x - previous.x);
  const angle = heading + site.angle * Math.PI / 180;
  const turn = { x: fork.x - Math.cos(heading) * site.offset, y: fork.y - Math.sin(heading) * site.offset,
    label: 'Cart road' };
  const point = (along, across = 0) => ({
    x: turn.x + Math.cos(angle) * along - Math.sin(angle) * across,
    y: turn.y + Math.sin(angle) * along + Math.cos(angle) * across
  });
  const roll = (name, count) => rockyEdgeSeed(`${site.seed}:${name}`) % count;
  const bayDistance = 165;
  const bay = { ...point(bayDistance), label: 'Turnout' };
  const gap = { ...point(site.distance), label: 'Rock gap' };
  const approach = { ...point(site.distance - 62), label: 'Rock approach' };
  const clearing = point(site.distance + 76);
  const trailhead = { ...point(bayDistance + 32, 65), label: 'Trail by the turnout' };
  const shoulder = point(bayDistance - 72, 65);
  const sign = point(44, -30);
  const rockPaletteId = FOREST_ROCK_PALETTES[roll('palette', FOREST_ROCK_PALETTES.length)].id;
  const rocks = [-1, 1].flatMap(side => {
    const radius = 23 + roll(`radius:${side}`, 11);
    const main = { ...point(site.distance, side * (radius + GAP_HALF_WIDTH)), radius,
      height: 36 + roll(`height:${side}`, 28), variantId: 'mossy-outcrop', rockPaletteId };
    const size = 14 + roll(`scree:${side}`, 10);
    const shoulder = { ...point(site.distance + 27 + roll(`offset:${side}`, 28), side * (radius + 47)),
      radius: size, height: 19 + roll(`low:${side}`, 17), variantId: 'low', rockPaletteId };
    return [main, shoulder];
  });
  const road = [turn, bay];
  const approachLength = Math.min(440, Math.hypot(turn.x - previous.x, turn.y - previous.y));
  const drive = [{ x: turn.x - Math.cos(heading) * approachLength,
    y: turn.y - Math.sin(heading) * approachLength }, turn, bay];
  const walk = [turn, shoulder, trailhead, approach, gap, clearing];
  const reservations = [
    { a: turn, b: bay, width: 48 },
    ...road.map(p => ({ a: p, b: p, width: ROCKY_EDGE_TURN_RADIUS })),
    ...walk.slice(1).map((b, i) => ({ a: walk[i], b, width: WALK_WIDTH })),
    { a: clearing, b: clearing, width: 24 },
    ...rocks.map(p => ({ a: p, b: p, width: p.radius }))
  ];
  const cliff = site.version >= ROCKY_MOUND_VERSION
    ? createRockyCliff(clearing, angle, site.cliff, site.seed, site.version === ROCKY_CLIFF_VERSION ? 'basin' : 'mound') : null;
  return { trunk: route, drive, road, walk, bay, turn, trailhead, gap, clearing, sign, rocks, reservations, cliff,
    cairn, amberStone: amberClearingStone(layout.route),
    solids: rocks.map(rock => worldPoint(rock, rock.radius)) };
}

export const rockyEdgePlacementAllowed = (edge, point, radius) => reservationsAllow(edge.reservations, point, radius)
  && !rockyCliffOverlaps(edge.cliff, worldPoint(point, radius));

// Cover the relief when a later terrain activation freezes existing geography.
export function rockyCliffTerrainProtections(cliff) {
  if (!cliff) return [];
  const { left, right, low, high } = cliff.limits;
  const protections = [];
  for (let u = left; u <= right; u += 48) {
    for (let v = low; v <= high; v += 48) protections.push({ ...cliff.world(u, v), radius: 41 });
  }
  return protections;
}
export const rockyEdgeBlocks = (edge, disc, from) => outingBlocks(edge.solids, disc, from);

// Both directions use the same physical trail. A point near a bend aims at that
// bend until close enough to continue on its next leg.
export function rockyEdgeWaypoint(points, player) {
  const p = { x: player.worldX, y: player.worldY };
  let closest = Infinity, next = 0;
  for (let i = 1; i < points.length; i++) {
    const distance = terrainPointSegmentDistance(p, points[i - 1], points[i]);
    if (distance <= closest) {
      closest = distance;
      next = i;
    }
  }
  if (next === 1 && closest > 28
    && Math.hypot(p.x - points[0].x, p.y - points[0].y) <= closest + 0.01) next = 0;
  while (next < points.length - 1 && Math.hypot(p.x - points[next].x, p.y - points[next].y) < 8) next++;
  return next === points.length - 1 ? null : { ...worldPoint(points[next]), label: points[next].label };
}

export function rockyEdgeOnBranch(edge, player) {
  const p = { x: player.worldX, y: player.worldY };
  const along = (p.x - edge.turn.x) * (edge.bay.x - edge.turn.x) + (p.y - edge.turn.y) * (edge.bay.y - edge.turn.y);
  return along > 28 * Math.hypot(edge.bay.x - edge.turn.x, edge.bay.y - edge.turn.y)
    && [edge.road, [...edge.walk, ...(edge.cliff?.path || [])]].some(path => path.slice(1).some((b, i) =>
      terrainPointSegmentDistance(p, path[i], b) < 70));
}
