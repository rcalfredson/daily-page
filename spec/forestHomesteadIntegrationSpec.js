import { setImmediate } from 'node:timers/promises';
import { homesteadTerrainProtections, homesteadPlacementAllowed, readForestHomesteadStore } from '../server/services/forestHomesteadStore.js';
import { createHomeStudyFixture, planHomeCartSite } from '../scripts/lib/forestHomeCartStudy.js';
import { homeLayoutFromPlan } from '../public/js/forest-home-reservations.js';
import { queryOwnerTerrain, sampleOwnerTerrain } from '../public/js/owner-forest-terrain-authority.js';
import { createHomesteadClient } from '../public/js/forest-homestead-client.js';
import { buildForestHomesteadRouteHandler } from '../server/api/v1/forestHomestead.js';

const fixture = createHomeStudyFixture({ generation: 0 });
const plan = planHomeCartSite(fixture);
const home = { layoutId: 'a9400000-0000-4000-8000-000000000001', layout: homeLayoutFromPlan(plan),
  parking: { worldX: 2500, worldY: 2500, heading: .4 } };

describe('homestead integration boundaries', () => {
  it('reserves the complete parked cart and exits while releasing its previous spot', () => {
    for (const writer of ['writing', 'garden', 'marker']) for (let angle = 0; angle < 6.3; angle += .3) {
      expect(homesteadPlacementAllowed(home, { writer, worldX: 2500 + Math.cos(angle) * 109,
        worldY: 2500 + Math.sin(angle) * 109, radius: 11 })).toBeFalse();
    }
    expect(homesteadPlacementAllowed(home, { worldX: -2500, worldY: -2500, radius: 26 })).toBeTrue();
    const moved = { ...home, parking: { worldX: -2500, worldY: -2500, heading: 0 } };
    expect(homesteadPlacementAllowed(moved, { worldX: 2500, worldY: 2500, radius: 26 })).toBeTrue();
    expect(homesteadPlacementAllowed(home, { worldX: 0, worldY: -30, radius: 11 })).toBeFalse();
  });
  it('does not query homes in legacy worlds and refuses a missing aggregate in a home-capable world', async () => {
    const HomeModel = { findOne: jasmine.createSpy('find').and.returnValue({ lean: async () => null }) };
    expect(await readForestHomesteadStore({ world: { schemaVersion: 1 }, HomeModel })).toBeNull();
    expect(HomeModel.findOne).not.toHaveBeenCalled();
    await expectAsync(readForestHomesteadStore({ world: { schemaVersion: 2 }, HomeModel })).toBeRejectedWithError('HOME_UNAVAILABLE');
    await expectAsync(readForestHomesteadStore({ world: { schemaVersion: 3 }, HomeModel })).toBeRejectedWithError('HOME_MIGRATION_REQUIRED');
  });
  it('covers yard corners, complete corridors, turns and parking with bounded terrain protections in generations 3 and 4', () => {
    const records = homesteadTerrainProtections(home), points = [];
    expect(records.length).toBeLessThan(512);
    for (let x = -160; x <= 160; x += 20) for (let y = -180; y <= 180; y += 20) points.push({ x: plan.home.x + x, y: plan.home.y + y });
    for (const [path, width] of [[plan.route, 84], [plan.approach, 12]]) for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], length = Math.hypot(b.x - a.x, b.y - a.y);
      for (let d = 0; d <= length; d += 20) for (const sign of [-1, 1]) points.push({
        x: a.x + (b.x - a.x) * d / length - (b.y - a.y) * sign * width / length,
        y: a.y + (b.y - a.y) * d / length + (b.x - a.x) * sign * width / length });
    }
    for (const p of points) expect(records.some(r => Math.hypot(r.x - p.x, r.y - p.y) <= r.radius)).toBeTrue();
    for (const generationVersion of [3, 4]) {
      const scenes = new Map();
      for (const p of [...points, { x: 2500, y: 2500 }]) {
        const key = `${Math.floor(p.x / 1920)}:${Math.floor(p.y / 1920)}`;
        if (!scenes.has(key)) scenes.set(key, queryOwnerTerrain({ seed: fixture.seed, generationVersion, records,
          bounds: { minX: p.x, maxX: p.x, minY: p.y, maxY: p.y } }));
        expect(sampleOwnerTerrain(scenes.get(key), p, 11).walkable).toBeTrue();
      }
    }
  });
  it('binds private routes to the session owner and returns explicit conflict status', async () => {
    const service = { mutate: jasmine.createSpy('mutate').and.rejectWith(Object.assign(new Error('CONSTRUCTION_CONFLICT'), { code: 'CONSTRUCTION_CONFLICT' })) };
    const res = { set() {}, vary() {}, status: jasmine.createSpy('status').and.callFake(() => res), json: jasmine.createSpy('json') };
    const route = buildForestHomesteadRouteHandler({ service });
    await route({ user: { id: 'session-owner' }, method: 'POST', query: {}, body: { ownerUserId: 'forged-owner' } }, res);
    expect(service.mutate).toHaveBeenCalledWith({ ownerUserId: 'session-owner', command: { ownerUserId: 'forged-owner' } });
    expect(res.status).toHaveBeenCalledWith(409);
    await route({ method: 'GET' }, res); expect(res.status).toHaveBeenCalledWith(401);
  });
});

