import { createOwnerForestUuid } from './owner-forest-scene.js';
import { forestBenchParts, forestBuildingFacing } from './forest-building-pieces.js';
import { paintForestHumanoid } from './forest-humanoid.js';
import { feetInSpace, GROUND_SUPPORT, SPACE_BODY_HEIGHT } from './forest-space.js';
import { createForestSpatialView, spatialPlanView, spatialGroundHit, spatialOpeningAt } from './forest-spatial-view.js';
import { spatialBuildSpace, spatialGeometry } from './forest-spatial-construction.js';
import { BAY, clearPlayOverlap, createPlayBuild, playRecord, playTargets, square } from './forest-play-build.js';
import { forestTouchGestureIntent } from './forest-scene-math.js';

const WALL_HOLD_MS = 550;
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
const worldPosition = p => ({ worldX: p.x, worldY: p.y, worldZ: p.z, support: p.support });
const noObstacles = Object.freeze([]);
const geometryDepth = (p, player) => (p.z > (player.worldZ ?? 0) + 5 ? 4000 : 0) + p.y + p.z;

export function createForestSpatialScene(api, { read, submit, ground, obstacles = () => noObstacles, openButton, canEdit = () => true, canPlay = canEdit, groundStep = () => true, recover = () => null, orbit = false, landscape, readProjection }) {
  const dock = document.querySelector('[data-owner-forest-dock]');
  const canvas = document.querySelector('[data-owner-forest-canvas]');
  const viewport = canvas.closest('[data-owner-forest-viewport]');

  const play = createPlayBuild();
  const { board } = play;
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
      <span data-space-status role="status"></span>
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

  let tool = 'tile', seated, nearby, lastGround, benchEdit, pending, saving;
  let lastUpdate = -Infinity;
  let source, revision, solids, record, geometry, space;
  function model() {
    const saved = read(), objects = obstacles();
    if (source !== saved || solids !== objects || revision !== board.revision) {
      source = saved;
      solids = objects;
      revision = board.revision;
      record = playRecord(saved, board);
      geometry = spatialGeometry(record);
      space = spatialBuildSpace(record, ground, objects);
    }
    return space;
  }
  function readView() {
    model();
    const focus = !tools.hidden && !benchEdit && board.focus;
    const ramp = focus && board.parts.find(part => part.landing === focus);
    return { geometry, record, buildFocus: ramp ? center(ramp.slope) : focus, frameRamp: Boolean(ramp),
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

  function refresh(note, undoing = false) {
    cancelHold();
    if (space && revision !== board.revision) {
      const from = player(), before = space, after = model();
      // Missing support (undoing a floor) is handled by update().
      if (after.elevation(from.support, from.x, from.y) !== null) {
        const walker = api.state().player;
        const safe = clearPlayOverlap(from, before, after, next => groundStep(walker, { ...walker, ...worldPosition(next) }));
        if (!safe) {
          if (undoing) play.redo();
          else play.undo();
          note = 'Move a little farther away and try again.';
        } else if (safe !== from) {
          if (safe.support === GROUND_SUPPORT) lastGround = safe;
          api.setPlayer(worldPosition(safe));
        }
      }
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
    const hasWalls = board.parts.some(part => part.walls);
    const hint = !board.focus ? 'Tap grass to start' : !playTargets(board, tool).length ? 'Tap another floor'
      : tool === 'room' ? 'Tap ↑ to stack' : 'Tap + to build';
    const benchHint = benchEdit?.pack ? 'Pack this saved bench?' : 'Tap a saved floor · ' + ['East', 'South', 'West', 'North'][benchEdit?.rotation ?? 1];
    control('[data-space-status]').textContent = note || (benchEdit ? benchHint : hint + (hasWalls ? ' · Hold wall to remove' : ' · Drag to turn') + ' · Temporary');
    update();
    api.requestRender();
  }
  function open(value, bench = null) {
    if (saving || value && !(bench ? canEdit() : canPlay())) return;
    benchEdit = bench && { ...bench };
    if (!value) pending = null;
    if (value) {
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
    button.onclick = () => { tool = button.dataset.playTool; refresh(); api.focus(); };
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
  function wallAt(screen, cursor) {
    const panel = spatialOpeningAt(screen, cursor, geometry.panels);
    return panel && board.parts.find(part => part.walls && panel.id === 'play/' + part.edge);
  }
  viewport.addEventListener('pointerdown', event => {
    cancelHold();
    if (tools.hidden || benchEdit || !event.isPrimary || event.button !== 0
      || event.target !== canvas && event.target !== viewport) return;
    model();
    const screen = sceneView(), cursor = screen.pointer(event);
    const wall = wallAt(screen, cursor);
    if (!wall) return;
    hold = { wall, id: event.pointerId, x: event.clientX, y: event.clientY, start: window.performance.now() };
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
    const corners = hold.wall.walls[0].map(p => screen.project(p));
    if (!corners.every(Boolean)) return;
    const progress = Math.min(1, (window.performance.now() - hold.start) / WALL_HOLD_MS);
    ctx.beginPath();
    for (const p of corners) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fillStyle = progress < 1 ? '#ff805666' : '#ff6743bb';
    ctx.strokeStyle = '#ffddaa';
    ctx.fill();
    ctx.stroke();
    const { x, y } = screen.pointer({ clientX: hold.x, clientY: hold.y });
    ctx.beginPath();
    ctx.arc(x, y, 26, -Math.PI / 2, (progress * 2 - 0.5) * Math.PI);
    ctx.lineWidth = 5;
    ctx.stroke();
    if (progress < 1) api.requestRender();
    else ctx.fillText('×', x, y);
  }

  function handles(screen) {
    return playTargets(board, tool).map(step => ({ step, at: screen.project(step.pos) })).filter(h => h.at);
  }
  function paintTargets(ctx, screen) {
    if (tools.hidden || benchEdit || !board.focus) return;
    ctx.save();
    const corners = square(board.focus).map(p => screen.project(p));
    if (corners.every(Boolean)) {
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
    for (const { step, at } of handles(screen)) {
      ctx.beginPath();
      ctx.arc(at.x, at.y, 15, 0, Math.PI * 2);
      ctx.fillStyle = step.up ? '#ffdb83' : '#224b3d';
      ctx.strokeStyle = step.up ? '#224b3d' : '#ffedb9';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillText(step.up ? '↑' : '+', at.x, at.y);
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
    if (hold?.id === event.pointerId && window.performance.now() - hold.start >= WALL_HOLD_MS) {
      if (wallAt(screen, cursor) === hold.wall) {
        play.removeWall(hold.wall);
        refresh('Wall removed · Undo to restore');
      }
      cancelHold();
      return true;
    }
    cancelHold();
    const distance = h => Math.hypot(h.at.x - cursor.x, h.at.y - cursor.y);
    const nearest = handles(screen).sort((a, b) => distance(a) - distance(b))[0];
    const wall = wallAt(screen, cursor);
    if (nearest && distance(nearest) <= (wall ? 15 : 22)) play.add(nearest.step);
    else if (wall) {
      refresh('Hold this wall, then release to remove it.');
      return true;
    } else {
      const hit = screen.surfaceHit(ray, geometry.surfaces.filter(s => s.id.startsWith('play/')));
      const ramp = hit && board.parts.find(part => part.slope &&
        Math.abs((space.elevation('play/' + part.edge, hit.x, hit.y) ?? Infinity) - hit.z) < 0.01);
      const floor = hit && board.floors.find(f => Math.abs(f.x - hit.x) <= BAY / 2 && Math.abs(f.y - hit.y) <= BAY / 2 && Math.abs(f.z - hit.z) < 1);
      if (ramp) board.focus = ramp.landing;
      else if (floor) board.focus = floor;
      else {
        const point = spatialGroundHit(ray, ground, player().z);
        if (!point || ground(point.x, point.y)?.walkable === false) {
          refresh('Tap grass or a floor.');
          return true;
        }
        play.seed(point, tool);
      }
    }
    refresh();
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
      if (event.key === 'Escape') { open(false); return true; }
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
