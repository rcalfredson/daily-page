import { createOwnerForestUuid } from './owner-forest-scene.js';
import { forestBenchParts, forestBuildingFacing } from './forest-building-pieces.js';
import { paintForestHumanoid } from './forest-humanoid.js';
import { feetInSpace, GROUND_SUPPORT, SPACE_BODY_HEIGHT, spaceDistance } from './forest-space.js';
import { editSpatialBuild, playerCanKeepSupport, spatialBuildSpace, spatialGeometry, SPATIAL_REACH } from './forest-spatial-construction.js';

const modes = { establish: 'Post', connect: 'Connect', extend: 'Extend', span: 'Span', move: 'Move joint', pack: 'Pack', bench: 'Bench' };
const instructions = {
  establish: 'Aim a footing on the ground.', connect: 'Choose two existing joints.',
  extend: 'Choose a joint, then aim a new end. Raise or lower it with the height controls.',
  span: 'Choose three joints to span a panel.', move: 'Choose a joint, then aim its new position.',
  pack: 'Choose a piece to recover its timber.', bench: 'Aim a Timber bench on your current level.'
};
const labels = { establish: 'Place post', connect: 'Join', extend: 'Place timber', span: 'Place panel',
  move: 'Save move', pack: 'Pack piece', bench: 'Place bench' };
const directPlacement = new Set(['establish', 'extend', 'bench']);
const project = (p, view) => [p.x - view.x, p.y - view.y - p.z];
const center = points => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
  z: points.reduce((sum, p) => sum + p.z, 0) / points.length
});
const worldPosition = p => ({ worldX: p.x, worldY: p.y, worldZ: p.z, support: p.support });
const rounded = p => ({ x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) });
const geometryDepth = (p, player) => (p.z > (player.worldZ ?? 0) + 5 ? 4000 : 0) + p.y + p.z;