describe('saved construction client recovery', () => {
  const initial = { established: true, ownerUserId: 'owner', forestId: 'forest', revision: 1, terrainToken: null };
  const response = (value, status = 200) => ({ ok: status === 200, status, json: async () => value });
  function storage() { const values = new Map(); return { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) }; }
  it('retries the first spatial write across reload without accepting another owner’s response', async () => {
    const session = storage();
    const fresh = { ...initial, established: false, revision: 0, holdings: { timber: 96, cloth: 24 },
      spatial: { version: 1, joints: [], members: [], surfaces: [], benches: [] } };
    const saved = { ...fresh, revision: 1, holdings: { timber: 94, cloth: 24 } };
    const request = jasmine.createSpy('request').and.resolveTo(response({ ...saved, ownerUserId: 'different' }));
    const client = createHomesteadClient({ initial: fresh, request, storage: session, uuid: () => 'first' });
    expect(await client.save('spatial-edit', { edit: { action: 'establish' } })).toBeFalse();
    const reopened = createHomesteadClient({ initial: saved, request, storage: session });
    expect(reopened.snapshot().pending.expectedRevision).toBe(0);
    request.and.resolveTo(response(saved));
    expect(await reopened.retry()).toBeTrue();
    expect(request.calls.mostRecent().args[1].body).toEqual(request.calls.first().args[1].body);
    expect(reopened.snapshot().record.established).toBeFalse();
    expect(reopened.snapshot().pending).toBeNull();
  });
  it('keeps exact intent across reload and refuses a dependent command until its outcome is known', async () => {
    const session = storage(), request = jasmine.createSpy('request').and.rejectWith(new Error('connection lost'));
    const client = createHomesteadClient({ initial, storage: session, request, uuid: () => 'operation' });
    expect(await client.save('cart', { design: { canopy: 'linen' } })).toBeFalse();
    const intent = client.snapshot().pending;
    expect(await client.save('recover')).toBeFalse(); expect(request).toHaveBeenCalledTimes(1);
    request.and.resolveTo(response({ ...initial, revision: 2 }));
    const restored = createHomesteadClient({ initial, storage: session, request });
    expect(restored.snapshot().pending).toEqual(intent);
    expect(await restored.retry()).toBeTrue();
    expect(JSON.parse(request.calls.mostRecent().args[1].body)).toEqual(intent);
    expect(restored.snapshot().pending).toBeNull();
  });
  it('queues more fence removals while a request is in flight and batches them against the confirmed revision', async () => {
    const pieces = ['A', 'B', 'C'].map(id => ({ id, kind: 'fence' }));
    const record = { ...initial, pieces, holdings: { timber: 0 } };
    const first = Promise.withResolvers(), second = Promise.withResolvers();
    let sequence = 0;
    const request = jasmine.createSpy('request').and.returnValues(first.promise, second.promise);
    const client = createHomesteadClient({ initial: record, storage: storage(), request, uuid: () => `pack-${++sequence}` });
    expect(client.queueFencePack('A')).toBeTrue();
    expect(client.queueFencePack('B')).toBeTrue();
    expect(client.queueFencePack('C')).toBeTrue();
    expect(client.queueFencePack('B')).toBeFalse();
    expect(client.snapshot().packingFenceIds).toEqual(['A', 'B', 'C']);
    expect(client.snapshot().record).toBe(record);
    expect(await client.save('recover')).toBeFalse();
    expect(request).toHaveBeenCalledTimes(1);
    first.resolve(response({ ...record, revision: 2, pieces: pieces.slice(1), holdings: { timber: 2 } }));
    await setImmediate();
    expect(JSON.parse(request.calls.mostRecent().args[1].body)).toEqual(jasmine.objectContaining({
      action: 'fence-pack-run', expectedRevision: 2, pieceIds: ['B', 'C'], operationId: 'pack-2'
    }));
    expect(client.snapshot().record.holdings.timber).toBe(2);
    second.resolve(response({ ...record, revision: 3, pieces: [], holdings: { timber: 6 } }));
    await setImmediate();
    expect(client.snapshot().packingFenceIds).toEqual([]);
    expect(client.snapshot().record.holdings.timber).toBe(6);
  });
  it('serializes fence moves and packs in selection order using the last confirmed revision', async () => {
    const pieces = ['A', 'B', 'C'].map(id => ({ id, kind: 'fence', point: { x: 0, y: 20 }, rotation: 0 }));
    const record = { ...initial, pieces };
    const first = Promise.withResolvers(), second = Promise.withResolvers(), third = Promise.withResolvers();
    const request = jasmine.createSpy('request').and.returnValues(first.promise, second.promise, third.promise);
    const client = createHomesteadClient({ initial: record, storage: storage(), request, uuid: () => 'operation' });
    const move = { pieceId: 'A', point: { x: 10, y: 40 }, rotation: 1 };
    expect(client.queueFenceMove(move)).toBeTrue();
    expect(client.queueFencePack('B')).toBeTrue();
    expect(client.queueFenceMove({ ...move, pieceId: 'C', point: { x: 200, y: 40 } })).toBeTrue();
    expect(client.queueFencePack('A')).toBeFalse();
    expect(client.snapshot().movingFences.map(m => m.pieceId)).toEqual(['A', 'C']);
    expect(client.snapshot().record.pieces).toEqual(pieces);
    first.resolve(response({ ...record, revision: 2, pieces: [{ ...pieces[0], point: move.point, rotation: 1 }, ...pieces.slice(1)] }));
    await setImmediate();
    second.resolve(response({ ...client.snapshot().record, revision: 3, pieces: [client.snapshot().record.pieces[0], pieces[2]] }));
    await setImmediate();
    third.resolve(response({ ...client.snapshot().record, revision: 4 }));
    await setImmediate();
    expect(request.calls.allArgs().map(([, options]) => JSON.parse(options.body))).toEqual([
      jasmine.objectContaining({ action: 'piece-move', expectedRevision: 1, ...move }),
      jasmine.objectContaining({ action: 'fence-pack-run', expectedRevision: 2, pieceIds: ['B'] }),
      jasmine.objectContaining({ action: 'piece-move', expectedRevision: 3, pieceId: 'C' })
    ]);
    expect(client.snapshot().movingFences).toEqual([]);
  });
  it('restores and retries the exact uncertain move after a refresh', async () => {
    const record = { ...initial, pieces: [{ id: 'A', kind: 'fence', point: { x: 0, y: 20 }, rotation: 0 }] };
    const session = storage();
    const request = jasmine.createSpy('request').and.rejectWith(new Error('connection lost'));
    const client = createHomesteadClient({ initial: record, storage: session, request, uuid: () => 'move-id' });
    const move = { pieceId: 'A', point: { x: 10, y: 40 }, rotation: 1 };
    expect(client.queueFenceMove(move)).toBeTrue();
    await setImmediate();
    expect(client.snapshot().status).toBe('unresolved');
    const original = request.calls.mostRecent().args[1].body;
    const reopened = createHomesteadClient({ initial: record, storage: session, request });
    expect(reopened.snapshot().movingFences).toEqual([jasmine.objectContaining(move)]);
    request.and.resolveTo(response({ ...record, revision: 2,
      pieces: [{ ...record.pieces[0], point: move.point, rotation: move.rotation }] }));
    expect(await reopened.retry()).toBeTrue();
    expect(request.calls.mostRecent().args[1].body).toBe(original);
    expect(reopened.snapshot().movingFences).toEqual([]);
  });
  it('replays an uncertain fence removal after reload before sending the unsent panels', async () => {
    const pieces = ['A', 'B'].map(id => ({ id, kind: 'fence' }));
    const record = { ...initial, pieces };
    const session = storage(), lost = Promise.withResolvers();
    const request = jasmine.createSpy('request').and.returnValue(lost.promise);
    const client = createHomesteadClient({ initial: record, storage: session, request, uuid: () => 'original' });
    client.queueFencePack('A');
    client.queueFencePack('B');
    const original = request.calls.mostRecent().args[1].body;
    lost.reject(new Error('connection lost'));
    await setImmediate();
    expect(client.snapshot().status).toBe('unresolved');
    expect(request).toHaveBeenCalledTimes(1);
    const afterFirst = { ...record, revision: 2, pieces: pieces.slice(1) };
    request.and.returnValues(Promise.resolve(response(afterFirst)),
      Promise.resolve(response({ ...record, revision: 3, pieces: [] })));
    const reopened = createHomesteadClient({ initial: afterFirst, storage: session, request, uuid: () => 'second' });
    expect(await reopened.retry()).toBeTrue();
    expect(request.calls.argsFor(1)[1].body).toBe(original);
    expect(JSON.parse(request.calls.argsFor(2)[1].body)).toEqual(jasmine.objectContaining({
      expectedRevision: 2, pieceIds: ['B'], operationId: 'second'
    }));
    expect(reopened.snapshot().packingFenceIds).toEqual([]);
  });
  it('falls back to queued single removals when the running server does not recognize fence batches', async () => {
    const pieces = ['A', 'B'].map(id => ({ id, kind: 'fence' }));
    const record = { ...initial, pieces };
    const session = storage(), unsupported = Promise.withResolvers();
    const request = jasmine.createSpy('request').and.returnValues(unsupported.promise,
      Promise.resolve(response({ ...record, revision: 2, pieces: pieces.slice(1) })),
      Promise.resolve(response({ ...record, revision: 3, pieces: [] })));
    let sequence = 0;
    const onChange = jasmine.createSpy('onChange');
    const client = createHomesteadClient({ initial: record, storage: session, request, onChange,
      uuid: () => `operation-${++sequence}` });
    client.queueFencePack('A');
    client.queueFencePack('B');
    unsupported.resolve(response({ code: 'HOME_INVALID_INPUT' }, 400));
    await setImmediate();
    expect(request.calls.allArgs().map(([, options]) => JSON.parse(options.body))).toEqual([
      jasmine.objectContaining({ action: 'fence-pack-run', expectedRevision: 1, pieceIds: ['A'] }),
      jasmine.objectContaining({ action: 'piece-pack', expectedRevision: 1, pieceId: 'A', operationId: 'operation-2' }),
      jasmine.objectContaining({ action: 'piece-pack', expectedRevision: 2, pieceId: 'B', operationId: 'operation-3' })
    ]);
    expect(onChange.calls.allArgs().some(([state]) => state.status === 'conflict')).toBeFalse();
    expect(client.snapshot().packingFenceIds).toEqual([]);
  });
  it('keeps the exact legacy request when a fallback removal may already have committed', async () => {
    const record = { ...initial, pieces: [{ id: 'A', kind: 'fence' }] };
    const session = storage(), lost = Promise.withResolvers();
    const request = jasmine.createSpy('request').and.returnValues(
      Promise.resolve(response({ code: 'HOME_INVALID_INPUT' }, 400)), lost.promise);
    let sequence = 0;
    const client = createHomesteadClient({ initial: record, storage: session, request,
      uuid: () => `operation-${++sequence}` });
    client.queueFencePack('A');
    await setImmediate();
    const fallback = request.calls.mostRecent().args[1].body;
    lost.reject(new Error('connection lost'));
    await setImmediate();
    const committed = { ...record, revision: 2, pieces: [] };
    const reopened = createHomesteadClient({ initial: committed, storage: session, request });
    expect(reopened.snapshot().packingFenceIds).toEqual(['A']);
    request.and.resolveTo(response(committed));
    expect(await reopened.retry()).toBeTrue();
    expect(request.calls.mostRecent().args[1].body).toBe(fallback);
    expect(reopened.snapshot().packingFenceIds).toEqual([]);
  });
  it('makes a rejected batch selectable again and pauses later selections until retry', async () => {
    const pieces = ['A', 'B'].map(id => ({ id, kind: 'fence' }));
    const record = { ...initial, pieces };
    const conflict = Promise.withResolvers();
    const request = jasmine.createSpy('request').and.returnValues(conflict.promise,
      Promise.resolve(response({ ...record, revision: 2 })),
      Promise.resolve(response({ ...record, revision: 3, pieces: pieces.slice(0, 1) })));
    const client = createHomesteadClient({ initial: record, storage: storage(), request, uuid: () => 'operation' });
    client.queueFencePack('A');
    client.queueFencePack('B');
    conflict.resolve(response({ code: 'CONSTRUCTION_CONFLICT' }, 409));
    await setImmediate();
    expect(client.snapshot().status).toBe('conflict');
    expect(client.snapshot().message).toContain('Another save changed the forest');
    expect(client.snapshot().packingFenceIds).toEqual(['B']);
    expect(request).toHaveBeenCalledTimes(2);
    expect(await client.retry()).toBeTrue();
    expect(JSON.parse(request.calls.mostRecent().args[1].body)).toEqual(jasmine.objectContaining({
      expectedRevision: 2, pieceIds: ['B']
    }));
  });
  it('requires a forest reload when an authoritative refresh reports different terrain', async () => {
    const request = jasmine.createSpy('request').and.resolveTo(response({ ...initial, terrainToken: 'new-terrain' }));
    const client = createHomesteadClient({ initial, storage: storage(), request });
    await client.refresh(); expect(client.snapshot().status).toBe('reload');
    expect(await client.save('recover')).toBeFalse(); expect(request).toHaveBeenCalledTimes(1);
  });
  it('refreshes conflicts without silently resubmitting and blocks changes if that refresh fails', async () => {
    const request = jasmine.createSpy('request').and.resolveTo(response({ code: 'CONSTRUCTION_CONFLICT' }, 409));
    const client = createHomesteadClient({ initial, storage: storage(), request, uuid: () => 'operation' });
    expect(await client.save('home', { design: {} })).toBeFalse();
    expect(client.snapshot().status).toBe('stale'); expect(client.snapshot().pending).toBeNull();
    expect(await client.save('recover')).toBeFalse(); expect(request).toHaveBeenCalledTimes(2);
    request.and.resolveTo(response({ ...initial, revision: 3 }));
    expect(await client.refresh()).toBeTrue(); expect(client.snapshot().record.revision).toBe(3);
  });
});
