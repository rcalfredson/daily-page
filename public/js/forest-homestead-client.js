import { QUINCE_CALENDAR_ACTIONS, quinceTimeZone } from './forest-orchard-outing.js';
import { createOwnerForestUuid } from './owner-forest-scene.js';

const FENCE_PACK = 'fence-pack-run';
const fenceEntryId = entry => typeof entry === 'string' ? entry : entry.pieceId;
const fencePackErrors = {
  HOME_PIECE_CHANGED: 'A selected fence panel changed. Review the current fence and select it again.',
  CONSTRUCTION_CONFLICT: 'Another save changed the forest. Review the current fence and select the panels again.',
  HOME_CONFLICT: 'Another save changed the forest. Review the current fence and select the panels again.',
  HOME_PLACEMENT_COLLISION: 'The server found a blocked cart parking spot while saving the removal.',
  HOME_DISABLED: 'Fence removal is unavailable in this forest.'
};

// Fence selections can queue while a write is in flight. Only one command owns a revision at a time.
export function createHomesteadClient({ initial, request = (...args) => globalThis.fetch(...args),
  storage = globalThis.sessionStorage, uuid = createOwnerForestUuid, onChange = () => {} }) {
  let record = initial, pending = null, busy = false, status = 'saved', message = 'Saved. Ready for your next visit.';
  let fenceQueue = [];
  let singleFencePacks = false;
  let packing = false;
  let moving = false;
  const key = `forest-homestead:${initial.ownerUserId}:${initial.forestId}`;
  try {
    const stored = JSON.parse(storage.getItem(key) || 'null');
    if (Array.isArray(stored?.fenceQueue)) {
      ({ pending, fenceQueue } = stored);
      singleFencePacks = stored.singleFencePacks === true;
      packing = pending?.action === 'piece-pack' && stored.packing === true;
      moving = pending?.action === 'piece-move' && stored.moving === true;
    }
    else pending = stored;
  } catch { /* Storage may be disabled. */ }
  packing ||= pending?.action === FENCE_PACK;
  if (pending) { status = 'unresolved'; message = 'A previous save needs confirmation. Choose Retry save.'; }
  const snapshot = () => ({ record, pending, busy, status, message, packing, moving,
    queuedFenceCount: fenceQueue.length,
    packingFenceIds: [...(packing ? pending.pieceIds ?? [pending.pieceId] : []),
      ...fenceQueue.filter(entry => typeof entry === 'string')],
    movingFences: [...(moving ? [pending] : []), ...fenceQueue.filter(entry => typeof entry !== 'string')] });
  const publish = () => onChange(snapshot());
  function remember() {
    try {
      if (fenceQueue.length || moving || packing && singleFencePacks) {
        storage.setItem(key, JSON.stringify({ pending, fenceQueue, packing, moving, singleFencePacks }));
      }
      else if (pending) storage.setItem(key, JSON.stringify(pending));
      else storage.removeItem(key);
    } catch { /* In-memory retries remain safe. */ }
  }
  function prepare(action, extra, fenceAction) {
    pending = { action, operationId: uuid(), forestId: record.forestId, expectedRevision: record.revision,
      terrainToken: record.terrainToken, ...extra,
      ...(QUINCE_CALENDAR_ACTIONS.includes(action) ? { timeZone: quinceTimeZone() } : {}) };
    packing = fenceAction === 'pack';
    moving = fenceAction === 'move';
    remember();
  }
  async function send(method, body) {
    const controller = new globalThis.AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await request('/api/v1/forest/homestead', { method, signal: controller.signal,
        credentials: 'same-origin', cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
      const result = await response.json();
      if (!response.ok) throw Object.assign(new Error(result.code), { status: response.status, problem: result.problem });
      if ((initial.established || body?.action === 'establish') && !result.established
        || method === 'POST' && !result.established && (!result.holdings || !result.spatial || result.ownerUserId !== initial.ownerUserId)
        || result.forestId !== initial.forestId || !Number.isSafeInteger(result.revision)) throw new Error('Invalid saved state');
      return result;
    } finally { clearTimeout(timer); }
  }
  function checkTerrain() {
    if (record.terrainToken !== initial.terrainToken) {
      status = 'reload'; message = 'The forest terrain changed. Reload the forest before continuing.';
    }
  }
  async function submit() {
    if (busy || !pending) return false;
    busy = true; status = 'saving'; message = 'Saving…'; publish();
    try {
      record = await send('POST', pending); pending = null; packing = moving = false; remember();
      status = 'saved'; message = 'Saved. Ready for your next visit.'; checkTerrain(); return true;
    } catch (error) {
      if (pending.action === FENCE_PACK && error.status === 400 && error.message === 'HOME_INVALID_INPUT') {
        // An older running server only knows the single-piece command. This response confirms no write.
        singleFencePacks = true;
        fenceQueue = [...pending.pieceIds, ...fenceQueue];
        pending = null; packing = false; status = 'saved'; remember();
        return true;
      }
      if ([400, 403, 409].includes(error.status)) {
        const action = pending.action;
        const wasPacking = packing;
        const wasMoving = moving;
        pending = null; packing = moving = false; remember();
        status = 'conflict'; message = wasPacking
          ? (fencePackErrors[error.message] ?? (`Fence removal was declined (${error.message || error.status}).`))
            + (fenceQueue.length ? ' Retry to finish the other selected panels.' : '')
          : wasMoving ? (error.message === 'HOME_PIECE_ACCESS_BLOCKED'
            ? 'That move would close off a passage. The panel is back in its previous spot.'
            : 'The fence move was declined. Check the panel’s current position.')
            + (fenceQueue.length ? ' Retry to finish the other fence changes.' : '')
          : action === 'establish' ? 'Find the suggested clearing again.'
          : action === 'companion' ? 'This encounter changed in another visit or could not be saved. Review the current encounter and try again.'
          : error.message === 'HOME_ORCHARD_UNAVAILABLE' ? 'There’s no clear orchard road and planting space off this homestead.'
          : error.message === 'HOME_ROCKY_EDGE_UNAVAILABLE' ? 'There’s no clear rocky-edge trail from this road.'
          : error.message === 'HOME_ROCKY_EDGE_CHANGED' ? 'The rocky-edge trail was already mapped. Look for Rocky Edge in Navigation.'
          : error.message === 'HOME_OUTING_UNAVAILABLE' ? 'There’s no clear way from this road to the walled orchard.'
          : error.message === 'HOME_VILLAGE_UNAVAILABLE' ? 'The preserving hearth is unavailable. Your Satchel is unchanged.'
          : error.message === 'HOME_VILLAGE_CHANGED' ? 'The hearth or quince tree has changed. Check what’s available and try again.'
          : error.message === 'HOME_GOODS_CHANGED' && action === 'piece-transfer-item'
            ? 'Check what’s in your Satchel and on the counter, then try again.'
          : error.message === 'HOME_GOODS_CHANGED' ? 'Check what’s in your Satchel and on the stand, then try again.'
          : error.message === 'HOME_ORCHARD_PLANTING_BLOCKED' ? 'That spot is blocked. Your seed is still in the Satchel. Try another spot.'
          : error.message === 'HOME_ORCHARD_CHANGED' ? 'The orchard changed in another visit. Review what’s available and try again.'
          : error.message === 'HOME_STRUCTURE_BLOCKED' ? error.problem || 'This shelter edit was blocked.'
          : error.message === 'HOME_PIECE_BLOCKED' ? 'That spot is blocked. Try clear ground nearby.'
          : error.message === 'HOME_PIECE_ACCESS_BLOCKED' ? 'This panel would close off a passage. Leave a walkable opening.'
          : error.message === 'HOME_PIECE_CHANGED' ? 'This piece changed in another visit. Check its current location.'
          : error.message === 'HOME_PIECE_LIMIT' ? 'Pack up a piece to make room for another.'
          : error.message === 'CONSTRUCTION_INSUFFICIENT_MATERIAL' && (action.startsWith('piece-') || action === 'fence-place-run')
            ? 'There isn’t enough timber in the Satchel.'
          : error.message === 'CONSTRUCTION_CONFLICT' ? 'Another visit changed this save. Your draft is still here; review it and save again.' : 'The save was declined. Your draft is still here; review it and try again.';
        try { record = await send('GET'); checkTerrain(); }
        catch { status = 'stale'; message = 'Could not load the current save. Retry loading before making another change.'; }
      } else {
        status = 'unresolved'; message = packing
          ? 'Fence removal hasn’t been confirmed. Retry to check the same request.'
          : moving ? 'The fence move hasn’t been confirmed. Retry to check the same request.'
          : pending.action === 'companion'
          ? 'This moment is not confirmed yet. Retry save to check the same request.'
          : 'Save not confirmed. Your draft is kept. Retry save to check the same request.';
      }
      return false;
    } finally { busy = false; publish(); }
  }
  async function retry() {
    if (busy || status === 'reload') return false;
    if (pending && !await submit()) return false;
    if (status === 'stale' && !await refresh()) return false;
    while (fenceQueue.length && status !== 'reload') {
      const current = new Set((record.pieces || []).filter(piece => piece.kind === 'fence').map(piece => piece.id));
      fenceQueue = fenceQueue.filter(entry => current.has(fenceEntryId(entry)));
      if (!fenceQueue.length) { remember(); status = 'saved'; publish(); break; }
      if (typeof fenceQueue[0] !== 'string') prepare('piece-move', fenceQueue.shift(), 'move');
      else {
        const nextMove = fenceQueue.findIndex(entry => typeof entry !== 'string');
        const count = singleFencePacks ? 1 : nextMove === -1 ? fenceQueue.length : nextMove;
        const pieceIds = fenceQueue.splice(0, count);
        if (singleFencePacks) prepare('piece-pack', { pieceId: pieceIds[0] }, 'pack');
        else prepare(FENCE_PACK, { pieceIds }, 'pack');
      }
      if (!await submit()) return false;
    }
    return true;
  }
  async function refresh() {
    if (busy || pending) return false;
    busy = true; publish();
    try { record = await send('GET'); status = 'saved'; message = 'Current save loaded. Review your draft before saving.'; checkTerrain(); return true; }
    catch { status = 'stale'; message = 'Could not load the current save. Try again.'; return false; }
    finally { busy = false; publish(); }
  }
  function canQueueFenceEdit(pieceId) {
    return (!pending && !busy || packing || moving)
      && (pieceId === undefined || !fenceQueue.some(entry => fenceEntryId(entry) === pieceId)
        && !(packing && (pending.pieceIds ?? [pending.pieceId]).includes(pieceId))
        && !(moving && pending.pieceId === pieceId))
      && (status === 'saved' || status === 'saving' || status === 'conflict' && !fenceQueue.length);
  }
  function queueFenceEdit(entry) {
    const pieceId = fenceEntryId(entry);
    if (!canQueueFenceEdit(pieceId)
      || !record.pieces?.some(piece => piece.id === pieceId && piece.kind === 'fence')) return false;
    fenceQueue.push(entry);
    remember();
    if (busy) publish();
    else void retry();
    return true;
  }
  return { snapshot, retry, refresh, canQueueFenceEdit,
    queueFencePack: queueFenceEdit,
    queueFenceMove: ({ pieceId, point, rotation }) => queueFenceEdit({ pieceId, point: { ...point }, rotation }),
    async save(action, extra = {}) {
      if (busy || pending || fenceQueue.length || ['stale', 'reload'].includes(status)) return false;
      prepare(action, extra);
      return submit();
    }
  };
}
