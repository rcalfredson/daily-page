import { sampleOwnerForestEnvironment } from '../../public/js/owner-forest-environment.js';
import { amberClearingStone } from '../../public/js/forest-amber-clearing.js';
import { orchardPlacementAllowed, orchardTrees, orchardRoad } from '../../public/js/forest-orchard.js';
import { outingPlacementAllowed, provisionerSite, reservationsAllow, villageReservations, walledOrchardSite, worldPoint } from '../../public/js/forest-orchard-outing.js';
import { ROCKY_CLIFF_LAYOUTS, rockyCliffOverlaps, rockyCliffWalkAllowed } from '../../public/js/forest-rocky-cliff.js';
import { ROCKY_CLIFF_VERSION, ROCKY_EDGE_VERSION, rockyEdgeGeometry, rockyEdgePlacementAllowed, rockyEdgeSeed,
  rockyEdgeBlocks } from '../../public/js/forest-rocky-edge.js';
import { homePlacementAllowed } from '../../public/js/forest-home-reservations.js';
import { cartFootprint, cartPoseClear, cartDismount, cartSweepClear, discIntersectsRectangle } from '../../public/js/forest-cart-motion.js';
import { constructionHomeFootprint, DEFAULT_CART_DESIGN } from '../../public/js/forest-construction-design.js';
import { terrainPointSegmentDistance } from '../../public/js/owner-forest-terrain.js';

function walkClear(path, clear) {
  return path.slice(1).every((b, i) => {
    const a = path[i], steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2);
    for (let j = 0; j <= steps; j++) {
      if (!clear(worldPoint({ x: a.x + (b.x - a.x) * j / steps, y: a.y + (b.y - a.y) * j / steps }, 11))) return false;
    }
    return true;
  });
}

export function planRockyCliff(record, worldSeed, land) {
  return planRockyEdge(record, worldSeed, land, true);
}

