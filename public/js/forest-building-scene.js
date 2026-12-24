import { FOREST_BUILDING_LIMIT, FOREST_BUILDING_PIECES, FOREST_COUNTER_SURFACE_HEIGHT, FOREST_FENCE_POST_HEIGHT,
  forestBuildingFootprint, forestBuildingParts,
  forestBuildingFacing, forestBuildingPositionValid, forestFenceRectangle, forestFencesClear,
  snapForestFence } from './forest-building-pieces.js';
import { forestBuildingSiteAllowed } from './forest-home-reservations.js';
import { paintForestHumanoid } from './forest-humanoid.js';
import { OWNER_FOREST_TOUCH_PLACEMENT_LIFT, ownerForestPointerPlacementPoint } from './owner-forest-scene.js';
import { itemCount, QUINCE_JAM } from './forest-village-goods.js';

const BENCH_MIN_REACH = 34, MAX_REACH = 84;
const PREVIEW_DISTANCE = 58;
const FENCE_TIMBER = FOREST_BUILDING_PIECES.fence.timber;
const distance = (point, player) => Math.hypot(point.x - player.worldX, point.y - player.worldY);
function interactionDistance(piece, player) {
  if (piece.kind !== 'fence') return distance(piece.point, player);
  const rect = forestFenceRectangle(piece);
  return Math.hypot(Math.max(0, rect.minX - player.worldX, player.worldX - rect.maxX),
    Math.max(0, rect.minY - player.worldY, player.worldY - rect.maxY));
}

function pieceScreenPoint({ point: { x, y } }, camera, terrain) {
  const elevation = terrain.elevation({ worldX: x, worldY: y });
  return { x: Math.round(x - camera.x), y: Math.round(y - camera.y - elevation) };
}

function fenceGuide(ctx, piece, x, y) {
  const { minX, maxX, minY, maxY } = forestFenceRectangle(piece);
  const outline = [x + minX - piece.point.x, y + minY - piece.point.y, maxX - minX, maxY - minY];
  ctx.setLineDash(piece.staged ? [4, 4] : []);
  ctx.strokeStyle = '#27261f';
  ctx.lineWidth = piece.staged ? 3 : 4;
  ctx.strokeRect(...outline);
  ctx.strokeStyle = piece.staged ? '#d8bd84' : piece.valid ? '#f5e6b9' : '#fa9b88';
  ctx.lineWidth = piece.staged ? 1 : 2;
  ctx.strokeRect(...outline);
}

function buildingIcon(kind) {
  const parts = forestBuildingParts({ kind, point: { x: 0, y: 0 }, rotation: kind === 'bench' ? 1 : 0 });
  const baseline = kind === 'counter' ? 37 : 34;
  const blocks = parts.sort((a, b) => a.y - b.y || a.bottom - b.bottom).map(part => {
    const x = 32 + part.x - part.width / 2;
    const y = baseline + part.y - part.depth / 2 - part.bottom - part.height;
    return `<span style="left:${x}px;top:${y}px;width:${part.width}px;height:${part.depth + part.height}px;
      --wood:${part.color};--top:${part.depth}px"></span>`;
  });
  return `<span class="forest-build-icon" aria-hidden="true">${blocks.join('')}</span>`;
}

