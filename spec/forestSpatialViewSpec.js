import { alignSpatialFooting, forestSpatialOrbit, ownerPlanView, spatialFrameAim, spatialFrameGuides, spatialGroundHit, spatialPieceAt, spatialPlanView, spatialPlaneHit, spatialPostGuides, spatialRectangleAim, spatialRectangleCorners, spatialTargetAt, spatialUprightAim } from '../public/js/forest-spatial-view.js';
import { orthographicRay, projectCliffPoint, rayFromCliffPoint } from '../public/js/forest-cliff-renderer.js';
import { spatialStudyGround } from '../public/js/forest-spatial-study-ground.js';

describe('forest spatial view', () => {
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

  it('snaps to a visible endpoint and uses depth to break a screen-space tie', () => {
    const candidates = [4, 16, 8].map(depth => ({ id: String(depth), point: { depth } }));
    const screen = {
      project: ({ depth }) => ({ x: 40, y: 30, depth }),
      occluded: ({ depth }) => depth === 4
    };
    expect(spatialTargetAt(screen, { x: 41, y: 29 }, candidates, 12).id).toBe('8');
    expect(spatialTargetAt(screen, { x: 90, y: 90 }, candidates, 12)).toBeUndefined();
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

  it('traces a rotated foundation through split beams and leaves off-guide aim free', () => {
    const a = { id: 'a', x: 0, y: 0, z: 24, grounded: true };
    const b = { ...a, id: 'b', x: 30, y: 40 };
    const c = { ...a, id: 'c', x: 60, y: 80 };
    const start = { id: 'post', x: 0, y: 0, z: 84 };
    const members = [{ from: a, to: start }, { from: b, to: a }, { from: b, to: c }];
    const guides = spatialFrameGuides(start, members);
    expect(guides).toEqual([{ x: 60, y: 80, z: 84 }]);
    const screen = spatialPlanView({ x: 0, y: -100, width: 200, height: 200 }, { width: 200, height: 200 });
    const aim = (x, y) => spatialFrameAim(screen, { x, y }, start, guides);
    expect(aim(37, 57)).toEqual({ x: 33, y: 44, z: 84 });
    expect(aim(59, 92)).toEqual(guides[0]);
    expect(aim(55, 45)).toBeNull();
    const mid = { ...aim(37, 57), id: 'mid' };
    members.push({ from: start, to: mid });
    expect(spatialFrameGuides(mid, members)).toEqual(guides);
    expect(spatialFrameGuides({ ...mid, y: 50 }, members)).toEqual([]);
  });

  it('matches post elevations across a split wall without following a corner or a brace', () => {
    const start = { id: 'a', x: 0, y: 0, z: 24, grounded: true };
    const mid = { ...start, id: 'mid', x: 30, y: 40 };
    const base = { ...start, id: 'b', x: 60, y: 80, z: 26 };
    const lower = { id: 'lower', x: 60, y: 80, z: 52 };
    const top = { ...lower, id: 'top', z: 77 };
    const corner = { ...base, id: 'c', x: 20, y: 110 };
    const members = [[mid, start], [mid, base], [lower, base], [lower, top], [base, corner],
      [corner, { ...corner, id: 'other', z: 75 }], [mid, top]].map(([from, to]) => ({ from, to }));
    const guides = spatialPostGuides(start, members);
    expect(guides.map(g => g.opposite)).toEqual([lower, top]);
    const screen = spatialPlanView({ x: 0, y: -200, width: 200, height: 200 }, { width: 200, height: 200 });
    const aim = z => spatialUprightAim(screen, screen.project({ ...start, z }), start, 48, guides);
    expect(aim(72)).toEqual({ x: 0, y: 0, z: 77 });
    expect(aim(98).z).toBe(98);
  });

  it('snaps along the projected upright even when a same-height beam shares the pointer ray', () => {
    const previousWindow = globalThis.window;
    globalThis.window = { devicePixelRatio: 1 };
    try {
      const canvas = { clientWidth: 960, clientHeight: 617 };
      const camera = forestSpatialOrbit({ x: -96, y: 30, z: 28.8 }, spatialStudyGround, Math.PI / 2, -0.95, 68);
      const start = { x: -80, y: 10, z: 104 };
      const end = { ...start, z: 167 };
      const screen = {
        perspective: true,
        project(p) {
          const projected = projectCliffPoint(canvas, camera, 160, [p.x, p.z, p.y]);
          return projected && { ...projected, x: projected.x * canvas.clientWidth, y: projected.y * canvas.clientHeight };
        }
      };
      const cursor = screen.project(end);
      expect(screen.project({ ...start, z: start.z + 48 }).y - cursor.y).toBeGreaterThan(16);
      const [dx, dz, dy] = rayFromCliffPoint(canvas, camera, 160, cursor.x / canvas.clientWidth, cursor.y / canvas.clientHeight);
      const [ex, ez, ey] = camera.eye;
      const level = spatialPlaneHit({ origin: { x: ex, y: ey, z: ez }, direction: { x: dx, y: dy, z: dz }, limit: 650 }, start.z);
      expect(level.y - start.y).toBeGreaterThan(20);
      expect(spatialUprightAim(screen, cursor, start, 48)).toEqual(end);
      const marker = { ...end, z: 170 };
      expect(spatialUprightAim({ ...screen, occluded: () => false }, cursor, start, 48, [{ point: marker }])).toEqual(marker);
      expect(spatialUprightAim(screen, { ...cursor, x: cursor.x + 35 }, start, 48)).toBeNull();
    } finally {
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
    }
  });

  it('picks timber near its end and panels away from their centers for packing', () => {
    const screen = spatialPlanView({ x: 0, y: 0, width: 400, height: 300 }, { width: 400, height: 300 });
    const member = { from: { x: 20, y: 80, z: 24 }, to: { x: 170, y: 80, z: 24 } };
    const timber = { id: 'timber', member, point: { x: 95, y: 80, z: 24 } };
    const panel = { id: 'panel', surface: { corners: [
      { x: 50, y: 90, z: 24 }, { x: 170, y: 90, z: 24 }, { x: 50, y: 210, z: 24 }
    ] } };
    expect(spatialPieceAt(screen, screen.project({ x: 156, y: 81, z: 24 }), [timber, panel]).id).toBe('timber');
    expect(spatialPieceAt(screen, screen.project({ x: 56, y: 190, z: 24 }), [timber, panel]).id).toBe('panel');
    expect(spatialPieceAt(screen, { x: 390, y: 270 }, [timber, panel])).toBeUndefined();
  });

  it('aligns a footing with the current side and an earlier corner when closing a rectangle', () => {
    const first = { x: 12, y: 20 };
    const second = alignSpatialFooting({ x: 87, y: 24 }, first, spatialStudyGround).point;
    const third = alignSpatialFooting({ x: 82, y: 98 }, second, spatialStudyGround, [first], [first]).point;
    const fourth = alignSpatialFooting({ x: 16, y: 93 }, third, spatialStudyGround, [first, second], [second]).point;

    expect(second).toEqual({ x: 87, y: 20, z: 24 });
    expect(third).toEqual({ x: 87, y: 98, z: 24 });
    expect(fourth).toEqual({ x: 12, y: 98, z: 24 });
    const diagonal = { x: 55, y: 62, z: 24 };
    expect(alignSpatialFooting(diagonal, first, spatialStudyGround)).toEqual({ point: diagonal, alignment: null });
  });

  it('continues an off-axis timber or turns at a right angle at the aimed distance', () => {
    const previous = { x: 20, y: 20, z: 24 };
    const joint = { x: 80, y: 41, z: 24 };
    const dx = joint.x - previous.x, dy = joint.y - previous.y;
    const aimed = { x: 113, y: 53, z: 24 };
    const straight = alignSpatialFooting(aimed, joint, spatialStudyGround, [], [previous]);
    expect(straight.alignment).toBe('straight');
    const x = straight.point.x - joint.x, y = straight.point.y - joint.y;
    expect(dx * y - dy * x).toBeCloseTo(0, 8);
    expect(Math.hypot(x, y)).toBeCloseTo(((aimed.x - joint.x) * dx + (aimed.y - joint.y) * dy) / Math.hypot(dx, dy), 8);
    expect(Number.isInteger(straight.point.x)).toBeFalse();

    const corner = alignSpatialFooting({ x: 62, y: 101, z: 24 }, joint, spatialStudyGround, [], [previous]);
    expect(corner.alignment).toBe('corner');
    expect(dx * (corner.point.x - joint.x) + dy * (corner.point.y - joint.y)).toBeCloseTo(0, 8);
  });

  it('offers a matching corner beyond the ordinary snap range, even when a side has several timbers', () => {
    const joint = (id, x, y) => ({ id, x, y, z: 24, grounded: true });
    const first = joint('a', 12, 20), seam = joint('seam', 52, 20);
    const bend = joint('b', 92, 20), start = joint('c', 92, 80);
    const members = [
      { id: 'first', from: first, to: seam },
      { id: 'second', from: seam, to: bend },
      { id: 'side', from: bend, to: start }
    ];
    const corners = spatialRectangleCorners(start, members, spatialStudyGround, 'side');
    expect(corners).toEqual([{ point: { x: 12, y: 80, z: 24 }, opposite: first }]);

    const screen = spatialPlanView({ x: 0, y: 0, width: 200, height: 160 }, { width: 200, height: 160 });
    const early = { x: 30, y: 78, z: 24 };
    expect(spatialRectangleAim(screen, screen.project(early), early, corners)).toEqual(corners[0]);
    const midSide = { x: 52, y: 80, z: 24 };
    expect(spatialRectangleAim(screen, screen.project(midSide), midSide, corners)).toBeNull();
  });

  it('keeps a low orbit eye above the terrain', () => {
    const ground = () => ({ z: 24 });
    const camera = forestSpatialOrbit({ x: 24, y: 40, z: 48 }, ground, Math.PI / 2, -0.65, 240);
    expect(camera.eye[1]).toBe(34);
    expect(camera.forward[1]).toBeGreaterThan(0);
  });
});
