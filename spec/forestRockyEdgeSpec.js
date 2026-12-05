import { planRockyCliff, planRockyEdge } from '../server/services/forestRockyEdgePlanner.js';
import { homesteadPlacementAllowed } from '../server/services/forestHomesteadStore.js';
import { queryOwnerTerrain, sampleOwnerTerrain } from '../public/js/owner-forest-terrain-authority.js';
import { ROCKY_CLIFF_VERSION, rockyEdgeBlocks, rockyEdgeGeometry, rockyEdgeWaypoint, validRockyEdge } from '../public/js/forest-rocky-edge.js';
import { sampleOwnerForestEnvironment } from '../public/js/owner-forest-environment.js';
import { DEFAULT_CART_DESIGN, DEFAULT_HOME_DESIGN } from '../public/js/forest-construction-design.js';
import { cartDismount, cartPoseClear, cartSweepClear, stepForestCart } from '../public/js/forest-cart-motion.js';
import { rockyCliffHeight, rockyCliffOverlaps, rockyCliffWalkAllowed } from '../public/js/forest-rocky-cliff.js';
import { rockyEdgeInPerspectiveArea } from '../public/js/forest-cliff-view.js';
import { cliffCartSeat, paintCliffCart, paintCliffMallow } from '../public/js/forest-cliff-vehicle.js';
import { cliffAvatarFacing, softenCliffAvatarInk } from '../public/js/forest-cliff-avatar.js';
import { forestCliffCamera } from '../public/js/forest-cliff-renderer.js';
import { worldPoint } from '../public/js/forest-orchard-outing.js';

const parking = { x: 400, y: 90 };
const record = {
  layout: { version: 1, home: { x: 400, y: 0 }, parking, approach: [{ x: 0, y: 90 }, parking],
    route: [parking, { x: 1600, y: 90 }, { x: 1600, y: 990 }] },
  parking: { worldX: 400, worldY: 90, heading: 0 }, homeDesign: DEFAULT_HOME_DESIGN,
  orchard: { site: { version: 2, forkDistance: 840, branchDistances: [490, 490],
    plots: [{ x: 525, y: -54 }, { x: 275, y: -54 }] }, stages: ['undiscovered', 'undiscovered'],
  outing: { version: 1, provisionerSide: -1, spurLength: 580 } }
};
const seedA = 'rocky-edge-review-0', seedB = 'rocky-edge-review-3';
const geometry = site => rockyEdgeGeometry(record.layout, record.orchard.site, site);
function ground(seed, generationVersion = 4) {
  const terrain = queryOwnerTerrain({ seed, generationVersion, bounds: { minX: 640, maxX: 2560, minY: 870, maxY: 2790 } });
  return { obstacles: [], terrainAt: p => sampleOwnerTerrain(terrain, { x: p.worldX, y: p.worldY }, p.radius) };
}

describe('procedural rocky edge', () => {
  it('repeats the saved form and varies angle, arrangement and heights across terrain-enabled seeds', () => {
    const first = planRockyEdge(record, seedA, ground(seedA));
    const second = planRockyEdge(record, seedB, ground(seedB));
    expect(validRockyEdge(first)).toBeTrue();
    expect(validRockyEdge(second)).toBeTrue();
    expect(first).toEqual(planRockyEdge(record, seedA, ground(seedA)));
    expect(first.angle).not.toBe(second.angle);
    expect(geometry(first).rocks.map(p => p.height)).not.toEqual(geometry(second).rocks.map(p => p.height));
    expect(geometry(first)).toEqual(geometry(JSON.parse(JSON.stringify(first))));
    const { gap } = geometry(first);
    expect(sampleOwnerForestEnvironment({ worldSeed: seedA, worldX: Math.round(gap.x),
      worldY: Math.round(gap.y) }).habitatId).toBe('rocky-edge');
    expect(validRockyEdge(planRockyEdge(record, seedA, ground(seedA, 3)))).toBeTrue();
  });

  it('fits a cart at the turnout and a walker through the gap, which stops the narrowest cart', () => {
    const land = ground(seedA), site = planRockyEdge(record, seedA, land), edge = geometry(site);
    const heading = Math.atan2(edge.gap.y - edge.turn.y, edge.gap.x - edge.turn.x);
    const clear = p => land.terrainAt(p).walkable && !rockyEdgeBlocks(edge, p);
    const from = { ...worldPoint(edge.turn), heading, design: DEFAULT_CART_DESIGN };
    expect(cartSweepClear(from, { ...from, ...worldPoint(edge.bay) }, clear)).toBeTrue();
    expect(clear(worldPoint(edge.gap, 11))).toBeTrue();
    expect(cartPoseClear({ ...from, ...worldPoint(edge.gap),
      design: { ...DEFAULT_CART_DESIGN, width: 24, length: 36 } }, clear)).toBeFalse();
    expect(rockyEdgeWaypoint([...edge.walk].reverse(), worldPoint(edge.clearing)))
      .toEqual(jasmine.objectContaining(worldPoint(edge.gap)));
    expect(homesteadPlacementAllowed({ ...record, rockyEdge: site }, worldPoint(edge.gap))).toBeFalse();
  });

  it('keeps existing placements and parking ahead of a candidate and can leave the branch unavailable', () => {
    const land = ground(seedA), site = planRockyEdge(record, seedA, land);
    const { gap, bay } = geometry(site);
    expect(planRockyEdge(record, seedA, { ...land, obstacles: [{ ...gap, radius: 30 }] })).not.toEqual(site);
    expect(planRockyEdge({ ...record, parking: { ...worldPoint(bay), heading: 0 } }, seedA, land)).not.toEqual(site);
    expect(planRockyEdge(record, seedA, { ...land, terrainAt: () => ({ placeable: false }) })).toBeNull();
  });
});


