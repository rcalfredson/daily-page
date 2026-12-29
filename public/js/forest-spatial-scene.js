import { terrainPointSegmentDistance } from './owner-forest-terrain.js';
import { createPlaySave } from './forest-play-save.js';
import { createOwnerForestUuid } from './owner-forest-scene.js';
import { forestBenchParts, forestBuildingFacing } from './forest-building-pieces.js';
import { paintForestHumanoid } from './forest-humanoid.js';
import { feetInSpace, GROUND_SUPPORT, SPACE_BODY_HEIGHT, spaceDistance } from './forest-space.js';
import { createForestSpatialView, spatialPlanView, spatialGroundHit, spatialOpeningAt } from './forest-spatial-view.js';
import { spatialBuildSpace, spatialGeometry } from './forest-spatial-construction.js';
import { playGrid } from './forest-play-build.js';
import { forestTouchGestureIntent } from './forest-scene-math.js';

const REMOVE_DELAY_MS = 200;
const REMOVE_HOLD_MS = REMOVE_DELAY_MS + 450;
// Draw the fill and inset border in the depth-tested scene. Only the
// interactive handles belong above the avatar.
function panelHighlight(corners) {
  const mid = center(corners);
  const inset = amount => corners.map(({ x, y, z }) => ({
    x: x - Math.sign(x - mid.x) * amount, y: y - Math.sign(y - mid.y) * amount,
    z: z + (mid.z - z) * amount / Math.max(Math.abs(x - mid.x), Math.abs(y - mid.y))
  }));
  const outer = inset(4), inner = inset(6);
  const quad = (a, b, c, d) => [{ corners: [a, b, c] }, { corners: [a, c, d] }];
  const border = outer.flatMap((corner, i) => {
    const j = (i + 1) % 4;
    return quad(corner, outer[j], inner[j], inner[i]);
  });
  return [{ faces: quad(...inner), color: [1, .87, .47, .25] },
    { faces: border, color: [1, .89, .54, 1] }];
}

const shapes = {
  tile: ['Floor', 'M2 12 15 6 30 12 17 19Z M2 12V16L17 23 30 16V12 M17 19V23'],
  room: ['Tower', 'M3 7 15 2 29 7 17 13Z M3 7V19L17 26 29 19V7 M17 13V26 M15 7V19L3 19 M15 19H29'],
  wall: ['Wall', 'M5 2 26 9V26L5 19Z M5 8 26 15 M5 14 26 21'],
  slope: ['Ramp', 'M2 20 15 4 30 9 17 25Z M30 9V16L17 25 M8 13 23 18']
};
const project = (p, view) => [p.x - view.x, p.y - view.y - p.z];
const center = points => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
  z: points.reduce((sum, p) => sum + p.z, 0) / points.length
});
export function playRemovalFeedback(part, screen, elapsed, grid = playGrid()) {
  if (elapsed < REMOVE_DELAY_MS) return null;
  const points = grid.playPanelCorners(part);
  const progress = Math.min(1, (elapsed - REMOVE_DELAY_MS) / (REMOVE_HOLD_MS - REMOVE_DELAY_MS));
  const corners = points.map(p => screen.project(p)), at = screen.project(center(points));
  if (!at || !corners.every(Boolean)) return null;
  // Leave room for the stroke even on a foreshortened ramp or wall.
  let clearance = Infinity, perimeter = 0;
  for (const [i, p] of corners.entries()) {
    const next = corners[(i + 1) % corners.length];
    perimeter += Math.hypot(next.x - p.x, next.y - p.y);
    clearance = Math.min(clearance, terrainPointSegmentDistance(at, p, next));
  }
  const radius = Math.min(0.3 * perimeter / corners.length, 0.85 * clearance);
  return { progress, corners, at, radius };
}

// Use the same projected landing polygons for painting and picking. Keep
// the arrows apart when looking almost straight down the ramp.
function previewPoint(step) {
  return step.segment ? center(step.parts[0].slope.slice(2)) : step.next;
}

export function rampHandles(choices, screen, width, height, grid = playGrid()) {
  const handles = choices.map(step => {
    const ramp = step.parts[0], up = step.next.z > ramp.source.z;
    const projectPoints = points => points.map(p => screen.project(p));
    return { step, up, at: screen.project(previewPoint(step)), slope: projectPoints(ramp.slope),
      floor: step.segment ? null : projectPoints(grid.square(step.next)), approach: ramp.approach && projectPoints(grid.approachCorners(ramp)) };
  });
  const [up, down] = handles;
  const clamp = (v, max) => Math.max(26, Math.min(max - 26, v));
  for (const h of handles) {
    h.button = { x: clamp(h.at?.x ?? width / 2, width), y: clamp(h.at?.y ?? height / 2, height) };
  }
  if (down && Math.hypot(up.button.x - down.button.x, up.button.y - down.button.y) < 52) {
    const mid = Math.max(52, Math.min(height - 52, (up.button.y + down.button.y) / 2));
    up.button.y = mid - 26;
    down.button.y = mid + 26;
  }
  return handles;
}

