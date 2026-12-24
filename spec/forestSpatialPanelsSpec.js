import { spatialPanel, spatialOpenings, panelsIntersect, cutsPanel, frameWithinReach, offPlaneCorner } from '../public/js/forest-spatial-panels.js';
import { spatialOpeningAt, spatialPlanView } from '../public/js/forest-spatial-view.js';
import { editSpatialBuild, emptySpatialBuild, spatialBuildSpace, spatialGeometry, spatialFootprintClear } from '../public/js/forest-spatial-construction.js';

describe('spatial panels', () => {
  const ground = () => ({ z: 0, placeable: true });
  const point = (x, y, z) => ({ id: [x, y, z].join('/'), x, y, z, grounded: z === 0 });
  const wall = [[0, 0], [110, 0], [202, 0], [202, 48], [202, 74], [60, 74], [0, 74], [0, 48]]
    .map(([x, z]) => point(x, 0, z));
  const boundary = corners => corners.map((from, i) => ({ from, to: corners[(i + 1) % corners.length] }));
  const frame = {
    ...emptySpatialBuild(), joints: wall,
    members: boundary(wall).map(({ from, to }, i) => ({ id: String(i), ends: [from.id, to.id], cost: 2 }))
  };
  const span = { action: 'span', id: 'wall', corners: wall.map(p => p.id) };

  it('locates the first off-plane corner in the audited ramp and roof without changing acceptance', () => {
    for (const [low, high, y] of [[24, 0, -34], [72, 96, 102]]) {
      const corners = [point(-113, 29, low), point(-48, 30, low), point(-48, y, high), point(-113, y, high)];
      expect(spatialPanel('twisted', corners)).toBeNull();
      expect(offPlaneCorner(corners)).toBe(3);
      corners[1] = point(-48, 29, low);
      expect(spatialPanel('slope', corners)).not.toBeNull();
      expect(offPlaneCorner(corners)).toBe(-1);
    }
  });

  it('skips split edges and does not blame a corner for a planar crossing', () => {
    expect(offPlaneCorner(wall)).toBe(-1);
    expect(offPlaneCorner([...wall, point(0, 1, 24)])).toBe(wall.length);
    expect(offPlaneCorner([wall[0], wall[4], wall[2], wall[6]])).toBe(-1);
  });

  it('measures reach to the frame in 3D even when every joint is out of reach', () => {
    const panel = spatialPanel('wall', wall);
    expect(frameWithinReach(panel, point(50, -20, 0), 25)).toBeTrue();
    expect(frameWithinReach(panel, point(50, -26, 0), 25)).toBeFalse();
    expect(frameWithinReach(panel, point(50, 0, 100), 25)).toBeFalse();
    expect(frameWithinReach(panel, point(230, 0, 20), 25)).toBeFalse();
  });

  it('picks a single opening across split edges, blocks passage and packs as one piece', () => {
    const openings = spatialOpenings(spatialGeometry(frame).members);
    expect(openings.length).toBe(1);
    const screen = spatialPlanView({ x: 0, y: -100, width: 300, height: 200 }, { width: 300, height: 200 });
    expect(spatialOpeningAt(screen, { x: 100, y: 70 }, openings).corners.length).toBe(8);
    const build = editSpatialBuild(frame, span, ground);
    expect(build.problem).toBeUndefined();
    expect(spatialGeometry(build).faces.length).toBe(2);
    const space = spatialBuildSpace(build, ground);
    expect(space.elevation('wall', 100, 0)).toBeNull();
    const player = { x: 100, y: -30, z: 0, radius: 10, support: 'ground' };
    expect(space.traverse(player, 100, 30)).toBeNull();
    expect(space.traverse(player, 100, -15)).not.toBeNull();
    expect(spatialFootprintClear(build, { worldX: 250, worldY: 0, radius: 8 })).toBeTrue();
    expect(editSpatialBuild(build, { ...span, id: 'copy' }, ground).problem).toContain('intersect');
    const packed = editSpatialBuild(build, { action: 'pack', id: 'wall' }, ground);
    expect(packed.surfaces).toEqual([]);
    expect(packed.timber).toBe(frame.timber);
    expect(spatialBuildSpace(packed, ground).traverse(player, 100, 30)).not.toBeNull();
  });

  it('respects dividers and finds adjacent openings in different planes', () => {
    const [a, b, c, d] = [wall[0], wall[2], wall[4], wall[6]];
    const floor = [a, b, point(202, 90, 0), point(0, 90, 0)];
    const panels = spatialOpenings([...boundary([a, b, c, d]), ...boundary(floor).slice(1), { from: a, to: c }]);
    expect(panels.map(p => p.corners.length).sort()).toEqual([3, 3, 4]);
  });

  it('distinguishes a steep covering from a walkable incline and detects crossings', () => {
    const slope = h => spatialPanel('slope', [point(0, 0, 0), point(100, 0, 0), point(100, 100, h), point(0, 100, h)]);
    expect(slope(60).height(50, 50)).toBeCloseTo(30);
    expect(slope(100).height).toBeUndefined();
    const panel = spatialPanel('wall', wall);
    expect(cutsPanel(point(80, -30, 30), point(80, 30, 30), panel)).toBeTrue();
    expect(panelsIntersect(panel, spatialPanel('shelf', [point(0, -30, 30), point(100, 30, 30), point(120, -30, 30)]))).toBeTrue();
  });

  it('preserves concave outlines and rejects twisted or self-crossing boundaries', () => {
    const corners = [[0, 0], [100, 0], [100, 40], [40, 40], [40, 100], [0, 100]].map(([x, y]) => point(x, y, 20));
    const panel = spatialPanel('floor', corners);
    expect(panel.height(20, 80)).toBe(20);
    expect(panel.height(80, 80)).toBeNull();
    expect(spatialPanel('twisted', [...corners.slice(0, 3), point(0, 40, 35)])).toBeNull();
    expect(spatialPanel('crossing', [corners[0], corners[2], corners[1], corners[5]])).toBeNull();
  });
});