export function planRockyEdge(record, worldSeed, land, withCliff = false) {
  const { layout, orchard, village, parking } = record;
  const { fork, cairn, branches, route } = orchardRoad(layout, orchard.site);
  const before = route.at(-2);
  const approachLength = Math.hypot(fork.x - before.x, fork.y - before.y);
  const roadHeading = Math.atan2(fork.y - before.y, fork.x - before.x);
  const stall = provisionerSite(layout, orchard.outing.provisionerSide);
  const house = constructionHomeFootprint(layout.home, record.homeDesign);
  const wall = walledOrchardSite(layout, orchard.site, orchard.outing.spurLength);
  const throughRoads = [...route.slice(1).map((end, i) => [route[i], end]),
    ...branches.map(({ apron }) => [fork, apron]), [wall.fork, wall.apron]];
  const built = [...stall.solids, ...wall.solids].map(p => ({ x: p.worldX, y: p.worldY, radius: p.radius }));
  const obstacles = [...land.obstacles, ...built, { ...cairn, radius: 16 },
    { ...amberClearingStone(layout.route), radius: 27 },
    ...branches.map(({ tree }) => ({ ...tree, radius: 16 })),
    ...orchardTrees(orchard).map(({ point }) => ({ ...point, radius: 16 }))];
  const hearth = village ? villageReservations(layout, village.provisionerSide, true) : [];
  const clear = p => land.terrainAt(p).walkable && !discIntersectsRectangle(p, house) && obstacles.every(o =>
    Math.hypot(p.worldX - o.x, p.worldY - o.y) > p.radius + o.radius);
  const siteClear = rock => homePlacementAllowed(layout, { ...rock, writer: 'garden' })
    && orchardPlacementAllowed(layout, orchard, rock, rock.radius)
    && outingPlacementAllowed(layout, orchard, rock, rock.radius)
    && reservationsAllow(hearth, rock, rock.radius);
  const fitCliff = site => {
    const alternatives = Array.from({ length: ROCKY_CLIFF_LAYOUTS - 1 },
      (_, i) => 1 + ((i + site.seed) % (ROCKY_CLIFF_LAYOUTS - 1)));
    for (const cliffChoice of new Set([site.cliff ?? 0, 0, ...alternatives])) {
      const versioned = { ...site, version: ROCKY_CLIFF_VERSION, cliff: cliffChoice };
      const edge = rockyEdgeGeometry(layout, orchard.site, versioned);
      const { cliff } = edge;
      if (rockyCliffOverlaps(cliff, { ...parking, radius: 110 })
        || [...obstacles, ...edge.rocks].some(p => rockyCliffOverlaps(cliff, worldPoint(p, p.radius + 8)))) continue;
      if (cliffFits(cliff, land, siteClear)) return versioned;
    }
    return null;
  };
  // Existing trail, turnout and rock coordinates stay fixed on an upgrade.
  if (withCliff && record.rockyEdge) return fitCliff(record.rockyEdge);
  const seed = rockyEdgeSeed(`${worldSeed}:rocky-edge:${ROCKY_EDGE_VERSION}`);
  const angles = [50, 62, 78, 94, 110, 126].flatMap(angle => [-angle, angle]);
  const candidates = [0, 108, 184, 268].filter(offset => offset < approachLength - 85)
    .flatMap(offset => angles.flatMap(angle => [350, 430, 510].map(distance => {
      const form = rockyEdgeSeed(`${seed}:${offset}:${angle}:${distance}`);
      return { version: ROCKY_EDGE_VERSION, offset, angle: angle + form % 11 - 5,
        distance: distance + form % 25 - 12, seed: form };
    }))).sort((a, b) => a.seed - b.seed);
  for (const site of candidates) {
    const edge = rockyEdgeGeometry(layout, orchard.site, site);
    if (sampleOwnerForestEnvironment({ worldSeed, worldX: Math.round(edge.gap.x),
      worldY: Math.round(edge.gap.y) }).habitatId !== 'rocky-edge'
      || !rockyEdgePlacementAllowed(edge, { x: parking.worldX, y: parking.worldY }, 84)) continue;
    // Leave the existing through road usable with a cart in the turn-out.
    if (throughRoads.some(([a, b]) => terrainPointSegmentDistance(edge.bay, a, b) < 115)) continue;
    if (!edge.rocks.every(rock => siteClear(rock)
      && obstacles.every(o => Math.hypot(rock.x - o.x, rock.y - o.y) > rock.radius + o.radius)
      && rockGroundClear(rock, land))) continue;
    const branchClear = p => clear(p) && !rockyEdgeBlocks(edge, p);
    const heading = Math.atan2(edge.bay.y - edge.turn.y, edge.bay.x - edge.turn.x);
    const design = DEFAULT_CART_DESIGN;
    const start = { ...worldPoint(edge.turn), heading, design }, end = { ...worldPoint(edge.bay), heading, design };
    const opposite = angle => Math.atan2(-Math.sin(angle), -Math.cos(angle));
    const exit = cartDismount(end, branchClear);
    const parked = cartFootprint(end);
    const clearOnFoot = p => branchClear(p) && parked.every(d =>
      Math.hypot(p.worldX - d.worldX, p.worldY - d.worldY) > p.radius + d.radius);
    if (!exit || !cartPoseClear(end, branchClear)
      || !walkClear(edge.walk, clearOnFoot)
      || !walkClear([{ x: exit.worldX, y: exit.worldY }, edge.trailhead], clearOnFoot)
      || !cartSweepClear({ ...start, heading: roadHeading }, start, branchClear)
      || !cartSweepClear(start, end, branchClear)
      || !cartSweepClear(end, { ...end, heading: opposite(heading) }, branchClear)
      || !cartSweepClear({ ...end, heading: opposite(heading) }, { ...start, heading: opposite(heading) }, branchClear)
      || !cartSweepClear({ ...start, heading: opposite(heading) }, { ...start, heading: opposite(roadHeading) }, branchClear)) continue;
    if (!withCliff) return site;
    const versioned = fitCliff(site);
    if (versioned) return versioned;
  }
  return null;
}

function rockGroundClear(rock, land) {
  // The terrain sampler accepts at most a 24-unit body. Overlapping smaller
  // samples cover the rock's footprint and keep it off water and bridge decks.
  for (let x = -rock.radius; x <= rock.radius + 8; x += 12) {
    for (let y = -rock.radius; y <= rock.radius + 8; y += 12) {
      if (Math.hypot(x, y) > rock.radius + 9) continue;
      if (!land.terrainAt(worldPoint({ x: rock.x + x, y: rock.y + y }, 9)).placeable) return false;
    }
  }
  return true;
}

function cliffFits(cliff, land, siteClear) {
  const { left, right, low, high } = cliff.limits;
  for (let u = left; u <= right; u += 12) {
    for (let v = low; v <= high; v += 12) {
      const p = cliff.world(u, v);
      if (!siteClear({ ...p, radius: 11 })) return false;
      const ground = land.terrainAt(worldPoint(p, 11));
      // Keep the rim trail clear. The basin can contain natural scatter but must
      // fit around existing water, banks, bridge approaches and authored objects.
      if (ground.surface === 'boulder') {
        if (cliff.path.some(point => Math.hypot(point.x - p.x, point.y - p.y) < 42)) return false;
      } else if (!ground.placeable) return false;
    }
  }
  return walkClear([cliff.origin, ...cliff.path], p => land.terrainAt(p).walkable && rockyCliffWalkAllowed(cliff, p, p));
}
