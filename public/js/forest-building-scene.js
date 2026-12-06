import { FOREST_BUILDING_LIMIT, FOREST_BUILDING_PIECES, forestBenchParts, forestBuildingEntranceClear,
  forestBuildingFacing, forestBuildingPositionValid } from './forest-building-pieces.js';
import { homesteadPlacementAllowed } from './forest-home-reservations.js';
import { paintForestHumanoid } from './forest-humanoid.js';

const REACH = 84;
const PREVIEW_DISTANCE = 58;
const FACINGS = ['east', 'south', 'west', 'north'];
const distance = (point, player) => Math.hypot(point.x - player.worldX, point.y - player.worldY);

export function createForestBuildingScene({ api, dock, read, canPlace, canSit, canRemainSeated, canReach, blocked, save, say }) {
  const viewport = dock.closest('[data-owner-forest-viewport]');
  const satchel = viewport.querySelector('[data-forest-garden]');
  const start = satchel.querySelector('[data-build-bench]');
  const satchelHelp = satchel.querySelector('[data-build-bench-help]');
  const bench = FOREST_BUILDING_PIECES.bench;
  start.textContent = `Place ${bench.label.toLowerCase()} · ${bench.timber} timber`;
  start.parentElement.hidden = false;
  const panel = dock.ownerDocument.createElement('section');
  panel.className = 'forest-building-actions';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Building');
  panel.innerHTML = `
    <div data-piece-near hidden>
      <button type="button" data-piece-sit>Sit on bench</button>
      <button type="button" data-piece-move>Move bench</button>
      <button type="button" data-piece-pack>Pack up bench</button>
    </div>
    <div data-piece-preview hidden>
      <p data-piece-status role="status" aria-live="polite"></p>
      <button type="button" data-piece-confirm>Place here</button>
      <button type="button" data-piece-turn aria-keyshortcuts="R">Turn</button>
      <button type="button" data-piece-cancel>Cancel</button>
    </div>`;
  dock.append(panel);
  const control = name => panel.querySelector(`[data-piece-${name}]`);
  const near = control('near'), sit = control('sit'), move = control('move'), pack = control('pack');
  const toolbar = control('preview'), status = control('status'), confirm = control('confirm');
  const turn = control('turn'), cancel = control('cancel');
  const canvas = viewport.querySelector('[data-owner-forest-canvas]');
  let draft = null, preview = null, nearby = null, seated = null;

  function stand() {
    if (!seated) return;
    seated = null;
    api.requestRender();
  }
  function stop() {
    draft = preview = null;
    toolbar.hidden = true;
    panel.hidden = near.hidden;
    api.requestRender();
  }
  function refreshPreview(state) {
    const { player, facingRadians, terrain, placements } = state;
    if (draft.anchor && (player.worldX !== draft.anchor.worldX || player.worldY !== draft.anchor.worldY)) {
      draft.anchor = draft.point = null;
    }
    const point = draft.point ?? {
      x: Math.round(player.worldX + Math.cos(facingRadians) * PREVIEW_DISTANCE),
      y: Math.round(player.worldY + Math.sin(facingRadians) * PREVIEW_DISTANCE)
    };
    const { radius, timber } = FOREST_BUILDING_PIECES[draft.kind];
    const disc = { worldX: point.x, worldY: point.y, radius };
    const record = read();
    const reason = draft.id && !record.pieces?.some(piece => piece.id === draft.id) ? 'This bench has already been packed up.'
      : !draft.id && record.holdings.timber < timber ? `You need ${timber} timber to place a bench.`
      : !forestBuildingPositionValid(point, draft.rotation) ? 'Choose a spot within the forest.'
      : !api.regionLoaded(disc) || !terrain.ready(disc) ? 'Waiting for this ground to load.'
      : !terrain.sample(disc).placeable ? 'Choose dry, stable ground.'
      : !forestBuildingEntranceClear(disc) || !homesteadPlacementAllowed(record, { ...disc, writer: 'garden', ignorePieceId: draft.id })
        || api.occupied({ ...disc, radius: radius + 17 }) || !api.travelerClear(disc)
        || placements.some(tree => distance(point, tree) <= tree.collisionRadius + radius + 16)
        ? 'Leave room around paths, plants, and other objects.' : '';
    const valid = !reason;
    if (preview?.point.x !== point.x || preview?.point.y !== point.y || preview?.rotation !== draft.rotation
      || preview?.valid !== valid) api.requestRender();
    preview = { point, rotation: draft.rotation, kind: draft.kind, valid };
    confirm.disabled = !valid || blocked();
    turn.disabled = blocked();
    cancel.disabled = draft.saving;
    const text = draft.saving ? 'Saving…' : reason || `Facing ${FACINGS[draft.rotation]}. Walk or tap nearby to aim.`;
    if (status.textContent !== text) status.textContent = text;
  }
  function begin(piece = null) {
    if (!canPlace() || blocked() || draft) return;
    stand();
    const { player } = api.state();
    draft = { id: piece?.id, kind: piece?.kind ?? 'bench', rotation: piece?.rotation ?? 1,
      point: piece?.point, anchor: piece ? player : null, saving: false };
    toolbar.hidden = false;
    panel.hidden = false;
    near.hidden = true;
    confirm.textContent = piece ? 'Move here' : 'Place here';
    api.focus();
    refreshPreview(api.state());
  }
  function rotate() {
    if (!draft || blocked()) return;
    draft.rotation = (draft.rotation + 1) % 4;
    refreshPreview(api.state());
  }
  async function confirmPlacement() {
    if (!draft || draft.saving || blocked() || !canPlace()) return;
    refreshPreview(api.state());
    if (!preview.valid) return;
    const current = draft, { point, rotation } = preview;
    current.saving = confirm.disabled = turn.disabled = cancel.disabled = true;
    api.focus();
    const success = await save(current.id ? 'piece-move' : 'piece-place', {
      ...(current.id ? { pieceId: current.id } : { kind: current.kind }), point, rotation
    });
    current.saving = false;
    if (success) {
      stop();
      say(current.id ? 'Bench moved.' : 'Bench placed.');
    } else if (draft === current) refreshPreview(api.state());
  }
  start.addEventListener('click', () => {
    if (start.disabled) return;
    satchel.querySelector('[data-garden-close]').click();
    begin();
  });
  turn.addEventListener('click', rotate);
  cancel.addEventListener('click', () => { stop(); api.focus(); });
  confirm.addEventListener('click', confirmPlacement);
  move.addEventListener('click', () => { if (nearby) begin(nearby); });
  sit.addEventListener('click', () => {
    if (!nearby || !canSit()) return;
    if (seated) stand();
    else {
      const from = api.state().player;
      const to = { ...from, worldX: nearby.point.x, worldY: nearby.point.y };
      if (!canReach(from, to)) { say('Walk around to reach the bench.'); return; }
      api.setPlayer(to);
      seated = { piece: nearby, origin: to };
      api.requestRender();
    }
    update(api.state());
    api.focus();
  });
  pack.addEventListener('click', async () => {
    if (!nearby || blocked() || !canPlace()) return;
    stand();
    const { id, timber } = nearby;
    api.focus();
    if (await save('piece-pack', { pieceId: id })) say(`Bench packed up. ${timber} timber returned to the Satchel.`);
  });
  toolbar.addEventListener('keydown', event => {
    if (event.key === 'Escape' && draft && !draft.saving) { stop(); api.focus(); event.stopPropagation(); }
  });

  function update(state) {
    const record = read(), pieces = record.pieces || [], { player } = state;
    if (draft && !draft.saving && !blocked() && !canPlace()) stop();
    if (draft) refreshPreview(state);
    if (seated && (!canRemainSeated() || seated.origin.worldX !== player.worldX || seated.origin.worldY !== player.worldY
      || !pieces.some(piece => piece.id === seated.piece.id && piece.point.x === player.worldX
        && piece.point.y === player.worldY && piece.rotation === seated.piece.rotation))) stand();
    nearby = seated?.piece ?? pieces.reduce((closest, piece) => distance(piece.point, player) < (closest
      ? distance(closest.point, player) : 36) ? piece : closest, null);
    near.hidden = !nearby || Boolean(draft) || !canSit();
    panel.hidden = near.hidden && toolbar.hidden;
    sit.textContent = seated ? 'Stand up' : 'Sit on bench';
    move.hidden = pack.hidden = !canPlace() || Boolean(seated);
    move.disabled = pack.disabled = blocked();
    const hint = record.holdings.timber < bench.timber ? `A bench needs ${bench.timber} timber.`
      : pieces.length >= FOREST_BUILDING_LIMIT ? 'Pack up a piece to make room for another.'
      : canPlace({ fromSatchel: true }) ? '' : 'Use the top-down view and step out of the cart to build.';
    if (satchelHelp.textContent !== hint) satchelHelp.textContent = hint;
    satchelHelp.hidden = !hint;
    start.disabled = Boolean(hint) || blocked() || Boolean(draft);
  }

  return {
    active: () => Boolean(draft),
    seated: () => Boolean(seated),
    seatedFacing: () => seated ? forestBuildingFacing(seated.piece.rotation) : undefined,
    stand,
    stop,
    update,
    saved(state) {
      if (!draft) return;
      if (draft.saving && state.pending?.action.startsWith('piece-')) draft.operationId = state.pending.operationId;
      if (!draft.saving && draft.operationId && state.record.operation?.operationId === draft.operationId) stop();
    },
    key(event) {
      if (!draft) {
        if (!seated || event.key !== 'Escape') return false;
        stand(); return true;
      }
      if (event.key === 'Escape') { if (!draft.saving) stop(); return true; }
      if (event.key.toLowerCase() === 'r') { if (!event.repeat) rotate(); return true; }
      if (['Enter', ' '].includes(event.key)) { if (!event.repeat) confirmPlacement(); return true; }
      return event.key.toLowerCase() === 'e';
    },
    aim(event) {
      if (!draft) return false;
      if (blocked()) return true;
      const { player, camera } = api.state(), bounds = canvas.getBoundingClientRect();
      const dx = camera.x + (event.clientX - bounds.left) * camera.width / bounds.width - player.worldX;
      const dy = camera.y + (event.clientY - bounds.top) * camera.height / bounds.height - player.worldY;
      const length = Math.hypot(dx, dy);
      if (length < 1) return true;
      const reach = Math.max(34, Math.min(length, REACH));
      draft.anchor = player;
      draft.point = { x: Math.round(player.worldX + dx * reach / length), y: Math.round(player.worldY + dy * reach / length) };
      refreshPreview(api.state());
      return true;
    },
    depthItems(camera) {
      const pieces = read().pieces || [];
      return [...pieces, ...(preview ? [preview] : [])].filter(({ point }) =>
        point.x >= camera.x - 48 && point.x <= camera.x + camera.width + 48
        && point.y >= camera.y - 48 && point.y <= camera.y + camera.height + 80)
        .map(piece => ({ kind: 'extension', type: 'building-piece', id: piece.id ?? 'building-preview',
          worldY: piece.point.y, piece }));
    },
    paint(ctx, { piece }, camera) {
      const { x, y } = piece.point, { terrain, playerMotion } = api.state();
      const elevation = terrain.elevation({ worldX: x, worldY: y });
      const sx = Math.round(x - camera.x), sy = Math.round(y - camera.y - elevation);
      ctx.save();
      if (!piece.id) {
        ctx.strokeStyle = piece.valid ? '#f5e6b9' : '#fa9b88';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(sx, sy, FOREST_BUILDING_PIECES[piece.kind].radius, 0, 2 * Math.PI); ctx.stroke();
        ctx.globalAlpha = .65;
      }
      const parts = forestBenchParts(piece.rotation).sort((a, b) => a.y - b.y || a.bottom - b.bottom);
      for (const part of parts) {
        const left = Math.round(sx + part.x - part.width / 2);
        const top = Math.round(sy + part.y - part.depth / 2 - part.bottom - part.height);
        ctx.fillStyle = '#503824'; ctx.fillRect(left, top, part.width, part.depth + part.height);
        ctx.fillStyle = part.color; ctx.fillRect(left + 1, top, part.width - 2, part.depth);
      }
      if (seated && seated.piece.id === piece.id) {
        paintForestHumanoid(ctx, sx, sy - 4, { resting: true, sitting: true, shadow: false,
          motion: { ...playerMotion, facingRadians: forestBuildingFacing(piece.rotation) } });
      }
      ctx.restore();
    }
  };
}
