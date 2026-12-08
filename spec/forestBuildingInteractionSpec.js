import { setImmediate } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { createForestBuildingScene } from '../public/js/forest-building-scene.js';
import { FOREST_BUILDING_PIECES, forestBuildingParts } from '../public/js/forest-building-pieces.js';
import { QUINCE_JAM } from '../public/js/forest-village-goods.js';
import { DEFAULT_HOME_DESIGN } from '../public/js/forest-construction-design.js';
import { studyHomePaintBounds } from '../public/js/forest-homestead-paint.js';
import { ownerForestSceneryOccludesPlacement } from '../public/js/owner-forest-scene.js';

const camera = { x: 4800, y: 4800, width: 400, height: 400 };
const layout = { version: 1, home: { x: 700, y: 700 }, parking: { x: 700, y: 790 },
  approach: [{ x: 0, y: 790 }, { x: 700, y: 790 }], route: [{ x: 700, y: 790 }, { x: 1700, y: 790 }] };

describe('forest building controls', () => {
  let dom, state, record, scene, root, save, find, start, perspective, loadGround, packFence, pendingPacks, moveFence, pendingMoves;

  beforeEach(() => {
    dom = new JSDOM(`<main data-owner-forest-viewport tabindex="0"><canvas data-owner-forest-canvas></canvas>
      <button data-build-open hidden>Build</button>
      <section data-forest-garden hidden><button data-garden-close>Close</button>
      <button data-build-from-satchel hidden>Open build menu</button></section>
      <div id="dock"></div></main>`);
    const document = dom.window.document;
    perspective = false;
    root = document.querySelector('main');
    const satchel = document.querySelector('[data-forest-garden]');
    satchel.querySelector('button').onclick = () => { satchel.hidden = true; };
    find = name => root.querySelector(`[data-piece-${name}]`);
    start = kind => {
      root.querySelector('[data-build-open]').click();
      root.querySelector(`[data-build-${kind}]`).click();
    };
    const canvas = root.querySelector('canvas');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 320, height: 320 });
    state = { player: { worldX: 5000, worldY: 5000, radius: 11 }, facingRadians: Math.PI / 2, camera,
      placements: [], terrain: { ready: () => true, sample: () => ({ placeable: true }) } };
    record = { holdings: { timber: 12 }, parking: { worldX: 700, worldY: 790 }, layout };
    loadGround = jasmine.createSpy('ensurePlacementGround').and.resolveTo();
    pendingPacks = [];
    pendingMoves = [];
    packFence = jasmine.createSpy('packFence').and.callFake(id => {
      pendingPacks.push(id);
      scene.saved({ packingFenceIds: pendingPacks, movingFences: pendingMoves });
      return true;
    });
    moveFence = jasmine.createSpy('moveFence').and.callFake(move => {
      pendingMoves.push(move);
      scene.saved({ packingFenceIds: pendingPacks, movingFences: pendingMoves });
      return true;
    });
    save = jasmine.createSpy('save').and.callFake(async (action, payload) => {
      if (action === 'piece-place') {
        const timber = FOREST_BUILDING_PIECES[payload.kind].timber;
        (record.pieces ??= []).push({ ...payload, timber, id: `test-${payload.kind}` });
        record.holdings.timber -= timber;
      }
      if (action === 'fence-place-run') {
        (record.pieces ??= []).push(...payload.panels.map((panel, i) =>
          ({ ...panel, kind: 'fence', timber: 2, id: `test-fence-${i}` })));
        record.holdings.timber -= 2 * payload.panels.length;
      }
      if (action === 'piece-move') Object.assign(record.pieces.find(piece => piece.id === payload.pieceId), payload);
      if (action === 'piece-transfer-item') {
        const piece = record.pieces.find(piece => piece.id === payload.pieceId);
        if (payload.direction === 'stock') {
          piece.item = QUINCE_JAM;
          delete record.village.goods.satchel;
        } else {
          delete piece.item;
          record.village.goods.satchel = { [QUINCE_JAM]: 1 };
        }
      }
      if (action === 'piece-pack') record.pieces = record.pieces.filter(piece => piece.id !== payload.pieceId);
      return true;
    });
    scene = createForestBuildingScene({ dock: document.querySelector('#dock'), read: () => record, save,
      canPlace: () => !perspective && satchel.hidden,
      canSit: () => satchel.hidden, canRemainSeated: () => true, canReach: () => true,
      canEditFence: id => !pendingPacks.includes(id) && !pendingMoves.some(move => move.pieceId === id),
      packFence, moveFence, blocked: () => pendingPacks.length > 0 || pendingMoves.length > 0, say() {},
      api: { state: () => state, setPlayer: player => { state.player = player; }, focus: () => root.focus(),
        requestRender() {}, regionLoaded: () => true, ensurePlacementGround: loadGround,
        occupied: () => false, travelerClear: () => true } });
    scene.update(state);
  });

  afterEach(() => dom.window.close());

  it('builds a counter from the palette and exposes its jar in both views and during a move', async () => {
    start('counter');
    expect(root.querySelector('[data-build-counter] small').textContent).toBe('8 timber');
    scene.aim({ clientX: 160, clientY: 192, pointerType: 'touch' });
    find('confirm').click();
    await setImmediate();
    expect(save).toHaveBeenCalledWith('piece-place', { kind: 'counter', point: { x: 5000, y: 5040 }, rotation: 0 });
    state.player.worldY = 5020;
    scene.update(state);
    expect(find('transfer').hidden).toBeTrue();
    record.village = { provisionerSide: -1, goods: { satchel: { [QUINCE_JAM]: 1 } } };
    scene.update(state);
    expect(find('transfer').textContent).toBe('Set jam');
    find('transfer').click();
    await setImmediate();
    const action = { pieceId: 'test-counter', item: QUINCE_JAM };
    expect(save).toHaveBeenCalledWith('piece-transfer-item', { ...action, direction: 'stock' });
    const counter = scene.depthItems(camera).find(item => item.piece.kind === 'counter').piece;
    expect(forestBuildingParts(counter).length).toBe(forestBuildingParts({ ...counter, item: undefined }).length + 2);
    find('move').click();
    expect(scene.depthItems(camera).find(item => item.id === 'building-preview').piece.item).toBe(QUINCE_JAM);
    find('cancel').click();
    perspective = true;
    scene.update(state);
    expect(find('move').hidden).toBeTrue();
    expect(find('transfer').textContent).toBe('Take jam');
    find('transfer').click();
    await setImmediate();
    expect(save).toHaveBeenCalledWith('piece-transfer-item', { ...action, direction: 'take' });
  });

  it('opens the same priced build grid from the dock and satchel', () => {
    const open = root.querySelector('[data-build-open]');
    const bench = root.querySelector('[data-build-bench]');
    const fence = root.querySelector('[data-build-fence]');
    record.holdings.timber = 3;
    open.click();
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(find('balance').textContent).toBe('3 timber available');
    expect(bench.querySelector('small').textContent).toBe('6 timber');
    expect(fence.querySelector('small').textContent).toBe('2 timber');
    expect(bench.disabled).toBeTrue();
    expect(dom.window.document.activeElement).toBe(fence);
    fence.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(find('palette').hidden).toBeTrue();
    expect(dom.window.document.activeElement).toBe(open);
    const satchel = root.querySelector('[data-forest-garden]');
    satchel.hidden = false;
    satchel.querySelector('[data-build-from-satchel]').click();
    expect(satchel.hidden).toBeTrue();
    fence.click();
    expect(find('palette').hidden).toBeTrue();
    expect(find('summary').textContent).toBe('2 timber per panel');
    expect(save).not.toHaveBeenCalled();
  });

  it('aims on a narrow viewport, rotates, saves, sits, moves, and packs using the same piece identity', async () => {
    start('bench');
    expect(dom.window.document.activeElement).toBe(root);
    expect(scene.aim({ clientX: 192, clientY: 160, pointerType: 'touch' })).toBeTrue();
    expect(save).not.toHaveBeenCalled();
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
    start('bench');
    expect(find('confirm').disabled).toBeTrue();
    expect(find('status').textContent).toBe('Choose dry, stable ground.');
    expect(scene.key({ key: 'Escape' })).toBeTrue();
    expect(scene.active()).toBeFalse();
    expect(save).not.toHaveBeenCalled();
  });

  it('allows placement across a district boundary when the footprint is loaded', () => {
    state.player.worldX = 5756;
    state.terrain.ready = p => p.worldX < 5760;
    state.terrain.sample = () => ({ placeable: true, surface: 'land' });
    start('fence');
    expect(find('confirm').disabled).toBeFalse();
    expect(loadGround).not.toHaveBeenCalled();
  });

  it('loads a missing panel footprint and offers a retry without discarding staged panels', async () => {
    start('fence');
    find('confirm').click();
    state.player = { ...state.player, worldX: 5052 };
    let loaded = false;
    state.terrain.sample = p => loaded || p.worldX < 5070 ? { placeable: true, surface: 'land' }
      : { placeable: false, surface: 'unloaded' };
    loadGround.and.rejectWith(new Error('terrain request failed'));
    scene.walked();
    expect(find('status').textContent).toContain('Loading this ground');
    await setImmediate();
    expect(find('confirm').disabled).toBeTrue();
    expect(find('retry-ground').hidden).toBeFalse();
    expect(find('finish').disabled).toBeFalse();
    expect(find('status').textContent).toContain('This ground hasn’t loaded');
    loadGround.and.callFake(async () => { loaded = true; });
    find('retry-ground').click();
    await setImmediate();
    expect(loadGround).toHaveBeenCalledTimes(2);
    expect(find('confirm').disabled).toBeFalse();
    expect(find('retry-ground').hidden).toBeTrue();
    expect(scene.depthItems(camera).filter(item => item.piece.staged).length).toBe(1);
    expect(save).not.toHaveBeenCalled();
  });

  it('snaps draft panels, undoes locally, and saves multiple panels in one request', async () => {
    record.pieces = [{ id: 'existing', kind: 'fence', point: { x: 5000, y: 5058 }, rotation: 0, timber: 2 }];
    start('fence');
    expect(find('confirm').disabled).toBeTrue();
    expect(scene.aim({ clientX: 202.4, clientY: 206.4 })).toBeTrue();
    expect(find('status').textContent).toBe('Snapped');
    find('confirm').click();
    expect(save).not.toHaveBeenCalled();
    state.player = { ...state.player, worldX: 5052 };
    scene.aim({ clientX: 242.4, clientY: 206.4 });
    find('confirm').click();
    expect(find('summary').textContent).toBe('2 panels · 4 timber');
    find('undo').click();
    expect(find('summary').textContent).toBe('1 panel · 2 timber');
    find('confirm').click();
    expect(save).not.toHaveBeenCalled();
    expect(scene.active()).toBeTrue();
    expect(scene.key({ key: 'Escape' })).toBeTrue();
    expect(dom.window.document.activeElement).toBe(find('finish'));
    find('finish').click();
    await setImmediate();
    expect(save).toHaveBeenCalledOnceWith('fence-place-run', { panels: [
      { point: { x: 5052, y: 5058 }, rotation: 0 }, { point: { x: 5104, y: 5058 }, rotation: 0 }
    ] });
    state.player = { ...state.player, worldX: 5052, worldY: 5084 };
    scene.update(state);
    expect(find('sit').hidden).toBeTrue();
    expect(find('near-title').textContent).toBe('Fence panel');
    expect(find('move').textContent).toBe('Move');
    expect(find('move').getAttribute('aria-label')).toBe('Move fence panel');
    find('move').click();
    find('turn').click();
    expect(find('confirm').disabled).toBeTrue(); // The rotated panel would touch the player.
    expect(scene.key({ key: 'Escape' })).toBeTrue();
    scene.update(state);
    find('pack').click();
    await setImmediate();
    expect(packFence).toHaveBeenCalledOnceWith('test-fence-0');
  });

  it('keeps selecting nearby panels while their removal is pending', () => {
    record.pieces = [
      { id: 'first', kind: 'fence', point: { x: 5000, y: 4980 }, rotation: 0 },
      { id: 'second', kind: 'fence', point: { x: 5000, y: 5028 }, rotation: 0 }
    ];
    scene.update(state);
    find('pack').click();
    expect(find('move').disabled).toBeFalse();
    expect(find('pack').disabled).toBeFalse();
    find('pack').click();
    expect(pendingPacks).toEqual(['first', 'second']);
    expect(find('near').hidden).toBeTrue();
    expect(record.pieces.length).toBe(2);
    expect(save).not.toHaveBeenCalled();
  });

  it('closes the move controls immediately and keeps revealing the destination through confirmation', () => {
    state.terrain.elevation = () => 0;
    const original = { id: 'moving', kind: 'fence', point: { x: 5000, y: 4970 }, rotation: 0 };
    record.pieces = [original];
    scene.update(state);
    find('move').click();
    scene.placementTouchAim({ pointerType: 'touch', clientX: 160, clientY: 184 });
    expect(scene.placementPaintBounds().map(piece => piece.worldY)).toEqual([5030]);
    find('confirm').click();
    expect(moveFence).toHaveBeenCalledOnceWith({ pieceId: 'moving', point: { x: 5000, y: 5030 }, rotation: 0 });
    expect(scene.active()).toBeFalse();
    expect(scene.depthItems(camera).map(item => [item.worldY, Boolean(item.piece.movingFrom)])).toEqual([
      [4970, true], [5030, false]
    ]);
    expect(scene.placementPaintBounds().map(piece => piece.worldY)).toEqual([5030]);
    record.pieces = [{ ...original, point: pendingMoves[0].point }];
    pendingMoves = [];
    scene.saved({ movingFences: pendingMoves, packingFenceIds: pendingPacks });
    expect(scene.placementPaintBounds().map(piece => piece.worldY)).toEqual([5030]);
    expect(find('near').hidden).toBeFalse();
  });

  it('keeps the editable fence draft after the save is declined', async () => {
    start('fence');
    find('confirm').click();
    save.and.resolveTo(false);
    find('finish').click();
    await setImmediate();
    expect(scene.active()).toBeTrue();
    expect(scene.depthItems(camera).filter(item => item.piece.staged).length).toBe(1);
    expect(find('undo').disabled).toBeFalse();
    find('undo').click();
    expect(scene.depthItems(camera).some(item => item.piece.staged)).toBeFalse();
    expect(record.holdings.timber).toBe(12);
  });

  it('moves the preview immediately when walking while draft panels remain in place', () => {
    start('fence');
    find('confirm').click();
    find('turn').focus();
    expect(scene.placementControlsContain(dom.window.document.activeElement)).toBeTrue();
    expect(scene.placementControlsContain(root)).toBeFalse();
    const first = scene.depthItems(camera).find(item => item.piece.staged).piece.point;
    state.player = { ...state.player, worldX: 5120 };
    state.facingRadians = 0;
    scene.walked();
    const items = scene.depthItems(camera);
    expect(items.find(item => item.piece.staged).piece.point).toEqual(first);
    expect(items.find(item => item.id === 'building-preview').piece.point).toEqual({ x: 5178, y: 5000 });
    expect(save).not.toHaveBeenCalled();
  });

  it('lets a fence follow the pointer right up to the avatar and blocks intersecting placements', () => {
    start('fence');
    const projected = () => scene.depthItems(camera).find(item => item.id === 'building-preview').piece;
    for (const [clientX, clientY, point, valid] of [
      [160, 160, { x: 5000, y: 5000 }, false],
      [160, 168, { x: 5000, y: 5010 }, false],
      [192, 160, { x: 5040, y: 5000 }, false], // The fence end post still intersects the avatar.
      [160, 176, { x: 5000, y: 5020 }, true],
      [160, 300, { x: 5000, y: 5084 }, true]
    ]) {
      scene.aim({ clientX, clientY, pointerType: 'touch' });
      expect(projected()).toEqual(jasmine.objectContaining({ point, valid }));
      expect(find('confirm').disabled).toBe(!valid);
    }
    scene.aim({ clientX: 160, clientY: 160, pointerType: 'mouse', button: 0 });
    expect(find('status').textContent).toBe('Step clear of the fence preview.');
    expect(scene.depthItems(camera).some(item => item.piece.staged)).toBeFalse();
    expect(save).not.toHaveBeenCalled();
  });

  it('does not snap the fence preview outside the placement radius', () => {
    record.pieces = [{ id: 'existing', kind: 'fence', point: { x: 5142, y: 5000 }, rotation: 0 }];
    start('fence');
    scene.aim({ clientX: 265, clientY: 160, pointerType: 'touch' });
    expect(scene.depthItems(camera).find(item => item.id === 'building-preview').piece.point).toEqual({ x: 5084, y: 5000 });
  });

  it('aims exactly on touch, lifts the preview during a drag, and stages at the lifted point', () => {
    start('fence');
    expect(scene.placementWalkControl(find('walk'))).toBeTrue();
    expect(scene.placementWalkControl(root.querySelector('canvas'))).toBeFalse();
    for (const [clientX, clientY, dragging, point] of [
      [160, 180, false, { x: 5000, y: 5025 }],
      [174, 220, true, { x: 5018, y: 5030 }],
      [182, 224, true, { x: 5028, y: 5035 }],
      [182, 224, true, { x: 5028, y: 5035 }]
    ]) {
      expect(scene.placementTouchAim({ pointerType: 'touch', clientX, clientY }, dragging)).toBeTrue();
      expect(scene.depthItems(camera).find(item => item.id === 'building-preview').piece.point).toEqual(point);
    }
    expect(scene.depthItems(camera).some(item => item.piece.staged)).toBeFalse();
    find('confirm').click();
    expect(scene.depthItems(camera).find(item => item.piece.staged).piece.point).toEqual({ x: 5028, y: 5035 });
  });

  it('reveals an existing fence while its pack controls are within reach', () => {
    state.terrain.elevation = () => 0;
    record.pieces = [{ id: 'nearby', kind: 'fence', point: { x: 5000, y: 5030 }, rotation: 0 }];
    scene.update(state);
    expect(find('near').hidden).toBeFalse();
    expect(scene.placementPaintBounds().map(piece => piece.worldY)).toEqual([5030]);
    state.player.worldY = 4900;
    scene.update(state);
    expect(find('near').hidden).toBeTrue();
    expect(scene.placementPaintBounds()).toEqual([]);
  });

  it('identifies scenery that covers the projected fence art while a draft is open', () => {
    state.terrain.elevation = () => 6;
    start('fence');
    find('confirm').click();
    scene.aim({ clientX: 160, clientY: 160, pointerType: 'touch' });
    const bounds = scene.placementPaintBounds();
    expect(bounds).toEqual([
      { minX: 4970, maxX: 5030, minY: 5023, maxY: 5056, worldY: 5058 },
      { minX: 4970, maxX: 5030, minY: 4965, maxY: 4998, worldY: 5000 }
    ]);
    const house = studyHomePaintBounds({ x: 5000, y: 5244 }, DEFAULT_HOME_DESIGN);
    expect(ownerForestSceneryOccludesPlacement(house, 5209, bounds)).toBeTrue();
    expect(ownerForestSceneryOccludesPlacement(house, 4990, bounds)).toBeFalse();
    const distantHouse = studyHomePaintBounds({ x: 5400, y: 5244 }, DEFAULT_HOME_DESIGN);
    expect(ownerForestSceneryOccludesPlacement(distantHouse, 5209, bounds)).toBeFalse();
    find('cancel').click();
    expect(scene.placementPaintBounds()).toEqual([]);
  });

  for (const [kind, rotation] of [['bench', 1], ['fence', 0]]) {
    it(`moves the ${kind} mouse preview around the avatar and confirms on primary click`, async () => {
      start(kind);
      const canvas = root.querySelector('canvas');
      for (const [clientX, clientY, x, y] of [
        [160, 120, 5000, 4950], [120, 160, 4950, 5000],
        [160, 200, 5000, 5050], [200, 160, 5050, 5000]
      ]) {
        const event = new dom.window.MouseEvent('pointermove', { bubbles: true, clientX, clientY });
        Object.defineProperty(event, 'pointerType', { value: 'mouse' });
        canvas.dispatchEvent(event);
        expect(scene.depthItems(camera).find(item => item.id === 'building-preview').piece)
          .toEqual(jasmine.objectContaining({ point: { x, y }, rotation, valid: true }));
      }
      expect(save).not.toHaveBeenCalled();
      scene.aim({ clientX: 120, clientY: 160, pointerType: 'mouse', button: 2 });
      expect(save).not.toHaveBeenCalled();
      scene.aim({ clientX: 160, clientY: 120, pointerType: 'mouse', button: 0 });
      if (kind === 'fence') {
        expect(save).not.toHaveBeenCalled();
        find('finish').click();
      }
      await setImmediate();
      const panel = { point: { x: 5000, y: 4950 }, rotation };
      if (kind === 'fence') expect(save).toHaveBeenCalledOnceWith('fence-place-run', { panels: [panel] });
      else expect(save).toHaveBeenCalledOnceWith('piece-place', { kind, ...panel });
    });
  }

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