describe('Rocky Edge cliff', () => {
  it('uses distinct profile and three-quarter poses, without redrawing while a view stays in its sector', () => {
    const pose = { motion: { facingRadians: Math.PI / 2 } };
    expect(cliffAvatarFacing(pose, 0)).toBe(0);
    expect(cliffAvatarFacing(pose, 0.04)).toBe(0);
    expect(cliffAvatarFacing(pose, Math.PI / 4)).toBe(7 * Math.PI / 4);
    expect(cliffAvatarFacing(pose, -Math.PI / 4)).toBe(Math.PI / 4);
    expect(cliffAvatarFacing(pose, Math.PI / 2)).toBe(3 * Math.PI / 2);
    expect(cliffAvatarFacing(pose, 2 * Math.PI)).toBe(0);
  });

  it('softens the avatar ink while keeping the hair, face details and pixel silhouette', () => {
    const ink = [56, 56, 47, 255], hair = [99, 65, 47, 255], eye = [39, 48, 46, 255];
    const clear = [0, 0, 0, 0];
    const frame = { width: 3, height: 2, data: new Uint8ClampedArray([
      ...clear, ...ink, ...eye, ...clear, ...hair, ...clear
    ]) };
    const original = [...frame.data];
    softenCliffAvatarInk(frame);
    expect([...frame.data.slice(4, 7)]).not.toEqual(ink.slice(0, 3));
    expect(frame.data[7]).toBe(255);
    expect([...frame.data.slice(0, 4)]).toEqual(original.slice(0, 4));
    expect([...frame.data.slice(8)]).toEqual(original.slice(8));
  });

  it('keeps the whole drive, parking, and dismount in one perspective area', () => {
    const land = ground(seedA);
    const edge = geometry(planRockyCliff(record, seedA, land));
    const [start, turn, bay] = edge.drive;
    const bearing = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
    let cart = { ...worldPoint(start), design: DEFAULT_CART_DESIGN, heading: bearing(start, turn) };
    const clear = p => land.terrainAt(p).walkable && !rockyEdgeBlocks(edge, p) && !rockyCliffOverlaps(edge.cliff, p);
    const roll = to => {
      const elapsed = Math.hypot(to.x - cart.worldX, to.y - cart.worldY) / 224;
      const steps = Math.ceil(elapsed / .03);
      for (let i = 0; i < steps; i++) {
        const result = stepForestCart(cart, { x: 0, y: -1, steering: true }, elapsed / steps, clear);
        expect(result.blocked).toBeFalse();
        expect(rockyEdgeInPerspectiveArea(edge, result.cart)).toBeTrue();
        cart = result.cart;
      }
    };
    roll(turn);
    const heading = bearing(turn, bay);
    const change = Math.atan2(Math.sin(heading - cart.heading), Math.cos(heading - cart.heading));
    const turnTime = Math.abs(change) / 1.6;
    const steps = Math.ceil(turnTime / .03);
    for (let i = 0; i < steps; i++) {
      const result = stepForestCart(cart, { x: Math.sign(change), y: 0, steering: true }, turnTime / steps, clear);
      expect(result.blocked).toBeFalse();
      cart = result.cart;
    }
    roll(bay);
    expect(cart.worldX).toBeCloseTo(bay.x);
    expect(cart.worldY).toBeCloseTo(bay.y);
    const onFoot = cartDismount(cart, clear);
    expect(onFoot).not.toBeNull();
    expect(rockyEdgeInPerspectiveArea(edge, onFoot)).toBeTrue();
    expect(rockyEdgeInPerspectiveArea(edge, worldPoint(edge.cliff.lookout))).toBeTrue();
    expect(rockyEdgeInPerspectiveArea(edge, { worldX: start.x - 1800, worldY: start.y })).toBeFalse();
  });

  it('draws the saved vehicle design and uses its heading for the rider and harness', () => {
    const cart = { worldX: 20, worldY: 50, heading: Math.PI / 2, design: DEFAULT_CART_DESIGN };
    expect(cliffCartSeat(cart)).toEqual({ worldX: 20, worldY: 72 });
    const points = [];
    const mesh = { box: p => points.push(p), quad: (...args) => points.push(...args.slice(0, 4)),
      triangle: (...args) => points.push(...args.slice(0, 3)) };
    paintCliffCart(mesh, { x: 20, y: 50 }, cart, { mounted: true, wheel: 1 });
    const rigLength = points.length;
    expect(rigLength).toBeGreaterThan(200);
    expect(Math.max(...points.map(p => p[1]))).toBe(63);
    paintCliffMallow(mesh, { x: 20, y: 50 }, { cart, companion: { worldX: 400, worldY: 900, heading: 0 },
      mounted: true, rolling: true, gait: 1, elevationAt: () => 0 });
    expect(points.length).toBeGreaterThan(rigLength);
    expect(Math.max(...points.map(p => p[2]))).toBeLessThan(100);
  });

  it('uses the existing approach and refuses an upgrade that would cover the saved lookout site', () => {
    const land = ground(seedA);
    const old = { ...planRockyEdge(record, seedA, land), version: 2, cliff: 0 };
    expect(validRockyEdge(old)).toBeTrue();
    const versioned = planRockyCliff({ ...record, rockyEdge: old }, seedA, land);
    expect(validRockyEdge(versioned)).toBeTrue();
    expect(versioned.version).toBe(ROCKY_CLIFF_VERSION);
    const edge = geometry(versioned), previous = geometry(old);
    expect(edge.walk).toEqual(previous.walk);
    expect(edge.bay).toEqual(previous.bay);
    expect(edge.rocks).toEqual(previous.rocks);
    expect(homesteadPlacementAllowed({ ...record, rockyEdge: versioned }, worldPoint(edge.cliff.lookout, 17))).toBeFalse();
    // All cliff orientations start from the existing clearing. A placed object
    // at that anchor blocks every upgrade without moving any prior features.
    expect(planRockyCliff({ ...record, rockyEdge: old }, seedA, {
      ...land, obstacles: [{ ...edge.cliff.origin, radius: 32 }]
    })).toBeNull();
  });

  it('builds the same walkable rim across visits and blocks entry to the basin from every side', () => {
    const site = planRockyCliff(record, seedB, ground(seedB));
    const { cliff } = geometry(site);
    const repeat = geometry(JSON.parse(JSON.stringify(site))).cliff;
    const lookout = worldPoint(cliff.lookout, 11);
    expect(rockyCliffHeight(cliff, lookout)).toBeCloseTo(0);
    expect(rockyCliffHeight(cliff, lookout)).toBe(rockyCliffHeight(repeat, lookout));
    expect(cliff.lowland.view).toEqual(repeat.lowland.view);
    expect(cliff.lowland.view.elevation).toBeLessThan(-175);
    const other = geometry(planRockyCliff(record, seedA, ground(seedA))).cliff;
    expect(other.lowland.view.elevation).not.toBe(cliff.lowland.view.elevation);
    expect(other.lowland.rimAt(80)).not.toBe(cliff.lowland.rimAt(80));
    for (let i = 1; i < cliff.path.length; i++) {
      const a = cliff.path[i - 1], b = cliff.path[i];
      const sample = step => worldPoint({ x: a.x + (b.x - a.x) * step / 32, y: a.y + (b.y - a.y) * step / 32 }, 11);
      for (let step = 1; step <= 32; step++) {
        expect(rockyCliffWalkAllowed(cliff, sample(step - 1), sample(step))).toBeTrue();
        expect(rockyCliffWalkAllowed(cliff, sample(step), sample(step - 1))).toBeTrue();
      }
    }
    const basin = worldPoint(cliff.lowland.view, 11);
    expect(rockyCliffWalkAllowed(cliff, basin, basin)).toBeFalse();
    const { u, v } = cliff.local(cliff.lookout);
    expect(rockyCliffWalkAllowed(cliff, lookout, worldPoint(cliff.world(u + 28, v), 11))).toBeFalse();
    for (const [u, v] of [[530, 0], [344, -200], [344, 200]]) {
      const inside = worldPoint(cliff.world(u, v), 11);
      expect(rockyCliffHeight(cliff, inside)).toBeLessThan(-2);
      expect(rockyCliffWalkAllowed(cliff, inside, inside)).toBeFalse();
    }
    expect(rockyCliffOverlaps(cliff, { ...lookout, radius: 20 })).toBeTrue();
    expect(rockyCliffOverlaps(cliff, worldPoint(geometry(site).bay, 20))).toBeFalse();
    const firstPerson = forestCliffCamera(lookout, cliff, 0, -0.3, 0);
    const thirdPerson = forestCliffCamera(lookout, cliff, 0, -0.3, 84);
    expect(firstPerson.eye[1]).toBeCloseTo(rockyCliffHeight(cliff, lookout) + 26);
    expect(thirdPerson.eye[0]).toBeCloseTo(firstPerson.eye[0] - 84);
    const intermediate = forestCliffCamera(lookout, cliff, 0, -0.3, 42);
    expect(intermediate.eye[0]).toBeCloseTo(firstPerson.eye[0] - 42);
    expect(intermediate.eye[1]).toBeGreaterThan(firstPerson.eye[1]);
  });
});
