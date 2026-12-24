import { BAY, STOREY, clearPlayOverlap, createPlayBuild, playRecord, playTargets } from '../public/js/forest-play-build.js';
import { emptySpatialBuild, spatialBuildSpace, spatialGeometry } from '../public/js/forest-spatial-construction.js';

describe('temporary forest building', () => {
  const origin = { x: 0, y: 0, z: 0 };
  const saved = emptySpatialBuild(0);
  it('stacks complete storeys and reverses one tap at a time without changing saved geometry', () => {
    const play = createPlayBuild(), { board } = play;
    play.seed(origin, 'room');
    play.add(playTargets(board, 'room').find(t => t.up));
    expect(board.focus.z).toBe(board.base.z + 2 * STOREY);
    const tower = playRecord(saved, board);
    expect(tower.surfaces.length).toBe(3);
    expect(tower.members.length).toBe(20);
    play.undo();
    expect(board.focus.z).toBe(board.base.z + STOREY);
    play.redo();
    expect(playRecord(saved, board).members).toEqual(tower.members);
    play.undo();
    play.add(playTargets(board, 'wall')[0]);
    expect(spatialGeometry(playRecord(saved, board)).barriers.length).toBe(2);
    expect(play.canRedo()).toBeFalse();
    play.undo();
    play.undo();
    expect(playRecord(saved, board)).toBe(saved);
    expect(saved).toEqual(emptySpatialBuild(0));
  });

  it('walks from grass up a ramp to a tower and back in every direction', () => {
    for (let i = 0; i < 4; i++) {
      const play = createPlayBuild(), { board } = play;
      play.seed(origin, 'room');
      play.add(playTargets(board, 'slope')[i]);
      const space = spatialBuildSpace(playRecord(saved, board), () => ({ z: 0 }));
      const start = { x: board.focus.x * 4 / 3, y: board.focus.y * 4 / 3, z: 0, support: 'ground', radius: 12 };
      const top = space.traverse(start, 0, 0);
      expect(top?.z).toBe(board.base.z + STOREY);
      if (top) expect(space.traverse(top, start.x, start.y)).toEqual(start);
      play.undo();
      expect(board.floors.length).toBe(2);
    }
  });

  it('keeps the ramp clear when tapping grass underneath or extending another tile', () => {
    const play = createPlayBuild(), { board } = play;
    play.seed(origin, 'tile');
    play.add(playTargets(board, 'slope')[0]);
    const landing = board.focus;
    play.seed({ ...origin, x: BAY }, 'tile');
    expect(board.focus).toBe(landing);
    expect(board.floors.length).toBe(2);
    play.seed({ ...origin, x: BAY, y: BAY }, 'tile');
    expect(playTargets(board, 'tile').some(step => step.next.y === 0)).toBeFalse();
    play.undo();
    play.undo();
    expect(playTargets(board, 'tile')).toHaveSize(4);
  });

  it('removes a shared wall without losing later work and restores just that wall on undo', () => {
    const play = createPlayBuild(), { board } = play;
    play.seed(origin, 'tile');
    play.add(playTargets(board, 'tile')[0]);
    play.add(playTargets(board, 'wall')[2]);
    const wall = board.parts.at(-1);
    play.add(playTargets(board, 'wall')[1]);
    play.add(playTargets(board, 'room').find(t => t.up));
    const original = [...board.parts], focus = board.focus;
    const hallway = () => spatialBuildSpace(playRecord(saved, board), () => ({ z: 0 }))
      .traverse({ ...origin, radius: 11, support: 'ground' }, BAY, 0);
    expect(hallway()).toBeNull();
    play.removeWall(wall);
    expect(board.parts).toEqual(original.filter(p => p !== wall));
    expect(board.focus).toBe(focus);
    expect(hallway()?.x).toBe(BAY);
    play.undo();
    expect(board.parts).toEqual(original);
    expect(hallway()).toBeNull();
    play.redo();
    expect(hallway()?.x).toBe(BAY);
    play.undo();
    play.undo();
    expect(board.floors.length).toBe(2);
    expect(board.parts).toContain(wall);
  });

  it('clears overlaps after placement on both sides, on ground and on a raised floor', () => {
    for (const tool of ['tile', 'room']) {
      const play = createPlayBuild(), { board } = play;
      play.seed(origin, tool);
      play.add(playTargets(board, 'tile')[0]);
      const space = () => spatialBuildSpace(playRecord(saved, board), () => ({ z: 0 }));
      const before = space();
      play.add(playTargets(board, 'wall')[2]);
      const after = space();
      for (const x of [37, 42]) {
        const from = before.traverse({ ...origin, z: board.focus.z, radius: 11,
          support: playRecord(saved, board).surfaces[tool === 'room' ? 1 : 0].id }, x, 0);
        if (tool === 'tile') Object.assign(from, { support: 'ground', z: 0 });
        const away = x < 40 ? -1 : 1;
        expect(after.traverse(from, x + away, 0)).toBeNull();
        const safe = clearPlayOverlap(from, before, after, () => true);
        expect((safe.x - x) * away).toBeGreaterThan(0);
        expect(safe.z).toBe(from.z);
        expect(after.traverse(safe, safe.x + away * 5, 0)).not.toBeNull();
        expect(after.traverse(safe, x, 0)).toBeNull();
        expect(clearPlayOverlap(safe, before, after, () => true)).toBe(safe);
      }
    }
  });

  it('respects ground obstacles when a wall appears at the player', () => {
    const play = createPlayBuild(), { board } = play;
    play.seed(origin, 'tile');
    const space = () => spatialBuildSpace(playRecord(saved, board), () => ({ z: 0 }));
    const before = space();
    play.add(playTargets(board, 'wall')[0]);
    play.add(playTargets(board, 'wall')[1]);
    const after = space(), from = { x: 39, y: 39, z: 0, support: 'ground', radius: 11 };
    const safe = clearPlayOverlap(from, before, after, p => p.x < 40 && p.y < 40);
    expect(after.traverse(safe, 0, 0)).not.toBeNull();
    expect(clearPlayOverlap(from, before, after, () => false)).toBeNull();
  });

  it('grows from a single tile and shares a wall between neighbors', () => {
    const play = createPlayBuild(), { board } = play;
    play.seed(origin, 'tile');
    play.add(playTargets(board, 'tile')[0]);
    expect(board.focus.x).toBe(BAY);
    play.add(playTargets(board, 'wall')[2]);
    board.focus = board.base;
    expect(playTargets(board, 'wall')).toHaveSize(3);
  });
});
