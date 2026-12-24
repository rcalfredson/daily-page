import { canonicalSpatialEdit, editSpatialBuild, emptySpatialBuild, spatialBuildSpace, validSpatialBuild } from '../public/js/forest-spatial-construction.js';
import { liftedTimberEdit, continuation } from '../public/js/forest-timber-prototype.js';
import { spatialTargetsAt } from '../public/js/forest-spatial-view.js';

describe('Build by touch', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const ground = () => ({ z: 0, placeable: true });
  const start = { x: 0, y: 0, z: 0, grounded: true };
  const end = { x: 36, y: 48, z: 24 };
  const slope = { ...liftedTimberEdit(start, end, start), id };

  it('charges and refunds one ordinary timber for a slope from bare ground', () => {
    expect(slope.action).toBe('incline');
    expect(canonicalSpatialEdit(slope)).toEqual(slope);
    const build = editSpatialBuild(emptySpatialBuild(2), slope, ground);
    expect(build.timber).toBe(0);
    expect(build.joints.map(p => p.grounded)).toEqual([true, false]);
    expect(build.joints[1]).toEqual({ ...end, id: id + '/end', grounded: false });
    const { timber, revision, ...shape } = build;
    expect([timber, revision]).toEqual([0, 1]);
    expect(validSpatialBuild({ version: 1, ...shape })).toBeTrue();
    expect(editSpatialBuild(build, { id, action: 'pack' }, ground).timber).toBe(2);
  });
  it('keeps the existing footing, clearance, length and balance checks', () => {
    const check = (point, land = ground) => editSpatialBuild(emptySpatialBuild(), { ...slope, point }, land).problem;
    expect(check({ ...end, z: 0 })).toContain('Lift');
    expect(check({ ...end, x: 200 })).toContain('190');
    expect(check(end, () => ({ z: 0, placeable: false }))).toContain('stable ground');
    expect(check(end, x => ({ ...ground(), reserved: x > 10 && x < 30 }))).toContain('obstruction');
    expect(editSpatialBuild(emptySpatialBuild(1), slope, ground).problem).toContain('more timber');
    expect(canonicalSpatialEdit({ ...slope, grounded: false })).toBeNull();
    expect(canonicalSpatialEdit({ ...slope, point: { ...end, z: 3.5 } })).toBeNull();
  });
  it('reuses existing commands for posts, ground runs and attachments', () => {
    const a = { ...start, id: id + '/base' }, b = { ...end, id: id + '/end' };
    expect(liftedTimberEdit(start, { ...start, z: 48 }, start).action).toBe('establish');
    expect(liftedTimberEdit(start, { ...end, grounded: true }, start).action).toBe('lay');
    expect(liftedTimberEdit(start, b, start).from).toBe(b.id);
    expect(liftedTimberEdit(a, end, start).from).toBe(a.id);
    expect(liftedTimberEdit(a, b, start).ends).toEqual([a.id, b.id]);
    expect(liftedTimberEdit(a, { ...end, z: 300 }, start).problem).toBeTruthy();
  });
  it('offers the incoming direction and stops at the ground', () => {
    const from = { ...start, id: 'a', z: 60, grounded: false };
    const to = { ...end, id: 'b' };
    const next = continuation(to, [{ from, to, ends: ['a', 'b'] }], ground);
    expect(next.grounded).toBeTrue();
    expect(next.z).toBe(0);
    expect(next.x).toBeCloseTo(60, 2);
    expect(next.y).toBeCloseTo(80, 2);
  });
  it('builds a long ramp from a tripod in one edit and walks both ways', () => {
    const key = n => id.slice(0, -4) + n.toString().padStart(4, '0');
    const from = key(1) + '/end';
    let build = editSpatialBuild(emptySpatialBuild(96), { id: key(1), action: 'incline',
      start: { x: -45, y: 0, z: 0 }, point: { x: 0, y: 0, z: 84 } }, ground);
    for (const side of [-1, 1]) build = editSpatialBuild(build, { id: key(4 + side), action: 'extend',
      from, point: { x: 24, y: side * 42, z: 0 }, grounded: true }, ground);
    const ramp = { id, action: 'ramp', from, point: { x: 360, y: 0, z: 0 } };
    expect(canonicalSpatialEdit(ramp)).toEqual(ramp);
    const next = editSpatialBuild(build, ramp, ground);
    expect(next.problem).toBeUndefined();
    const { timber, revision, ...shape } = next;
    expect(validSpatialBuild({ version: 1, ...shape })).toBeTrue();
    expect([revision, timber, next.surfaces.length]).toEqual([4, 61, 3]);
    const world = spatialBuildSpace(next, ground, []);
    for (const y of [-6, 0, 6]) {
      const start = { x: 380, y, z: 0, support: 'ground', radius: 12 };
      const top = world.traverse(start, -12, y);
      expect(top.z).toBeCloseTo(84);
      expect(world.traverse(top, start.x, y).support).toBe('ground');
    }
    expect(editSpatialBuild(build, { ...ramp, point: { x: 90, y: 0, z: 0 } }, ground).problem).toContain('steep');
    expect(editSpatialBuild(build, ramp, x => ({ ...ground(), reserved: x > 150 && x < 160 })).problem).toBeTruthy();
    expect(editSpatialBuild({ ...build, timber: 28 }, ramp, ground).problem).toContain('29');
    expect(build.members.length).toBe(3);
    expect(build.timber).toBe(90);
  });
  it('keeps overlapping visible joints selectable in depth order', () => {
    const screen = { project: p => ({ x: 0, y: 0, depth: p.z }), occluded: () => false };
    const hits = spatialTargetsAt(screen, start, [{ point: end }, { point: start }], 20);
    expect(hits.map(h => h.point)).toEqual([start, end]);
  });
});