export function createForestSpatialScene(api, { read, submit, ground, obstacles = () => [], openButton, canEdit = () => true, groundStep = () => true, recover = () => null }) {
  const dock = document.querySelector('[data-owner-forest-dock]');
  const canvas = document.querySelector('[data-owner-forest-canvas]');
  const tools = document.createElement('section');
  tools.className = 'structure-study forest-spatial-tools';
  tools.hidden = true;
  tools.setAttribute('aria-label', 'Build in the forest');
  tools.innerHTML = `
    <header class="structure-header">
      <strong data-space-title>Build</strong><span class="structure-stock" data-space-stock></span>
      <button type="button" data-space-tools aria-controls="forest-spatial-modes" aria-expanded="false" hidden>Tools</button>
      <button type="button" data-space-done>Done</button>
    </header>
    <div id="forest-spatial-modes" class="forest-spatial-modes" role="group" aria-label="Building tools">
      ${Object.entries(modes).map(([name, label]) => `<button type="button" data-space-tool="${name}" aria-pressed="false">${label}</button>`).join('')}
      <button type="button" data-space-supports aria-label="Show ground supports" aria-pressed="false">Supports</button>
    </div>
    <div class="forest-spatial-edit" hidden>
      <label data-space-targets hidden>Target <select data-space-select></select></label>
      <div class="forest-spatial-controls" data-space-aim hidden>
        <button type="button" data-space-nudge="-8,0" aria-label="Aim left">←</button>
        <button type="button" data-space-nudge="0,-8" aria-label="Aim north">↑</button>
        <button type="button" data-space-nudge="0,8" aria-label="Aim south">↓</button>
        <button type="button" data-space-nudge="8,0" aria-label="Aim right">→</button>
        <button type="button" data-space-height="-12" aria-label="Lower the endpoint">−</button>
        <button type="button" data-space-height="12" aria-label="Raise the endpoint">+</button>
        <button type="button" data-space-ground aria-pressed="false">Ground</button>
        <button type="button" data-space-turn>Turn</button>
      </div>
      <div class="forest-spatial-controls">
        <button type="button" data-space-confirm aria-keyshortcuts="Enter"></button>
        <button type="button" data-space-clear>Start over</button>
        <button type="button" data-space-walk aria-label="Walk. Drag or use the arrow keys.">Walk</button>
      </div>
    </div>
    <p role="status" data-space-status></p>`;
  const control = selector => tools.querySelector(selector);
  const picker = control('[data-space-select]');
  const confirm = control('[data-space-confirm]');
  const status = control('[data-space-status]');
  const walk = control('[data-space-walk]');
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

  let mode = '', selection = [], target = null, grounded = false, height = 48, rotation = 1;
  let message = '', saving = false, pending = null, seated = null, movingBench = null, nearby = null;
  let cachedBuild, cachedObstacles, cachedSpace, geometry, choices = [];
  let statusKey = '', choiceKey = '', lastUpdate = -Infinity;
  let draftEdit = null, lastGround = null, airTarget = null;
  let showTools = true, framingFooting = false, showSupports = false, recentSupportId = null;
  let aimPointer = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
  const player = () => feetInSpace(api.state().player);
  const groundAt = (x, y) => ground(x, y);
  function model() {
    const record = read(), solids = obstacles();
    if (record !== cachedBuild || solids !== cachedObstacles) {
      cachedBuild = record; cachedObstacles = solids;
      geometry = spatialGeometry(record);
      cachedSpace = spatialBuildSpace(record, groundAt, solids);
    }
    return cachedSpace;
  }
  const zFromGround = ({ x, y }) => groundAt(x, y)?.z ?? 0;
  const grounding = () => mode === 'extend' && grounded;
  const aiming = () => mode === 'establish' || mode === 'bench' || ['extend', 'move'].includes(mode) && selection.length === 1;
  const maxSelection = () => mode === 'connect' ? 2 : mode === 'span' ? 3 : 1;
  const jointLabel = point => `Joint ${point.x}, ${point.y}, height ${point.z}`;
  function packTargets() {
    return [
      ...geometry.members.map(p => ({ id: p.id, point: center([p.from, p.to]), name: 'Timber', cost: p.cost })),
      ...geometry.surfaces.map(p => ({ id: p.id, point: center(p.corners), name: 'Panel', cost: read().surfaces.find(s => s.id === p.id).cost })),
      ...read().benches.map(p => ({ id: p.id, point: p, name: 'Timber bench', cost: p.cost }))
    ];
  }
  function pickable() {
    model();
    if (!mode || aiming()) return [];
    const from = player();
    const offered = mode === 'pack' ? packTargets()
      : [...geometry.joints.values()].map(point => ({ id: point.id, point, name: jointLabel(point) }));
    return offered.filter(({ point }) => spaceDistance(from, point) <= SPATIAL_REACH);
  }

  function setMode(next, forBench = null) {
    if (saving || pending) return;
    mode = next; selection = []; target = null; message = ''; grounded = false;
    showTools = !next;
    recentSupportId = null;
    movingBench = forBench; draftEdit = null; airTarget = null;
    if (forBench) { rotation = forBench.rotation; target = rounded(forBench); }
    else if (next === 'establish' || next === 'bench') {
      const { facingRadians } = api.state(), p = player();
      target = rounded({ x: p.x + 55 * Math.cos(facingRadians), y: p.y + 55 * Math.sin(facingRadians), z: p.z });
    }
    update(); api.focus(); api.requestRender();
  }
  function open(value) {
    if (saving || pending || value && !canEdit()) return;
    if (!value) { showSupports = false; setMode(''); }
    else { seated = null; api.closeMore(); }
    tools.hidden = !value;
    dock.toggleAttribute('data-structure-open', value);
    dock.toggleAttribute('data-spatial-open', value);
    opener.setAttribute('aria-expanded', String(value));
    update();
    if (value && canvas.clientWidth < 600) canvas.closest('[data-owner-forest-viewport]').scrollIntoView({ block: 'center' });
    if (value) control('[data-space-tool]').focus({ preventScroll: true });
    else api.focus();
  }
  if (!openButton) opener.onclick = () => open(tools.hidden);

  function choose(id) {
    if (saving || pending || !choices.some(item => item.id === id)) return;
    message = '';
    if (mode === 'pack') selection = [id];
    else if (selection.includes(id)) selection = selection.filter(value => value !== id);
    else if (selection.length < maxSelection()) {
      selection.push(id);
      if (aiming()) {
        const origin = geometry.joints.get(id);
        target = { x: origin.x, y: origin.y, z: origin.z + (mode === 'extend' ? 48 : 0) };
        grounded = origin.grounded && mode === 'move';
      }
    } else message = 'Choose a selected joint again to remove it.';
    update(); api.requestRender();
  }

  function position() {
    if (!target) return null;
    const snapToGround = mode === 'establish' || ['extend', 'move'].includes(mode) && grounded;
    if (snapToGround) return rounded({ ...target, z: zFromGround(target) });
    if (mode === 'bench') {
      const from = player();
      const support = benchSupport(target, from);
      return rounded({ ...target, z: model().elevation(support, target.x, target.y) ?? from.z });
    }
    return target;
  }
  function benchSupport(point, from) {
    const space = model();
    if (space.elevation(from.support, point.x, point.y) !== null) return from.support;
    if (from.support === GROUND_SUPPORT) return GROUND_SUPPORT;
    // Choose the adjoining patch via the same walker used to approach the completed object.
    return space.traverse(from, point.x, point.y, movingBench?.id)?.support ?? from.support;
  }
  function command() {
    const p = position(), from = player();
    if (p && spaceDistance(p, from) > SPATIAL_REACH) return { problem: 'Walk closer to the preview.' };
    if (selection.some(id => geometry.joints.has(id) && spaceDistance(geometry.joints.get(id), from) > SPATIAL_REACH)) {
      return { problem: 'Walk closer to the selected joints.' };
    }
    const id = 'preview';
    if (mode === 'establish' && p) return { action: mode, id, point: p, height };
    if (mode === 'extend' && p) return { action: mode, id, point: p, from: selection[0], grounded };
    if (mode === 'move' && p) return { action: mode, id: selection[0], point: p };
    if (mode === 'connect' && selection.length === 2) return { action: mode, id, ends: [...selection] };
    if (mode === 'span' && selection.length === 3) return { action: mode, id, corners: [...selection] };
    if (mode === 'pack' && selection.length === 1) {
      const piece = packTargets().find(piece => piece.id === selection[0]);
      return piece && spaceDistance(piece.point, from) <= SPATIAL_REACH
        ? { action: mode, id: piece.id } : { problem: 'Walk closer to the selected piece.' };
    }
    if (mode === 'bench' && p) return { action: movingBench ? 'move-bench' : mode,
      id: movingBench?.id ?? id, point: p, rotation, support: benchSupport(p, from) };
    return null;
  }
  function preview() {
    const edit = command();
    if (!edit || edit.problem) return edit;
    const from = player(), record = read(), solids = obstacles();
    const key = JSON.stringify([record.revision, edit]);
    if (draftEdit?.key !== key) draftEdit = { key, result: editSpatialBuild(record, edit, groundAt, solids) };
    const next = draftEdit.result;
    if (next.problem) return next;
    if (!playerCanKeepSupport(record, next, from, groundAt, solids)) return { problem: 'Step off this surface before editing it.' };
    if (!spatialBuildSpace(next, groundAt, solids).bodyClear({ ...from, height: SPACE_BODY_HEIGHT })) {
      return { problem: 'Step clear of the preview.' };
    }
    return { edit, next };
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
    if (!tools.hidden) {
      const record = read();
      control('[data-space-title]').textContent = modes[mode] ?? 'Build';
      control('[data-space-tools]').hidden = !mode;
      control('[data-space-supports]').setAttribute('aria-pressed', String(showSupports));
      control('[data-space-tools]').setAttribute('aria-expanded', String(showTools));
      control('#forest-spatial-modes').hidden = Boolean(mode && !showTools);
      control('[data-space-stock]').textContent = `${record.timber} timber`;
      choices = pickable();
      const key = JSON.stringify(choices.map(({ id, name }) => [id, name, selection.indexOf(id)]));
      if (key !== choiceKey) {
        const selected = picker.value;
        const placeholder = document.createElement('option');
        placeholder.value = ''; placeholder.textContent = 'Choose a target';
        picker.replaceChildren(placeholder, ...choices.map(({ id, name }) => {
          const option = document.createElement('option');
          const order = selection.indexOf(id);
          const point = choices.find(choice => choice.id === id).point;
          const label = mode === 'pack' ? `${name} at ${Math.round(point.x)}, ${Math.round(point.y)}, height ${Math.round(point.z)}` : name;
          option.value = id; option.textContent = order < 0 ? label : `${order + 1}. ${label}`;
          return option;
        }));
        picker.value = choices.some(choice => choice.id === selected) ? selected : '';
        choiceKey = key;
      }
      control('.forest-spatial-edit').hidden = !mode && !pending;
      control('[data-space-targets]').hidden = !choices.length;
      control('[data-space-aim]').hidden = !aiming();
      const p = position(), plan = preview();
      confirm.disabled = saving || !pending && !plan?.edit;
      const selectionCost = mode === 'pack' ? packTargets().find(p => p.id === selection[0])?.cost : null;
      const confirmation = movingBench ? 'Move bench' : labels[mode] ?? 'Confirm';
      confirm.textContent = pending && !saving ? 'Retry save'
        : selectionCost ? `Pack · +${selectionCost} timber` : confirmation;
      for (const button of tools.querySelectorAll('[data-space-tool]')) {
        button.disabled = saving || Boolean(pending);
        button.setAttribute('aria-pressed', String(button.dataset.spaceTool === mode));
      }
      control('[data-space-clear]').disabled = control('[data-space-done]').disabled = saving || Boolean(pending);
      control('[data-space-ground]').hidden = mode !== 'extend';
      control('[data-space-ground]').setAttribute('aria-pressed', String(grounded));
      control('[data-space-turn]').hidden = mode !== 'bench';
      for (const button of tools.querySelectorAll('[data-space-height]')) {
        button.hidden = mode === 'bench' || (mode === 'extend' || mode === 'move') && grounded;
      }
      const cost = plan?.next && record.timber - plan.next.timber;
      const confirmHint = () => {
        if (!plan?.edit) return '';
        if (grounding()) return 'Choose Place timber or press Enter to confirm.';
        if (aiming() && directPlacement.has(mode)) return aimPointer === 'mouse' ? 'Click or press Enter to confirm.'
          : `Tap to aim, then choose ${confirmation}.`;
        return `Choose ${confirmation} or press Enter.`;
      };
      const note = saving ? 'Saving…' : message || plan?.problem || [
        grounding() ? `Footing ${p.x}, ${p.y}, height ${p.z}.`
          : mode === 'span' || mode === 'connect' ? `${selection.length} of ${maxSelection()} joints selected.`
            : instructions[mode] || 'Choose a tool. Aim in the scene or use the controls.',
        confirmHint(),
        !grounding() && p && aiming() ? `Height ${mode === 'establish' ? height : p.z}.` : '',
        cost > 0 ? `${cost} timber.` : ''
      ].filter(Boolean).join(' ');
      if (statusKey !== note) { status.textContent = note; statusKey = note; }
    }
    const shouldFrameFooting = !tools.hidden && (recentSupportId || grounding() && aiming());
    if (shouldFrameFooting || framingFooting) api.reframe?.();
    framingFooting = shouldFrameFooting;
    nearby = tools.hidden && !api.state().busy ? read().benches.find(benchApproach) : null;
    benchActions.hidden = !nearby && !seated;
    benchActions.querySelector('[data-space-sit]').textContent = seated ? 'Stand up' : 'Sit';
    benchActions.querySelector('[data-space-move-bench]').hidden = Boolean(seated) || !canEdit();
    benchActions.querySelector('[data-space-pack-bench]').hidden = Boolean(seated) || !canEdit();
  }

  async function save() {
    if (saving) return;
    const plan = pending ? null : preview();
    if (!pending && !plan?.edit) return;
    if (!pending) pending = { ...plan.edit, id: plan.edit.id === 'preview' ? createOwnerForestUuid() : plan.edit.id,
      operationId: createOwnerForestUuid(), revision: read().revision, stance: player() };
    saving = true; update();
    try {
      const edit = pending;
      const response = await submit(edit);
      pending = null;
      if (response.saved) {
        recentSupportId = edit.action === 'extend' && edit.grounded ? edit.id : null;
        selection = []; target = null; draftEdit = null; mode = ''; movingBench = null;
        message = recentSupportId ? 'Timber saved. Its footing is outlined.' : 'Saved.';
      } else { draftEdit = null; message = response.message; }
    } catch { message = 'Save response unavailable. Retry this edit.'; }
    saving = false;
    update(); api.focus(); api.requestRender();
  }

  function pointerInView(event, camera) {
    const bounds = canvas.getBoundingClientRect();
    return [(event.clientX - bounds.left) * camera.width / bounds.width,
      (event.clientY - bounds.top) * camera.height / bounds.height];
  }
  function aim(event) {
    if (!aiming() || saving || pending || api.state().busy) return false;
    if (event.pointerType) aimPointer = event.pointerType;
    const { camera } = api.state();
    const [sx, sy] = pointerInView(event, camera);
    const x = camera.x + sx, flatY = camera.y + sy;
    let z = position()?.z ?? player().z;
    if (mode === 'establish' || grounded) {
      for (let i = 0; i < 4; i++) z = zFromGround({ x, y: flatY + z });
    }
    target = rounded({ x, y: flatY + z, z });
    message = ''; update(); api.requestRender();
    return true;
  }
  function nudge(dx, dy, dz = 0) {
    if (!aiming() || !target || saving || pending) return false;
    if (mode === 'establish') height = Math.max(24, Math.min(84, height + dz));
    target = { x: target.x + dx, y: target.y + dy, z: target.z + dz };
    message = ''; update(); api.requestRender();
    return true;
  }
  tools.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset;
    if (data.spaceTool) setMode(data.spaceTool);
    if ('spaceTools' in data) showTools = !showTools;
    if ('spaceSupports' in data) {
      showSupports = !showSupports;
      recentSupportId = null;
      message = showSupports ? 'Ground supports are outlined.' : '';
    }
    if ('spaceClear' in data) setMode(mode);
    if ('spaceDone' in data) open(false);
    if ('spaceConfirm' in data) void save();
    if ('spaceHeight' in data) nudge(0, 0, Number(data.spaceHeight));
    if ('spaceNudge' in data) nudge(...data.spaceNudge.split(',').map(Number));
    if ('spaceGround' in data && mode === 'extend' && target && !saving && !pending) {
      if (grounded) target = airTarget;
      else {
        const origin = geometry.joints.get(selection[0]);
        airTarget = target;
        target = rounded({ ...origin, z: zFromGround(origin) });
      }
      grounded = !grounded;
      message = '';
    }
    if ('spaceTurn' in data) rotation = (rotation + 1) % 4;
    update(); api.requestRender();
  });
  picker.onchange = () => { if (picker.value) choose(picker.value); picker.value = ''; };
  canvas.addEventListener('pointermove', event => {
    if (!tools.hidden && !grounding() && event.pointerType === 'mouse' && !event.buttons) aim(event);
  });
  benchActions.querySelector('[data-space-sit]').onclick = () => {
    if (seated) seated = null;
    else if (nearby && benchApproach(nearby)) seated = { bench: nearby };
    update(); api.focus(); api.requestRender();
  };
  benchActions.querySelector('[data-space-move-bench]').onclick = () => { const bench = nearby; open(true); setMode('bench', bench); };
  benchActions.querySelector('[data-space-pack-bench]').onclick = () => {
    const bench = nearby; open(true); setMode('pack'); if (bench) choose(bench.id);
  };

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
  function paintSupports(ctx, view) {
    const from = player();
    for (const member of geometry.members) {
      const selected = member.id === recentSupportId || mode === 'pack' && selection.includes(member.id);
      const footing = [member.from, member.to].find(point => point.grounded);
      const nearbySupport = showSupports && footing && [member.from, member.to]
        .some(point => spaceDistance(point, from) <= SPATIAL_REACH);
      if (!selected && !nearbySupport) continue;
      ctx.save();
      ctx.setLineDash([5, 4]);
      line(ctx, member.from, member.to, '#22484b', 5, view);
      line(ctx, member.from, member.to, '#bde9ec', 2.5, view);
      ctx.restore();
      if (footing) {
        ctx.beginPath(); ctx.arc(...project(footing, view), 5, 0, 2 * Math.PI);
        ctx.fillStyle = '#22484b'; ctx.fill();
        ctx.strokeStyle = '#bde9ec'; ctx.lineWidth = 2; ctx.stroke();
      }
    }
  }

  function paintTargets(ctx, view) {
    if (tools.hidden) return;
    paintSupports(ctx, view);
    const p = position(), plan = preview();
    const ink = plan?.problem ? '#ffab95' : '#ffdb83';
    if (p && aiming()) {
      ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(...project(p, view), 7, 0, 2 * Math.PI); ctx.stroke();
      if (mode === 'establish') line(ctx, p, { ...p, z: p.z + height }, ink, 5, view);
      if (mode === 'extend') line(ctx, geometry.joints.get(selection[0]), p, ink, 5, view);
      if (mode === 'move' && plan?.next) {
        const next = spatialGeometry(plan.next);
        for (const member of next.members.filter(m => m.ends.includes(selection[0]))) line(ctx, member.from, member.to, ink, 5, view);
        for (const surface of plan.next.surfaces.filter(s => s.corners.includes(selection[0]))) {
          polygon(ctx, surface.corners.map(id => next.joints.get(id)), '#f4c87f88', view);
        }
      }
      if (mode === 'bench') {
        ctx.globalAlpha = 0.7; paintBench(ctx, { ...p, rotation }, view, false); ctx.globalAlpha = 1;
      }
    }
    if (mode === 'connect' || mode === 'span') {
      const points = selection.map(id => geometry.joints.get(id)).filter(Boolean);
      if (points.length === 2) line(ctx, points[0], points[1], ink, 3, view);
      if (points.length === 3) polygon(ctx, points, plan?.problem ? '#df877088' : '#f4c87f88', view);
    }
    choices.forEach(({ id, point }) => {
      const index = selection.indexOf(id);
      const [x, y] = project(point, view);
      ctx.beginPath(); ctx.arc(x, y, index < 0 ? 6 : 12, 0, 2 * Math.PI);
      ctx.fillStyle = index < 0 ? '#352b20' : '#f8d183'; ctx.fill();
      ctx.strokeStyle = '#fff5ce'; ctx.lineWidth = 2; ctx.stroke();
      if (index >= 0) {
        ctx.fillStyle = '#352b20'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(index + 1), x, y);
      }
    });
  }

  function frameFooting(view) {
    if (tools.hidden) return;
    const recent = recentSupportId && geometry.members.find(member => member.id === recentSupportId);
    const [joint, footing] = recent ? [recent.from, recent.to]
      : grounding() && aiming() ? [geometry.joints.get(selection[0]), position()] : [];
    if (!joint || !footing) return;
    const canvasBounds = canvas.getBoundingClientRect(), dockBounds = dock.getBoundingClientRect();
    if (!canvasBounds.width || !canvasBounds.height || !dockBounds.width) return;
    const scaleX = view.width / canvasBounds.width, scaleY = view.height / canvasBounds.height;
    const dockLeft = (dockBounds.left - canvasBounds.left) * scaleX;
    const dockRight = (dockBounds.right - canvasBounds.left) * scaleX;
    const dockTop = (dockBounds.top - canvasBounds.top) * scaleY;
    const padding = 18;
    const left = Math.min(joint.x, footing.x), right = Math.max(joint.x, footing.x);
    const top = Math.min(joint.y - joint.z, footing.y - footing.z);
    const bottom = Math.max(joint.y - joint.z, footing.y - footing.z);
    const overlapsDock = right - view.x >= dockLeft - padding
      && left - view.x <= dockRight + padding && bottom - view.y >= dockTop - padding;
    if (!overlapsDock) return;
    if (dockLeft >= view.width / 2 && right - left + padding * 2 <= dockLeft) {
      view.x = Math.round(right - dockLeft + padding);
    } else {
      view.y = Math.round(Math.min(top - padding, bottom - dockTop + padding));
    }
  }

  update();
  return {
    open: () => open(true),
    placeBench: () => { open(true); if (!tools.hidden) setMode('bench'); },
    close: () => open(false),
    isOpen: () => !tools.hidden,
    reserveDock: true,
    frameCamera: frameFooting,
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
    plantingActive: () => Boolean(mode),
    placementControlsContain: element => element.matches('button') && tools.contains(element),
    placementWalkControl: element => walk.contains(element),
    placementTouchAim: event => !tools.hidden && aim(event),
    plantingClick(event) {
      if (tools.hidden || !mode) return false;
      const { camera } = api.state();
      const [x, y] = pointerInView(event, camera);
      const mouseClick = event.pointerType === 'mouse' && event.button === 0;
      if (grounding() && aiming()) {
        if (mouseClick && !saving && !pending && !api.state().busy) {
          const [cx, cy] = project(position(), camera);
          if (Math.hypot(cx - x, cy - y) <= 10) void save();
          else aim(event);
        }
        return true;
      }
      if (aiming()) {
        if (aim(event) && directPlacement.has(mode) && mouseClick) void save();
        return true;
      }
      const hit = choices.map(choice => {
        const [cx, cy] = project(choice.point, camera);
        return { ...choice, distance: Math.hypot(cx - x, cy - y) };
      }).filter(choice => choice.distance <= 23).sort((a, b) => a.distance - b.distance);
      if (hit.length) choose(hit[0].id);
      return true;
    },
    plantingKey(event) {
      if (tools.hidden || event.altKey || event.metaKey || event.ctrlKey) return false;
      const arrows = { ArrowLeft: [-8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8], ArrowRight: [8, 0] };
      if (event.shiftKey && arrows[event.key] && nudge(...arrows[event.key])) return true;
      if (event.key === '+' || event.key === '=') return nudge(0, 0, 12);
      if (event.key === '-') return nudge(0, 0, -12);
      if (event.key === 'Enter' && mode && !event.repeat) { void save(); return true; }
      if (event.key === 'Escape') { if (mode && !pending) setMode(''); else open(false); return true; }
      return false;
    },
    depthItems() {
      model();
      const p = api.state().player;
      return [
        ...geometry.members.map(member => ({ id: member.id, member, worldY: geometryDepth(center([member.from, member.to]), p) })),
        ...geometry.surfaces.map(surface => ({ id: surface.id, surface,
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
        const chosen = mode === 'pack' && selection.includes(item.id);
        line(ctx, a, b, chosen ? '#f8d183' : '#65442e', 7, view);
        line(ctx, a, b, '#b08251', 3, view);
      } else if (item.surface) {
        const p = center(item.surface.corners);
        if (p.z > from.z + 6) ctx.globalAlpha = 0.6;
        const chosen = mode === 'pack' && selection.includes(item.id);
        const corners = item.surface.corners;
        polygon(ctx, corners, chosen ? '#f4c87f' : item.surface.slope > 0.08 ? '#a57c4f' : '#bc9763', view);
        ctx.save(); ctx.clip();
        const screen = corners.map(p => project(p, view));
        const x = screen.map(([x]) => x), y = screen.map(([, y]) => y);
        ctx.fillStyle = '#6d4c3337';
        for (let row = Math.min(...y) + 5; row < Math.max(...y); row += 8) {
          ctx.fillRect(Math.min(...x), row, Math.max(...x) - Math.min(...x), 1);
        }
        ctx.restore();
      } else if (item.bench) paintBench(ctx, item.bench, view, seated?.bench.id === item.bench.id);
      else paintTargets(ctx, view);
      ctx.restore();
    }
  };
}