export function createForestBuildingScene({ api, dock, read, canPlace, canSit, canRemainSeated, canReach, blocked,
  canEditFence, moveFence, packFence, save, say, openShelter, openSpatial, canOpenSpatial, spatialBench }) {
  const viewport = dock.closest('[data-owner-forest-viewport]');
  const openBuild = viewport.querySelector('[data-build-open]');
  const fromSatchel = viewport.querySelector('[data-build-from-satchel]');
  const buildItems = Object.entries(FOREST_BUILDING_PIECES);
  const icons = Object.fromEntries(buildItems.map(([kind]) => [kind, buildingIcon(kind)]));
  const panel = dock.ownerDocument.createElement('section');
  panel.className = 'forest-building-actions';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Building');
  panel.innerHTML = `
    <section id="forest-build-palette" data-piece-palette hidden aria-labelledby="forest-build-title">
      <header class="forest-build-heading">
        <strong id="forest-build-title">Build</strong>
        <span data-piece-balance></span>
        <button type="button" class="forest-build-close" data-piece-close aria-label="Close build menu" title="Close build menu">×</button>
      </header>
      <div class="forest-build-grid">
        ${buildItems.map(([kind, item]) => `
          <button type="button" class="forest-build-tile" data-build-${kind} disabled>
            ${icons[kind]}
            <strong>${item.label}</strong>
            <small>${item.timber} timber</small>
          </button>`).join('')}
        ${openShelter ? '<button type="button" class="forest-build-tile" data-build-shelter aria-controls="structure-workbench"><span class="structure-icon" data-icon="covering" aria-hidden="true"></span><strong>Shelter</strong><small>Posts &amp; coverings</small></button>' : ''}
        ${openSpatial ? '<button type="button" class="forest-build-tile" data-build-space><span class="structure-icon" data-icon="post" aria-hidden="true"></span><strong>Build space</strong><small>Play · temporary</small></button>' : ''}
      </div>
      <p data-piece-palette-status role="status" hidden></p>
    </section>
    <div data-piece-near hidden role="group" aria-labelledby="forest-nearby-piece">
      <strong id="forest-nearby-piece" data-piece-near-title></strong>
      <button type="button" data-piece-sit aria-label="Sit on bench">Sit</button>
      <button type="button" data-piece-transfer hidden>Set jam</button>
      <button type="button" data-piece-move>Move</button>
      <button type="button" data-piece-pack>Pack up</button>
    </div>
    <div data-piece-preview hidden aria-label="Placement controls" role="group">
      <button type="button" class="forest-build-walk" data-piece-walk aria-label="Walk. Drag or use the arrow keys.">Walk</button>
      <header class="forest-build-heading">
        <span class="forest-build-thumbnail" data-piece-thumbnail></span>
        <div class="forest-build-selection">
          <strong data-piece-title></strong>
          <span data-piece-summary aria-live="polite"></span>
        </div>
        <button type="button" class="forest-build-close" data-piece-cancel aria-label="Cancel placement" title="Cancel placement">×</button>
      </header>
      <div class="forest-build-tools">
        <button type="button" data-piece-confirm aria-keyshortcuts="Enter">Place</button>
        <button type="button" data-piece-turn aria-keyshortcuts="R" title="Turn (R)">Turn</button>
        <button type="button" data-piece-undo aria-label="Undo last panel" hidden>Undo</button>
        <button type="button" data-piece-finish hidden>Save fence</button>
        <button type="button" data-piece-retry-ground hidden>Retry ground load</button>
      </div>
      <p data-piece-status role="status"></p>
      <p class="forest-build-hint"><span class="forest-build-mouse" data-piece-mouse-hint></span><span class="forest-build-touch">Drag to aim</span></p>
    </div>`;
  dock.append(panel);
  const control = name => panel.querySelector(`[data-piece-${name}]`);
  const palette = control('palette'), close = control('close');
  const balance = control('balance'), paletteStatus = control('palette-status');
  const choices = buildItems.map(([kind, item]) => ({ kind, item, button: palette.querySelector(`[data-build-${kind}]`) }));
  const shelter = palette.querySelector('[data-build-shelter]');
  const spatial = palette.querySelector('[data-build-space]');
  const near = control('near'), sit = control('sit'), move = control('move'), pack = control('pack');
  const transfer = control('transfer');
  const nearTitle = control('near-title');
  const toolbar = control('preview'), status = control('status'), confirm = control('confirm');
  const turn = control('turn'), cancel = control('cancel');
  const undo = control('undo'), finish = control('finish');
  const retryGround = control('retry-ground');
  const walk = control('walk');
  const title = control('title'), summary = control('summary'), mouseHint = control('mouse-hint');
  const canvas = viewport.querySelector('[data-owner-forest-canvas]');
  const fenceDraft = [];
  let packingFenceIds = new Set();
  let movingFences = [];
  let draft = null, preview = null, nearby = null, seated = null;
  let revealedPiece = null;
  const piecesWithDraft = record => [...(record.pieces || []), ...fenceDraft];
  const fenceMove = piece => piece?.kind === 'fence' && piece.id;
  const editBlocked = piece => fenceMove(piece) ? !canEditFence(piece.id) : blocked();
  const canTransferJam = (record, piece) => piece?.kind === 'counter'
    && (piece.item === QUINCE_JAM || itemCount(record.village, 'satchel', QUINCE_JAM) > 0);
  const updateText = (element, text) => { if (element.textContent !== text) element.textContent = text; };

  function canReachCounter(counter, player = api.state().player) {
    if (canReach(player, { ...player, worldX: counter.point.x, worldY: counter.point.y })) return true;
    say('Walk around to reach the counter.');
    return false;
  }

  function showPalette(open) {
    palette.hidden = !open;
    openBuild.setAttribute('aria-expanded', String(open));
    panel.hidden = palette.hidden && toolbar.hidden && near.hidden;
  }
  function openPalette() {
    if (draft) return;
    api.closeMore?.();
    showPalette(true);
    update(api.state());
    (choices.find(({ button }) => !button.disabled)?.button ?? (shelter && !shelter.disabled ? shelter : spatial && !spatial.disabled ? spatial : close)).focus({ preventScroll: true });
  }
  function closePalette() {
    showPalette(false);
    const trigger = openBuild.closest('[hidden]') ? viewport.querySelector('[data-owner-forest-more]') : openBuild;
    trigger?.focus({ preventScroll: true });
  }

  function stand() {
    if (!seated) return;
    seated = null;
    api.requestRender();
  }
  function stop() {
    draft = preview = null;
    fenceDraft.length = 0;
    toolbar.hidden = true;
    showPalette(false);
    api.requestRender();
  }
  const aimedPoint = (pointer, { player, camera }) => ownerForestPointerPlacementPoint(player, camera,
    pointer, pointer && canvas.getBoundingClientRect(), draft.kind === 'fence' ? 0 : BENCH_MIN_REACH, MAX_REACH);

  async function loadGround(footprint) {
    const current = draft;
    current.groundLoading = current.groundRequested = true;
    try {
      await api.ensurePlacementGround(footprint);
    } catch {
      // Keep the draft and offer a retry if the footprint still cannot be checked.
    } finally {
      current.groundLoading = false;
      if (draft === current) refreshPreview(api.state());
    }
  }

  function refreshPreview(state) {
    const { player, facingRadians, terrain, placements } = state;
    if (draft.anchor && (player.worldX !== draft.anchor.worldX || player.worldY !== draft.anchor.worldY)) {
      draft.anchor = draft.point = null;
    }
    const aimed = aimedPoint(draft.mouse, state);
    const aim = draft.point ?? (aimed && { x: aimed.worldX, y: aimed.worldY }) ?? {
      x: Math.round(player.worldX + Math.cos(facingRadians) * PREVIEW_DISTANCE),
      y: Math.round(player.worldY + Math.sin(facingRadians) * PREVIEW_DISTANCE)
    };
    const item = FOREST_BUILDING_PIECES[draft.kind];
    const record = read();
    const stagingFence = draft.kind === 'fence' && !draft.id;
    const pieces = stagingFence ? piecesWithDraft(record) : [...(record.pieces || []), ...movingFences];
    const candidate = { id: draft.id, kind: draft.kind, rotation: draft.rotation, point: aim };
    if (draft.kind === 'fence' && forestFencesClear([candidate], player)) {
      const snapped = snapForestFence(pieces, candidate);
      if (snapped !== aim && distance(snapped, player) <= MAX_REACH
        && forestFencesClear([{ ...candidate, point: snapped }], player)) candidate.point = snapped;
    }
    const { point } = candidate, footprint = forestBuildingFootprint(candidate);
    const withinWorld = forestBuildingPositionValid(point, draft.rotation);
    const samples = withinWorld ? footprint.map(p => terrain.sample(p)) : [];
    // A preview may cross a district boundary while all of its ground is already cached.
    const groundMissing = withinWorld && (footprint.some(p => !api.regionLoaded(p))
      || samples.some(sample => sample.surface === 'unloaded'));
    if (groundMissing && !draft.groundRequested && !draft.saving && !editBlocked(draft)) loadGround(footprint);
    if (!groundMissing && !draft.groundLoading) draft.groundRequested = false;
    const original = draft.id && record.pieces?.find(piece => piece.id === draft.id);
    const reason = draft.id && !original ? 'This piece has already been packed up.'
      : !draft.id && record.holdings.timber < item.timber + fenceDraft.length * FENCE_TIMBER
        ? 'There’s no timber available for another piece.'
      : !draft.id && (pieces?.length ?? 0) >= FOREST_BUILDING_LIMIT ? 'There’s no room for another piece.'
      : !withinWorld ? 'Choose a spot within the forest.'
      : groundMissing ? draft.groundLoading ? 'Loading this ground…' : 'This ground hasn’t loaded. Retry or aim elsewhere.'
      : samples.some(sample => !sample.placeable) ? 'Choose dry, stable ground.'
      : !forestFencesClear([candidate], player) ? 'Step clear of the fence preview.'
      : !forestBuildingSiteAllowed({ ...record, pieces }, candidate)
        || footprint.some(p => api.occupied({ ...p, radius: p.radius + 17 }) || !api.travelerClear(p)
          || placements.some(tree => Math.hypot(p.worldX - tree.worldX, p.worldY - tree.worldY) <= tree.collisionRadius + p.radius + 16))
        ? 'Leave room around paths, plants, and other objects.' : '';
    const valid = !reason;
    if (preview?.point.x !== point.x || preview?.point.y !== point.y || preview?.rotation !== draft.rotation
      || preview?.valid !== valid || preview?.item !== original?.item) api.requestRender();
    preview = { point, rotation: draft.rotation, kind: draft.kind, item: original?.item, valid };
    const locked = editBlocked(draft) || draft.saving || !canPlace();
    confirm.disabled = !valid || locked;
    turn.disabled = locked;
    finish.hidden = undo.hidden = !fenceDraft.length;
    undo.disabled = locked;
    finish.disabled = locked || fenceDraft.length * FENCE_TIMBER > record.holdings.timber
      || (pieces?.length ?? 0) > FOREST_BUILDING_LIMIT;
    retryGround.hidden = !groundMissing || Boolean(draft.groundLoading);
    retryGround.disabled = locked;
    cancel.disabled = draft.saving || (fenceDraft.length > 0 && blocked());
    const exitLabel = fenceDraft.length ? 'Discard fence draft' : 'Cancel placement';
    cancel.setAttribute('aria-label', exitLabel);
    cancel.title = exitLabel;
    const count = fenceDraft.length;
    updateText(cancel, count ? 'Discard' : '×');
    cancel.classList.toggle('forest-build-discard', count > 0);
    updateText(summary, count ? `${count} ${count === 1 ? 'panel' : 'panels'} · ${count * FENCE_TIMBER} timber`
      : draft.id ? 'Moving' : `${item.timber} timber${stagingFence ? ' per panel' : ''}`);
    updateText(status, draft.saving ? 'Saving…' : reason || (stagingFence && point !== aim ? 'Snapped' : ''));
  }
  function begin(kind, piece = null) {
    if (!canPlace() || editBlocked(piece) || draft) return;
    const { player } = api.state();
    if (piece?.kind === 'counter' && !canReachCounter(piece, player)) return;
    stand();
    draft = { id: piece?.id, kind, rotation: piece?.rotation ?? (kind === 'bench' ? 1 : 0),
      point: piece?.point, anchor: piece ? player : null, saving: false };
    toolbar.hidden = false;
    panel.hidden = false;
    near.hidden = true;
    title.textContent = FOREST_BUILDING_PIECES[kind].label;
    control('thumbnail').innerHTML = icons[kind];
    confirm.textContent = piece ? 'Move here' : kind === 'fence' ? 'Add panel' : 'Place';
    mouseHint.textContent = `Click or Enter to ${piece ? 'move' : kind === 'fence' ? 'add' : 'place'} · R to turn`;
    api.focus();
    refreshPreview(api.state());
  }
  function rotate() {
    if (!draft || editBlocked(draft)) return;
    draft.rotation = (draft.rotation + 1) % 4;
    refreshPreview(api.state());
  }
  async function confirmPlacement() {
    if (!draft || draft.saving || editBlocked(draft) || !canPlace()) return;
    refreshPreview(api.state());
    if (!preview.valid) return;
    const current = draft, { point, rotation } = preview;
    if (current.kind === 'fence' && !current.id) {
      fenceDraft.push({ id: `draft-fence-${fenceDraft.length}`, kind: 'fence', point, rotation, staged: true });
      refreshPreview(api.state());
      api.requestRender();
      api.focus();
      return;
    }
    if (fenceMove(current)) {
      const original = read().pieces.find(piece => piece.id === current.id);
      const unchanged = original?.point.x === point.x && original.point.y === point.y && original.rotation === rotation;
      if (unchanged || moveFence({ pieceId: current.id, point, rotation })) {
        stop();
        update(api.state());
        api.focus();
      }
      return;
    }
    current.saving = confirm.disabled = turn.disabled = cancel.disabled = true;
    api.focus();
    const success = await save(current.id ? 'piece-move' : 'piece-place', {
      ...(current.id ? { pieceId: current.id } : { kind: current.kind }), point, rotation
    });
    current.saving = false;
    if (success) {
      const item = FOREST_BUILDING_PIECES[current.kind];
      stop();
      say(`${item.label} ${current.id ? 'moved' : 'placed'}.`);
    } else if (draft === current) refreshPreview(api.state());
  }
  openBuild.hidden = fromSatchel.hidden = false;
  openBuild.addEventListener('click', () => { if (palette.hidden) openPalette(); else closePalette(); });
  fromSatchel.addEventListener('click', () => {
    viewport.querySelector('[data-garden-close]').click();
    openPalette();
  });
  close.addEventListener('click', closePalette);
  shelter?.addEventListener('click', () => {
    showPalette(false);
    stand();
    openShelter();
  });
  const quickBuild = openSpatial && document.createElement('button');
  if (quickBuild) {
    quickBuild.type = 'button';
    quickBuild.dataset.playOpen = '';
    quickBuild.textContent = 'Build';
    viewport.querySelector('.owner-forest__hud-actions').prepend(quickBuild);
    quickBuild.onclick = () => spatial.click();
  }
  spatial?.addEventListener('click', () => {
    showPalette(false);
    stand();
    openSpatial();
  });
  palette.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    closePalette();
    event.preventDefault();
    event.stopPropagation();
  });
  viewport.addEventListener('click', ({ target }) => {
    if (!palette.hidden && !palette.contains(target) && !openBuild.contains(target) && !fromSatchel.contains(target)) {
      showPalette(false);
    }
  });
  for (const { kind, button } of choices) {
    button.addEventListener('click', () => {
      if (palette.hidden || button.disabled || blocked()) return;
      if (kind === 'bench' && spatialBench?.available()) {
        showPalette(false); stand(); spatialBench.place();
        return;
      }
      if (!canPlace()) return;
      showPalette(false);
      begin(kind);
    });
  }
  turn.addEventListener('click', rotate);
  cancel.addEventListener('click', () => { stop(); api.focus(); });
  confirm.addEventListener('click', confirmPlacement);
  retryGround.addEventListener('click', () => {
    if (!draft || draft.groundLoading || retryGround.disabled) return;
    draft.groundRequested = false;
    refreshPreview(api.state());
    api.focus();
  });
  undo.addEventListener('click', () => {
    fenceDraft.pop();
    refreshPreview(api.state());
    api.requestRender();
    api.focus();
  });
  finish.addEventListener('click', async () => {
    if (finish.disabled || !draft || !fenceDraft.length || blocked() || !canPlace()) return;
    const current = draft;
    current.saving = true;
    refreshPreview(api.state());
    const panels = fenceDraft.map(({ point, rotation }) => ({ point, rotation }));
    if (await save('fence-place-run', { panels })) {
      stop();
      say(panels.length === 1 ? 'Fence panel saved.' : `${panels.length} fence panels saved.`);
      api.focus();
    } else if (draft === current) {
      current.saving = false;
      refreshPreview(api.state());
    }
  });
  move.addEventListener('click', () => { if (nearby) begin(nearby.kind, nearby); });
  sit.addEventListener('click', () => {
    if (nearby?.kind !== 'bench' || !canSit()) return;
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
  transfer.addEventListener('click', async () => {
    if (blocked() || !canSit() || !canTransferJam(read(), nearby) || !canReachCounter(nearby)) return;
    const direction = nearby.item ? 'take' : 'stock';
    api.focus();
    if (await save('piece-transfer-item', { pieceId: nearby.id, item: QUINCE_JAM, direction })) {
      update(api.state());
      say(direction === 'take' ? 'Quince jam is back in your Satchel.' : 'Quince jam is on the counter.');
    }
  });
  pack.addEventListener('click', async () => {
    if (!nearby || !canPlace()) return;
    const { id, timber, kind, item } = nearby;
    if (kind === 'fence') {
      if (packFence(id)) { update(api.state()); api.focus(); }
      return;
    }
    if (blocked() || kind === 'counter' && !canReachCounter(nearby)) return;
    stand();
    api.focus();
    if (await save('piece-pack', { pieceId: id })) {
      say(`${FOREST_BUILDING_PIECES[kind].label} packed up. ${timber} timber${item ? ' and quince jam' : ''} returned to the Satchel.`);
    }
  });
  function exitPlacement() {
    if (draft.saving || (fenceDraft.length && blocked())) return;
    if (fenceDraft.length) finish.focus();
    else { stop(); api.focus(); }
  }
  toolbar.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !draft) return;
    exitPlacement();
    event.preventDefault();
    event.stopPropagation();
  });
  const overScene = target => target === canvas || target === viewport;
  viewport.addEventListener('pointermove', event => {
    if (!draft || draft.saving || editBlocked(draft) || event.pointerType !== 'mouse' || event.buttons || !overScene(event.target)) return;
    draft.mouse = { x: event.clientX, y: event.clientY };
    draft.point = draft.anchor = null;
    refreshPreview(api.state());
  });
  viewport.addEventListener('pointerdown', event => {
    if (!draft?.mouse || draft.saving || event.pointerType === 'mouse' || !overScene(event.target)) return;
    draft.mouse = null;
    refreshPreview(api.state());
  });

  function update(state) {
    const record = read(), pieces = record.pieces || [], { player } = state;
    if (draft && !fenceDraft.length && !draft.saving && !editBlocked(draft) && !canPlace()) stop();
    if (draft) refreshPreview(state);
    if (seated && (!canRemainSeated() || seated.origin.worldX !== player.worldX || seated.origin.worldY !== player.worldY
      || !pieces.some(piece => piece.id === seated.piece.id && piece.point.x === player.worldX
        && piece.point.y === player.worldY && piece.rotation === seated.piece.rotation))) stand();
    nearby = seated?.piece ?? pieces.filter(piece => !packingFenceIds.has(piece.id) && !movingFences.some(m => m.id === piece.id))
      .reduce((closest, piece) => interactionDistance(piece, player) < (closest
      ? interactionDistance(closest, player) : 36) ? piece : closest, null);
    const hasTransfer = canTransferJam(record, nearby);
    near.hidden = !nearby || !palette.hidden || Boolean(draft) || !canSit()
      || (nearby.kind !== 'bench' && !hasTransfer && !canPlace());
    const reveal = !near.hidden && nearby.kind !== 'bench' ? nearby : null;
    if (revealedPiece !== reveal) { revealedPiece = reveal; api.requestRender(); }
    panel.hidden = near.hidden && toolbar.hidden && palette.hidden;
    sit.hidden = nearby?.kind !== 'bench';
    updateText(sit, seated ? 'Stand up' : 'Sit');
    sit.setAttribute('aria-label', seated ? 'Stand up' : 'Sit on bench');
    if (nearby) {
      const name = nearby.kind === 'fence' ? 'fence panel' : nearby.kind;
      updateText(nearTitle, FOREST_BUILDING_PIECES[nearby.kind].label);
      move.setAttribute('aria-label', `Move ${name}`);
      pack.setAttribute('aria-label', `Pack up ${name}`);
    }
    transfer.hidden = !hasTransfer;
    transfer.disabled = blocked();
    if (hasTransfer) {
      updateText(transfer, nearby.item ? 'Take jam' : 'Set jam');
      transfer.setAttribute('aria-label', nearby.item ? 'Take quince jam from the counter' : 'Set quince jam on the counter');
    }
    move.hidden = pack.hidden = !canPlace() || Boolean(seated);
    move.disabled = pack.disabled = editBlocked(nearby);
    if (quickBuild) quickBuild.hidden = Boolean(draft) || !canOpenSpatial() || !palette.hidden;
    if (palette.hidden) return;
    if (shelter) shelter.disabled = !canPlace() || record.starterSuppliesClaimed === false;
    if (spatial) spatial.disabled = !canOpenSpatial();
    const hint = record.starterSuppliesClaimed === false ? 'Unpack starter supplies at home to build.'
      : spatialBench?.available() ? '' : !canPlace() ? 'Build on foot in the top-down view.'
      : pieces.length >= FOREST_BUILDING_LIMIT ? 'Pack up a piece to make room for another.'
      : choices.every(({ item }) => record.holdings.timber < item.timber) ? 'You need more timber to build.'
      : '';
    updateText(balance, `${record.holdings.timber} timber available`);
    updateText(paletteStatus, hint);
    paletteStatus.hidden = !hint;
    for (const { kind, item, button } of choices) {
      if (spatialBench?.available()) {
        button.disabled = kind !== 'bench' || blocked() || record.holdings.timber < item.timber;
        continue;
      }
      button.disabled = Boolean(hint) || blocked() || Boolean(draft) || record.holdings.timber < item.timber;
    }
  }

  function setAim(event, lift = 0) {
    const state = api.state(), pointer = { x: event.clientX, y: event.clientY - lift };
    const point = aimedPoint(pointer, state);
    if (!point) return false;
    draft.mouse = event.pointerType === 'mouse' ? pointer : null;
    draft.anchor = draft.mouse ? null : state.player;
    draft.point = draft.mouse ? null : { x: point.worldX, y: point.worldY };
    refreshPreview(state);
    return true;
  }

  return {
    active: () => Boolean(draft),
    placementControlsContain: target => Boolean(draft) && toolbar.contains(target),
    placementWalkControl: target => Boolean(draft) && walk.contains(target),
    placementTouchAim(event, dragging = false) {
      if (!draft) return false;
      if (!draft.saving && !editBlocked(draft)) setAim(event, dragging ? OWNER_FOREST_TOUCH_PLACEMENT_LIFT : 0);
      return true;
    },
    walked() {
      if (draft && !draft.saving) refreshPreview(api.state());
    },
    seated: () => Boolean(seated),
    seatedFacing: () => seated ? forestBuildingFacing(seated.piece.rotation) : undefined,
    stand,
    stop,
    update,
    saved(state) {
      const packing = state.packingFenceIds;
      const moving = state.movingFences;
      const movesChanged = moving.length !== movingFences.length || moving.some((m, i) =>
        m.pieceId !== movingFences[i].id || m.point !== movingFences[i].point || m.rotation !== movingFences[i].rotation);
      if (movesChanged || packing.length !== packingFenceIds.size || packing.some(id => !packingFenceIds.has(id))) {
        packingFenceIds = new Set(packing);
        movingFences = moving.map(({ pieceId: id, point, rotation }) => ({ id, kind: 'fence', point, rotation, pendingMove: true }));
        update(api.state());
        api.requestRender();
      }
      if (!draft) return;
      if (draft.saving && (state.pending?.action.startsWith('piece-') || state.pending?.action === 'fence-place-run')) {
        draft.operationId = state.pending.operationId;
      }
      if (!draft.saving && draft.operationId && state.record.operation?.operationId === draft.operationId) stop();
    },
    key(event) {
      if (!draft) {
        if (!palette.hidden && event.key === 'Escape') { closePalette(); return true; }
        if (!seated || event.key !== 'Escape') return false;
        stand(); return true;
      }
      if (event.key === 'Escape') { exitPlacement(); return true; }
      if (event.key.toLowerCase() === 'r') { if (!event.repeat) rotate(); return true; }
      if (['Enter', ' '].includes(event.key)) { if (!event.repeat) confirmPlacement(); return true; }
      return event.key.toLowerCase() === 'e';
    },
    aim(event) {
      if (!draft) return false;
      if (draft.saving || editBlocked(draft) || (event.pointerType === 'mouse' && event.button !== 0)) return true;
      if (setAim(event) && draft.mouse) confirmPlacement();
      return true;
    },
    depthItems(camera) {
      const pieces = piecesWithDraft(read()).map(piece => movingFences.some(move => move.id === piece.id)
        ? { ...piece, movingFrom: true } : piece);
      return [...pieces, ...movingFences, ...(preview ? [preview] : [])].filter(({ point }) =>
        point.x >= camera.x - 48 && point.x <= camera.x + camera.width + 48
        && point.y >= camera.y - 48 && point.y <= camera.y + camera.height + 80)
        .map(piece => ({ kind: 'extension', type: 'building-piece',
          id: piece.pendingMove ? `moving-${piece.id}` : piece.id ?? 'building-preview',
          worldY: piece.point.y, piece }));
    },
    placementPaintBounds() {
      const targets = [...movingFences, ...(preview && preview.kind !== 'bench' ? [...fenceDraft, preview]
        : revealedPiece && !draft ? [revealedPiece] : [])];
      if (!targets.length) return [];
      const { terrain } = api.state();
      return targets.map(piece => {
        const elevation = terrain.elevation({ worldX: piece.point.x, worldY: piece.point.y });
        const { x, y } = piece.point;
        const { radius } = FOREST_BUILDING_PIECES[piece.kind];
        const fence = piece.kind === 'fence';
        const { minX, maxX, minY, maxY } = fence ? forestFenceRectangle(piece)
          : { minX: x - radius, maxX: x + radius, minY: y - radius, maxY: y + radius };
        const height = fence ? FOREST_FENCE_POST_HEIGHT : FOREST_COUNTER_SURFACE_HEIGHT + (piece.item ? 10 : 0);
        return { minX, maxX, minY: minY - elevation - height, maxY: maxY - elevation, worldY: y };
      });
    },
    paint(ctx, { piece }, camera) {
      const { terrain, playerMotion } = api.state();
      const { x: sx, y: sy } = pieceScreenPoint(piece, camera, terrain);
      ctx.save();
      if (piece.kind === 'fence' && (!piece.id || piece.staged)) fenceGuide(ctx, piece, sx, sy);
      if (piece.staged) ctx.globalAlpha = .65;
      if (piece.pendingMove) ctx.globalAlpha = .78;
      if (piece.movingFrom || packingFenceIds.has(piece.id)) ctx.globalAlpha = .45;
      if (!piece.id) {
        if (piece.kind !== 'fence') {
          ctx.strokeStyle = piece.valid ? '#f5e6b9' : '#fa9b88';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(sx, sy, FOREST_BUILDING_PIECES[piece.kind].radius, 0, 2 * Math.PI); ctx.stroke();
        }
        ctx.globalAlpha = piece.kind === 'fence' ? .9 : .65;
      }
      const parts = forestBuildingParts(piece, piecesWithDraft(read())).sort((a, b) => a.y - b.y || a.bottom - b.bottom);
      for (const part of parts) {
        const left = Math.round(sx + part.x - part.width / 2);
        const top = Math.round(sy + part.y - part.depth / 2 - part.bottom - part.height);
        ctx.fillStyle = part.front ?? '#503824'; ctx.fillRect(left, top, part.width, part.depth + part.height);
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
