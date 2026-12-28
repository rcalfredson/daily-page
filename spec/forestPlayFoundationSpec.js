import { valleyTreeClearance } from '../public/js/forest-cliff-renderer.js';
import { createRockyCliff } from '../public/js/forest-rocky-cliff.js';
import { BAY, RISE, STOREY, createPlayBuild, playLayout, playRecord, playTargets, rampChoices, rampGapHint, validPlayLayout } from '../public/js/forest-play-build.js';
import { emptySpatialBuild, spatialBuildSpace, spatialGeometry } from '../public/js/forest-spatial-construction.js';

describe('forest play foundations', () => {
  const start = { x: 0, y: 0, z: 0 };
  const record = play => playRecord(emptySpatialBuild(), play.board);
  const east = play => play.add(playTargets(play.board, 'tile')[0]);

  it('starts independent sites above and below the first without changing tower height or ramp direction', () => {
    const ground = x => ({ z: x < -100 ? -14 : x > 100 ? 13 : 0 });
    const play = createPlayBuild(null, ground);
    play.seed(start, 'tile');
    play.seed({ ...start, x: -395 }, 'room');
    expect(play.board.focus).toEqual({ x: -400, y: 0, z: 0.25 - 2 * RISE + STOREY });
    play.add(rampChoices(playTargets(play.board, 'slope')[0], ground).choices.find(r => r.next.z < play.board.focus.z));
    expect(play.board.focus.z).toBe(-11.75);
    play.seed({ ...start, x: 405 }, 'tile');
    expect(play.board.focus.z).toBe(18.25);
    play.add(rampChoices(playTargets(play.board, 'slope')[0], ground).choices[0]);
    expect(play.board.focus.z).toBe(66.25);
    const layout = playLayout(play.board);
    expect(layout.version).toBe(2);
    const restored = createPlayBuild(JSON.parse(JSON.stringify(layout)));
    expect(record(restored).surfaces).toEqual(record(play).surfaces);
    expect(playLayout(restored.board)).toEqual(layout);
  });

  it('offers both directions off a cliff and walks two successive descents after reload', () => {
    const ground = x => x <= 40 ? { z: 0 } : { z: -230, walkable: false, solid: true };
    const play = createPlayBuild(null, ground);
    play.seed(start, 'tile');
    for (let i = 0; i < 2; i++) {
      const before = playLayout(play.board);
      const { choices } = rampChoices(playTargets(play.board, 'slope')[0], ground);
      expect(choices.map(c => c.next.z - play.board.focus.z)).toEqual([STOREY, -STOREY]);
      expect(playLayout(play.board)).toEqual(before);
      play.add(choices[1]);
      play.undo();
      expect(playLayout(play.board)).toEqual(before);
      play.redo();
    }
    const restored = createPlayBuild(playLayout(play.board));
    const space = spatialBuildSpace(record(restored), ground);
    const from = { ...start, x: -60, support: 'ground', radius: 11 };
    const landing = space.traverse(from, 6 * BAY, 0);
    expect(landing?.z).toBe(0.25 - STOREY * 2);
    expect(space.traverse(landing, -60, 0)).toEqual(from);
  });

  it('keeps valley terrain lookups independent of distant floors and clear overhead decks', () => {
    const play = createPlayBuild();
    play.seed(start, 'tile');
    for (let i = 1; i <= 60; i++) play.seed({ x: -i * BAY, y: 0, z: -180 }, 'tile');
    const ground = jasmine.createSpy('ground').and.returnValue({ z: -200 });
    const from = { x: 0, y: 0, z: -200, support: 'ground', radius: 11 };
    const space = spatialBuildSpace(record(play), ground);
    expect(space.traverse(from, 2, 0)).toEqual({ ...from, x: 2 });
    expect(ground).toHaveBeenCalledTimes(1);

    // The centre is outside this low deck, but the walker's shoulder hits its edge.
    play.seed({ ...start, x: BAY, z: -180 }, 'tile');
    const lowDeck = spatialBuildSpace(record(play), ground);
    expect(lowDeck.traverse({ ...from, x: 28 }, 30, 0)).toBeNull();
  });

  it('fits a partial descent and a walkable exit across a sloping valley floor, including after reload', () => {
    const ground = (x, y) => ({ z: x <= 40 ? 0 : -36 + y * 0.3 });
    const play = createPlayBuild(null, ground);
    play.seed(start, 'tile');
    const down = rampChoices(playTargets(play.board, 'slope')[0], ground).choices[1];
    expect(down.next.z).toBe(-23.75);
    expect(down.parts[0].approach).toBeGreaterThan(0);
    play.add(down);
    const layout = playLayout(play.board);
    const restored = createPlayBuild(layout);
    expect(playLayout(restored.board)).toEqual(layout);
    const space = spatialBuildSpace(record(restored), ground);
    const from = { ...start, x: -60, support: 'ground', radius: 11 };
    const valley = space.traverse(from, 340, 0);
    expect(valley?.support).toBe('ground');
    expect(space.traverse(valley, -60, 0)).toEqual(from);
    const ramp = restored.board.parts.find(part => part.slope);
    restored.remove(ramp);
    expect(record(restored).surfaces).toHaveSize(2);
    restored.undo();
    expect(record(restored).surfaces).toHaveSize(4);
    east(restored);
    expect(record(restored).surfaces.some(s => s.id.startsWith('play/approach/'))).toBeFalse();
  });

  it('keeps a valley entrance when an uphill ramp takes the original entrance edge', () => {
    const basin = createRockyCliff(start, 0, 0, 42, 'escarpment');
    const ground = (x, y) => ({ z: basin.sample(x, y) });
    const play = createPlayBuild(null, ground);
    play.seed(start, 'tile');
    play.seed({ x: 480, y: -400 }, 'tile');
    const initial = record(play);
    const up = rampChoices(playTargets(play.board, 'slope')[1], ground).choices[0];
    play.add(up);
    const layout = playLayout(play.board);
    const restored = createPlayBuild(JSON.parse(JSON.stringify(layout)));
    const space = spatialBuildSpace(record(restored), ground);
    const from = { x: 480, y: -490, z: ground(480, -490).z, support: 'ground', radius: 11 };
    const high = space.traverse(from, up.next.x, up.next.y);
    expect(high?.z).toBe(up.next.z);
    expect(space.traverse(high, from.x, from.y)).toEqual(from);
    play.undo();
    expect(record(play).surfaces).toEqual(initial.surfaces);
    play.redo();
    expect(playLayout(play.board)).toEqual(layout);
  });

  it('can walk onto a floor extended from an older raised platform without changing the saved platform', () => {
    const layout = { version: 2, origin: [0, 0, -180], pieces: [['floor', 0, 0, 0, 0]], focus: 0 };
    const ground = () => ({ z: -193 });
    const play = createPlayBuild(layout, ground);
    east(play);
    const space = spatialBuildSpace(record(play), ground);
    const from = { x: 180, y: 0, z: -193, support: 'ground', radius: 11 };
    const platform = space.traverse(from, 0, 0);
    expect(platform?.z).toBe(-180);
    expect(space.traverse(platform, from.x, from.y)).toEqual(from);
    play.undo();
    expect(playLayout(play.board)).toEqual(layout);
  });

  it('fits a side entrance when the forward edge of a descent faces a drop', () => {
    const ground = x => ({ z: x <= 40 ? 0 : x > 280 ? -140 : -60 });
    const play = createPlayBuild(null, ground);
    play.seed(start, 'tile');
    play.add(rampChoices(playTargets(play.board, 'slope')[0], ground).choices[1]);
    const space = spatialBuildSpace(record(play), ground);
    const from = { x: 240, y: 90, z: -60, support: 'ground', radius: 11 };
    const landing = space.traverse(from, 240, 0);
    expect(landing?.z).toBe(-47.75);
    expect(space.traverse(landing, 0, 0)?.z).toBe(0.25);
    expect(space.traverse(landing, 240, 90)).toEqual(from);
  });

  it('clears generated pines only within reach of the build and returns them on undo', () => {
    const play = createPlayBuild();
    play.seed(start, 'tile');
    const covered = () => valleyTreeClearance(spatialGeometry(record(play)).panels);
    const tree = { x: 0, y: 0, elevation: -55, height: 60 };
    expect(covered()(tree)).toBeTrue();
    expect(covered()({ ...tree, x: 49 })).toBeTrue();
    expect(covered()({ ...tree, x: 80 })).toBeFalse();
    expect(covered()({ ...tree, elevation: -100 })).toBeFalse();
    play.undo();
    expect(covered()(tree)).toBeFalse();
  });

  it('offers only an ascent on level ground and checks the entire run before offering a descent', () => {
    const play = createPlayBuild();
    play.seed(start, 'tile');
    const edge = playTargets(play.board, 'slope')[0];
    const level = () => ({ z: 0 });
    const { choices } = rampChoices(edge, level);
    expect(choices).toHaveSize(1);
    expect(choices[0].next.z).toBe(48.25);
    expect(rampChoices(edge, x => ({ z: x > 120 ? -200 : 0 })).choices).toHaveSize(1);
    expect(rampChoices(edge, x => ({ z: x === 120 ? 35 : 0 })).message).toContain('high');
    expect(rampChoices(edge, x => ({ z: 0, loaded: x !== 120 })).message).toContain('load');
    play.add(choices[0]);
    const again = rampChoices(playTargets(play.board, 'slope')[0], level);
    play.add(again.choices[0]);
    expect(play.board.focus.z).toBe(96.25);
  });

  it('joins independently raised floors from either end and walks the saved connection both ways', () => {
    const ground = () => ({ z: -200 });
    for (const [bays, min, max] of [[1, 6, 24], [2, 6, 48], [3, 54, 96], [4, 54, 126]]) for (let height = min; height <= max; height += RISE) {
      for (const reverse of [false, true]) {
        const play = createPlayBuild();
        play.seed(start, 'tile');
        const low = play.board.focus;
        play.seed({ x: (bays + 1) * BAY, y: 0, z: height }, 'tile');
        const high = play.board.focus;
        play.board.focus = reverse ? high : low;
        const end = reverse ? low : high;
        const target = playTargets(play.board, 'slope').find(t => t.pos.x === (reverse ? high.x - BAY / 2 : BAY / 2));
        const { choices } = rampChoices(target, ground);
        const join = choices.find(step => step.next.z === end.z);
        expect(join.parts).toHaveSize(1);
        play.add(join);
        expect(play.board.floors).toHaveSize(2);
        const saved = playLayout(play.board);
        const restored = createPlayBuild(JSON.parse(JSON.stringify(saved)));
        expect(playLayout(restored.board)).toEqual(saved);
        const build = record(restored);
        const space = spatialBuildSpace(build, ground);
        const from = { ...low, radius: 11, support: build.surfaces[0].id };
        const top = space.traverse(from, high.x, 0);
        expect(top?.z).toBe(high.z);
        expect(space.traverse(top, low.x, 0)).toEqual(from);
        play.undo();
        expect(play.board.floors).toEqual([low, high]);
        play.redo();
        expect(playLayout(play.board)).toEqual(saved);
      }
    }
  });

  it('reaches the cliff from the valley turn before the standard landing would leave too little room', () => {
    const pieces = [
      ['floor', 17, 9, 0, 0], ['floor', 18, 9, 0, 0],
      ['floor', 23, 12, -29, 0], ['ramp', 23, 12, -29, 3, 1], ['floor', 23, 9, -21, 0]
    ];
    const layout = { version: 2, origin: [526, -596, 0.25], pieces, focus: 3 };
    const play = createPlayBuild(layout);
    const turn = play.board.focus, cliff = play.board.floors[1];
    const west = () => playTargets(play.board, 'slope').find(t => t.pos.x < play.board.focus.x);
    const ground = () => ({ z: -222 });
    const { choices } = rampChoices(west(), ground);
    expect(choices.map(step => step.next.z)).toEqual([cliff.z, turn.z - STOREY]);
    expect(rampChoices(west(), x => ({ z: x < turn.x - 300 ? 50 : -222 })).choices).toEqual([choices[1]]);
    play.add(choices[0]);
    const saved = playLayout(play.board);
    expect(saved.pieces.at(-1)).toEqual(['ramp-4', 23, 9, -21, 2, 2.625]);
    const build = record(createPlayBuild(saved));
    const space = spatialBuildSpace(build, ground);
    const from = { ...turn, radius: 12, support: build.surfaces.at(-2).id };
    const top = space.traverse(from, cliff.x, cliff.y);
    expect(top?.z).toBe(cliff.z);
    expect(space.traverse(top, turn.x, turn.y)?.z).toBe(turn.z);
    for (const extra of [['floor', 20, 9, -10, 0], ['floor', 19, 9, -1, 0]]) {
      expect(validPlayLayout({ ...saved, pieces: [...saved.pieces, extra] })).toBeFalse();
    }
    expect(validPlayLayout({ ...layout, pieces: [...pieces, ['ramp-4', 23, 9, -21, 2, 2.75]] })).toBeFalse();
  });

  it('explains how much space a connection needs without moving either floor', () => {
    const hint = (x, z) => rampGapHint({ focus: start, floors: [{ x, y: 0, z }] });
    expect(hint(BAY, 18)).toContain('1 empty tile');
    expect(hint(2 * BAY, 30)).toContain('2 empty tiles');
    expect(hint(2 * BAY, 78)).toContain('3 empty tiles');
    expect(hint(2 * BAY, 24)).toBeNull();
    expect(hint(3 * BAY, 42)).toBeNull();
  });

  it('checks the short run for hills and rejects steep or obstructed joins', () => {
    const play = createPlayBuild();
    play.seed(start, 'tile');
    play.seed({ ...start, x: 2 * BAY, z: 18 }, 'tile');
    const eastRamp = () => playTargets(play.board, 'slope').find(t => t.pos.x === BAY / 2);
    play.board.focus = play.board.floors[0];
    expect(rampChoices(eastRamp(), x => ({ z: x === BAY ? 12 : 0 })).message).toContain('high');
    play.board.focus = play.board.floors[1];
    play.add(playTargets(play.board, 'wall')[2]);
    play.board.focus = play.board.floors[0];
    expect(eastRamp()).toBeUndefined();
    const layout = playLayout(play.board);
    expect(validPlayLayout({ ...layout, pieces: [['floor', 0, 0, 0, 0], ['short-ramp', 0, 0, 0, 0, 0.625]] })).toBeFalse();
  });

  it('checks each direction for obstructions and reuses a matching landing', () => {
    const play = createPlayBuild();
    play.seed(start, 'room');
    const top = play.board.focus;
    play.seed({ ...start, x: BAY }, 'tile');
    play.seed({ ...start, x: 3 * BAY, z: 2 * STOREY }, 'tile');
    play.board.focus = top;
    const { ramps } = playTargets(play.board, 'slope')[0];
    expect(ramps).toHaveSize(1);
    expect(ramps[0].next.z).toBe(96.25);
    expect(ramps[0].parts).toHaveSize(1);
    play.add(ramps[0]);
    expect(validPlayLayout(playLayout(play.board))).toBeTrue();
  });

  it('clears interior high spots, varies downhill posts, shares corners and never refits on reload', () => {
    const ground = (x, y) => ({ z: x === 20 && y === 20 ? 14 : -x / 10 + y / 20 });
    const play = createPlayBuild(null, ground);
    play.seed(start, 'tile');
    expect(play.board.focus.z).toBe(14.25);
    east(play);
    expect(play.board.focus.z).toBe(14.25);
    const posts = p => spatialGeometry(record(p)).members.filter(m => m.from.x === m.to.x && m.from.y === m.to.y && m.from.z !== m.to.z);
    expect(posts(play)).toHaveSize(6);
    for (const { to } of posts(play)) expect(to.z).toBe(ground(to.x, to.y).z);
    const saved = playLayout(play.board);
    play.undo();
    expect(posts(play)).toHaveSize(4);
    play.redo();
    expect(posts(createPlayBuild(saved, () => null))).toEqual(posts(play));
  });

  it('walks both ways across a raised lip but cannot climb a full storey from the side', () => {
    const ground = x => ({ z: x > 100 ? 1 : 0 });
    const play = createPlayBuild(null, ground);
    play.seed(start, 'tile');
    play.seed({ ...start, x: 400 }, 'room');
    const space = spatialBuildSpace(record(play), ground);
    const from = { x: 330, y: 0, z: 1, radius: 12, support: 'ground' };
    const on = space.traverse(from, 400, 0);
    expect(on?.z).toBe(6.25);
    expect(space.traverse(on, from.x, 0)).toEqual(from);
  });

  it('extends from a generated basin rim without following the drop or planting posts in the void', () => {
    const basin = createRockyCliff(start, 0, 0, 42, 'basin');
    const ground = (x, y) => {
      const z = basin.sample(x, y);
      return { z, walkable: z >= -2, solid: true };
    };
    const play = createPlayBuild(null, ground);
    play.seed({ ...start, x: 80 }, 'tile');
    east(play);
    east(play);
    expect(ground(240, 0).z).toBeLessThan(-150);
    expect(play.board.focus).toEqual({ x: 240, y: 0, z: 0.25 });
    expect(play.board.parts.at(-1).footings).toEqual([0, 0, 0, 0]);
    const space = spatialBuildSpace(record(play), ground);
    const from = { ...start, x: 20, support: 'ground', radius: 11 };
    const lookout = space.traverse(from, 240, 0);
    expect(lookout?.z).toBe(0.25);
    expect(space.traverse(lookout, 20, 0)).toEqual(from);
  });

  it('spans water level from shore and keeps open water impassable', () => {
    const ground = x => ({ z: 0, walkable: x <= 30 || x >= 210 });
    const play = createPlayBuild(null, ground);
    expect(play.seed({ ...start, x: BAY }, 'tile')).toContain('land');
    play.seed(start, 'tile');
    for (let i = 0; i < 3; i++) east(play);
    const space = spatialBuildSpace(record(createPlayBuild(playLayout(play.board))), ground);
    const from = { ...start, x: -60, support: 'ground', radius: 11 };
    const across = space.traverse(from, 300, 0);
    expect(across?.support).toBe('ground');
    expect(space.traverse(across, -60, 0)).toEqual(from);
    expect(space.traverse({ ...from, y: BAY }, 300, BAY)).toBeNull();
  });

  it('refuses a buried extension or missing terrain without recording an edit', () => {
    const play = createPlayBuild(null, x => x > 200 ? null : { z: x > 40 ? 8 : 0 });
    play.seed(start, 'tile');
    expect(east(play)).toContain('hillside');
    expect(play.seed({ ...start, x: 240 }, 'tile')).toContain('load');
    play.undo();
    expect(play.board.parts).toHaveSize(0);
  });

  it('retains legacy geometry and validates fine levels, footing lengths and signed ramps', () => {
    const old = { version: 1, origin: [0, 0, 0.25], focus: 1, pieces: [
      ['floor', 0, 0, 0, 0], ['tower', 0, 0, 1, 0], ['ramp', 0, 0, 1, 0], ['floor', 3, 0, 0, 0]
    ] };
    const play = createPlayBuild(old);
    const upgraded = playLayout(play.board);
    expect(upgraded.pieces[1][3]).toBe(8);
    expect(upgraded.pieces[2][5]).toBe(-1);
    expect(record(createPlayBuild(upgraded))).toEqual(record(play));
    for (const row of [['floor', 0, 0, 7, 0], ['floor', 5, 0, 0, 0, [0, -1, 0, 0]],
      ['floor', 5, 0, 0, 0, [0, 0, 0, 0], [0, 0, 0, 65]], ['floor', 5, 0, 0, 0, [0, 0, 0, 0], [1]],
      ['floor', 5, 0, 0, 0, [0, 0, 0, 193]], ['ramp', 5, 0, 2, 0, 0], ['ramp', 5, 0, 2, 0, -0.3],
      ['ramp', 5, 0, 2, 0, -0.5, 65], ['ramp', 5, 0, 2, 0, 1, 10], ['tower', 5, 0, 1.5, 0]]) {
      expect(validPlayLayout({ ...upgraded, pieces: [...upgraded.pieces, row] })).toBeFalse();
    }
  });
});
