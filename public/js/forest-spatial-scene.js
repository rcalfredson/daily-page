import { createOwnerForestUuid } from './owner-forest-scene.js';
import { createTimberPrototype } from './forest-timber-prototype.js';
import { forestBenchParts, forestBuildingFacing } from './forest-building-pieces.js';
import { paintForestHumanoid } from './forest-humanoid.js';
import { feetInSpace, GROUND_SUPPORT, SPACE_BODY_HEIGHT, spaceDistance } from './forest-space.js';
import { alignSpatialFooting, createForestSpatialView, spatialPlanView, spatialOpeningAt, spatialFrameAim, spatialFrameGuides, spatialGroundHit, spatialRectangleAim, spatialRectangleCorners, spatialPlaneHit, spatialPostGuides, spatialTargetAt, spatialUprightAim, spatialPieceAt } from './forest-spatial-view.js';
import { frameWithinReach, offPlaneCorner, spatialOpenings, spatialPanel } from './forest-spatial-panels.js';
import { editSpatialBuild, playerCanKeepSupport, spatialBuildSpace, spatialGeometry, timberWithinReach, SPATIAL_MIN_MEMBER_LENGTH, SPATIAL_REACH } from './forest-spatial-construction.js';

const modes = { timber: 'Timber', span: 'Span', move: 'Move joint', pack: 'Pack', bench: 'Bench' };
const toolIcons = { timber: 'post', span: 'panel', move: 'move', pack: 'pack', bench: 'bench' };
const instructions = {
  span: 'Pick inside a frame to fill it. For overlapping shapes, choose Trace joints.', move: 'Pick a joint in the scene or press J to cycle through joints.',
  pack: 'Click or tap a piece to pack it. With the keyboard, press J to select, then Enter.', bench: 'Aim a Timber bench on your current level.'
};
const labels = { timber: 'Place timber', lift: 'Build', span: 'Place panel',
  move: 'Save move', pack: 'Pack piece', bench: 'Place bench' };
const project = (p, view) => [p.x - view.x, p.y - view.y - p.z];
const center = points => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
  z: points.reduce((sum, p) => sum + p.z, 0) / points.length
});
const worldPosition = p => ({ worldX: p.x, worldY: p.y, worldZ: p.z, support: p.support });
const jointPoint = ({ x, y, z }) => ({ x, y, z: Math.round(z) });
const rounded = p => jointPoint({ x: Math.round(p.x), y: Math.round(p.y), z: p.z });
const noObstacles = Object.freeze([]);
const geometryDepth = (p, player) => (p.z > (player.worldZ ?? 0) + 5 ? 4000 : 0) + p.y + p.z;