function pickLanding(handles, cursor) {
  const distance = h => Math.hypot(h.button.x - cursor.x, h.button.y - cursor.y);
  const arrow = handles.find(h => distance(h) <= 24);
  if (arrow) return arrow.step;
  const hits = handles.filter(({ floor }) => {
    if (!floor?.every(Boolean)) return false;
    const sides = floor.map((p, i) => {
      const q = floor[(i + 1) % floor.length];
      return (q.x - p.x) * (cursor.y - p.y) - (q.y - p.y) * (cursor.x - p.x);
    });
    return sides.every(v => v > 0) || sides.every(v => v < 0);
  });
  return hits.length === 1 ? hits[0].step : null;
}

function paintRamps(ctx, handles) {
  ctx.save();
  ctx.lineWidth = 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 26px sans-serif';
  for (const { slope, floor, approach, up } of handles) {
    ctx.strokeStyle = up ? '#fff2aa' : '#abf7ff';
    for (const points of [slope, floor, approach]) {
      if (!points?.every(Boolean)) continue;
      ctx.beginPath();
      for (const p of points) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fillStyle = ctx.strokeStyle + (points === floor ? '80' : '42');
      ctx.fill();
      ctx.stroke();
    }
  }
  for (const { button, up, at } of handles) {
    ctx.strokeStyle = up ? '#fff2aa' : '#abf7ff';
    if (at && (at.x !== button.x || at.y !== button.y)) {
      ctx.beginPath();
      ctx.moveTo(at.x, at.y);
      ctx.lineTo(button.x, button.y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(button.x, button.y, 21, 0, 2 * Math.PI);
    ctx.fillStyle = '#183b35';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fillText(up ? '↑' : '↓', button.x, button.y);
  }
  ctx.restore();
}

const worldPosition = p => ({ worldX: p.x, worldY: p.y, worldZ: p.z, support: p.support });
const noObstacles = Object.freeze([]);
const geometryDepth = (p, player) => (p.z > (player.worldZ ?? 0) + 5 ? 4000 : 0) + p.y + p.z;

export function createForestSpatialScene(api, { read, playOwner, submit, ground, obstacles = () => noObstacles, openButton, canEdit = () => true, canPlay = canEdit, groundStep: checkGroundStep = () => true, recover = () => null, orbit = false, landscape, readProjection }) {
  const dock = document.querySelector('[data-owner-forest-dock]');
  const canvas = document.querySelector('[data-owner-forest-canvas]');
  const viewport = canvas.closest('[data-owner-forest-viewport]');

  const warning = document.createElement('div');
  warning.className = 'owner-forest__status';
  warning.setAttribute('role', 'alert');
  warning.hidden = true;
  if (playOwner) viewport.querySelector('.owner-forest__status-stack').append(warning);
  const autosave = playOwner && createPlaySave(playOwner, (message, error) => {
    control('[data-play-save]').textContent = message;
    warning.hidden = !error;
    warning.textContent = error ? message : '';
  });
  const grid = playGrid(autosave?.layout);
  const { BAY, PLAY_LIMIT, REACH_HINT, removalInReach, targetInReach, clearPlayOverlap, createPlayBuild, entryId, landingBelow, playLayout, playPanelId, playRecord, playTargets, rampFloorTargets, rampChoices, rampGapHint, sameTile, square } = grid;
  const play = createPlayBuild(autosave?.layout, ground);
  const { board } = play;
  const groundStep = (from, to) => checkGroundStep(from, to, board.floors);
  const tools = document.createElement('section');
  tools.className = 'structure-study forest-build-notebook play-build';
  tools.dataset.floors = board.floors.length;
  tools.hidden = true;
  tools.setAttribute('aria-label', 'Play build');
  tools.innerHTML = `
    <div class="play-pieces">${Object.entries(shapes).map(([id, [name, path]]) =>
      `<button type="button" data-play-tool="${id}"><svg aria-hidden="true" viewBox="0 0 32 28"><path d="${path}"/></svg>${name}</button>`).join('')}</div>
    <div class="play-actions">
      <button type="button" data-undo aria-label="Undo">↶</button>
      <button type="button" data-redo aria-label="Redo">↷</button>
      <button type="button" data-bench-action hidden></button>
      <span data-space-status role="status"><span data-play-hint></span> · <span data-play-save>${autosave ? 'Autosave' : 'Temporary'}</span></span>
      <button type="button" data-space-done>Done</button>
    </div>`;
  const control = selector => tools.querySelector(selector);
  const opener = openButton ?? document.createElement('button');
  if (!openButton) {
    opener.type = 'button';
    opener.textContent = 'Build';
    dock.querySelector('.owner-forest__hud-actions').prepend(opener);
  }
  opener.setAttribute('aria-expanded', 'false');
  const benchActions = document.createElement('div');
  benchActions.className = 'forest-spatial-controls';
  benchActions.innerHTML = '<button type="button" data-space-sit>Sit</button><button type="button" data-space-move-bench>Move bench</button><button type="button" data-space-pack-bench>Pack bench</button>';
  benchActions.hidden = true;
  dock.prepend(tools, benchActions);

  // Saved focus belongs to the layout. Only an explicit tap should move the
  // camera or reveal handles when starting a new building session.
  let siteSelected = false, preview = null, retainedFocus = null;
  const compact = BAY === 40;
  const activeRamp = () => board.selectedRamp && (tool === 'tile' || compact);
  const targets = () => playTargets(board, tool);
  const selection = () => tool === 'tile' && board.selectedWall ? board.selectedWall.walls[0]
    : activeRamp() ? board.selectedRamp.slope : board.focus && square(board.focus);
  let tool = 'tile', seated, nearby, lastGround, benchEdit, pending, saving;
  let lastUpdate = -Infinity, lastSave = board.revision;
  let source, revision, solids, record, geometry, space;
  function model() {
    const saved = read(), objects = obstacles();
    if (source !== saved || solids !== objects || revision !== board.revision) {
      source = saved;
      solids = objects;
      revision = board.revision;
      record = playRecord(saved, board);
      geometry = spatialGeometry(record);
      space = spatialBuildSpace(record, (x, y) => ground(x, y, board.floors), objects);
    }
    return space;
  }
  function readView() {
    model();
    const corners = !tools.hidden && !benchEdit && siteSelected && selection();
    const focus = corners && center(corners);
    return { geometry, record, buildFocus: preview ? center(preview.map(previewPoint)) : retainedFocus ?? focus,
      frameRamp: Boolean(preview && !preview[0].segment),
      panelPreview: focus && !preview ? panelHighlight(corners) : null,
      seated: seated?.bench, paint: paintTargets };
  }
  const view = orbit ? createForestSpatialView(api, canvas, groundAt, readView, landscape) : null;
  const player = () => {
    const p = api.state().player;
    return feetInSpace({ ...p, worldZ: p.worldZ ?? groundAt(p.worldX, p.worldY)?.z });
  };
  function groundAt(x, y) { return ground(x, y); }
  function sceneView() {
    return view?.projection() ?? readProjection?.() ?? spatialPlanView(api.state().camera, canvas.getBoundingClientRect());
  }

  function benchApproach(bench) {
    const from = player();
    const position = model().approach(from, bench, 42, bench.id);
    if (!position) return null;
    if (from.support === GROUND_SUPPORT && position.support === GROUND_SUPPORT) {
      const walker = api.state().player;
      if (!groundStep(walker, { ...walker, ...worldPosition(position) })) return null;
    }
    return position;
  }
  function update() {
    model();
    if (seated && !read().benches.some(bench => bench.id === seated.bench.id && bench.z === seated.bench.z
      && bench.x === seated.bench.x && bench.y === seated.bench.y)) seated = null;
    if (api.state().busy && !seated) benchActions.hidden = true;
    const from = player();
    if (!api.state().busy && from.support !== GROUND_SUPPORT
      && model().elevation(from.support, from.x, from.y) === null) {
      const safe = lastGround ?? recover();
      if (safe) {
        seated = null;
        api.setPlayer(worldPosition(safe));
      }
    }
    nearby = tools.hidden && !api.state().busy ? read().benches.find(benchApproach) : null;
    benchActions.hidden = !nearby && !seated;
    benchActions.querySelector('[data-space-sit]').textContent = seated ? 'Stand up' : 'Sit';
    benchActions.querySelector('[data-space-move-bench]').hidden = Boolean(seated) || !canEdit();
    benchActions.querySelector('[data-space-pack-bench]').hidden = Boolean(seated) || !canEdit();
  }

  let clearNoteOnWalk = false;
  function refresh(note, undoing = false) {
    retainedFocus = null;
    preview = null;
    cancelHold();
    if (space && revision !== board.revision) {
      if (board.parts.length > PLAY_LIMIT) {
        play.undo();
        note = 'Build full. Remove a piece to make room.';
      }
      const from = player(), before = space, after = model();
      const walker = api.state().player;
      const canStep = next => groundStep(walker, { ...walker, ...worldPosition(next) });
      const safe = after.elevation(from.support, from.x, from.y) === null
        ? landingBelow(from, after, geometry.surfaces, canStep)
        : clearPlayOverlap(from, before, after, canStep);
      if (!safe) {
        if (undoing) play.redo();
        else play.undo();
        note = 'Move a little farther away and try again.';
      } else if (safe !== from) {
        if (safe.support === GROUND_SUPPORT) lastGround = safe;
        api.setPlayer(worldPosition(safe));
      }
    }
    if (undoing && siteSelected && selection() && spaceDistance(player(), center(selection())) > 240) siteSelected = false;
    if (autosave && board.revision !== lastSave) {
      lastSave = board.revision;
      void autosave.save(playLayout(board));
    }
    control('.play-pieces').hidden = Boolean(benchEdit);
    const action = control('[data-bench-action]');
    action.hidden = !benchEdit;
    action.disabled = Boolean(saving);
    action.textContent = pending ? 'Retry' : benchEdit?.pack ? 'Pack' : 'Rotate';
    control('[data-space-done]').disabled = Boolean(saving);
    control('[data-undo]').hidden = control('[data-redo]').hidden = Boolean(benchEdit);
    control('[data-undo]').disabled = !play.canUndo();
    control('[data-redo]').disabled = !play.canRedo();
    tools.dataset.floors = board.floors.length;
    for (const button of tools.querySelectorAll('[data-play-tool]')) {
      button.setAttribute('aria-pressed', String(button.dataset.playTool === tool));
    }
    const selected = siteSelected && selection();
    const options = selected && targets();
    const hint = !selected ? tool === 'tile' ? 'Tap land, a floor or a wall' : 'Tap land or a floor'
      : tool === 'tile' && board.selectedWall ? options.length ? 'Tap + at wall top' : 'Wall top occupied'
      : !options.length ? 'Tap another floor'
      : compact && activeRamp() && tool === 'slope' ? 'Tap + to extend · Floor to land'
      : tool === 'room' ? 'Tap ↑ to stack' : 'Tap + to build';
    const benchHint = benchEdit?.pack ? 'Pack this saved bench?' : 'Tap a saved floor · ' + ['East', 'South', 'West', 'North'][benchEdit?.rotation ?? 1];
    const movement = navigator.maxTouchPoints ? 'Left drag walks · Right drag turns' : 'Drag to turn';
    const spacing = !compact && !benchEdit && tool === 'slope' && options?.length === 0 && rampGapHint(board);
    clearNoteOnWalk = Boolean(note);
    control('[data-play-hint]').textContent = note || spacing || (benchEdit ? benchHint : hint + ' · ' + (board.parts.length ? 'Hold to remove' : movement));
    update();
    api.requestRender();
  }
  function open(value, bench = null) {
    if (saving || value && !(bench ? canEdit() : canPlay())) return;
    benchEdit = bench && { ...bench };
    if (!value) pending = null;
    if (value) {
      siteSelected = false;
      seated = null;
      api.closeMore();
      if (player().support === GROUND_SUPPORT) lastGround = player();
    }
    tools.hidden = !value;
    dock.toggleAttribute('data-structure-open', value);
    dock.toggleAttribute('data-spatial-open', value);
    opener.setAttribute('aria-expanded', String(value));
    refresh();
    if (value && canvas.clientWidth < 600) viewport.scrollIntoView({ block: 'center' });
    api.focus();
  }
  if (!openButton) opener.onclick = () => open(tools.hidden);
  for (const button of tools.querySelectorAll('[data-play-tool]')) {
    button.onclick = () => {
      tool = button.dataset.playTool;
      if (board.selectedWall && tool !== 'tile') {
        board.selectedWall = null;
        siteSelected = false;
      }
      refresh();
      api.focus();
    };
  }
  control('[data-undo]').onclick = () => { play.undo(); refresh(null, true); };
  control('[data-redo]').onclick = () => { play.redo(); refresh(); };
  control('[data-space-done]').onclick = () => open(false);

  async function saveBench(edit) {
    if (saving || api.state().busy || !canEdit()) return;
    pending ??= { ...edit, operationId: createOwnerForestUuid(), revision: read().revision, stance: player() };
    saving = true;
    refresh('Saving…');
    try {
      const result = await submit(pending);
      pending = null;
      saving = false;
      if (result.saved) open(false);
      else refresh(result.message);
    } catch {
      saving = false;
      refresh('Save unconfirmed.');
    }
  }
  benchActions.querySelector('[data-space-sit]').onclick = () => {
    if (seated) seated = null;
    else if (nearby && benchApproach(nearby)) seated = { bench: nearby };
    update(); api.focus(); api.requestRender();
  };

  benchActions.querySelector('[data-space-move-bench]').onclick = () => open(true, nearby);
  benchActions.querySelector('[data-space-pack-bench]').onclick = () => {
    const bench = nearby;
    if (bench) open(true, { ...bench, pack: true });
  };
  control('[data-bench-action]').onclick = () => {
    if (pending) return void saveBench(pending);
    if (benchEdit.pack) return void saveBench({ action: 'pack', id: benchEdit.id });
    benchEdit.rotation = ((benchEdit.rotation ?? 1) + 1) % 4;
    refresh();
  };

  // Only the normal tap callback may commit a removal. A long drag or
  // two-finger gesture stays with the camera even after the ring fills.
  let hold = null;
  function cancelHold() {
    if (!hold) return;
    hold = null;
    api.requestRender();
  }
  function partAt(screen, cursor) {
    const panel = spatialOpeningAt(screen, cursor, geometry.panels);
    return panel && board.parts.find(part => panel.id === playPanelId(part));
  }
  viewport.addEventListener('pointerdown', event => {
    cancelHold();
    if (tools.hidden || benchEdit || preview || !event.isPrimary || event.button !== 0
      || event.target !== canvas && event.target !== viewport) return;
    model();
    const screen = sceneView(), cursor = screen.pointer(event);
    const part = partAt(screen, cursor);
    if (!part) return;
    hold = { part, blocked: !removalInReach(player(), part), id: event.pointerId, x: event.clientX, y: event.clientY, start: window.performance.now() };
    api.requestRender();
  });
  viewport.addEventListener('pointermove', event => {
    if (hold && hold.id === event.pointerId &&
      forestTouchGestureIntent(Math.hypot(event.clientX - hold.x, event.clientY - hold.y)) === 'drag') cancelHold();
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    viewport.addEventListener(type, event => { if (hold?.id === event.pointerId) cancelHold(); });
  }
  window.addEventListener('blur', cancelHold);

  function paintHold(ctx, screen) {
    if (hold.blocked) return;
    const feedback = playRemovalFeedback(hold.part, screen, window.performance.now() - hold.start, grid);
    if (!feedback || feedback.progress < 1) api.requestRender();
    if (!feedback) return;
    const { progress, corners, radius, at: { x, y } } = feedback;
    ctx.beginPath();
    for (const p of corners) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fillStyle = progress < 1 ? '#ff805666' : '#ff6743bb';
    ctx.strokeStyle = '#ffddaa';
    ctx.fill();
    ctx.stroke();
    if (!radius) return;
    ctx.beginPath();
    ctx.arc(x, y, radius, -Math.PI / 2, (progress * 2 - 0.5) * Math.PI);
    ctx.lineWidth = radius * 5 / 26;
    ctx.stroke();

    if (progress === 1) {
      const arm = radius * 0.38;
      ctx.beginPath();
      ctx.moveTo(x - arm, y - arm);
      ctx.lineTo(x + arm, y + arm);
      ctx.moveTo(x + arm, y - arm);
      ctx.lineTo(x - arm, y + arm);
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#482019';
      ctx.lineWidth = radius * 0.34;
      ctx.stroke();
      ctx.strokeStyle = '#fff8df';
      ctx.lineWidth = radius * 0.19;
      ctx.stroke();
    }
  }

  function handles(screen) {
    if (!siteSelected) return [];
    const from = player();
    const buttons = targets().map(step => ({
      step, at: screen.project(step.wallTop ? step.next : step.pos), blocked: !targetInReach(from, step)
    })).filter(h => h.at);
    // The two sides share one attachment edge. Separate foreshortened buttons.
    if (buttons.length === 2 && buttons[0].step.wallTop) {
      const [a, b] = buttons.map(h => h.at);
      const dx = b.x - a.x, dy = b.y - a.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 48) {
        const angle = Math.atan2(dy, dx);
        const x = Math.cos(angle) * (48 - distance) / 2, y = Math.sin(angle) * (48 - distance) / 2;
        buttons[0].at = { x: a.x - x, y: a.y - y };
        buttons[1].at = { x: b.x + x, y: b.y + y };
      }
    }
    return buttons;
  }
  function landingHandles(screen) {
    const bounds = canvas.getBoundingClientRect();
    const bottom = tools.getBoundingClientRect().top - bounds.top;
    return rampHandles(preview, screen, bounds.width, Math.min(bounds.height, Math.max(110, bottom)), grid);
  }
  function paintTargets(ctx, screen, plan) {
    if (tools.hidden || benchEdit || !board.parts.length) return;
    if (preview) return paintRamps(ctx, landingHandles(screen));
    ctx.save();
    const corners = plan && siteSelected && selection() ? selection().map(p => screen.project(p)) : null;
    if (corners?.every(Boolean)) {
      ctx.beginPath();
      for (const p of corners) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fillStyle = '#ffdf7840';
      ctx.fill();
      ctx.strokeStyle = '#ffe28a';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 22px sans-serif';
    for (const { step, at, blocked } of handles(screen)) {
      ctx.beginPath();
      ctx.arc(at.x, at.y, 15, 0, Math.PI * 2);
      ctx.fillStyle = blocked ? '#474e4d' : step.up ? '#ffdb83' : '#224b3d';
      ctx.strokeStyle = blocked ? '#d1d4ce' : step.up ? '#224b3d' : '#ffedb9';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillText(blocked ? '…' : step.up ? '↑' : '+', at.x, at.y);
    }
    if (hold) paintHold(ctx, screen);
    ctx.restore();
  }
  function tap(event) {
    if (tools.hidden) return false;
    if (event.button !== 0 || saving || api.state().busy || !(benchEdit ? canEdit() : canPlay())) return true;
    model();
    const screen = sceneView(), cursor = screen.pointer(event);
    const ray = screen.ray(cursor);
    if (benchEdit) {
      if (pending || benchEdit.pack) return true;
      const hit = screen.surfaceHit(ray, geometry.surfaces.filter(s => !s.id.startsWith('play/')));
      if (!hit) { refresh('Tap a saved floor.'); return true; }
      const point = { x: Math.round(hit.x), y: Math.round(hit.y), z: Math.round(hit.z) };
      const support = geometry.surfaces.find(s => !s.id.startsWith('play/')
        && Math.abs((space.elevation(s.id, point.x, point.y) ?? Infinity) - hit.z) < 1)?.id;
      if (support) void saveBench({ action: benchEdit.id ? 'move-bench' : 'bench', id: benchEdit.id ?? createOwnerForestUuid(),
        point, support, rotation: benchEdit.rotation ?? 1 });
      return true;
    }
    if (preview) {
      const step = pickLanding(landingHandles(screen), cursor);
      refresh(step ? play.add(step) : null);
      return true;
    }
    if (hold?.id === event.pointerId && window.performance.now() - hold.start >= REMOVE_HOLD_MS) {
      if (partAt(screen, cursor) === hold.part) {
        const part = hold.part;
        const before = player(), focus = readView().buildFocus;
        const wallSelected = board.selectedWall;
        const message = play.remove(part, before);
        if (!message && (wallSelected || sameTile(part.landing, board.focus))) siteSelected = false;
        const name = part.floor ? 'Floor' : part.slope ? 'Ramp' : 'Wall';
        refresh(message || name + ' removed · Undo to restore');
        // Selecting the next available piece after removal should not pan the camera.
        if (spaceDistance(before, player()) === 0) retainedFocus = focus;
      }
      cancelHold();
      return true;
    }
    cancelHold();
    const distance = h => Math.hypot(h.at.x - cursor.x, h.at.y - cursor.y);
    const nearest = handles(screen).sort((a, b) => distance(a) - distance(b))[0];
    const part = partAt(screen, cursor);
    const wall = part?.walls;
    let note;
    if (nearest && distance(nearest) <= (wall ? 15 : 22)) {
      if (nearest.blocked) {
        refresh(REACH_HINT);
        return true;
      }
      if (nearest.step.ramps) {
        const { choices, message } = rampChoices(nearest.step, ground, player());
        if (choices && (choices.length === 2 || choices[0].next.z < choices[0].parts[0].source.z)) {
          preview = choices;
          control('[data-play-hint]').textContent = choices.length === 2
            ? 'Tap ↑ or ↓ · Tap away to cancel' : 'Down only · Tap ↓ or tap away to cancel';
          api.requestRender();
          return true;
        }
        note = message || play.add(choices[0]);
      } else note = play.add(nearest.step);
    } else if (wall && tool === 'tile') {
      board.selectedRamp = null;
      board.selectedWall = part;
    } else if (wall) {
      refresh('Hold this wall, then release to remove it.');
      return true;
    } else {
      const hit = screen.surfaceHit(ray, geometry.surfaces.filter(s => s.id.startsWith('play/')));
      const onPanel = id => Math.abs((space.elevation(id, hit.x, hit.y) ?? Infinity) - hit.z) < 0.01;
      const ramp = hit && board.parts.find(part => part.slope &&
        (onPanel(playPanelId(part)) || part.approach && onPanel('play/approach/' + part.edge)));
      const floor = hit && board.floors.find(f => Math.abs(f.x - hit.x) <= BAY / 2 && Math.abs(f.y - hit.y) <= BAY / 2 && Math.abs(f.z - hit.z) < 1);
      const entry = hit && !floor && !ramp && board.parts.find(part => part.entries &&
        part.entries.some((drop, i) => drop && onPanel('play/' + entryId(part.floor, i))));
      board.selectedWall = null;
      board.selectedRamp = ramp && (compact || rampFloorTargets(board, ramp).length) ? ramp : null;
      if (ramp) board.focus = board.floors.find(f => sameTile(f, ramp.landing))
        ?? board.floors.find(f => sameTile(f, ramp.source)) ?? board.focus;
      else if (floor || entry) board.focus = floor || entry.floor;
      else {
        const point = spatialGroundHit(ray, ground, player().z);
        if (!point || ground(point.x, point.y)?.walkable === false) {
          refresh('Tap grass or a floor.');
          return true;
        }
        if (ground(point.x, point.y)?.valley && spaceDistance(player(), point) > 160) {
          refresh('Move closer to start here, or extend a floor.');
          return true;
        }
        note = play.seed(point, tool, player());
      }
    }
    if (!note) {
      siteSelected = Boolean(selection());
    }
    refresh(note);
    return true;
  }
  function line(ctx, a, b, color, width, view) {
    ctx.beginPath(); ctx.moveTo(...project(a, view)); ctx.lineTo(...project(b, view));
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  }
  function polygon(ctx, points, color, view) {
    ctx.beginPath(); points.forEach(p => ctx.lineTo(...project(p, view)));
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = '#694a2e'; ctx.lineWidth = 1; ctx.stroke();
  }
  function paintBench(ctx, bench, view, isSeated) {
    for (const part of forestBenchParts(bench.rotation).sort((a, b) => a.y - b.y || a.bottom - b.bottom)) {
      const [x, y] = project({ x: bench.x + part.x, y: bench.y + part.y, z: bench.z + part.bottom }, view);
      const left = x - part.width / 2, top = y - part.depth / 2 - part.height;
      ctx.fillStyle = '#503824'; ctx.fillRect(left, top, part.width, part.height + part.depth);
      ctx.fillStyle = part.color; ctx.fillRect(left + 1, top, part.width - 2, part.depth);
    }
    if (isSeated) {
      const [x, y] = project(bench, view);
      paintForestHumanoid(ctx, x, y - 4, { resting: true, sitting: true, shadow: false,
        motion: { ...api.state().playerMotion, facingRadians: forestBuildingFacing(bench.rotation) } });
    }
  }

  return {
    hasPlayBuild: () => board.parts.length > 0,
    open: () => open(true),
    placeBench: () => open(true, {}),
    close: () => open(false),
    isOpen: () => !tools.hidden,
    reserveDock: true,
    readView,
    paintPerspective: () => view?.paint(),
    perspectiveActive: () => view?.active(),
    cameraDragActive: () => view?.canDrag(),
    perspectiveKey: event => view?.key(event),
    perspectiveMouseDrag: view?.drag,
    scenePoint(event) {
      const screen = view?.projection();
      if (!screen) return null;
      const hit = spatialGroundHit(screen.ray(screen.pointer(event)), groundAt, player().z);
      return hit && { worldX: hit.x, worldY: hit.y };
    },
    sceneRightClick: () => !tools.hidden,
    movementDirection: direction => view?.direction(direction) ?? direction,
    navigationRotation: () => view?.rotation() ?? 0,
    playerDepth: p => p.worldY + (p.worldZ ?? 0),
    restorePosition(p) {
      const from = feetInSpace(p);
      const z = model().elevation(from.support, from.x, from.y);
      return z !== null && Math.abs(z - from.z) <= 2 && model().bodyClear({ ...from, height: SPACE_BODY_HEIGHT })
        && (from.support !== GROUND_SUPPORT || groundStep(p, p));
    },
    hidePlayer: () => Boolean(seated),
    stand: () => { seated = null; },
    move(p, direction, elapsed) {
      if (api.state().walkingBlocked) return p;
      const start = feetInSpace(p);
      seated = null;
      const from = { ...start, z: p.worldZ ?? model().elevation(start.support, start.x, start.y) ?? 0 };
      const distance = p.movementSpeed * elapsed;
      const x = from.x + direction.x * distance, y = from.y + direction.y * distance;
      const step = (tx, ty) => {
        const next = model().traverse(from, tx, ty);
        if (!next || next.support === GROUND_SUPPORT
          && !groundStep(p, { ...p, ...worldPosition(next) })) return null;
        return next;
      };
      const result = step(x, y) ?? step(x, from.y) ?? step(from.x, y) ?? from;
      if (!tools.hidden && !benchEdit && (result.x !== from.x || result.y !== from.y)) {
        cancelHold();
        retainedFocus = null;
        // Keep the working edge selected while the builder catches up.
        const corners = siteSelected && selection();
        const focus = corners && center(corners);
        const away = focus && spaceDistance(result, focus) > 240
          && spaceDistance(result, focus) > spaceDistance(from, focus);
        if (away) siteSelected = false;
        if (preview || away || clearNoteOnWalk) refresh();
      }
      if (result.support === GROUND_SUPPORT) lastGround = result;
      return { ...p, ...worldPosition(result) };
    },
    update(time) { if (time - lastUpdate > 120) { lastUpdate = time; update(); } },

    plantingActive: () => !tools.hidden,
    placementControlsContain: element => tools.contains(element) || view?.contains(element),
    placementWalkControl: () => false,
    placementTouchAim: () => false,
    placementTouchTap() {},
    plantingClick: tap,
    plantingKey(event) {
      if (tools.hidden) return false;
      if (event.key === 'Escape') {
        if (preview) refresh();
        else open(false);
        return true;
      }
      if (benchEdit || !(event.ctrlKey || event.metaKey)) return false;
      const key = event.key.toLowerCase();
      const undoing = key === 'z' && !event.shiftKey;
      if (undoing) play.undo();
      else if (key === 'y' || key === 'z') play.redo();
      else return false;
      refresh(null, undoing);
      return true;
    },
    depthItems() {
      model();
      const p = api.state().player;
      return [
        ...geometry.members.map(member => ({ id: member.id, member, worldY: geometryDepth(center([member.from, member.to]), p) })),
        ...geometry.panels.map(surface => ({ id: surface.id, surface,
          worldY: Math.min(...surface.corners.map(point => point.y)) + center(surface.corners).z - 1 })),
        ...read().benches.map(bench => ({ id: bench.id, bench, worldY: geometryDepth(bench, p) })),
        ...(!tools.hidden ? [{ id: 'structure-targets', worldY: Infinity }] : [])
      ].map(item => ({ kind: 'extension', type: 'spatial-build', ...item }));
    },
    paintDepth(ctx, item, view) {
      ctx.save();
      const from = player();
      if (item.member) {
        const { from: a, to: b } = item.member;
        line(ctx, a, b, '#65442e', 7, view);
        line(ctx, a, b, '#b08251', 3, view);
      } else if (item.surface) {
        const p = center(item.surface.corners);
        if (p.z > from.z + 6) ctx.globalAlpha = 0.6;
        const corners = item.surface.corners;
        polygon(ctx, corners, item.surface.slope > 0.08 ? '#a57c4f' : '#bc9763', view);
        ctx.save(); ctx.clip();
        const screen = corners.map(p => project(p, view));
        const x = screen.map(([x]) => x), y = screen.map(([, y]) => y);
        ctx.fillStyle = '#6d4c3337';
        for (let row = Math.min(...y) + 5; row < Math.max(...y); row += 8) {
          ctx.fillRect(Math.min(...x), row, Math.max(...x) - Math.min(...x), 1);
        }
        ctx.restore();
      } else if (item.bench) paintBench(ctx, item.bench, view, seated?.bench.id === item.bench.id);
      else {
        const bounds = canvas.getBoundingClientRect();
        const screen = spatialPlanView(view, bounds);
        ctx.scale(view.width / bounds.width, view.height / bounds.height);
        paintTargets(ctx, screen, view);
      }
      ctx.restore();
    }
  };
}
