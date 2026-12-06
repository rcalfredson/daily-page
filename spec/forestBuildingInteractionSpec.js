import { setImmediate } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { createForestBuildingScene } from '../public/js/forest-building-scene.js';

const camera = { x: 4800, y: 4800, width: 400, height: 400 };
const layout = { version: 1, home: { x: 700, y: 700 }, parking: { x: 700, y: 790 },
  approach: [{ x: 0, y: 790 }, { x: 700, y: 790 }], route: [{ x: 700, y: 790 }, { x: 1700, y: 790 }] };

describe('forest building controls', () => {
  let dom, state, record, scene, root, save, find, perspective;

  beforeEach(() => {
    dom = new JSDOM(`<main data-owner-forest-viewport tabindex="0"><canvas data-owner-forest-canvas></canvas>
      <section data-forest-garden><button data-garden-close>Close</button>
      <div hidden><button data-build-bench>Place</button><p data-build-bench-help></p></div></section>
      <div id="dock"></div></main>`);
    const document = dom.window.document;
    perspective = false;
    root = document.querySelector('main');
    const satchel = document.querySelector('[data-forest-garden]');
    satchel.querySelector('button').onclick = () => { satchel.hidden = true; };
    find = name => root.querySelector(`[data-piece-${name}]`);
    const canvas = root.querySelector('canvas');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 320, height: 320 });
    state = { player: { worldX: 5000, worldY: 5000, radius: 11 }, facingRadians: Math.PI / 2, camera,
      placements: [], terrain: { ready: () => true, sample: () => ({ placeable: true }) } };
    record = { holdings: { timber: 12 }, parking: { worldX: 700, worldY: 790 }, layout };
    save = jasmine.createSpy('save').and.callFake(async (action, payload) => {
      if (action === 'piece-place') record.pieces = [{ ...payload, timber: 6, id: 'test-bench' }];
      if (action === 'piece-move') Object.assign(record.pieces[0], payload);
      if (action === 'piece-pack') record.pieces = [];
      return true;
    });
    scene = createForestBuildingScene({ dock: document.querySelector('#dock'), read: () => record, save,
      canPlace: ({ fromSatchel } = {}) => !perspective && (fromSatchel || satchel.hidden),
      canSit: () => satchel.hidden, canRemainSeated: () => true, canReach: () => true, blocked: () => false, say() {},
      api: { state: () => state, setPlayer: player => { state.player = player; }, focus: () => root.focus(),
        requestRender() {}, regionLoaded: () => true, occupied: () => false, travelerClear: () => true } });
    scene.update(state);
  });

  afterEach(() => dom.window.close());

  it('aims on a narrow viewport, rotates, saves, sits, moves, and packs using the same piece identity', async () => {
    root.querySelector('[data-build-bench]').click();
    expect(dom.window.document.activeElement).toBe(root);
    expect(scene.aim({ clientX: 192, clientY: 160 })).toBeTrue();
    find('turn').click();
    find('confirm').click();
    await setImmediate();
    expect(save).toHaveBeenCalledWith('piece-place', { kind: 'bench', point: { x: 5040, y: 5000 }, rotation: 2 });
    state.player.worldX = 5012;
    scene.update(state);
    find('sit').click();
    expect(scene.seated()).toBeTrue();
    expect(state.player.worldX).toBe(5040);
    expect(scene.key({ key: 'Escape' })).toBeTrue();
    scene.update(state);
    find('move').click();
    expect(scene.key({ key: 'r' })).toBeTrue();
    expect(scene.key({ key: 'Enter' })).toBeTrue();
    await setImmediate();
    expect(save).toHaveBeenCalledWith('piece-move', { pieceId: 'test-bench', point: { x: 5040, y: 5000 }, rotation: 3 });
    scene.update(state);
    find('pack').click();
    await setImmediate();
    expect(save).toHaveBeenCalledWith('piece-pack', { pieceId: 'test-bench' });
    expect(scene.depthItems(camera)).toEqual([]);
  });

  it('keeps an invalid preview local and lets the player cancel with the keyboard', () => {
    state.terrain.sample = () => ({ placeable: false });
    root.querySelector('[data-build-bench]').click();
    expect(find('confirm').disabled).toBeTrue();
    expect(find('status').textContent).toBe('Choose dry, stable ground.');
    expect(scene.key({ key: 'Escape' })).toBeTrue();
    expect(scene.active()).toBeFalse();
    expect(save).not.toHaveBeenCalled();
  });

  it('keeps one sitting pose across views and allows changing posture in either view', () => {
    record.pieces = [{ id: 'test-bench', kind: 'bench', point: { x: 5000, y: 5000 }, rotation: 0, timber: 6 }];
    root.querySelector('[data-garden-close]').click();
    scene.update(state);
    find('sit').click();
    expect(scene.seatedFacing()).toBe(0);

    perspective = true;
    scene.update(state);
    expect(find('sit').textContent).toBe('Stand up');
    expect(find('near').hidden).toBeFalse();
    expect(scene.seatedFacing()).toBe(0);
    find('sit').click();
    expect(scene.seated()).toBeFalse();
    expect(find('move').hidden).toBeTrue();
    find('sit').click();
    expect(scene.seated()).toBeTrue();

    perspective = false;
    scene.update(state);
    expect(find('sit').textContent).toBe('Stand up');
    expect(scene.seatedFacing()).toBe(0);
    find('sit').click();
    expect(scene.seated()).toBeFalse();
    expect(find('move').hidden).toBeFalse();
  });
});