export function createForestSpatialScene(api, { read, submit, ground, obstacles = () => noObstacles, openButton, canEdit = () => true, groundStep = () => true, recover = () => null, orbit = false, landscape, readProjection }) {
  const dock = document.querySelector('[data-owner-forest-dock]');
  const canvas = document.querySelector('[data-owner-forest-canvas]');
  const viewport = canvas.closest('[data-owner-forest-viewport]');
  const prototype = viewport.dataset.timberPrototype === 'true';
  const tools = document.createElement('section');
  const notebook = orbit || Boolean(readProjection);
  tools.className = `structure-study forest-spatial-tools${notebook ? ' forest-build-notebook' : ''}`;
  tools.hidden = true;
  tools.setAttribute('aria-label', 'Build in the forest');
  tools.innerHTML = `
    <header class="structure-header">
      <button type="button" data-space-tools aria-label="Back to tools" title="Back to tools" hidden>←</button>
      <strong data-space-title>Build</strong><span class="structure-stock" data-space-stock></span>
      <button type="button" data-space-done>Done</button>
    </header>
    <div id="forest-spatial-modes" class="forest-spatial-modes" role="group" aria-label="Building tools">
      ${Object.entries(modes).map(([name, label]) => `<button type="button" data-space-tool="${name}" aria-pressed="false">${notebook
        ? `<span class="structure-icon" data-icon="${toolIcons[name]}" aria-hidden="true"></span>` : ''}${label}</button>`).join('')}
      ${prototype ? '<button type="button" data-space-tool="lift">Build by touch · Beams &amp; ramps (experimental)</button>' : ''}
      ${notebook ? '' : '<button type="button" data-space-supports aria-label="Show ground supports" aria-pressed="false">Supports</button>'}
    </div>
    <div class="forest-spatial-edit" hidden>
      <div class="forest-spatial-controls" data-space-endpoint role="group" aria-label="Timber endpoint height" hidden>
        <button type="button" data-space-height="-12" aria-label="Lower the endpoint">−</button>
        <button type="button" data-space-level title="Reset height">Level</button>
        <button type="button" data-space-height="12" aria-label="Raise the endpoint">+</button>
        <button type="button" data-space-ground aria-pressed="false">On ground</button>
      </div>
      <div>
        <div class="forest-spatial-controls" data-space-aim hidden>
          <button type="button" data-space-nudge="-8,0" aria-label="Aim left">←</button>
          <button type="button" data-space-nudge="0,-8" aria-label="Aim north">↑</button>
          <button type="button" data-space-nudge="0,8" aria-label="Aim south">↓</button>
          <button type="button" data-space-nudge="8,0" aria-label="Aim right">→</button>
          <button type="button" data-space-height="-12" aria-label="Lower the endpoint">−</button>
          <button type="button" data-space-height="12" aria-label="Raise the endpoint">+</button>
          <button type="button" data-space-turn>Turn</button>
        </div>
      </div>
      <div class="forest-spatial-controls">
        <button type="button" data-space-trace hidden>Trace joints</button>
        <button type="button" data-space-confirm aria-keyshortcuts="Enter"></button>
        <button type="button" data-space-clear>New start</button>
        <button type="button" data-space-walk aria-label="Walk. Drag or use the arrow keys.">Walk</button>
      </div>
    </div>
    <p role="status" data-space-status></p>`;
  const control = selector => tools.querySelector(selector);
  const confirm = control('[data-space-confirm]');
  const trace = control('[data-space-trace]');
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
  let statusKey = '', lastUpdate = -Infinity;
  let hoveredTarget = null;
  let draftEdit = null, lastGround = null;
  let anchor = null, snapped = null, endpointLevel = null, alignment = null;
  const lift = prototype && createTimberPrototype({
    tools, canvas, screen: sceneView, geometry: () => geometry, player: () => player(), ground: groundAt,
    active: () => mode === 'lift' && !tools.hidden && !saving && !pending && !api.state().busy,
    refresh() { message = ''; update(); api.requestRender(); },
    line: previewLine, ring: previewPoint, place: () => void save()
  });
  function readView() {
    model();
    return { geometry, record: read(), anchor: mode === 'lift' ? lift.origin() : timberStart(), seated: seated?.bench, paint: paintTargets,
      panelPreview: !tools.hidden && mode === 'span' ? spanPreview() : null };
  }
  const view = orbit ? createForestSpatialView(api, canvas, groundAt, readView, landscape) : null;
  let memberAim = null;
  let showSupports = false, lastMouseAim = null;
  let aimPointer = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
  const player = () => {
    const p = api.state().player;
    return feetInSpace({ ...p, worldZ: p.worldZ ?? groundAt(p.worldX, p.worldY)?.z });
  };
  function groundAt(x, y) { return ground(x, y); }
  function model() {
    const record = read(), solids = obstacles();
    if (record !== cachedBuild || solids !== cachedObstacles) {
      cachedBuild = record; cachedObstacles = solids;
      geometry = spatialGeometry(record);
      cachedSpace = spatialBuildSpace(record, groundAt, solids);
    }
    return cachedSpace;
  }
  const timberStart = () => mode === 'timber' && anchor ? anchor.id ? geometry.joints.get(anchor.id) : anchor.point : null;
  const zFromGround = ({ x, y }) => groundAt(x, y)?.z ?? 0;
  const aiming = () => mode === 'timber' || mode === 'bench' || mode === 'move' && selection.length === 1;
  let openingGeometry, openings, selectedOpening = null;
  let tracing = false;
  function availableOpenings() {
    if (openingGeometry !== geometry) {
      openingGeometry = geometry;
      openings = spatialOpenings(geometry.members).filter(panel => !geometry.panels.some(existing =>
        existing.corners.length === panel.corners.length && existing.corners.every(p => panel.corners.includes(p))));
    }
    return openings;
  }
  function chooseOpening(panel) {
    tracing = false;
    selectedOpening = panel;
    selection = panel.corners.map(point => point.id);
    hoveredTarget = null;
    message = '';
    update(); api.requestRender();
  }
  const jointLabel = point => `Joint ${point.x}, ${point.y}, height ${point.z}`;
  function packTargets() {
    return [
      ...geometry.members.map(p => ({ id: p.id, point: center([p.from, p.to]), name: 'Timber', member: p, cost: p.cost })),
      ...geometry.panels.map(p => ({ id: p.id, point: center(p.corners), name: 'Panel', surface: p, cost: read().surfaces.find(s => s.id === p.id).cost })),
      ...read().benches.map(p => ({ id: p.id, point: p, name: 'Timber bench', cost: p.cost }))
    ];
  }
  function packCommand(piece) {
    const from = player();
    const corners = piece?.surface?.corners ?? (piece?.member ? [piece.member.from, piece.member.to] : null);
    const reachable = corners ? frameWithinReach({ corners }, from, SPATIAL_REACH)
      : piece && spaceDistance(piece.point, from) <= SPATIAL_REACH;
    return reachable ? { action: 'pack', id: piece.id } : { problem: 'Walk closer to the selected piece.' };
  }
  function pickable() {
    model();
    if (!mode || mode === 'lift' || aiming() && mode !== 'timber' && mode !== 'move') return [];
    const from = player();
    const offered = mode === 'pack' ? packTargets()
      : [...geometry.joints.values()].map(point => ({ id: point.id, point, name: jointLabel(point) }));
    return offered.filter(({ id, point }) => id !== anchor?.id && (mode === 'timber'
      ? Boolean(anchor) || timberWithinReach(point, point, from) : spaceDistance(from, point) <= SPATIAL_REACH)
      && (mode !== 'timber' || !grounded || point.grounded));
  }

  function setMode(next, forBench = null) {
    if (saving || pending) return;
    if (lift) lift.clear();
    tracing = false;
    mode = next; selection = []; selectedOpening = null; target = null; message = ''; grounded = false; hoveredTarget = null;
    memberAim = null;
    movingBench = forBench; draftEdit = null;
    anchor = null; snapped = null; endpointLevel = null; alignment = null; height = 48; lastMouseAim = null;
    if (forBench) { rotation = forBench.rotation; target = rounded(forBench); }
    else if (next === 'timber' || next === 'bench') {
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
    if (mode === 'timber') {
      const point = geometry.joints.get(id);
      if (!anchor) startTimber({ id }, point);
      else { memberAim = null; snapped = id; target = point; }
    } else if (mode === 'pack') selection = [id];
    else if (mode === 'move') {
      const origin = geometry.joints.get(id);
      selection = [id];
      target = jointPoint(origin);
      grounded = origin.grounded;
    } else {
      if (selectedOpening) selection = [];
      selectedOpening = null;
      if (selection.includes(id)) selection = selection.filter(value => value !== id);
      else selection.push(id);
    }
    update(); api.requestRender();
  }

  function startTimber(start, point, onGround = false) {
    anchor = start; memberAim = null; snapped = null; grounded = onGround; alignment = null;
    target = jointPoint({ ...point, z: onGround ? point.z : point.z + height });
    endpointLevel = null;
  }

  function aimStraightUp() {
    const start = timberStart();
    if (!start || !anchor.id || saving || pending) return false;
    memberAim = null; snapped = null; grounded = false;
    target = jointPoint({ ...start, z: start.z + height });
    endpointLevel = target.z;
    message = ''; update(); api.requestRender();
    return true;
  }

  let guideStart, guideGeometry, cachedGuides;
  function timberGuides(start) {
    if (start !== guideStart || geometry !== guideGeometry) {
      guideStart = start;
      guideGeometry = geometry;
      cachedGuides = { posts: spatialPostGuides(start, geometry.members), frame: spatialFrameGuides(start, geometry.members) };
    }
    return cachedGuides;
  }

  function rectangleCorners(start) {
    return grounded && start?.id && start.grounded
      ? spatialRectangleCorners(start, geometry.members, groundAt, anchor.incoming) : [];
  }

  function position() {
    if (!target) return null;
    if (mode === 'timber') {
      const start = timberStart();
      if (snapped) return geometry.joints.get(snapped) ?? null;
      if (memberAim) return memberAim.point;
      if (start && !anchor.id && !grounded) return jointPoint({ ...start, z: start.z + height });
    }
    const snapToGround = mode === 'timber' && (!anchor || grounded) || mode === 'move' && grounded;
    if (snapToGround) return jointPoint({ ...target, z: zFromGround(target) });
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
    if (mode === 'lift') return lift.command();
    const p = position(), from = player();
    if (mode !== 'timber' && p && spaceDistance(p, from) > SPATIAL_REACH) return { problem: 'Walk closer to the preview.' };
    if (mode === 'span' && selectedOpening) {
      if (!frameWithinReach(selectedOpening, from, SPATIAL_REACH)) return { problem: 'Walk closer to the frame.' };
    } else if (selection.some(id => geometry.joints.has(id) && spaceDistance(geometry.joints.get(id), from) > SPATIAL_REACH)) {
      return { problem: 'Walk closer to the selected joints.' };
    }
    const id = 'preview';
    if (mode === 'timber') {
      const start = timberStart();
      if (!anchor) return null;
      if (!start) return { problem: 'That start is gone. Choose a new start.' };
      if (!p) return { problem: grounded ? 'Aim at the other end on the ground.' : 'Aim at a timber end or turn to see the working level.' };
      if (!timberWithinReach(start, p, from)) return { problem: 'Walk closer to the timber or build from a higher level.' };
      if (anchor.member || memberAim) {
        const attachment = (aim, split) => ({ member: aim.member, fraction: aim.fraction, split });
        return { action: 'join', id, attachments: [
          anchor.member ? attachment(anchor, 'preview-split-start') : anchor.id ? { joint: anchor.id } : { point: jointPoint(start), grounded: true },
          memberAim ? attachment(memberAim, 'preview-split-end') : snapped ? { joint: snapped } : { point: jointPoint(p), grounded }
        ] };
      }
      if (!anchor.id) {
        if (snapped) return { action: 'extend', id, from: snapped, point: jointPoint(start), grounded: true };
        if (grounded) return { action: 'lay', id, start: jointPoint(start), point: p };
        return { action: 'establish', id, point: jointPoint(start), height };
      }
      if (snapped) return { action: 'connect', id, ends: [anchor.id, snapped] };
      return { action: 'extend', id, point: p, from: anchor.id, grounded };
    }
    if (mode === 'move' && p) return { action: mode, id: selection[0], point: p };
    if (mode === 'span' && selection.length >= 3) return { action: mode, id, corners: [...selection] };
    if (mode === 'pack' && selection.length === 1) {
      const piece = packTargets().find(piece => piece.id === selection[0]);
      return packCommand(piece);
    }
    if (mode === 'bench' && p) return { action: movingBench ? 'move-bench' : mode,
      id: movingBench?.id ?? id, point: p, rotation, support: benchSupport(p, from) };
    return null;
  }
  function preview(edit = command()) {
    if (!edit || edit.problem) return edit;
    const from = player(), record = read(), solids = obstacles();
    const key = JSON.stringify([record.revision, edit]);
    if (draftEdit?.key !== key || draftEdit.solids !== solids) {
      let result = editSpatialBuild(record, edit, groundAt, solids, { preview: true });
      if (result.problem && edit.action === 'span' && edit.corners.length >= 4) {
        const corners = edit.corners.map(id => geometry.joints.get(id));
        if (corners.every(Boolean) && !spatialPanel('preview', corners)) {
          const index = offPlaneCorner(corners);
          if (index >= 0) result = {
            offPlane: corners[index],
            problem: `Corner ${index + 1} is off the plane. Select the double ring again to remove it, or trace triangles.`
          };
        }
      }
      draftEdit = { key, solids, result, space: result.problem ? null : spatialBuildSpace(result, groundAt, solids) };
    }
    const next = draftEdit.result;
    if (next.problem) return next;
    if (!playerCanKeepSupport(record, next, from, groundAt, solids)) return { problem: 'Step off this surface before editing it.' };
    if (!draftEdit.space.bodyClear({ ...from, height: SPACE_BODY_HEIGHT })) {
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
      control('[data-space-title]').textContent = mode === 'lift' ? 'Build by touch' : modes[mode] ?? 'Build';
      if (lift) lift.update(mode === 'lift', saving || Boolean(pending));
      control('[data-space-tools]').hidden = !mode;
      control('[data-space-supports]')?.setAttribute('aria-pressed', String(showSupports));
      control('#forest-spatial-modes').hidden = Boolean(mode);
      control('[data-space-stock]').textContent = `${record.timber} timber`;
      choices = pickable();
      control('.forest-spatial-edit').hidden = !mode && !pending;
      control('[data-space-aim]').hidden = mode === 'timber' || !aiming();
      const p = position(), plan = preview();
      trace.hidden = mode !== 'span' || selection.length > 0;
      trace.textContent = tracing ? 'Fill frames' : 'Trace joints';
      confirm.hidden = !pending && (mode === 'lift' && !lift.pinned() || mode === 'timber' && !anchor
        || (mode === 'pack' || mode === 'move' || mode === 'span') && !selection.length);
      confirm.disabled = saving || !pending && !plan?.edit;
      const selectionCost = mode === 'pack' ? packTargets().find(p => p.id === selection[0])?.cost : null;
      const confirmation = movingBench ? 'Move bench' : labels[mode] ?? 'Confirm';
      confirm.textContent = pending && !saving ? 'Retry save'
        : mode === 'lift' && plan?.next ? 'Build · ' + (record.timber - plan.next.timber)
          : selectionCost ? `Pack · +${selectionCost} timber` : confirmation;
      for (const button of tools.querySelectorAll('[data-space-tool]')) {
        button.disabled = saving || Boolean(pending);
        button.setAttribute('aria-pressed', String(button.dataset.spaceTool === mode));
      }
      control('[data-space-clear]').hidden = mode === 'lift' ? !lift.origin() : mode === 'timber' ? !anchor : !selection.length;
      control('[data-space-clear]').textContent = mode === 'lift' ? 'Cancel' : mode === 'timber' ? 'New start' : 'Start over';
      control('[data-space-tools]').disabled = control('[data-space-clear]').disabled = control('[data-space-done]').disabled = saving || Boolean(pending);
      const start = timberStart();
      const heightReset = control('[data-space-level]');
      const rise = start ? Math.round((endpointLevel ?? start.z) - start.z) : 0;
      heightReset.textContent = `${height} high`;
      if (anchor?.id) {
        heightReset.textContent = rise && !grounded ? `${Math.abs(rise)} ${rise > 0 ? 'higher' : 'lower'}` : 'Level';
      }
      heightReset.setAttribute('aria-label', `${heightReset.textContent}. Reset endpoint height`);
      control('[data-space-endpoint]').hidden = mode !== 'timber' || !anchor;
      const groundButton = control('[data-space-ground]');
      groundButton.setAttribute('aria-pressed', String(grounded));
      for (const button of tools.querySelectorAll('[data-space-endpoint] button')) {
        button.disabled = saving || Boolean(pending) || button.hasAttribute('data-space-height') && grounded && !anchor?.id;
      }
      control('[data-space-turn]').hidden = mode !== 'bench';
      for (const button of tools.querySelectorAll('[data-space-aim] [data-space-height]')) {
        button.hidden = mode === 'bench' || mode === 'move' && grounded;
      }
      let directionHint = '';
      if (mode === 'timber' && anchor && start && p) {
        const rise = Math.round(p.z - start.z);
        if (memberAim) directionHint = 'Joins the timber here.';
        else if (snapped) directionHint = 'Existing timber end.';
        else if (grounded) directionHint = {
          straight: 'Continues the timber straight ahead.',
          corner: 'Turns at a right angle.',
          world: 'Aligned to the world axes.',
          rectangle: 'Opposite sides match. Turn here.'
        }[alignment] ?? 'Ends on the ground.';
        else if (p.x === start.x && p.y === start.y && rise > 0) {
          directionHint = anchor.id && timberGuides(start).posts.some(({ point }) => point.z === p.z)
            ? 'Level with the other post.' : 'Straight up.';
        } else if (alignment === 'frame' && rise === 0) directionHint = 'Directly above the foundation.';
        else if (rise === 0) directionHint = 'Same height.';
        else directionHint = `Ends ${Math.abs(rise)} units ${rise > 0 ? 'higher' : 'lower'}.`;
      }
      const cost = plan?.next && record.timber - plan.next.timber;
      const confirmHint = () => {
        if (!plan?.edit) return '';
        if (mode === 'timber') return aimPointer === 'mouse' ? 'Click or press Enter to place.'
          : 'Aim, then choose Place timber.';
        if (mode === 'bench') return aimPointer === 'mouse' ? 'Click or press Enter to confirm.'
          : `Tap to aim, then choose ${confirmation}.`;
        return `Choose ${confirmation} or press Enter.`;
      };
      const note = saving ? 'Saving…' : message || plan?.problem || (mode === 'lift' ? lift.hint() : [
        mode === 'timber' ? !anchor ? memberAim ? 'Click or tap to start at this point on the timber.'
          : 'Pick a start on the ground or on a timber. Press J to cycle through timber ends, then Enter to choose.'
          : !anchor.id && !anchor.member && !grounded && !snapped && !memberAim ? 'Place an upright or choose On ground to lay the timber.'
            : directionHint || 'Aim at an end or choose a new point.'
          : mode === 'span' ? selectedOpening ? 'Framed opening selected.'
            : selection.length ? 'Keep tracing the edge or select a joint again to remove it.'
              : tracing ? 'Select joints in order around the edge. Automatic fill is off.' : instructions.span
            : mode === 'move' && selection.length ? 'Aim the new position, or press J to choose another joint.'
          : instructions[mode] || (aimPointer === 'mouse' ? 'Right-click a timber or panel to pack it.' : ''),
        confirmHint(),
        directionHint === 'Straight up.' && aimPointer === 'mouse' ? 'Hold Shift to bypass the upright guide.' : '',
        !snapped && alignment && aimPointer === 'mouse' ? 'Hold Shift to aim off-axis.' : '',
        p && aiming() && mode !== 'timber' ? `Height ${p.z}.` : '',
        cost > 0 ? `${cost} timber.` : ''
      ].filter(Boolean).join(' '));
      if (statusKey !== note) { status.textContent = note; statusKey = note; }
    }
    nearby = tools.hidden && !api.state().busy ? read().benches.find(benchApproach) : null;
    benchActions.hidden = !nearby && !seated;
    benchActions.querySelector('[data-space-sit]').textContent = seated ? 'Stand up' : 'Sit';
    benchActions.querySelector('[data-space-move-bench]').hidden = Boolean(seated) || !canEdit();
    benchActions.querySelector('[data-space-pack-bench]').hidden = Boolean(seated) || !canEdit();
  }

  async function save(directEdit) {
    if (saving || api.state().busy) return;
    if (!pending && !directEdit && mode === 'timber' && !anchor) {
      confirmTimberStart();
      return;
    }
    const plan = pending ? null : preview(directEdit);
    if (!pending && !plan?.edit) {
      if (directEdit && plan?.problem) { message = plan.problem; update(); api.requestRender(); }
      return;
    }
    if (!pending) pending = { ...plan.edit, id: plan.edit.id === 'preview' ? createOwnerForestUuid() : plan.edit.id,
      operationId: createOwnerForestUuid(), revision: read().revision, stance: player() };
    if (pending.action === 'join' && pending.attachments.some(end => end.split?.startsWith('preview-'))) {
      pending.attachments = pending.attachments.map(end => end.split ? { ...end, split: createOwnerForestUuid() } : end);
    }
    saving = true; update();
    try {
      const edit = pending;
      const response = await submit(edit);
      pending = null;
      if (response.saved) {
        draftEdit = null;
        if (edit.action === 'pack' && mode !== 'pack') {
          model();
          if (anchor?.member && !geometry.members.some(member => member.id === anchor.member)
            || anchor?.id && !geometry.joints.has(anchor.id)) {
            anchor = null; target = null; memberAim = null; snapped = null;
          }
          if (selection.some(id => !geometry.joints.has(id))) { selection = []; selectedOpening = null; }
          hoveredTarget = null;
          message = 'Packed.';
        } else if (mode === 'lift') {
          model();
          lift.placed(edit);
          message = edit.action === 'ramp' ? 'Ramp built. Choose Done to walk up.' : 'Timber placed. Drag from a joint or tap grass.';
        } else if (mode === 'timber') {
          model();
          const id = edit.action === 'join' ? edit.attachments[1].joint ?? `${edit.id}/end`
            : edit.action === 'connect' ? edit.ends[1]
            : edit.action === 'extend' && !anchor?.id ? edit.from
              : `${edit.id}/${edit.action === 'establish' ? 'top' : 'end'}`;
          const point = geometry.joints.get(id);
          const continueOnGround = grounded && point?.grounded && timberStart()?.grounded;
          if (point) startTimber({ id, incoming: continueOnGround ? edit.id : null }, point, Boolean(continueOnGround));
          else { anchor = null; snapped = null; target = null; }
          message = 'Timber placed. Continue from the highlighted end or choose New start.';
        } else if (mode === 'span') {
          tracing = false;
          selection = []; selectedOpening = null; hoveredTarget = null;
          message = 'Panel placed. Pick another opening or trace its edge.';
        } else if (mode === 'pack') {
          selection = []; hoveredTarget = null;
          message = 'Packed. Click or tap another piece, or press J to select one.';
        } else {
          selection = []; target = null; mode = ''; movingBench = null;
          message = 'Saved.';
        }
      } else { draftEdit = null; message = response.message; }
    } catch { message = 'Save response unavailable. Retry this edit.'; }
    saving = false;
    update(); api.focus(); api.requestRender();
  }

  function sceneView() {
    return view?.projection() ?? readProjection?.() ?? spatialPlanView(api.state().camera, canvas.getBoundingClientRect());
  }

  viewport.addEventListener('contextmenu', event => {
    if (!tools.hidden && event.pointerType !== 'touch' && (event.target === canvas || event.target === viewport)) event.preventDefault();
  });

  function confirmTimberStart() {
    const point = position();
    if (!point) return;
    message = '';
    if (memberAim) {
      if (timberWithinReach(point, point, player())) startTimber({ ...memberAim, point }, point);
      else message = 'Walk closer to the timber.';
    } else if (snapped && geometry.joints.has(snapped)) startTimber({ id: snapped }, geometry.joints.get(snapped));
    else if (!groundAt(point.x, point.y)?.placeable) message = 'Choose stable ground for the start.';
    else if (!timberWithinReach(point, point, player())) message = 'Walk closer to the start.';
    else startTimber({ point: { ...point, grounded: true } }, point);
    update(); api.requestRender();
  }

  function aim(event) {
    if (!aiming() || saving || pending || api.state().busy) return false;
    if (event.pointerType) aimPointer = event.pointerType;
    const screen = sceneView();
    if (!screen) return false;
    const cursor = screen.pointer(event);
    const ray = screen.ray(cursor);
    if (mode === 'timber') {
      const start = timberStart();
      if (anchor && !start) return false;
      let hit = spatialTargetAt(screen, cursor, choices, 15);
      memberAim = null;
      if (!hit && !event.shiftKey) {
        const members = geometry.members.filter(({ id, from, to }) => id !== anchor?.member && (!grounded || from.grounded && to.grounded));
        const picked = spatialPieceAt(screen, cursor, members.map(member => ({ id: member.id, member })));
        if (picked) {
          const { from, to } = picked.member;
          const point = picked.hitPoint;
          const length = spaceDistance(from, to);
          const offset = spaceDistance(from, point);
          const near = offset < SPATIAL_MIN_MEMBER_LENGTH ? from : length - offset < SPATIAL_MIN_MEMBER_LENGTH ? to : null;
          if (near) hit = choices.find(choice => choice.id === near.id);
          else memberAim = { member: picked.id, fraction: offset / length, point };
        }
      }
      snapped = hit?.id ?? null;
      alignment = null;
      if (hit) target = hit.point;
      else if (memberAim) target = memberAim.point;
      else if (!start || grounded) {
        target = spatialGroundHit(ray, groundAt, player().z);
        if (target && start?.grounded && !event.shiftKey) {
          const neighbors = geometry.members.flatMap(({ id, from, to }) => {
            if (anchor.incoming && id !== anchor.incoming) return [];
            const other = from.id === start.id ? to : to.id === start.id ? from : null;
            return other?.grounded ? [other] : [];
          });
          const corner = spatialRectangleAim(screen, cursor, target, rectangleCorners(start));
          if (corner) {
            target = jointPoint(corner.point);
            snapped = choices.find(({ point }) => spaceDistance(point, corner.point) < 0.01)?.id ?? null;
            alignment = 'rectangle';
          } else {
            const aligned = alignSpatialFooting(target, start, groundAt, choices.map(({ point }) => point), neighbors);
            target = aligned.alignment ? jointPoint(aligned.point) : rounded(aligned.point);
            alignment = aligned.alignment;
          }
        } else if (target) target = rounded(target);
      } else if (!anchor.id) target = jointPoint({ ...start, z: start.z + height });
      else {
        const guides = !event.shiftKey && endpointLevel === null && timberGuides(start);
        const upright = guides && spatialUprightAim(screen, cursor, start, height, guides.posts);
        const frame = guides && !upright && spatialFrameAim(screen, cursor, start, guides.frame);
        if (frame) alignment = 'frame';
        const levelTarget = spatialPlaneHit(ray, endpointLevel ?? start.z);
        target = upright || frame ? jointPoint(upright || frame) : levelTarget && rounded(levelTarget);
      }
    } else if (mode === 'move' && grounded || mode === 'bench' && player().support === GROUND_SUPPORT) {
      target = spatialGroundHit(ray, groundAt, player().z);
    } else if (mode === 'bench') {
      const from = player();
      const hit = screen.surfaceHit(ray, geometry.surfaces.filter(surface => surface.slope <= 0.08
        && Math.abs(surface.plane(from.x, from.y) - from.z) <= 2));
      target = hit ?? spatialPlaneHit(ray, from.z);
    } else target = spatialPlaneHit(ray, position()?.z ?? player().z);
    if (mode !== 'timber' && target) target = rounded(target);
    message = ''; update(); api.requestRender();
    return true;
  }

  function nudge(dx, dy, dz = 0) {
    if (!aiming() || saving || pending || mode === 'timber' && dz && (!anchor || grounded && !anchor.id)) return false;
    if (mode === 'timber') {
      const start = timberStart();
      memberAim = null;
      alignment = null;
      if (anchor && !anchor.id && !grounded) {
        snapped = null;
        if (dz) height = Math.max(24, Math.min(84, height + dz));
      } else {
        const point = position() ?? start;
        if (!point) return false;
        if (anchor && dz) {
          const level = grounded || snapped ? point.z : endpointLevel ?? start.z;
          endpointLevel = Math.round(level + dz);
          grounded = false;
        }
        snapped = null;
        target = jointPoint({ x: point.x + dx, y: point.y + dy, z: anchor && dz ? endpointLevel : point.z });
      }
    } else {
      if (!target) return false;
      target = { x: target.x + dx, y: target.y + dy, z: target.z + dz };
    }
    message = ''; update(); api.requestRender();
    return true;
  }
  tools.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset;
    if (data.spaceTool) setMode(data.spaceTool);
    if ('spaceTrace' in data) {
      tracing = !tracing;
      hoveredTarget = null;
      message = '';
    }
    if ('spaceTools' in data) {
      setMode('');
      control('[data-space-tool]').focus({ preventScroll: true });
    }
    if ('spaceSupports' in data) {
      showSupports = !showSupports;
      message = showSupports ? 'Ground supports are outlined.' : '';
    }
    if ('spaceClear' in data) {
      if (mode === 'lift') { lift.reset(); message = ''; }
      else setMode(mode);
    }
    if ('spaceDone' in data) open(false);
    if ('spaceConfirm' in data) void save();
    if ('spaceHeight' in data) nudge(0, 0, Number(data.spaceHeight));
    if ('spaceNudge' in data) nudge(...data.spaceNudge.split(',').map(Number));
    if (('spaceLevel' in data || 'spaceGround' in data) && mode === 'timber' && anchor && !saving && !pending) {
      const start = timberStart();
      if (start) {
        const point = position() ?? start;
        memberAim = null;
        snapped = null;
        endpointLevel = null;
        alignment = null;
        grounded = 'spaceGround' in data && !grounded;
        if (!anchor.id && 'spaceLevel' in data) height = 48;
        target = grounded && !anchor.id ? null : jointPoint({ ...point, z: grounded ? zFromGround(point) : start.z });
        message = '';
      }
    }
    if ('spaceTurn' in data) rotation = (rotation + 1) % 4;
    update(); api.requestRender();
  });
  canvas.addEventListener('pointermove', event => {
    if (!tools.hidden && event.pointerType === 'mouse' && !event.buttons) {
      lastMouseAim = { clientX: event.clientX, clientY: event.clientY, pointerType: 'mouse' };
      if (mode === 'span' && !selection.length && !tracing) {
        const screen = sceneView();
        hoveredTarget = screen && spatialOpeningAt(screen, screen.pointer(event), availableOpenings());
        api.requestRender();
      } else if (mode === 'pack' || mode === 'move' && !selection.length) {
        const screen = sceneView();
        const cursor = screen?.pointer(event);
        const hit = screen && (mode === 'pack' ? spatialPieceAt(screen, cursor, choices) : spatialTargetAt(screen, cursor, choices, 23));
        hoveredTarget = hit?.id ?? null;
        api.requestRender();
      } else aim(event);
    }
  });
  for (const type of ['pointerleave', 'pointerdown']) {
    canvas.addEventListener(type, () => {
      lastMouseAim = null;
      if (hoveredTarget) { hoveredTarget = null; api.requestRender(); }
    });
  }
  for (const type of ['keydown', 'keyup']) {
    viewport.addEventListener(type, event => {
      if (!tools.hidden && mode === 'timber' && anchor && lastMouseAim && event.key === 'Shift') {
        aim({ ...lastMouseAim, shiftKey: event.shiftKey });
      }
    });
  }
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
  function paintSupports(ctx, screen) {
    if (!showSupports) return;
    ctx.save();
    ctx.setLineDash([5, 4]);
    for (const member of geometry.members) {
      const footing = [member.from, member.to].find(point => point.grounded);
      if (footing && [member.from, member.to].some(point => spaceDistance(point, player()) <= SPATIAL_REACH)) {
        previewLine(ctx, screen, member.from, member.to, '#bde9ec', 2.5);
      }
    }
    ctx.restore();
  }

  function previewLine(ctx, screen, a, b, color, width) {
    const start = screen.project(a), end = screen.project(b);
    if (!start || !end) return;
    ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  }

  function previewPoint(ctx, screen, point, color, radius) {
    const p = screen.project(point);
    if (!p) return;
    ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = '#352b20'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  }

  function spanPreview() {
    if (!selection.length && hoveredTarget) return { faces: hoveredTarget.faces, color: [1, 0.95, 0.74, 0.4] };
    if (selection.length < 3) return null;
    const corners = selection.map(id => geometry.joints.get(id));
    if (corners.some(p => !p)) return null;
    const panel = selectedOpening ?? spatialPanel('preview', corners);
    if (!panel) return null;
    return { faces: panel.faces, color: preview()?.problem ? [0.87, 0.53, 0.44, 0.53] : [0.96, 0.78, 0.5, 0.53] };
  }

  function paintTargets(ctx, screen, planView) {
    if (tools.hidden) return;
    paintSupports(ctx, screen);
    const p = position(), plan = preview();
    const ink = plan?.problem ? '#ffab95' : '#ffdb83';
    if (mode === 'lift') return lift.paint(ctx, screen, ink);
    if (mode === 'timber') {
      const start = timberStart();
      if (start) {
        const upright = anchor.id && !snapped && !grounded && endpointLevel === null;
        const guides = upright ? timberGuides(start).posts : rectangleCorners(start);
        for (const { point, opposite } of guides) {
          if (screen.occluded(point)) continue;
          ctx.save();
          ctx.setLineDash([4, 6]);
          previewLine(ctx, screen, point, opposite, '#fff3bd99', 2);
          ctx.restore();
          previewPoint(ctx, screen, point, '#fff3bd', 6);
        }
        if (upright) {
          for (const end of timberGuides(start).frame) {
            if (screen.occluded(end)) continue;
            ctx.save();
            ctx.setLineDash([5, 6]);
            previewLine(ctx, screen, start, end, '#fff3bd99', 2);
            ctx.restore();
            previewPoint(ctx, screen, end, '#fff3bd', 4);
          }
          const guide = { ...start, z: guides.length ? Math.max(...guides.map(({ point }) => point.z)) : start.z + height };
          ctx.save();
          ctx.setLineDash([3, 5]);
          previewLine(ctx, screen, start, guide, '#fff3bdaa', 2);
          ctx.restore();
          if (!guides.length) previewPoint(ctx, screen, guide, '#fff3bd', 3);
        }
        previewPoint(ctx, screen, start, '#fff3bd', 8);
        if (p) previewLine(ctx, screen, start, p, ink, 5);
      } else if (p && !snapped) {
        previewLine(ctx, screen, p, { ...p, z: p.z + height }, ink, 4);
      }
      if (p) previewPoint(ctx, screen, p, ink, snapped ? 8 : 5);
      return;
    }
    const outline = (points, color) => {
      const projected = points.map(point => screen.project(point));
      if (projected.some(point => !point)) return;
      ctx.beginPath(); projected.forEach(({ x, y }, index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    };
    if (mode === 'pack') {
      const piece = choices.find(({ id }) => id === (hoveredTarget ?? selection[0]));
      if (!piece) return;
      const color = selection.includes(piece.id) ? ink : '#fff3bd';
      if (piece.member) previewLine(ctx, screen, piece.member.from, piece.member.to, color, 8);
      else if (piece.surface) outline(piece.surface.corners, color + '88');
      else previewPoint(ctx, screen, piece.point, color, 9);
      return;
    }
    if (mode === 'move' && selection.length) {
      const origin = geometry.joints.get(selection[0]);
      if (origin) previewPoint(ctx, screen, origin, '#fff3bd', 8);
    }
    if (p && aiming()) {
      previewPoint(ctx, screen, p, ink, 7);
      if (mode === 'move' && plan?.next) {
        const next = spatialGeometry(plan.next);
        for (const member of next.members.filter(m => m.ends.includes(selection[0]))) previewLine(ctx, screen, member.from, member.to, ink, 5);
        for (const surface of plan.next.surfaces.filter(s => s.corners.includes(selection[0]))) {
          outline(surface.corners.map(id => next.joints.get(id)), '#f4c87f88');
        }
      }
      if (mode === 'bench') {
        if (planView) {
          ctx.save(); ctx.scale(screen.scaleX, screen.scaleY);
          ctx.globalAlpha = 0.7; paintBench(ctx, { ...p, rotation }, planView, false); ctx.restore();
        } else {
          for (const part of forestBenchParts(rotation)) {
            const z = p.z + part.bottom + part.height;
            const x = p.x + part.x, y = p.y + part.y;
            const w = part.width / 2, d = part.depth / 2;
            outline([{ x: x - w, y: y - d, z }, { x: x + w, y: y - d, z },
              { x: x + w, y: y + d, z }, { x: x - w, y: y + d, z }], ink);
          }
        }
      }
    }
    if (mode === 'span' && !selection.length && hoveredTarget) {
      if (planView) outline(hoveredTarget.corners, '#fff3bd66');
      return;
    }
    if (planView && mode === 'span' && selection.length >= 3) {
      outline(selection.map(id => geometry.joints.get(id)).filter(Boolean), plan?.problem ? '#df877088' : '#f4c87f88');
    }
    if (mode === 'move' && selection.length || mode === 'span' && selectedOpening) return;
    for (const { id, point } of choices) {
      const index = selection.indexOf(id);
      if (index >= 0 || !screen.occluded(point)) previewPoint(ctx, screen, point, ink, index >= 0 || id === hoveredTarget ? 10 : 5);
    }
    if (plan?.offPlane) previewPoint(ctx, screen, plan.offPlane, '#fff3bd', 16);
  }

  update();
  return {
    open: () => open(true),
    placeBench: () => { open(true); if (!tools.hidden) setMode('bench'); },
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
    sceneRightClick(event) {
      if (tools.hidden) return false;
      if (mode === 'lift' || saving || pending || api.state().busy || !canEdit()) return true;
      model();
      const screen = sceneView();
      const piece = spatialPieceAt(screen, screen.pointer(event), packTargets().filter(target => target.member || target.surface));
      if (piece) void save(packCommand(piece));
      return true;
    },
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
    plantingActive: () => Boolean(mode),
    placementControlsContain: element => element.matches('button') && (tools.contains(element) || view?.contains(element)),
    placementWalkControl: element => walk.contains(element),
    placementTouchAim: event => !tools.hidden && (mode === 'lift' || aim(event)),
    placementTouchTap() {
      if (!tools.hidden && mode === 'timber' && !anchor && !saving && !pending) confirmTimberStart();
    },
    plantingClick(event) {
      if (tools.hidden || !mode) return false;
      if (event.button !== 0 || saving || pending || api.state().busy) return true;
      if (mode === 'lift') return true;
      if (aiming()) {
        if (aim(event) && (mode === 'bench' || mode === 'timber') && event.pointerType === 'mouse') void save();
        return true;
      }
      const screen = sceneView();
      if (!screen) return true;
      const cursor = screen.pointer(event);
      if (mode === 'span' && !tracing && (!selection.length || selectedOpening)) {
        const panel = spatialOpeningAt(screen, cursor, availableOpenings());
        if (panel && !spatialTargetAt(screen, cursor, choices, 9)) {
          chooseOpening(panel);
          void save();
          return true;
        }
      }
      const hit = mode === 'pack' ? spatialPieceAt(screen, cursor, choices) : spatialTargetAt(screen, cursor, choices, 23);
      if (hit) {
        choose(hit.id);
        if (mode === 'pack') void save();
      } else if (mode === 'span' && !selection.length) {
        message = tracing ? 'Select a marked joint. Walk closer if a corner is missing.'
          : 'No frame found here. Choose Trace joints to select the corners.';
        update();
      }
      return true;
    },
    plantingKey(event) {
      if (tools.hidden || event.altKey || event.metaKey || event.ctrlKey) return false;
      if (event.key.toLowerCase() === 'j' && mode === 'span' && !saving && !pending) {
        const list = availableOpenings();
        if (list.length) chooseOpening(list[(list.indexOf(selectedOpening) + 1) % list.length]);
        return true;
      }
      if (event.key.toLowerCase() === 'j' && (mode === 'timber' || mode === 'pack' || mode === 'move') && choices.length && !saving && !pending) {
        const current = choices.findIndex(({ id }) => id === (mode === 'timber' ? snapped : selection[0]));
        const next = current < 0 ? (event.shiftKey ? choices.length - 1 : 0)
          : (current + (event.shiftKey ? -1 : 1) + choices.length) % choices.length;
        const choice = choices[next];
        if (mode === 'timber' && !anchor) {
          memberAim = null;
          snapped = choice.id;
          target = choice.point;
        } else choose(choice.id);
        hoveredTarget = null;
        const name = mode === 'pack' ? choice.name : mode === 'move' ? 'Joint' : 'Timber end';
        message = mode !== 'timber' && preview()?.problem || `${name} ${next + 1} of ${choices.length}.`;
        update(); api.requestRender();
        return true;
      }
      const arrows = { ArrowLeft: [-8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8], ArrowRight: [8, 0] };
      if (event.shiftKey && arrows[event.key] && nudge(...arrows[event.key])) return true;
      if (event.key.toLowerCase() === 'u' && aimStraightUp()) return true;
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
