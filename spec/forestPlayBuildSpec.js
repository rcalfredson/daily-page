import { playRemovalFeedback, rampHandles } from '../public/js/forest-spatial-scene.js';
import { playGrid, BAY, deckBankSample, STOREY, REACH_HINT, targetInReach, withinBuildReach, removalInReach, rampFloorTargets, rampChoices, clearPlayOverlap, createPlayBuild, landingBelow, playLayout, validPlayLayout, playRecord, playTargets } from '../public/js/forest-play-build.js';
import { emptySpatialBuild, spatialBuildSpace, spatialGeometry } from '../public/js/forest-spatial-construction.js';

describe('forest play building', () => {
  const origin = { x: 0, y: 0, z: 0 };
  const saved = emptySpatialBuild(0);
  const descending = (board, index) => playTargets(board, 'slope')[index].ramps.find(r => r.next.z < board.focus.z);
  it('spans a room from a wall top without interior posts and keeps both levels walkable', () => {
    for (const version of [2, 3]) {
      const grid = playGrid({ version });
      const ground = () => ({ z: 0 });
      const play = grid.createPlayBuild(null, ground);
      const { board } = play;
      play.seed(origin, 'tile');
      play.add(grid.playTargets(board, 'tile')[1]);
      play.add(grid.playTargets(board, 'wall')[0]);
      const wall = board.parts.at(-1);
      board.selectedWall = wall;
      const [inside, outside] = grid.playTargets(board, 'tile');
      expect(inside.next).toEqual({ x: 0, y: grid.BAY, z: 48.25 });
      expect(outside.next).toEqual({ x: grid.BAY, y: grid.BAY, z: 48.25 });
      for (const step of [inside, outside]) {
        expect(grid.targetInReach({ ...step.pos, x: step.pos.x + 120, z: 16.25 }, step)).toBeTrue();
        expect(grid.targetInReach({ ...step.pos, x: step.pos.x + 121, z: 16.25 }, step)).toBeFalse();
      }
      play.add(inside);
      expect(board.focus).toEqual(inside.next);
      play.undo();
      expect(board.selectedWall).toBe(wall);
      play.redo();
      expect(board.selectedWall).toBeNull();
      play.add(grid.playTargets(board, 'tile').find(t => t.next.y === 0));
      const layout = grid.playLayout(board);
      expect(layout.pieces.slice(-2)).toEqual([['floor', 0, 1, 8, 0], ['floor', 0, 0, 8, 0]]);
      const restored = grid.createPlayBuild(layout).board;
      restored.selectedWall = restored.parts[2];
      expect(grid.playTargets(restored, 'tile').map(t => t.next)).toEqual([outside.next]);
      const space = spatialBuildSpace(grid.playRecord(saved, restored), ground);
      for (const start of [restored.floors[0], restored.focus]) {
        const from = { ...start, radius: 12, support: grid.playPanelId({ floor: start }) };
        expect(space.traverse(from, 0, grid.BAY)?.z).toBe(start.z);
      }
    }
  });

  it('reserves clearance for ramps and checks terrain before placing a wall-top floor', () => {
    const grid = playGrid({ version: 3 });
    const layout = { version: 3, origin: [0, 0, 0.25], focus: 0, pieces: [
      ['floor', 0, 0, 0, 0], ['wall', 0, 0, 0, 0], ['short-ramp', 2, 0, 0, 2, 0.25]
    ] };
    const play = grid.createPlayBuild(layout, () => ({ z: 50 }));
    play.board.selectedWall = play.board.parts[1];
    const targets = grid.playTargets(play.board, 'tile');
    expect(targets.map(t => t.next.x)).toEqual([0]);
    expect(play.add(targets[0])).toContain('hillside');
    expect(grid.playLayout(play.board)).toEqual(layout);
  });

  it('stacks parallel ramps a storey apart and walks both levels after reload', () => {
    for (const version of [2, 3]) {
      const grid = playGrid({ version });
      const layout = { version, origin: [0, 0, 0.25], focus: 2, pieces: [
        ['floor', 0, 0, 0, 0], [version === 3 ? 'ramp-4' : 'ramp', 0, 0, 0, 0, 1],
        ['floor', 160 / grid.BAY + 1, 0, 8, 0], ['floor', 0, 0, 8, 0]
      ] };
      const play = grid.createPlayBuild(layout);
      const east = grid.playTargets(play.board, 'slope').find(t => t.pos.x > 0);
      expect(east).toBeDefined();
      if (!east) continue;
      const { choices } = grid.rampChoices(east, () => ({ z: 0 }), play.board.focus);
      expect(choices.map(c => c.next.z)).toEqual([version === 3 ? 60.25 : 96.25]);
      play.add(choices[0]);
      if (version === 3) {
        for (let i = 1; i < 4; i++) play.add(grid.playTargets(play.board, 'slope')[0].ramps[0]);
        play.add(grid.playTargets(play.board, 'tile')[0]);
      }
      const savedLayout = grid.playLayout(play.board);
      expect(validPlayLayout(savedLayout)).toBeTrue();
      const { board } = grid.createPlayBuild(savedLayout);
      const build = grid.playRecord(saved, board);
      const space = spatialBuildSpace(build, () => ({ z: 0 }));
      for (const start of [board.floors[0], board.floors[2]]) {
        const from = { ...start, radius: 12, support: grid.playPanelId({ floor: start }) };
        const top = space.traverse(from, board.focus.x, 0);
        expect(top?.z).toBe(start.z + STOREY);
        if (top) expect(space.traverse(top, 0, 0)).toEqual(from);
      }
    }
  });

  it('joins an existing landing above a reverse-built ramp and rejects intersecting spans', () => {
    const layout = { version: 3, origin: [0, 0, 0.25], focus: 0, pieces: [
      ['ramp-4', 5, 0, 8, 2, -1], ['floor', 0, 0, 8, 0], ['floor', 5, 0, 16, 0]
    ] };
    const grid = playGrid(layout);
    const play = grid.createPlayBuild(layout);
    const east = grid.playTargets(play.board, 'slope').find(t => t.pos.x > 0);
    expect(east.ramps.length).toBe(1);
    expect(east.ramps[0].parts.length).toBe(1);
    play.add(east.ramps[0]);
    for (let i = 1; i < 4; i++) play.add(grid.playTargets(play.board, 'slope')[0].ramps[0]);
    expect(play.board.focus).toEqual(play.board.floors[1]);
    expect(play.board.floors.length).toBe(2);
    expect(validPlayLayout(grid.playLayout(play.board))).toBeTrue();

    const lower = layout.pieces[0];
    for (const blocked of [
      ['ramp-4', 0, 0, 7, 0, 1], // parallel but less than a storey apart
      ['ramp-4', 0, 0, 8, 0, -1], // crosses the lower slope
      ['ramp-4', 0, 0, 8, 0, 0.5], // converges at the far end
      ['ramp-4', 2, -2, 0, 1, 1], // perpendicular
      ['floor', 2, 0, 3, 0]
    ]) {
      expect(validPlayLayout({ ...layout, focus: blocked[0] === 'floor' ? 0 : -1, pieces: [lower, blocked] })).toBeFalse();
    }
  });

  it('fits a compact ramp to a six-unit gap from either side and walks it after reload', () => {
    for (const focus of [0, 1]) {
      const layout = { version: 3, origin: [2322, -679, -113.75], focus,
        pieces: [['floor', 0, 0, 0, 0], ['floor', -2, 0, 1, 0]] };
      const grid = playGrid(layout);
      const play = grid.createPlayBuild(layout);
      const target = grid.playTargets(play.board, 'slope').find(t => t.pos.x === (focus ? 2262 : 2302));
      const ground = () => ({ z: -240 });
      const { choices } = grid.rampChoices(target, ground, play.board.focus);
      expect(choices.map(c => c.next.z)).toEqual(focus ? [-95.75, -113.75] : [-107.75, -125.75]);
      play.add(choices[focus]);
      expect(play.board.focus).toBe(play.board.floors[1 - focus]);
      const savedLayout = grid.playLayout(play.board);
      expect(validPlayLayout(savedLayout)).toBeTrue();
      const { board } = grid.createPlayBuild(savedLayout);
      const space = spatialBuildSpace(grid.playRecord(saved, board), ground);
      const [low, high] = board.floors;
      const from = { ...low, radius: 12, support: grid.playPanelId({ floor: low }) };
      const top = space.traverse(from, high.x, high.y);
      expect(top?.z).toBe(high.z);
      if (top) expect(space.traverse(top, low.x, low.y)).toEqual(from);
    }
  });

  it('requires a full storey above the highest part of the ramp under a floor', () => {
    for (const clearance of [42, 48]) {
      const layout = { version: 3, origin: [2402, -759, -143.75], focus: 0,
        pieces: [['ramp-4', 0, 0, 0, 1, -1], ['floor', 0, 3, clearance / 6 - 2, 0]] };
      const grid = playGrid(layout);
      const { board } = grid.createPlayBuild(layout);
      expect(grid.playTargets(board, 'tile').some(t => t.next.y === -679)).toBe(clearance === 48);
      layout.pieces.push(['floor', 0, 2, clearance / 6 - 2, 0]);
      expect(validPlayLayout(layout)).toBe(clearance === 48);
    }
  });

  it('resumes a compact descent and undoes its intermediate landing independently', () => {
    const grid = playGrid({ version: 3 });
    const initial = grid.createPlayBuild({ version: 3, origin: [0, 0, 48.25], focus: 0,
      pieces: [['floor', 0, 0, 0, 0]] });
    const east = grid.playTargets(initial.board, 'slope')[0];
    const ground = x => ({ z: 0, loaded: x <= 60 });
    const { choices } = grid.rampChoices(east, ground);
    expect(choices.map(c => c.next.z)).toEqual([60.25, 36.25]);
    initial.add(choices[1]);
    const play = grid.createPlayBuild(grid.playLayout(initial.board));
    const { board } = play;
    board.selectedRamp = board.parts[1];
    const [next] = grid.playTargets(board, 'slope');
    expect(grid.rampChoices(next, ground).message).toContain('not loaded');
    play.add(next.ramps[1]);
    expect(grid.playTargets(board, 'wall')).toEqual([]);
    play.add(grid.playTargets(board, 'tile')[0]);
    expect(board.focus).toEqual({ x: 120, y: 0, z: 24.25 });
    expect(board.selectedRamp).toBeNull();
    play.undo();
    expect(board.selectedRamp).toBe(board.parts[2]);
    play.undo();
    expect(board.selectedRamp).toBe(board.parts[1]);
    play.redo();
    expect(board.selectedRamp).toBe(board.parts[2]);
    play.redo();
    expect(board.focus.z).toBe(24.25);
    expect(validPlayLayout(grid.playLayout(board))).toBeTrue();
  });

  it('keeps compact panels on their own grid across saves, traversal and removal', () => {
    const empty = { version: 3, origin: null, pieces: [], focus: -1 };
    const grid = playGrid(empty);
    expect(grid.BAY).toBe(40);
    expect(BAY).toBe(80);
    const play = grid.createPlayBuild(empty);
    play.seed(origin, 'tile');
    const east = () => grid.playTargets(play.board, 'tile')[0];
    for (let i = 1; i <= 3; i++) {
      expect(grid.targetInReach(origin, east())).toBeTrue();
      play.add(east());
      expect(play.board.focus.x).toBe(i * 40);
    }
    expect(grid.targetInReach(origin, east())).toBeFalse();
    const start = play.board.focus;
    for (let i = 0; i < 4; i++) {
      const target = grid.playTargets(play.board, 'slope')[0];
      const result = grid.rampChoices(target, () => ({ z: 0 }));
      play.add(result.choices[0]);
      expect(play.board.selectedRamp.landing.z).toBe(0.25 + 12 * (i + 1));
      expect(play.board.floors.length).toBe(4);
      expect(validPlayLayout(grid.playLayout(play.board))).toBeTrue();
    }
    play.add(grid.playTargets(play.board, 'tile')[0]);
    const layout = grid.playLayout(play.board);
    expect(layout.version).toBe(3);
    expect(validPlayLayout(layout)).toBeTrue();
    const restored = grid.createPlayBuild(layout);
    const { board } = restored;
    expect(board.focus).toEqual({ x: 320, y: 0, z: 48.25 });
    const build = grid.playRecord(saved, board);
    const space = spatialBuildSpace(build, () => ({ walkable: false, z: 0 }));
    const from = { ...start, support: build.surfaces[3].id, radius: 12 };
    const top = space.traverse(from, 320, 0);
    expect(top?.z).toBe(board.focus.z);
    if (top) expect(space.traverse(top, start.x, 0)).toEqual(from);
    for (const part of [...board.parts]) restored.remove(part);
    expect(grid.playLayout(board)).toEqual(empty);
  });

  it('rebuilds missing floors at either level end of a saved ramp', () => {
    for (const direction of [0, 1, 2, 3]) {
      const play = createPlayBuild();
      play.seed(origin, 'tile');
      play.add(playTargets(play.board, 'slope')[direction].ramps[0]);
      const [start, ramp, end] = play.board.parts;
      expect(rampFloorTargets(play.board, ramp)).toEqual([]);
      play.remove(end);
      expect(rampFloorTargets(play.board, ramp).map(t => t.next)).toEqual([ramp.landing]);
      play.remove(start);
      const restored = createPlayBuild(playLayout(play.board));
      const { board } = restored;
      const options = () => rampFloorTargets(board, board.parts[0]);
      expect(options().length).toBe(2);
      for (const floor of [ramp.source, ramp.landing]) {
        const step = options()[0];
        expect(step.next).toEqual(floor);
        expect(targetInReach(step.pos, step)).toBeTrue();
        expect(restored.add(step)).toBeUndefined();
        expect(board.focus).toEqual(floor);
        expect(validPlayLayout(playLayout(board))).toBeTrue();
      }
      expect(options()).toEqual([]);
      const build = playRecord(saved, board);
      const space = spatialBuildSpace(build, () => ({ walkable: false, z: 0 }));
      const from = { ...ramp.source, support: build.surfaces[1].id, radius: 12 };
      const across = space.traverse(from, ramp.landing.x, ramp.landing.y);
      expect(across?.support).toBe(build.surfaces[2].id);
      if (across) expect(space.traverse(across, from.x, from.y)).toEqual(from);
      restored.undo();
      expect(options().length).toBe(1);
      restored.redo();
      expect(options()).toEqual([]);
    }
  });
  it('crosses a dry bank at a deck corner both ways without opening the water', () => {
    const floor = { ...origin, z: 0.25 };
    const record = playRecord(saved, { parts: [{ floor }] });
    const bank = { surface: 'bank', walkable: false, z: 0 };
    const water = { ...bank, surface: 'water' };
    const edge = BAY / 2, radius = 12;
    const point = { worldX: -edge - 1, worldY: edge, radius };
    const space = spatialBuildSpace(record, (x, y) => {
      const distance = -edge - x + 3;
      const land = distance <= 0 ? water : { ...bank, walkable: distance > radius };
      return deckBankSample(land, { worldX: x, worldY: y, radius }, [floor]);
    });
    const start = { x: -edge + 1, y: edge, radius, z: floor.z, support: record.surfaces[0].id };
    const ashore = space.traverse(start, -edge - 20, edge);
    expect(ashore.support).toBe('ground');
    expect(space.traverse(ashore, start.x, start.y)).toEqual(start);
    expect(space.traverse(start, -edge + 5, edge + 5)).toBeNull();
    expect(deckBankSample(bank, point, [])).toBe(bank);
    expect(deckBankSample(bank, point, [{ ...floor, z: STOREY }])).toBe(bank);
    expect(deckBankSample(bank, { ...point, worldY: edge + 14 }, [floor])).toBe(bank);
  });
  it('measures reach from eye height to the nearest point of the attachment edge', () => {
    const play = createPlayBuild(), { board } = play;
    play.seed(origin, 'tile', origin);
    const east = tool => playTargets(board, tool).find(t => t.pos.x > board.focus.x);
    expect(targetInReach(origin, east('tile'))).toBeTrue();
    play.add(east('tile'));
    const closer = { x: 5, y: 39, z: 0 };
    for (const tool of ['tile', 'wall', 'slope']) {
      expect(targetInReach(origin, east(tool))).toBeFalse();
      expect(targetInReach(closer, east(tool))).toBeTrue();
      expect(targetInReach({ ...closer, y: 60 }, east(tool))).toBeFalse();
    }
    expect(withinBuildReach(origin, { ...origin, z: 152 })).toBeTrue();
    expect(withinBuildReach(origin, { ...origin, z: -89 })).toBeFalse();
    expect(play.seed({ x: 3 * BAY, y: 0, z: 0 }, 'tile', origin)).toBe(REACH_HINT);
    play.add(east('tile'));
    const last = board.parts.at(-1), revision = board.revision;
    expect(play.remove(last, origin)).toContain('closer');
    expect(board.revision).toBe(revision);
    play.remove(last, closer);
    expect(board.parts).not.toContain(last);
    play.undo();
    expect(board.parts).toContain(last);
    play.redo();
    expect(board.parts).not.toContain(last);
  });

  it('stacks from the supporting floor until the base of the next tower is too high', () => {
    const play = createPlayBuild();
    play.seed(origin, 'tile');
    for (let level = 0; level <= 4; level++) {
      const up = playTargets(play.board, 'room').find(t => t.up);
      expect(targetInReach(origin, up)).toBe(level < 4);
      if (level < 4) play.add(up);
    }
    expect(removalInReach(origin, play.board.parts.at(-1))).toBeFalse();
  });

  it('allows a full long ramp from a nearby edge, then requires walking to continue', () => {
    const play = createPlayBuild(), { board } = play;
    play.seed(origin, 'tile');
    play.seed({ x: 5 * BAY, y: 0, z: 126 }, 'tile');
    board.focus = board.floors[0];
    const edge = playTargets(board, 'slope')[0];
    const ground = jasmine.createSpy('ground').and.returnValue({ z: -200 });
    expect(rampChoices(edge, ground, { ...origin, x: -BAY }).message).toBe(REACH_HINT);
    expect(ground).not.toHaveBeenCalled();
    const { choices } = rampChoices(edge, ground, origin);
    expect(choices.map(c => c.next.x)).toEqual([5 * BAY, 3 * BAY]);
    play.add(choices[0]);
    expect(removalInReach(origin, choices[0].parts[0])).toBeTrue();
    expect(removalInReach({ ...origin, z: -200 }, choices[0].parts[0])).toBeFalse();
    const next = playTargets(board, 'slope')[0];
    expect(targetInReach(origin, next)).toBeFalse();
    expect(targetInReach(board.focus, next)).toBeTrue();
  });

  it('round trips a tower, wall and ramp, including removal of its base and ramp after reload', () => {
    const play = createPlayBuild(), { board } = play;
    play.seed({ x: -500, y: 20, z: 0.12345 }, 'room');
    play.add(playTargets(board, 'wall')[0]);
    play.add(descending(board, 0));
    const savedLayout = JSON.parse(JSON.stringify(playLayout(board)));
    const restored = createPlayBuild(savedLayout);
    const b = restored.board;
    expect(playLayout(b)).toEqual(savedLayout);
    expect(playRecord(saved, b).surfaces).toEqual(playRecord(saved, board).surfaces);
    restored.remove(b.parts[0]);
    expect(b.base).toEqual(board.base);
    const ramp = b.parts.find(part => part.slope);
    restored.remove(ramp);
    expect(b.floors).toHaveSize(2);
    expect(playTargets(b, 'tile')).toHaveSize(4);
    restored.undo();
    expect(playTargets(b, 'tile')).toHaveSize(3);
    restored.undo();
    expect(playLayout(b)).toEqual(savedLayout);
    restored.redo();
    restored.redo();
    expect(validPlayLayout(playLayout(b))).toBeTrue();
  });

  it('can remove every floor before the last wall, reload and start fresh', () => {
    const play = createPlayBuild();
    play.seed(origin, 'tile');
    play.add(playTargets(play.board, 'wall')[0]);
    play.remove(play.board.parts[0]);
    const restored = createPlayBuild(playLayout(play.board));
    expect(restored.board.focus).toBeNull();
    restored.remove(restored.board.parts[0]);
    expect(restored.board.base).toBeNull();
    expect(createPlayBuild(playLayout(restored.board)).board.parts).toEqual([]);
    restored.seed({ ...origin, x: 45 }, 'tile');
    expect(restored.board.base.x).toBe(45);
  });

  it('lands on the next clear floor when removing a storey underfoot', () => {
    const play = createPlayBuild(), { board } = play;
    play.seed(origin, 'room');
    play.add(playTargets(board, 'room').find(t => t.up));
    const from = { ...board.focus, support: playRecord(saved, board).surfaces.at(-1).id, radius: 11 };
    play.remove(board.parts.at(-1));
    const record = playRecord(saved, board);
    const space = spatialBuildSpace(record, () => ({ z: 0 }));
    const safe = landingBelow(from, space, spatialGeometry(record).surfaces, () => true);
    expect(safe.z).toBe(from.z - STOREY);
    expect(safe.support).toBe(record.surfaces.at(-1).id);
  });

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
      play.add(descending(board, i));
      const space = spatialBuildSpace(playRecord(saved, board), () => ({ z: 0 }));
      const start = { x: board.focus.x * 4 / 3, y: board.focus.y * 4 / 3, z: 0, support: 'ground', radius: 12 };
      const top = space.traverse(start, 0, 0);
      expect(top?.z).toBe(board.base.z + STOREY);
      if (top) expect(space.traverse(top, start.x, start.y)).toEqual(start);
      play.undo();
      expect(board.floors.length).toBe(2);
    }
  });

  it('crosses both outside corners of the lower ramp seam in either direction', () => {
    for (let i = 0; i < 4; i++) {
      const play = createPlayBuild(), { board } = play;
      play.seed(origin, 'room');
      play.add(descending(board, i));
      const space = spatialBuildSpace(playRecord(saved, board), () => ({ z: 0 }));
      const dx = Math.sign(board.focus.x), dy = Math.sign(board.focus.y);
      for (const side of [-1, 1]) {
        const at = (along, across) => [along * dx - across * side * dy, along * dy + across * side * dx];
        const [x, y] = at(240, 38);
        const up = space.traverse({ x, y, z: 0, support: 'ground', radius: 12 }, ...at(160, 38));
        expect(up?.z).toBeCloseTo(12.25);
        if (!up) continue;
        expect(space.traverse(up, x, y)?.z).toBe(board.base.z);
        expect(space.traverse(up, ...at(220, 41))?.support).toBe('ground');
      }
    }
  });

  it('crosses the upper seam along either edge of a ramp at a turning landing', () => {
    const play = createPlayBuild(), { board } = play;
    play.seed(origin, 'tile');
    play.add(descending(board, 1));
    const turn = board.focus;
    play.add(descending(board, 0));
    const record = playRecord(saved, board);
    const space = spatialBuildSpace(record, () => ({ z: -220 }));
    for (const offset of [-39, -32, 0, 32, 39]) {
      const start = { ...board.focus, y: turn.y + offset, radius: 11, support: record.surfaces.at(-1).id };
      const up = space.traverse(start, turn.x, start.y);
      expect(up?.z).withContext('offset ' + offset).toBe(turn.z);
      if (up) expect(space.traverse(up, start.x, start.y)).toEqual(start);
    }
  });

  it('separates touch targets when the projected landings coincide near the dock', () => {
    const play = createPlayBuild();
    play.seed(origin, 'room');
    const { ramps } = playTargets(play.board, 'slope')[0];
    const [up, down] = rampHandles(ramps, { project: () => ({ x: 388, y: 400 }) }, 390, 400);
    expect(down.button.y - up.button.y).toBeGreaterThanOrEqual(48);
    expect(down.button.y).toBeLessThanOrEqual(376);
    expect(up.button.x).toBeLessThanOrEqual(366);
    const [only] = rampHandles([ramps[1]], { project: () => ({ x: 388, y: 400 }) }, 390, 400);
    expect(only.up).toBeFalse();
    expect(only.button).toEqual({ x: 364, y: 374 });
  });

  it('scales the removal ring with zoom and keeps its stroke inside shallow projections', () => {
    const radius = (zoom, tilt) => playRemovalFeedback({ floor: origin }, {
      project: p => ({ x: p.x * zoom, y: p.y * zoom * tilt })
    }, 425).radius;
    expect(radius(1, 1)).toBeCloseTo(24);
    expect(radius(2, 1)).toBeCloseTo(48);
    expect(radius(1, 0.2) * (1 + 2.5 / 26)).toBeLessThan(8);
    expect(playRemovalFeedback({ floor: origin }, { project: () => null }, 425)).toBeNull();
  });

  it('keeps taps quiet and projects the panel center for the entire removal countdown', () => {
    const screen = { project: p => ({ x: p.x / (100 + p.z), y: p.y - p.z }) };
    const play = createPlayBuild(), { board } = play;
    play.seed(origin, 'room');
    play.add(descending(board, 0));
    const ramp = board.parts.find(part => part.slope);
    expect(playRemovalFeedback(ramp, screen, 190)).toBeNull();
    const feedback = playRemovalFeedback(ramp, screen, 425);
    expect(feedback.at).toEqual(screen.project({ x: 120, y: 0, z: 24.25 }));
    expect(feedback.progress).toBe(0.5);
    expect(playRemovalFeedback({ floor: board.focus }, screen, 650).at).toEqual(screen.project(board.focus));
    expect(playRemovalFeedback(ramp, screen, 750).progress).toBe(1);
  });

  it('keeps the ramp clear when tapping grass underneath or extending another tile', () => {
    const play = createPlayBuild(), { board } = play;
    play.seed(origin, 'tile');
    play.add(playTargets(board, 'slope')[0].ramps.find(r => r.next.z > board.focus.z));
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
    play.remove(wall);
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
