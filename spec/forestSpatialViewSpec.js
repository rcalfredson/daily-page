import { buildCameraFocus, forestSpatialOrbit, navigationReading, ownerPlanView, spatialGroundHit, spatialPlanView } from '../public/js/forest-spatial-view.js';
import { createBootLift, orthographicRay, panelBootLift, panelContactVertices, projectCliffPoint, rayFromCliffPoint } from '../public/js/forest-cliff-renderer.js';
import { spatialPanel } from '../public/js/forest-spatial-panels.js';
import { spatialStudyGround } from '../public/js/forest-spatial-study-ground.js';

describe('forest spatial view', () => {
  it('reads camera bearings clockwise from north and reports the avatar location', () => {
    const player = { worldX: -445.1, worldY: -87.2 };
    const read = yaw => navigationReading(forestSpatialOrbit({ x: 0, y: 0, z: 50 },
      () => ({ z: 0 }), yaw, .45, 235), player, -47.75);
    expect(read(Math.PI / 4)).toEqual({ heading: 315, text: 'NW 315°  Z -47.75\nX -445  Y -87' });
    expect(read(Math.PI / 2).heading).toBe(0);
    expect(read(Math.PI).heading).toBe(90);
    expect(read(-Math.PI / 2).heading).toBe(180);
    expect(read(0).heading).toBe(270);
  });

  it('shares the frame with nearby work and keeps distant extensions in view', () => {
    const player = { x: 0, y: 0, z: 40 };
    expect(buildCameraFocus(player, { x: 40, y: 0, z: 48 })).toEqual({ x: 20, y: 0, z: 44 });
    expect(buildCameraFocus(player, { x: 800, y: 0, z: 40 })).toEqual({ x: 768, y: 0, z: 40 });
    expect(buildCameraFocus(player, player)).toEqual(player);
  });

  it('steps each boot onto raised trim without double lifting at corners or seams', () => {
    const floor = spatialPanel('play/deck', [{ x: 0, y: 0, z: 48 }, { x: 80, y: 0, z: 48 },
      { x: 80, y: 80, z: 48 }, { x: 0, y: 80, z: 48 }]);
    expect(panelBootLift(floor, 40, 40, 48)).toBe(0);
    expect(panelBootLift(floor, 40, 9, 48)).toBeGreaterThan(0);
    expect(panelBootLift(floor, 40, 9, 48)).toBeLessThan(3);
    expect(panelBootLift(floor, 40, 3, 48)).toBe(3);
    expect(panelBootLift(floor, 0, 0, 48)).toBe(3);
    const ramp = spatialPanel('play/ramp', [{ x: -160, y: 0, z: 0 }, floor.corners[0],
      floor.corners[3], { x: -160, y: 80, z: 0 }]);
    expect(panelBootLift(ramp, 0, 40, 48)).toBe(3);
    expect(panelBootLift(ramp, -80, 0, 24)).toBeCloseTo(3 * Math.hypot(1, .3));
  });

  it('clears the outer frame from grass in either direction without lifting under a high deck', () => {
    const deck = z => spatialPanel('play/' + z, [[0, 0], [80, 0], [80, 80], [0, 80]]
      .map(([x, y]) => ({ x, y, z })));
    const floor = deck(.25);
    floor.stepHeight = 6.25;
    const lift = createBootLift([deck(48), floor]);
    expect(lift(-12, 40, 0, 'ground')).toBe(0);
    expect(lift(-9, 40, 0, 'ground')).toBeGreaterThan(0);
    expect(lift(-2, 40, 0, 'ground')).toBe(3.25);
    expect(lift(2, 40, .25, floor.id) + .25).toBe(3.25);
    expect(lift(2, 40, 0, 'ground')).toBe(3.25);
    expect(lift(40, 40, 0, 'ground')).toBe(0);
    expect(createBootLift([deck(48)])(-2, 40, 0, 'ground')).toBe(0);
  });

  it('keeps the boot shadow on a ramp and its landing across a seam above another floor', () => {
    const origin = { x: 2400, y: -480 };
    const point = (x, y, z) => ({ x: origin.x + x, y: origin.y + y, z });
    const a = point(0, 0, -48), b = point(0, 80, -48);
    const ramp = spatialPanel('ramp', [point(-160, 0, -96), a, b, point(-160, 80, -96)]);
    const landing = spatialPanel('landing', [a, point(80, 0, -48), point(80, 80, -48), b]);
    const below = spatialPanel('below', landing.corners.map(p => ({ ...p, z: -144 })));
    const panels = [below, ramp, landing];
    const boots = [-1, -48.3, 1];
    const vertices = panelContactVertices(boots, origin, panels, 'ramp');
    expect(vertices.length).toBe(4 * 3 * 5);
    for (let i = 0; i < vertices.length; i += 5) {
      const [x, h, y] = vertices.slice(i, i + 3);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(h).toBeCloseTo(-48 + Math.min(0, x) * 0.3 + 0.25);
    }
    expect(panelContactVertices(boots, origin, panels, 'landing')).toEqual(vertices);
    expect(panelContactVertices(boots, origin, panels, 'ground')).toBeNull();
  });

  it('keeps foreground crowns and distant ground inside the plan depth range', () => {
    const previousWindow = globalThis.window;
    globalThis.window = { devicePixelRatio: 2 };
    try {
      for (const [clientHeight, zoom] of [[734, 1], [1440, 2]]) {
        const canvas = { clientWidth: 1280, clientHeight };
        const { camera, dockHeight } = ownerPlanView(canvas, { x: 0, y: 0, z: 40 }, () => ({ z: 0 }), 0, zoom);
        for (const [y, elevation] of [[0.99, 230], [0.01, 0]]) {
          const { origin, direction } = orthographicRay(canvas, camera, dockHeight, 0.65, y);
          const t = (elevation - origin[1]) / direction[1];
          const point = origin.map((v, i) => v + t * direction[i]);
          const screen = projectCliffPoint(canvas, camera, dockHeight, point);
          expect(screen?.x).toBeCloseTo(0.65, 5);
          expect(screen?.y).toBeCloseTo(y, 5);
        }
      }
    } finally {
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
    }
  });

  it('resolves the same ground aim through both projections after orbiting and moving', () => {
    const point = { x: 42, y: -36, z: 24 };
    const plan = spatialPlanView({ x: -300, y: -200, width: 800, height: 600 }, { width: 700, height: 520 });
    const planHit = spatialGroundHit(plan.ray(plan.project(point)), spatialStudyGround, 24);
    expect(planHit.x).toBeCloseTo(point.x, 2);
    expect(planHit.y).toBeCloseTo(point.y, 2);

    const previousWindow = globalThis.window;
    globalThis.window = { devicePixelRatio: 1.25 };
    try {
      const canvas = { clientWidth: 700, clientHeight: 520 };
      for (const [focus, yaw, pitch, distance] of [
        [{ x: 38, y: -32, z: 50 }, Math.PI / 2, 0.45, 145],
        [{ x: 67, y: -12, z: 51 }, Math.PI * 1.4, 0.65, 210]
      ]) {
        const camera = forestSpatialOrbit(focus, spatialStudyGround, yaw, pitch, distance);
        const { x, y } = projectCliffPoint(canvas, camera, 150, [point.x, point.z, point.y]);
        const [dx, dz, dy] = rayFromCliffPoint(canvas, camera, 150, x, y);
        const [ex, ez, ey] = camera.eye;
        const hit = spatialGroundHit({ origin: { x: ex, y: ey, z: ez }, direction: { x: dx, y: dy, z: dz }, limit: 650 }, spatialStudyGround);
        expect(hit.x).toBeCloseTo(point.x, 1);
        expect(hit.y).toBeCloseTo(point.y, 1);
        expect(hit.z).toBe(point.z);

        const planCamera = { ...forestSpatialOrbit(focus, spatialStudyGround, yaw, 0.85, 570), orthographicHeight: 468 };
        const planPoint = projectCliffPoint(canvas, planCamera, 96, [point.x, point.z, point.y]);
        const ray = orthographicRay(canvas, planCamera, 96, planPoint.x, planPoint.y);
        const [ox, oz, oy] = ray.origin, [vx, vz, vy] = ray.direction;
        const rotatedHit = spatialGroundHit({
          origin: { x: ox, y: oy, z: oz }, direction: { x: vx, y: vy, z: vz }, limit: 1100
        }, spatialStudyGround);
        expect(rotatedHit.x).toBeCloseTo(point.x, 1);
        expect(rotatedHit.y).toBeCloseTo(point.y, 1);
      }
    } finally {
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
    }
  });

  it('can aim at the top of a nearby tall pole while the orbit eye stays above the ground', () => {
    const previousWindow = globalThis.window;
    globalThis.window = { devicePixelRatio: 1 };
    try {
      const canvas = { clientWidth: 1280, clientHeight: 680 };
      const ground = () => ({ z: 24 });
      const focus = { x: 0, y: 0, z: 48 };
      const poleTop = [14, 168, -18];
      const level = forestSpatialOrbit(focus, ground, Math.PI / 2, 0, 68);
      expect(projectCliffPoint(canvas, level, 200, poleTop).y).toBeLessThan(0);

      const lowOrbit = forestSpatialOrbit(focus, ground, Math.PI / 2, -0.65, 68);
      const lookingUp = forestSpatialOrbit(focus, ground, Math.PI / 2, -1.15, 68);
      expect(lookingUp.eye).toEqual(lowOrbit.eye);
      expect(lookingUp.eye[1]).toBe(34);
      const top = projectCliffPoint(canvas, lookingUp, 200, poleTop);
      expect(top.y).toBeGreaterThan(0);
      expect(top.y).toBeLessThan(0.7);

      const ray = rayFromCliffPoint(canvas, lookingUp, 200, top.x, top.y);
      for (const [index, component] of ray.entries()) {
        expect(lookingUp.eye[index] + top.depth * component).toBeCloseTo(poleTop[index], 5);
      }
    } finally {
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
    }
  });

  it('keeps a low orbit eye above the terrain', () => {
    const ground = () => ({ z: 24 });
    const camera = forestSpatialOrbit({ x: 24, y: 40, z: 48 }, ground, Math.PI / 2, -0.65, 240);
    expect(camera.eye[1]).toBe(34);
    expect(camera.forward[1]).toBeGreaterThan(0);
  });
});
