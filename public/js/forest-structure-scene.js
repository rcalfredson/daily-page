import { createOwnerForestUuid, ownerForestPointerPlacementPoint } from '/js/owner-forest-scene.js';
import { createCliffRenderer, forestCliffCamera, projectCliffPoint } from '/js/forest-cliff-renderer.js';
import { coveringCorners, coveringEdges, coveringProblem, insideCovering, intersectsCovering, planPostMove,
  POST_HEIGHTS, POST_RADIUS, postProblem, STRUCTURE_COST, STRUCTURE_LIMIT, STRUCTURE_REACH, structureAttachment } from '/js/forest-structure.js';

const POST_PLAYER_CLEARANCE = 16;
const POST_PREVIEW_DISTANCE = 58;

export function createForestStructureScene(api, { read, submit, snapshot, siteAllowed = () => true, embedded = false }) {
  const dock = document.querySelector('[data-owner-forest-dock]');
  const planCanvas = document.querySelector('[data-owner-forest-canvas]');
  const viewport = planCanvas.closest('[data-owner-forest-viewport]');
  const coarsePointer = window.matchMedia('(any-pointer: coarse)');
  const panel = document.createElement('section');
  panel.className = 'structure-study';
  panel.setAttribute('aria-label', 'Shelter construction');
  panel.id = 'structure-workbench';
  panel.hidden = true;
  panel.innerHTML = `
    <div class="structure-header">
      <strong>Shelter</strong>
      <span class="structure-stock" data-timber></span>
      <button type="button" class="structure-quiet" data-action="done">Done</button>
    </div>
    <div class="structure-tools" role="group" aria-label="Building tools">
      ${[['post', 'Post', 'Place post'], ['covering', 'Cover', 'Attach covering'],
        ['move', 'Move', 'Move post'], ['pack', 'Pack', 'Pack piece']].map(([action, label, name]) => `
        <button type="button" data-action="${action}" aria-label="${name}">
          <span class="structure-icon" data-icon="${action}" aria-hidden="true"></span><span>${label}</span>${STRUCTURE_COST[action] ? `<small>${STRUCTURE_COST[action]} timber</small>` : ''}
        </button>`).join('')}
    </div>
    <fieldset class="structure-height" data-height hidden>
      <legend>Post height</legend>
      <div class="structure-height-options">
        ${POST_HEIGHTS.map((height, index) => `<label>
          <input type="radio" name="post-height" value="${height}" ${index === 0 ? 'checked' : ''}>
          <span>${['Low', 'Medium', 'Tall'][index]}</span>
        </label>`).join('')}
      </div>
    </fieldset>
    <div class="structure-command">
    <div class="structure-actions structure-view" data-views hidden>
      <button type="button" data-action="view">Perspective</button>
      <button type="button" data-action="left" aria-label="Turn left" hidden>↶</button>
      <button type="button" data-action="right" aria-label="Turn right" hidden>↷</button>
    </div>
    <div class="structure-actions" data-confirm hidden>
      <button type="button" data-action="save" aria-keyshortcuts="Enter">Confirm</button>
      <button type="button" data-action="cycle" hidden>Next target</button>
      <button type="button" class="structure-quiet" data-action="reselect" hidden>Pick another</button>
      <button type="button" class="structure-quiet" data-action="cancel">Cancel</button>
    </div>
    </div>
    <p role="status" data-status></p>`;
  dock.prepend(panel);
  const walk = document.createElement('button');
  walk.type = 'button';
  walk.className = 'structure-walk';
  walk.textContent = 'Walk';
  walk.setAttribute('aria-label', 'Walk. Drag or use the arrow keys.');
  walk.hidden = true;
  panel.append(walk);
  const build = embedded ? null : document.createElement('button');
  if (build) {
    build.type = 'button';
    build.textContent = 'Build';
    build.setAttribute('aria-expanded', 'false');
    build.setAttribute('aria-controls', panel.id);
    dock.querySelector('.owner-forest__hud-actions').prepend(build);
  }
  const canvas = document.createElement('canvas');
  canvas.className = 'structure-perspective';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  planCanvas.after(canvas);
  const handles = document.createElement('div');
  handles.className = 'structure-handles';
  handles.setAttribute('role', 'group');
  handles.setAttribute('aria-label', 'Post tops');
  handles.hidden = true;
  const guide = document.createElement('canvas');
  guide.className = 'structure-guide';
  guide.setAttribute('aria-hidden', 'true');
  handles.append(guide);
  const guideContext = guide.getContext('2d');
  canvas.after(handles);
  const actionButton = action => panel.querySelector(`[data-action="${action}"]`);
  const timber = panel.querySelector('[data-timber]');
  const status = panel.querySelector('[data-status]');
  const heightControls = panel.querySelector('[data-height]');
  const postHeight = () => Number(heightControls.querySelector('input:checked').value);

  let record = read(), mode = '', selected = [], target = null, packId = null, postPointer = null;
  let overlapsAtPick = [], pointerPinned = false, aimAtReachLimit = false;
  let pending = null, saving = false, message = '', perspective = false, renderer, sceneKey, yaw = -Math.PI / 2;
  let press, hoveredTarget, sceneTargets = [], visibleTargets = [];
  const targetButtons = new Map();
  const candidates = () => record?.pieces.filter(piece => {
    if ((mode === 'covering' || mode === 'move') && piece.kind !== 'post') return false;
    const points = piece.kind === 'post' ? [piece.footing] : coveringCorners(record.pieces, piece);
    const { player } = api.state();
    return points.some(p => Math.hypot(player.worldX - p.x, player.worldY - p.y) <= STRUCTURE_REACH);
  }) ?? [];
  const choose = id => {
    if (saving || pending || (mode === 'move' && packId) || !candidates().some(piece => piece.id === id)) return;
    message = '';
    if (mode === 'pack' || mode === 'move') packId = id;
    if (mode === 'move') {
      const post = record.pieces.find(piece => piece.id === id);
      target = { x: post.footing.x, y: post.footing.y };
      heightControls.querySelector(`input[value="${post.height}"]`).checked = true;
      updateHandles([], planCanvas);
      api.focus();
    }
    if (mode === 'covering') {
      if (selected.includes(id)) selected = selected.filter(value => value !== id);
      else if (selected.length < 3) selected = [...selected, id];
      else message = 'Deselect a top before choosing another.';
    }
    update();
    api.requestRender();
  };
  const attachment = pieceId => ({ pieceId, point: 'top' });
  const aiming = () => mode === 'post' || mode === 'move' && Boolean(packId);
  const movingConnected = () => mode === 'move' && packId && record.connectedMoves;
  const pickingPost = () => mode === 'covering' || mode === 'move' && !packId;
  const pickingPiece = () => mode === 'pack' || pickingPost();
  const pieceName = piece => piece.kind === 'post' ? 'Post' : 'Covering';
  const draft = () => mode === 'covering' && selected.length === 3
    ? { kind: 'covering', attachments: selected.map(attachment) } : null;
  const selectedEdges = () => coveringEdges(
    selected.map(id => structureAttachment(record.pieces, attachment(id))), record.maxSpan);
  function postPoint(pointer, { player, camera }) {
    if (!pointer) return null;
    const point = ownerForestPointerPlacementPoint(player, camera, pointer, planCanvas.getBoundingClientRect(),
      0, STRUCTURE_REACH - 1);
    return point && { x: point.worldX, y: point.worldY };
  }
  function currentFooting() {
    const state = api.state(), { player, facingRadians } = state;
    return target ?? postPoint(postPointer, state) ?? {
      x: Math.round(player.worldX + Math.cos(facingRadians) * POST_PREVIEW_DISTANCE),
      y: Math.round(player.worldY + Math.sin(facingRadians) * POST_PREVIEW_DISTANCE)
    };
  }
  function aimPost(event, pin = false) {
    const state = api.state();
    if (saving || pending || state.busy) return false;
    const pointer = { x: event.clientX, y: event.clientY };
    const point = postPoint(pointer, state);
    const bounds = planCanvas.getBoundingClientRect(), { camera, player } = state;
    aimAtReachLimit = Math.hypot(camera.x + (pointer.x - bounds.left) * camera.width / bounds.width - player.worldX,
      camera.y + (pointer.y - bounds.top) * camera.height / bounds.height - player.worldY) >= STRUCTURE_REACH;
    if (!point) return false;
    pointerPinned = pin;
    postPointer = event.pointerType === 'mouse' && !pin ? pointer : null;
    target = postPointer ? null : point;
    message = '';
    update();
    api.requestRender();
    return true;
  }
  function placementLand({ terrain, placements }) {
    return ({ x, y, radius }) => {
      const p = { worldX: x, worldY: y, radius };
      return api.regionLoaded(p) && terrain.sample(p).placeable && !api.occupied(p) && siteAllowed(p)
        && placements.every(tree => Math.hypot(x - tree.worldX, y - tree.worldY)
          > tree.collisionRadius + radius + (embedded ? 16 : 0));
    };
  }
  function proposedMove(footing, land) {
    return planPostMove(record.pieces, packId, { ...footing, z: 0 }, postHeight(), land, record.maxSpan);
  }
  function problem(movePlan) {
    if (!record) return 'Loading timber and pieces…';
    if (mode === 'move' && !packId) return candidates().length ? 'Select a post to move or resize.' : 'Walk closer to a post to move it.';
    if (packId && !movingConnected()
      && record.pieces.some(piece => piece.attachments?.some(ref => ref.pieceId === packId))) {
      if (mode === 'pack') return 'Pack the attached coverings before packing this post.';
      return 'Pack the attached coverings before moving or removing this post in this preview.';
    }
    if (aiming()) {
      const state = api.state(), { player } = state;
      const footing = currentFooting();
      const distance = Math.hypot(footing.x - player.worldX, footing.y - player.worldY);
      if (distance < POST_PLAYER_CLEARANCE) return 'Choose a spot clear of your feet.';
      if (distance > STRUCTURE_REACH) return 'Choose a footing within reach.';
      if (mode === 'move' && !candidates().some(piece => piece.id === packId)) return 'Walk closer to the post.';
      const land = placementLand(state);
      if (movingConnected()) return (movePlan ?? proposedMove(footing, land)).problem;
      return postProblem(record.pieces.filter(piece => piece.id !== packId), footing, land);
    }
    if (mode === 'covering') {
      if (!selected.length && candidates().length < 3) return 'Bring three post tops within reach.';
      if (!selected.every(id => candidates().some(piece => piece.id === id))) return 'Walk closer to the selected posts.';
      if (!draft()) {
        const [edge] = selectedEdges();
        if (edge?.limit === 'long') return 'These two posts are too far apart. Try a closer top.';
        if (edge?.limit === 'short') return 'These two posts are too close. Try a farther top.';
        return ['Pick the first post top.', 'Pick a second post top.', 'Pick the third post top.'][selected.length];
      }
      return coveringProblem(record.pieces, draft(), placementLand(api.state()), record.maxSpan);
    }
    if (mode === 'pack') {
      if (!packId) return candidates().length ? 'Select a post or covering in the scene.' : 'Walk closer to a shelter to pack a piece.';
      if (!candidates().some(piece => piece.id === packId)) return 'Walk closer to the selected piece.';
    }
    return '';
  }

  function update() {
    record = read();
    if (panel.hidden && embedded) return;
    const source = snapshot?.();
    const sharedPending = source?.pending?.action.startsWith('structure-');
    const retry = pending || sharedPending || source?.status === 'stale' || source?.status === 'reload';
    const blocked = !record || api.state().busy || source?.busy || Boolean(source?.pending && !sharedPending);
    heightControls.hidden = !aiming();
    walk.hidden = !aiming();
    panel.querySelector('[data-confirm]').hidden = !mode && !retry;
    panel.querySelector('[data-views]').hidden = mode !== 'covering';
    actionButton('view').textContent = perspective ? 'Plan view' : 'Perspective';
    for (const name of ['left', 'right']) actionButton(name).hidden = !perspective;
    for (const name of ['post', 'covering', 'pack', 'move']) {
      actionButton(name).setAttribute('aria-pressed', String(mode === name));
      actionButton(name).disabled = blocked || saving || Boolean(retry);
    }
    const issue = problem();
    const cost = STRUCTURE_COST[mode];
    const costIssue = cost && record?.timber < cost ? `You need ${cost} timber.`
      : cost && record?.pieces.length >= STRUCTURE_LIMIT ? 'Pack a piece to make room for another.' : '';
    actionButton('cycle').hidden = mode !== 'pack' || overlapsAtPick.length < 2;
    actionButton('cycle').disabled = saving || Boolean(retry);
    actionButton('cancel').hidden = !mode;
    actionButton('save').hidden = !retry && mode === 'move' && !packId;
    actionButton('save').disabled = blocked || saving || (!retry && Boolean(issue || costIssue));
    actionButton('save').textContent = source?.status === 'reload' ? 'Reload forest' : source?.status === 'stale' ? 'Retry loading'
      : retry && !saving ? 'Retry save'
      : ({ post: 'Place', covering: 'Attach', pack: 'Pack', move: 'Save post' })[mode] ?? 'Confirm';
    actionButton('cancel').disabled = saving || Boolean(pending);
    actionButton('done').disabled = saving || Boolean(pending);
    if (build) build.disabled = blocked;
    actionButton('reselect').hidden = mode !== 'move' || !packId;
    actionButton('reselect').disabled = saving || Boolean(pending);
    heightControls.disabled = saving || Boolean(pending);
    const balance = record ? `${record.timber} timber` : '';
    const touch = viewport.dataset.structurePointer === 'touch'
      || (coarsePointer.matches && viewport.dataset.structurePointer !== 'mouse');
    const packedPiece = mode === 'pack' && !issue ? record?.pieces.find(piece => piece.id === packId) : null;
    const hint = aiming() && aimAtReachLimit ? 'At the reach limit. Walk closer to aim farther.'
      : aiming() ? (touch ? 'Tap or drag to aim. Drag Walk to move.'
        : `${mode === 'post' ? 'Click to place' : 'Click to pin the new footing'}. Shift + arrows aim. Enter confirms.`)
      : mode === 'covering' ? 'Attach covering for 3 timber.'
        : packedPiece ? `Pack ${pieceName(packedPiece).toLowerCase()} to recover ${packedPiece.cost} timber.`
          : 'Place posts, then join three tops with a covering.';
    const overlapHint = overlapsAtPick.length > 1 ? ` Target ${overlapsAtPick.indexOf(packId) + 1} of ${overlapsAtPick.length}.` : '';
    const movedCoverings = movingConnected() && record.pieces.filter(piece =>
      piece.attachments?.some(ref => ref.pieceId === packId)).length;
    const moveHint = movedCoverings && !issue
      ? ` ${movedCoverings === 1 ? 'One covering moves' : `${movedCoverings} coverings move`} with this post.` : '';
    const summary = saving ? 'Saving…' : retry && source ? source.message : message || costIssue || `${issue || hint}${overlapHint}${moveHint}`;
    if (timber.textContent !== balance) timber.textContent = balance;
    if (status.textContent !== summary) status.textContent = summary;
    status.classList.toggle('structure-blocked', Boolean(aiming() && issue)
      || (mode === 'covering' && (selected.length === 3 && Boolean(issue)
        || selectedEdges().some(edge => edge.limit))));
  }

  function setBuild(open) {
    if (saving || pending) return;
    if (!open) setMode('');
    api.closeMore();
    panel.hidden = !open;
    dock.toggleAttribute('data-structure-open', open);
    build?.setAttribute('aria-expanded', String(open));
    update();
    if (open) {
      const firstControl = !actionButton('post').disabled ? actionButton('post')
        : !actionButton('save').hidden ? actionButton('save') : actionButton('done');
      firstControl.focus({ preventScroll: true });
    }
    api.requestRender();
  }
  if (build) build.onclick = () => setBuild(true);

  function setView(active) {
    if (active) {
      try { renderer ||= createCliffRenderer(canvas); }
      catch { message = 'Perspective is unavailable. Choose post tops in plan view.'; return; }
      const posts = candidates().filter(piece => piece.kind === 'post'
        && (selected.length !== 3 || selected.includes(piece.id)));
      if (posts.length) {
        const { player } = api.state();
        const center = posts.reduce((sum, p) => ({ x: sum.x + p.footing.x, y: sum.y + p.footing.y }), { x: 0, y: 0 });
        yaw = Math.atan2(center.y / posts.length - player.worldY, center.x / posts.length - player.worldX);
      }
    }
    if (perspective && !active) api.focus();
    perspective = active;
    canvas.hidden = !active;
    highlightTarget(null);
    sceneKey = null;
  }

  function setMode(next) {
    if (saving || pending) return;
    mode = next;
    target = packId = null;
    postPointer = null;
    pointerPinned = false;
    aimAtReachLimit = false;
    overlapsAtPick = [];
    selected = [];
    message = '';
    if (perspective) setView(false);
    update();
    api.requestRender();
    highlightTarget(null);
    updateHandles([], planCanvas);
    api.focus();
  }

  async function save() {
    if (!record || saving || api.state().busy || actionButton('save').disabled) return;
    const source = snapshot?.();
    if (source?.status === 'reload') { window.location.reload(); return; }
    if (source?.status === 'stale') { await submit(null); update(); return; }
    if (!pending && !source?.pending) {
      const operationId = createOwnerForestUuid();
      pending = { action: mode, operationId, id: packId ?? operationId, revision: record.revision,
        ...(aiming() ? { ...currentFooting(), height: postHeight() } : {}),
        ...(mode === 'covering' ? { attachments: draft().attachments } : {}) };
    }
    saving = true;
    update();
    try {
      const result = await submit(pending);
      record = read();
      pending = null;
      saving = false;
      if (result.saved) {
        const completed = mode;
        setMode('');
        message = ({ post: 'Post placed.', covering: 'Covering attached.',
          pack: 'Piece packed and timber recovered.', move: 'Post updated.' })[completed] ?? 'Shelter saved.';
      } else {
        message = result.message || 'The piece could not be saved.';
        selected = selected.filter(id => record.pieces.some(piece => piece.id === id));
        if (packId && !record.pieces.some(piece => piece.id === packId)) packId = null;
      }
    } catch {
      saving = false;
      message = 'Save response unavailable. Retry to check the same edit.';
    }
    update();
    if (!perspective && document.activeElement !== viewport) api.focus();
    api.requestRender();
  }

  function turn(amount) {
    yaw += amount;
    api.requestRender();
  }

  panel.addEventListener('click', event => {
    const { action } = event.target.closest('button')?.dataset ?? {};
    if (action === 'done') setBuild(false);
    if (['post', 'covering', 'pack', 'move'].includes(action)) setMode(action);
    if (action === 'reselect') setMode('move');
    if (action === 'cancel') setMode('');
    if (action === 'cycle') {
      const index = overlapsAtPick.indexOf(packId);
      const available = candidates().map(piece => piece.id);
      overlapsAtPick = overlapsAtPick.filter(id => available.includes(id));
      if (overlapsAtPick.length) choose(overlapsAtPick[(index + 1) % overlapsAtPick.length]);
    }
    if (action === 'save') void save();
    if (action === 'view') { message = ''; setView(!perspective); }
    if (action === 'left' || action === 'right') turn(action === 'left' ? -0.28 : 0.28);
    update();
    api.requestRender();
  });
  viewport.addEventListener('pointerdown', event => {
    if (!panel.hidden) viewport.dataset.structurePointer = event.pointerType === 'mouse' ? 'mouse' : 'touch';
  }, { capture: true });
  heightControls.addEventListener('change', () => api.requestRender());
  panel.addEventListener('keydown', event => {
    if (event.shiftKey && event.target.matches('button') && nudge(event)) {
      event.preventDefault();
      event.stopPropagation();
      api.focus();
      return;
    }
    if (event.key !== 'Escape' || pending) return;
    if (mode) actionButton('cancel').click();
    else setBuild(false);
    event.stopPropagation();
  });
  handles.addEventListener('keydown', event => {
    if (event.key === 'Escape') actionButton('cancel').click();
  });
  handles.addEventListener('focusin', api.requestRender);
  handles.addEventListener('focusout', api.requestRender);
  canvas.addEventListener('pointerdown', event => {
    if (press || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  });
  canvas.addEventListener('pointermove', event => {
    if (press?.id !== event.pointerId) {
      if (event.pointerType === 'mouse') highlightTarget(sceneTarget(event, canvas));
      return;
    }
    if (!press.dragging && Math.hypot(press.x - event.clientX, press.y - event.clientY) < 8) return;
    press.dragging = true;
    highlightTarget(null);
    turn((press.x - event.clientX) * 0.009);
    press.x = event.clientX;
  });
  canvas.addEventListener('pointerup', event => {
    if (press?.id !== event.pointerId) return;
    if (!press.dragging && Math.hypot(press.x - event.clientX, press.y - event.clientY) < 8) pickSceneTarget(event, canvas);
    press = null;
  });
  for (const name of ['pointercancel', 'lostpointercapture']) canvas.addEventListener(name, event => {
    if (press?.id === event.pointerId) press = null;
  });
  planCanvas.addEventListener('pointermove', event => {
    if (aiming() && !pointerPinned && event.pointerType === 'mouse' && !event.buttons) {
      viewport.dataset.structurePointer = 'mouse';
      aimPost(event);
    }
    if (pickingPiece() && event.pointerType === 'mouse') highlightTarget(sceneTarget(event, planCanvas));
  });
  for (const surface of [planCanvas, canvas]) surface.addEventListener('pointerleave', () => highlightTarget(null));
  canvas.addEventListener('webglcontextlost', () => {
    renderer = undefined;
    setView(false);
    message = 'Perspective closed. Your selection is available in plan view.';
    update();
    api.requestRender();
  });
  update();

  function paintRoof(ctx, view, points, finish) {
    ctx.save();
    const { player } = api.state();
    ctx.globalAlpha = finish === 'original' ? 0.2 : finish !== 'built' ? 0.62
      : insideCovering({ x: player.worldX, y: player.worldY }, points) ? 0.21 : 0.87;
    const picking = finish === 'selected' || finish === 'highlight';
    ctx.fillStyle = finish === 'invalid' ? '#d27c62' : finish === 'preview' || picking ? '#e9cf78' : '#b38454';
    ctx.strokeStyle = finish === 'invalid' ? '#ffc3a3' : picking ? '#fff0bd' : '#654128';
    if (finish === 'invalid') ctx.setLineDash([6, 5]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    points.forEach(p => ctx.lineTo(p.x - view.x, p.y - view.y - p.z));
    ctx.closePath();
    ctx.fill();
    if (finish === 'built') {
      const ys = points.map(p => p.y - view.y - p.z);
      const xs = points.map(p => p.x - view.x);
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#dab482';
      for (let y = Math.min(...ys) + 3; y < Math.max(...ys); y += 5) {
        ctx.fillRect(Math.min(...xs), y, Math.max(...xs) - Math.min(...xs), 1);
      }
      ctx.restore();
    }
    if (picking) ctx.globalAlpha = finish === 'selected' ? 1 : 0.82;
    ctx.stroke();
    ctx.restore();
  }

  function updateHandles(projected, surface) {
    const bounds = surface.getBoundingClientRect(), dockBounds = dock.getBoundingClientRect();
    const { player } = api.state();
    sceneTargets = projected;
    visibleTargets = projected.filter(({ x, y }) => x >= 12 && x <= bounds.width - 12
      && y >= 12 && y <= bounds.height - 12
      && !(x + bounds.left >= dockBounds.left - 10 && x + bounds.left <= dockBounds.right + 10
        && y + bounds.top >= dockBounds.top - 10 && y + bounds.top <= dockBounds.bottom + 10));
    handles.setAttribute('aria-label', mode === 'pack' ? 'Pieces within reach' : 'Post tops');
    const ids = new Set(visibleTargets.map(({ piece }) => piece.id));
    paintSpanGuide(bounds);
    for (const [id, button] of targetButtons) {
      if (ids.has(id)) continue;
      if (document.activeElement === button) api.focus();
      button.remove();
      targetButtons.delete(id);
    }
    for (const { piece, position, x, y } of visibleTargets) {
      let button = targetButtons.get(piece.id);
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        if (mode === 'pack') {
          button.dataset.packPiece = piece.id;
          button.dataset.packKind = piece.kind;
        } else button.dataset.postTop = piece.id;
        button.onclick = event => {
          if (mode === 'pack' && event.detail) pickSceneTarget(event, surface, piece.id);
          else { overlapsAtPick = []; choose(piece.id); }
        };
        handles.append(button);
        targetButtons.set(piece.id, button);
      }
      const order = selected.indexOf(piece.id) + 1;
      const east = Math.round(position.x - player.worldX), north = Math.round(player.worldY - position.y);
      const direction = [north && `${Math.abs(north)} ${north > 0 ? 'north' : 'south'}`,
        east && `${Math.abs(east)} ${east > 0 ? 'east' : 'west'}`].filter(Boolean).join(', ');
      const height = ['Low', 'Medium', 'Tall'][POST_HEIGHTS.indexOf(piece.height)];
      const label = mode === 'pack' ? pieceName(piece) : `${height} post top`;
      button.setAttribute('aria-label', `${label}${direction ? `, ${direction}` : ', here'}${order ? `, corner ${order}` : ''}`);
      button.setAttribute('aria-pressed', String(mode === 'pack' ? packId === piece.id : Boolean(order)));
      if (button.textContent !== (order ? String(order) : '')) button.textContent = order ? String(order) : '';
      button.disabled = saving || Boolean(pending);
      button.style.left = `${x}px`;
      button.style.top = `${y}px`;
    }
    handles.hidden = !visibleTargets.length;
  }

  function paintSpanGuide({ width, height }) {
    if (!guideContext) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (guide.width !== w) guide.width = w;
    if (guide.height !== h) guide.height = h;
    guideContext.setTransform(ratio, 0, 0, ratio, 0, 0);
    guideContext.clearRect(0, 0, width, height);
    if (mode !== 'covering' || selected.length < 2) return;
    const points = selected.map(id => visibleTargets.find(({ piece }) => piece.id === id));
    for (const { from, to, limit } of selectedEdges()) {
      const a = points[from], b = points[to];
      if (!a || !b) continue;
      guideContext.beginPath();
      guideContext.moveTo(a.x, a.y);
      guideContext.lineTo(b.x, b.y);
      guideContext.setLineDash([]);
      guideContext.lineWidth = 5;
      guideContext.strokeStyle = '#302719';
      guideContext.stroke();
      guideContext.setLineDash(limit ? [6, 5] : []);
      guideContext.lineWidth = 2;
      guideContext.strokeStyle = limit ? '#ffad8a' : '#f5d291';
      guideContext.stroke();
    }
  }

  function sceneTarget(event, surface) {
    return sceneTargetIds(event, surface)[0] ?? null;
  }

  function sceneTargetIds(event, surface) {
    const bounds = surface.getBoundingClientRect();
    const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
    const nearby = visibleTargets.map(point => ({ ...point, distance: Math.hypot(point.x - x, point.y - y) }))
      .filter(point => point.distance < (mode === 'pack' ? 20 : 22)).sort((a, b) => a.distance - b.distance);
    if (mode !== 'pack') return nearby.map(target => target.piece.id);
    const posts = sceneTargets.filter(target => target.piece.kind === 'post'
      && Math.abs(target.x - x) <= 8 && y >= target.topY && y <= target.y)
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x) || b.y - a.y);
    const roofs = sceneTargets.filter(target => target.outline && intersectsCovering({ x, y }, target.outline, 5))
      .sort((a, b) => b.depth - a.depth || b.piece.id.localeCompare(a.piece.id));
    return [...new Set([...nearby, ...posts, ...roofs].map(target => target.piece.id))];
  }

  function pickSceneTarget(event, surface, preferred) {
    const ids = sceneTargetIds(event, surface);
    const id = preferred ?? ids[0];
    if (!id) return;
    if (mode === 'pack') overlapsAtPick = [...new Set([id, ...ids])];
    choose(id);
  }

  function highlightTarget(id) {
    if (hoveredTarget === id) return;
    targetButtons.get(hoveredTarget)?.removeAttribute('data-hovered');
    hoveredTarget = id;
    targetButtons.get(id)?.setAttribute('data-hovered', '');
    if (mode === 'pack') api.requestRender();
  }

  function packHighlight(id) {
    if (mode !== 'pack') return null;
    if (id === packId) return 'selected';
    if (id === hoveredTarget || document.activeElement === targetButtons.get(id)) return 'highlight';
    return null;
  }

  function paintPerspective() {
    if (!perspective) return false;
    const { player, placements, terrain, playerMotion, reducedMotion } = api.state();
    const origin = { x: Math.round(player.worldX / 720) * 720, y: Math.round(player.worldY / 720) * 720 };
    const cliff = { origin, limits: { left: 0, right: 0, low: 0, high: 0 },
      world: (u, v) => ({ x: u + origin.x, y: v + origin.y }), local: () => ({ u: 0, v: 0 }), sample: () => 0 };
    const edge = { natural: true, cliff };
    const posts = record.pieces.filter(piece => piece.kind === 'post');
    const coverings = record.pieces.filter(piece => piece.kind === 'covering')
      .map(piece => ({ corners: coveringCorners(record.pieces, piece) }));
    if (draft() && !problem()) coverings.push({ corners: coveringCorners(record.pieces, draft()), draft: true });
    const key = JSON.stringify([origin, record.revision, selected, placements.map(p => p.id), coverings.length]);
    // Frame the attachment points above the dock, including the tallest nearby post.
    const camera = forestCliffCamera(player, cliff, yaw, 0.05, canvas.clientWidth < 480 ? 145 : 110);
    try {
      if (key !== sceneKey) {
        const rocks = terrain.depthItems({ x: origin.x - 540, y: origin.y - 540, width: 1080, height: 1080 })
          .flatMap(item => item.rock ? [item.rock] : []);
        const trees = api.writingTreeAppearance ? placements.map(api.writingTreeAppearance) : placements;
        renderer.build(edge, 48, trees, rocks, api.worldSeed, [],
          { posts: posts.map(post => ({ point: post.footing, height: post.height })), coverings });
        sceneKey = key;
      }
      if (!renderer.render(edge, player, camera, { motion: playerMotion, reducedMotion },
        { elevationAt: () => 0 }, dock.offsetHeight)) throw new Error('Perspective unavailable.');
    } catch {
      setView(false);
      message = 'Perspective is unavailable. Choose post tops in plan view.';
      update();
      return false;
    }
    const bounds = canvas.getBoundingClientRect();
    const projected = candidates().flatMap(piece => {
      const p = structureAttachment(record.pieces, attachment(piece.id));
      const screen = projectCliffPoint(canvas, camera, dock.offsetHeight, [p.x - origin.x, p.z + 3, p.y - origin.y]);
      return screen ? [{ piece, position: piece.footing, x: screen.x * bounds.width,
        y: screen.y * bounds.height, depth: screen.depth }] : [];
    }).sort((a, b) => a.depth - b.depth);
    updateHandles(projected, canvas);
    return true;
  }

  function nudge(event) {
    if (!aiming() || !event.shiftKey || !event.key.startsWith('Arrow')
      || event.altKey || event.ctrlKey || event.metaKey || saving || pending || api.state().busy) return false;
    const point = currentFooting();
    target = { x: point.x + (event.key === 'ArrowLeft' ? -8 : event.key === 'ArrowRight' ? 8 : 0),
      y: point.y + (event.key === 'ArrowUp' ? -8 : event.key === 'ArrowDown' ? 8 : 0) };
    postPointer = null;
    pointerPinned = true;
    aimAtReachLimit = false;
    message = '';
    update();
    api.requestRender();
    return true;
  }

  return {
    update,
    open: () => setBuild(true),
    close: () => setBuild(false),
    isOpen: () => !panel.hidden,
    reserveDock: true,
    perspectiveActive: () => perspective,
    paintPerspective,
    paintGround(ctx, view) {
      if (!pickingPiece()) return;
      // The backing canvas is sized from the viewport, including its border.
      // Project markers into the smaller CSS area where the bitmap is displayed.
      const bounds = planCanvas.getBoundingClientRect(), transform = ctx.getTransform();
      const scaleX = bounds.width * transform.a / planCanvas.width;
      const scaleY = bounds.height * transform.d / planCanvas.height;
      const project = point => ({
        x: (point.x - view.x) * scaleX,
        y: (point.y - view.y - point.z) * scaleY
      });
      updateHandles(candidates().map(piece => {
        if (piece.kind === 'post') {
          const top = project(structureAttachment(record.pieces, attachment(piece.id)));
          const point = mode === 'pack' ? project(piece.footing) : top;
          return { piece, position: piece.footing, ...point, topY: top.y };
        }
        const corners = coveringCorners(record.pieces, piece);
        const center = corners.reduce((sum, p) => ({ x: sum.x + p.x / 3, y: sum.y + p.y / 3, z: sum.z + p.z / 3 }),
          { x: 0, y: 0, z: 0 });
        const outline = corners.map(project);
        const [a, b, c] = outline;
        const areaTwice = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
        return { piece, position: center, ...project(center),
          outline: areaTwice > 1 ? outline : null,
          depth: Math.max(...corners.map(p => p.y)) };
      }), planCanvas);
    },
    movementDirection: direction => perspective ? { x: 0, y: 0 } : direction,
    plantingActive: () => Boolean(mode),
    placementControlsContain: element => !perspective && element.matches('button')
      && (element === build || panel.contains(element) || handles.contains(element)),
    placementWalkControl: element => aiming() && walk.contains(element),
    placementTouchAim(event) {
      if (!aiming()) return false;
      viewport.dataset.structurePointer = 'touch';
      aimPost(event, true);
      return true;
    },
    plantingKey(event) {
      if (panel.hidden || event.altKey || event.ctrlKey || event.metaKey) return false;
      if (!mode && event.key === 'Escape') { setBuild(false); return true; }
      if (!mode) return false;
      if (event.key === 'Escape') { actionButton('cancel').click(); return true; }
      if (nudge(event)) return true;
      if ((event.key === 'Enter' || (aiming() && event.key === ' ')) && !event.repeat) { void save(); return true; }
      return false;
    },
    plantingClick(event) {
      if (!mode || perspective || !record) return false;
      if (pending || saving) return true;
      if (pickingPiece()) { pickSceneTarget(event, planCanvas); return true; }
      if (aiming()) {
        if (event.button === 0 && event.pointerType === 'mouse' && aimPost(event, mode === 'move') && mode === 'post') void save();
        return true;
      }
      return true;
    },
    canWalk(from, to) {
      return record?.pieces.every(piece => piece.kind !== 'post'
        || Math.hypot(to.worldX - piece.footing.x, to.worldY - piece.footing.y) > POST_RADIUS + (to.radius ?? 12)
        || Math.hypot(to.worldX - piece.footing.x, to.worldY - piece.footing.y)
          > Math.hypot(from.worldX - piece.footing.x, from.worldY - piece.footing.y)) ?? true;
    },
    returnClear(p) {
      return !record?.pieces.some(piece => piece.kind === 'post'
        && Math.hypot(p.worldX - piece.footing.x, p.worldY - piece.footing.y) <= POST_RADIUS + (p.radius ?? 12));
    },
    depthItems(view) {
      const pieces = record?.pieces ?? [];
      const footing = aiming() ? currentFooting() : null;
      const movePlan = movingConnected() ? proposedMove(footing, placementLand(api.state())) : null;
      const previewProblem = footing ? problem(movePlan) : '';
      return [...pieces.flatMap(piece => {
        const points = piece.kind === 'post' ? [piece.footing] : coveringCorners(pieces, piece);
        return points.some(p => p.x > view.x - 155 && p.x < view.x + view.width + 155
          && p.y > view.y - 155 && p.y < view.y + view.height + 155)
          ? [{ kind: 'extension', id: piece.id, type: 'structure', piece, worldY: Math.max(...points.map(p => p.y)),
            ...(piece.kind === 'covering' ? {
              points, finish: packHighlight(piece.id) ?? (movePlan?.coverings.includes(piece) ? 'original' : 'built')
            } : {}) }]
          : [];
      }), ...(footing ? [{ kind: 'extension', id: 'post-preview', type: 'structure', footing, previewProblem, worldY: footing.y }]
        : draft() ? [{ kind: 'extension', id: 'roof-preview', type: 'structure',
          points: coveringCorners(pieces, draft()), finish: problem() ? 'invalid' : 'preview', worldY: Infinity }] : []),
      ...(movePlan?.coverings ?? []).map(covering => ({ kind: 'extension', id: `preview-${covering.id}`, type: 'structure',
        points: coveringCorners(movePlan.pieces, covering), finish: previewProblem ? 'invalid' : 'preview', worldY: Infinity }))];
    },
    paintDepth(ctx, { id, piece, points, finish, footing, previewProblem }, view) {
      if (points) {
        paintRoof(ctx, view, points, finish);
        return;
      }
      const { x, y, z = 0 } = piece?.footing ?? footing;
      const height = piece?.height ?? postHeight();
      const center = x - view.x, base = y - view.y - z;
      ctx.save();
      ctx.fillStyle = '#28291d44';
      ctx.beginPath();
      ctx.ellipse(center, base + 1, 9, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = piece ? '#7c4f31' : previewProblem ? '#a15745' : '#d2a768';
      ctx.fillRect(center - 4, base - height, 8, height);
      ctx.fillStyle = piece ? '#a77549' : previewProblem ? '#d47a62' : '#ebc580';
      ctx.fillRect(center - 4, base - height, 2, height);
      ctx.fillStyle = '#dfb980';
      ctx.fillRect(center - 4, base - height, 8, 3);
      if (piece && mode === 'move' && packId === id) {
        ctx.strokeStyle = '#e8c467';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(center, base, 10, 5, 0, 0, 2 * Math.PI);
        ctx.stroke();
      }
      const pack = piece && packHighlight(id);
      if (pack) {
        ctx.strokeStyle = '#fff0bd';
        ctx.lineWidth = pack === 'selected' ? 2 : 1;
        ctx.strokeRect(center - 5, base - height - 1, 10, height + 2);
      }
      ctx.restore();
    }
  };
}
