import { createOwnerForestUuid } from './owner-forest-scene.js';
import { validPlayLayout } from './forest-play-build.js';

// Keep one immutable request in flight. Later gestures replace only the
// queued snapshot. A reload can retry the exact request after a lost reply.
export function createPlaySave(initial, notify, {
  request = globalThis.fetch, storage, uuid = createOwnerForestUuid
} = {}) {
  const { forestId, ownerUserId, terrainToken, playBuild } = initial;
  const gridSuffix = playBuild?.layout?.version === 3 ? ':v3' : '';
  const key = `forest-play:${ownerUserId}:${forestId}:${terrainToken}${gridSuffix}`;
  let revision = playBuild?.revision ?? 0;
  let pending, queued, busy = false, blocked = false, timer, delay = 1000;
  const command = layout => ({ action: 'play-save', forestId, terrainToken, expectedRevision: revision,
    operationId: uuid(), layout });
  function remember() {
    try {
      if (pending) storage.setItem(key, JSON.stringify({ pending, queued }));
      else storage.removeItem(key);
    } catch { /* The network save still works without browser storage. */ }
  }
  try {
    storage ??= globalThis.sessionStorage;
    const draft = JSON.parse(storage.getItem(key));
    const prior = draft?.pending;
    if (prior && prior.forestId === forestId && prior.terrainToken === terrainToken &&
      typeof prior.operationId === 'string' && validPlayLayout(prior.layout) &&
      (!draft.queued || validPlayLayout(draft.queued))) {
      if (prior.operationId === playBuild?.operationId) {
        if (draft.queued) pending = command(draft.queued);
      } else if (prior.expectedRevision === revision) {
        pending = { ...command(prior.layout), operationId: prior.operationId };
        queued = draft.queued;
      }
      remember();
    }
  } catch { /* No usable draft in this tab. */ }

  async function send() {
    if (busy || blocked || !pending) return;
    busy = true;
    notify('Saving…');
    const controller = new globalThis.AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await request('/api/v1/forest/homestead', { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pending), keepalive: true, signal: controller.signal });
      if (response.status === 409 || response.status === 403 || response.status === 400) {
        blocked = true;
        notify('Build not saved. Reload to load the latest forest.', true);
        return;
      }
      const saved = await response.json();
      if (!response.ok || saved.operationId !== pending.operationId || saved.revision !== revision + 1) {
        throw new Error('Unconfirmed play save');
      }
      revision = saved.revision;
      pending = queued ? command(queued) : null;
      queued = null;
      delay = 1000;
      remember();
    } catch {
      notify('Build not saved yet. Retrying…', true);
      timer = setTimeout(() => { timer = null; void send(); }, delay);
      delay = Math.min(30000, delay * 2);
      return;
    } finally {
      busy = false;
      clearTimeout(timeout);
    }
    if (pending) await send();
    else notify('Saved');
  }
  if (pending) globalThis.queueMicrotask(send);
  return {
    layout: queued ?? pending?.layout ?? playBuild?.layout,
    save(layout) {
      if (pending) queued = layout;
      else pending = command(layout);
      remember();
      if (!timer) return send();
    }
  };
}
