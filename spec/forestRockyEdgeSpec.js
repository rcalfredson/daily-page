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
import { paintCliffAvatar } from '../public/js/forest-cliff-avatar.js';
import { paintCliffAvatarHead } from '../public/js/forest-cliff-avatar-head.js';
import { createForestHumanoidMotion, FOREST_HUMANOID_PROFILES } from '../public/js/forest-humanoid.js';
import { FOREST_BENCH_SEAT } from '../public/js/forest-building-pieces.js';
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
  function avatar(pose) {
    const boxes = [], faces = [];
    paintCliffAvatar({ box: (...args) => boxes.push(args), quad: (...args) => faces.push(args) }, [0, 0, 0],
      { motion: createForestHumanoidMotion('right'), ...pose });
    return { boxes, faces };
  }

  it('rotates a volumetric avatar continuously with world heading', () => {
    for (const sitting of [false, true]) {
      const straight = avatar({ sitting });
      const angle = .23;
      const turned = avatar({ sitting, motion: { ...createForestHumanoidMotion(), facingRadians: angle } });
      const points = model => model.faces.flatMap(face => face.slice(0, 4));
      const original = points(straight);
      expect(new Set(original.map(point => point[2])).size).toBeGreaterThan(2);
      points(turned).forEach(([x, y, z], i) => {
        const [a, b, c] = original[i];
        expect(x).toBeCloseTo(a * Math.cos(angle) - c * Math.sin(angle));
        expect(y).toBe(b);
        expect(z).toBeCloseTo(a * Math.sin(angle) + c * Math.cos(angle));
      });
      expect(turned.boxes.every(box => box.at(-1) === angle)).toBeTrue();
    }
  });

  it('rests the seated torso on the bench with both ankles forward of the seat', () => {
    const { boxes } = avatar({ sitting: true });
    const { bottom, height, forward, depth } = FOREST_BENCH_SEAT;
    const positions = boxes.map(([position]) => position);
    expect(positions.some(([x, y, z]) => x === forward && Math.abs(y - bottom - height) < .5 && z === 0))
      .toBeTrue();
    const boots = positions.filter(([, y]) => y === 0);
    expect(boots.length).toBe(2);
    expect(boots.every(([x]) => x > forward + depth / 2)).toBeTrue();
  });

  it('meshes the face and hair directly into the outward-facing surfaces of the head', () => {
    const boxes = [], faces = [];
    paintCliffAvatarHead({ box: (...args) => boxes.push(args), quad: (...args) => faces.push(args) },
      0, 0, (x, side, y) => [x, y, side], 0, { ...FOREST_HUMANOID_PROFILES.player, headwear: null });
    expect(boxes).toEqual([]);
    const centerHeight = Math.max(...faces.flatMap(face => face.slice(0, 4).map(point => point[1]))) / 2;
    const orientedArea = [0, 0, 0];
    for (const [a, b, c, d] of faces) {
      const normal = a.map((_, axis) => {
        const u = (axis + 1) % 3, v = (axis + 2) % 3;
        return (b[u] - a[u]) * (c[v] - a[v]) - (b[v] - a[v]) * (c[u] - a[u]);
      });
      const dot = (left, right) => left.reduce((sum, component, i) => sum + component * right[i], 0);
      expect(dot(normal, d.map((value, i) => value - a[i]))).toBeCloseTo(0);
      expect(dot(normal, [a[0], a[1] - centerHeight, a[2]])).toBeGreaterThan(0);
      normal.forEach((component, i) => {
        const u = (i + 1) % 3, v = (i + 2) % 3;
        orientedArea[i] += component + (c[u] - a[u]) * (d[v] - a[v]) - (c[v] - a[v]) * (d[u] - a[u]);
      });
    }
    orientedArea.forEach(component => expect(component).toBeCloseTo(0));
    const front = Math.max(...faces.flatMap(face => face.slice(0, 4).map(point => point[0])));
    const eyes = faces.filter(face => [39 / 235, 1].includes(face[4][0]));
    expect(eyes.length).toBe(4);
    expect(eyes.every(face => face.slice(0, 4).every(point => point[0] === front))).toBeTrue();
  });

  it('uses a custom profile for the face and outfit and can draw without a cap', () => {
    const profile = { ...FOREST_HUMANOID_PROFILES.player, skin: '#eb0000', torso: '#00eb00', headwear: null };
    const { boxes, faces } = avatar({ profile });
    expect(boxes.length).toBe(avatar({}).boxes.length - 4);
    expect(boxes.some(box => box[4][1] === 1)).toBeTrue();
    expect(faces.some(face => face[4][0] === 1)).toBeTrue();
  });

  it('animates walking and respects reduced motion', () => {
    const speed = 105;
    const first = { ...createForestHumanoidMotion('right'), speed, stepPhase: 0 };
    const next = { ...first, stepPhase: Math.PI };
    expect(avatar({ motion: first })).not.toEqual(avatar({ motion: next }));
    expect(avatar({ motion: first, reducedMotion: true })).toEqual(avatar({ motion: next, reducedMotion: true }));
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
    paintCliffCart(mesh, { x: 20, y: 50 }, cart, { wheel: 1 });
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
    const seated = forestCliffCamera({ ...lookout, cameraHeight: -6 }, cliff, 0, -0.3, 0);
    const thirdPerson = forestCliffCamera(lookout, cliff, 0, -0.3, 84);
    expect(firstPerson.eye[1]).toBeCloseTo(rockyCliffHeight(cliff, lookout) + 26);
    expect(seated.eye[1]).toBeCloseTo(firstPerson.eye[1] - 6);
    expect(thirdPerson.eye[0]).toBeCloseTo(firstPerson.eye[0] - 84);
    const intermediate = forestCliffCamera(lookout, cliff, 0, -0.3, 42);
    expect(intermediate.eye[0]).toBeCloseTo(firstPerson.eye[0] - 42);
    expect(intermediate.eye[1]).toBeGreaterThan(firstPerson.eye[1]);
  });
});
