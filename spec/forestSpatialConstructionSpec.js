import { createSpatialStudyState, spatialStudyGround } from '../scripts/lib/forestSpatialStudy.js';
import { editSpatialBuild, emptySpatialBuild, playerCanKeepSupport, spatialBuildSpace, timberWithinReach } from '../public/js/forest-spatial-construction.js';
import { GROUND_SUPPORT, SPACE_BODY_HEIGHT } from '../public/js/forest-space.js';

describe('forest spatial construction', () => {
  const stance = (x, y, z, support = GROUND_SUPPORT) => ({ x, y, z, support, radius: 10 });
  const edit = (build, command) => {
    const next = editSpatialBuild(build, command, spatialStudyGround);
    expect(next.problem).toBeUndefined();
    return next;
  };

  it('previews local work with a distant unloaded site while authoritative edits recheck all terrain', () => {
    const ground = () => ({ placeable: true, z: 0 });
    const local = x => x > 1000 ? { placeable: false, reserved: true, walkable: false } : ground();
    const post = { action: 'establish', id: 'far', point: { x: 8000, y: 0, z: 0 }, height: 48 };
    const far = editSpatialBuild(emptySpatialBuild(), post, ground);
    const build = editSpatialBuild(far, { action: 'bench', id: 'seat', support: GROUND_SUPPORT,
      point: { x: 8100, y: 0, z: 0 }, rotation: 1 }, ground);
    const near = { ...post, id: 'near', point: { x: 200, y: 0, z: 0 } };
    expect(editSpatialBuild(build, near, local, [], { preview: true })).toEqual(editSpatialBuild(build, near, ground));
    expect(editSpatialBuild(build, near, local).problem).toContain('stable ground');
    expect(editSpatialBuild(build, { ...post, id: 'new' }, local, [], { preview: true }).problem).toContain('stable ground');
  });

  it('places a long nearby timber while keeping high framing out of reach from the ground', () => {
    const start = { x: 0, y: 0, z: 98 }, end = { x: 180, y: 0, z: 98 };
    expect(timberWithinReach(start, end, stance(15, 60, 24))).toBeTrue();
    expect(timberWithinReach(start, end, stance(15, 200, 24))).toBeFalse();
    expect(timberWithinReach(start, { ...start, z: 240 }, stance(0, 0, 24))).toBeFalse();
  });

  it('adds two doorway posts to a continuous sill and leaves the threshold walkable', () => {
    let build = edit(emptySpatialBuild(), { action: 'lay', id: 'sill',
      start: { x: 0, y: 0, z: 24 }, point: { x: 160, y: 0, z: 24 } });
    build = edit(build, { action: 'join', id: 'left', attachments: [
      { member: 'sill', fraction: 0.375, split: 'sill-rest' },
      { point: { x: 60, y: 0, z: 72 }, grounded: false }
    ] });
    build = edit(build, { action: 'join', id: 'right', attachments: [
      { member: 'sill-rest', fraction: 0.4, split: 'sill-end' },
      { point: { x: 100, y: 0, z: 72 }, grounded: false }
    ] });
    build = edit(build, { action: 'connect', id: 'lintel', ends: ['left/end', 'right/end'] });
    expect(build.timber).toBe(112);
    expect(build.members.find(piece => piece.id === 'sill-rest').ends).toEqual(['left/base', 'right/base']);
    expect(spatialBuildSpace(build, spatialStudyGround, []).traverse(stance(80, -25, 24), 80, 25)).not.toBeNull();
  });

  it('resolves a footing from the terrain sampler at fractional elevation', () => {
    const build = edit(emptySpatialBuild(), {
      action: 'establish', id: 'hillside', point: { x: -87, y: 40, z: 7 }, height: 48
    });
    expect(build.joints[0].z).toBeCloseTo(6.6, 5);
    expect(build.joints[0].grounded).toBeTrue();
  });
  it('lays the first timber directly on the terrain with two new footings', () => {
    const before = emptySpatialBuild();
    const command = { action: 'lay', id: 'first', start: { x: -87, y: 40, z: 7 }, point: { x: -36, y: 40, z: 17 } };
    const build = edit(before, command);
    expect(build.members[0].ends).toEqual(['first/base', 'first/end']);
    expect(build.joints.map(joint => joint.grounded)).toEqual([true, true]);
    expect(build.joints[0].z).toBeCloseTo(6.6, 5);
    expect(build.joints[1].z).toBeCloseTo(16.8, 5);
    expect(build.timber).toBe(before.timber - 2);

    const invalid = editSpatialBuild(before, { ...command, start: { ...command.start, z: 24 } }, spatialStudyGround);
    expect(invalid.problem).toContain('stable ground');
    expect(before.joints).toEqual([]);
    expect(before.timber).toBe(120);
  });

  it('uses the same walking rules through natural slope, ramp, deck and back down', () => {
    const build = edit(createSpatialStudyState(true), {
      action: 'connect', id: 'ramp-seam', ends: ['front-left/top', 'front-right/top']
    });
    const space = spatialBuildSpace(build, spatialStudyGround);
    const bank = space.traverse(stance(-110, 26, 2), 76, 26);
    expect(bank).toEqual(stance(76, 26, 24));
    const deck = space.traverse(bank, 76, -144);
    expect(deck.z).toBe(72);
    expect(deck.support).toMatch(/^deck/);
    expect(space.traverse(deck, 152, -144)).toBeNull();
    expect(space.traverse(deck, 76, 26)).toEqual(bank);
    expect(space.traverse(stance(146, -160, 24), 76, -160).support).toBe(GROUND_SUPPORT);
  });

  it('places one ordinary bench across a seam and only reaches the seat from its own level', () => {
    const build = createSpatialStudyState(true);
    const bench = { action: 'bench', id: 'bench', point: { x: 76, y: -156, z: 72 }, support: 'deck-west', rotation: 1 };
    const placed = edit(build, bench);
    const space = spatialBuildSpace(placed, spatialStudyGround);
    const above = stance(76, -125, 72, 'deck-west');
    const below = stance(76, -125, 24);
    expect(space.approach(above, placed.benches[0], 42, 'bench')).not.toBeNull();
    expect(space.approach(below, placed.benches[0], 42, 'bench')).toBeNull();
    expect(space.bodyClear({ ...below, height: SPACE_BODY_HEIGHT })).toBeTrue();
    expect(placed.timber).toBe(build.timber - 6);
    const attempt = editSpatialBuild(placed, { action: 'pack', id: 'deck-west' }, spatialStudyGround);
    expect(attempt.problem).toContain('bench');
    expect(edit(placed, { action: 'pack', id: 'bench' }).timber).toBe(build.timber);
  });

  it('extends the same authored frame repeatedly, and supports a closed loop without cyclic resolution', () => {
    let build = emptySpatialBuild();
    for (const [id, x, y] of [['a', 20, 0], ['b', 110, 0], ['c', 20, -90]]) {
      build = edit(build, { action: 'establish', id, point: { x, y, z: 24 }, height: 48 });
    }
    const ids = ['a', 'b', 'c'];
    let corners = ids.map(id => id + '/top');
    for (let height = 72; height <= 216; height += 48) {
      const level = height;
      for (const [i, from] of corners.entries()) {
        build = edit(build, { action: 'connect', id: `edge-${level}-${i}`, ends: [from, corners[(i + 1) % 3]] });
      }
      build = edit(build, { action: 'span', id: `deck-${level}`, corners });
      if (height === 216) break;
      const next = [];
      for (const [i, from] of corners.entries()) {
        const id = `up-${level}-${i}`;
        const { x, y } = build.joints.find(joint => joint.id === from);
        build = edit(build, { action: 'extend', id, from, point: { x, y, z: level + 48 }, grounded: false });
        next.push(id + '/end');
      }
      corners = next;
    }
    expect(build.surfaces.length).toBe(4);
    expect(build.joints.map(p => p.z)).toContain(216);
    const timber = build.timber;
    const rejected = editSpatialBuild(build, { action: 'pack', id: 'up-72-0' }, spatialStudyGround);
    // The two other legs and joined panels take over after this timber is removed.
    expect(rejected.timber).toBe(timber + 2);
    expect(rejected.joints.find(p => p.id === 'up-72-0/end').z).toBe(120);
    const blocked = editSpatialBuild(build, { action: 'move', id: 'a/base', point: { x: 20, y: 0, z: 80 } }, spatialStudyGround);
    expect(blocked.problem).toContain('ground');
    expect(build.timber).toBe(timber);
  });

  it('protects occupied support and the route off the platform', () => {
    const build = createSpatialStudyState(true);
    const onDeck = stance(53, -144, 72, 'deck-west');
    const withoutRamp = edit(build, { action: 'pack', id: 'ramp-east' });
    expect(playerCanKeepSupport(build, withoutRamp, onDeck, spatialStudyGround)).toBeFalse();
    const withoutDeck = edit(build, { action: 'pack', id: 'deck-west' });
    expect(playerCanKeepSupport(build, withoutDeck, onDeck, spatialStudyGround)).toBeFalse();
    expect(playerCanKeepSupport(build, withoutDeck, stance(76, 20, 24), spatialStudyGround)).toBeTrue();
  });
});
