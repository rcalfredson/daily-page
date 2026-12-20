import { cliffCartSeat } from './forest-cliff-vehicle.js';
import { terrainPointSegmentDistance } from './owner-forest-terrain.js';
import { CLIFF_FOLLOW_DISTANCE, createCliffRenderer, forestCliffCamera } from './forest-cliff-renderer.js';
import { rockyCliffHeight, rockyCliffOverlaps } from './forest-rocky-cliff.js';

const distance = (p, player) => Math.hypot(p.x - player.worldX, p.y - player.worldY);
const bounded = pitch => Math.max(-1.22, Math.min(1.22, pitch));
const LOOK_KEYS = Object.freeze({ '[': [-1, 0], ']': [1, 0], PageUp: [0, 1], PageDown: [0, -1] });

function naturalVista(site, player) {
  const { cliff } = site;
  const { u, v } = cliff.local({ x: player.worldX, y: player.worldY });
  const bank = cliff.lowland.creekAt(v), elevation = cliff.sample(bank, v);
  if (Math.abs(u - cliff.lowland.rimAt(v)) > 50 || elevation > -75) return null;
  return { ...cliff.world(bank, v), elevation };
}

function ease(current, target, elapsed, rate) {
  return Math.abs(current - target) < 0.001 ? target
    : current + (target - current) * (1 - Math.exp(-elapsed * rate));
}

export function rockyEdgeInPerspectiveArea(site, player, margin = 0) {
  if (!site?.cliff) return false;
  const p = { x: player.worldX, y: player.worldY };
  return rockyCliffOverlaps(site.cliff, { ...player, radius: 110 + margin }) || !site.natural && (
    site.drive.slice(1).some((end, i) => terrainPointSegmentDistance(p, site.drive[i], end) < 112 + margin)
    || site.walk.some(point => distance(point, player) < 126 + margin));
}

export function createCliffView({ api, dock, geometry, canUse, read, say, vehicle, seatedFacing }) {
  const viewport = dock.closest('[data-owner-forest-viewport]');
  const wholeDock = dock.closest('[data-owner-forest-dock]') || dock;
  const canvas = document.createElement('canvas');
  canvas.className = 'forest-cliff-viewport';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  viewport.querySelector('[data-owner-forest-canvas]').after(canvas);
  const actions = wholeDock.querySelector('.owner-forest__hud-actions') || dock;
  const moreToggle = wholeDock.querySelector('[data-owner-forest-more]');
  const controls = document.createElement('section');
  controls.id = 'forest-cliff-view-controls';
  controls.className = 'forest-cliff-controls';
  controls.setAttribute('aria-label', 'View controls');
  controls.hidden = true;
  const button = (name, action, parent = controls, returnToScene = true) => {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = name;
    control.addEventListener('click', () => { action(); if (returnToScene) api.focus(); });
    parent.append(control);
    return control;
  };
  const activate = button('3D', () => enter(), actions);
  activate.hidden = true;
  activate.dataset.cliffViewEnter = '';
  actions.insertBefore(activate, moreToggle);
  const perspective = button('First person', () => { switchCamera(); closeView(); });
  button('Top-down view', () => leave());
  const look = button('Look over the rim', () => viewLookout(), actions);
  look.hidden = true;
  const arrows = document.createElement('div');
  arrows.className = 'forest-cliff-look';
  for (const [symbol, label, x, y] of [['↶', 'Turn left', -0.26, 0], ['↷', 'Turn right', 0.26, 0],
    ['↑', 'Look up', 0, 0.17], ['↓', 'Look down', 0, -0.17]]) {
    const nudge = button(symbol, () => rotate(x, y), arrows, false);
    nudge.setAttribute('aria-label', label);
    nudge.title = label;
  }
  controls.append(arrows);
  wholeDock.append(controls);
  const viewToggle = document.createElement('button');
  viewToggle.type = 'button';
  viewToggle.textContent = 'View';
  viewToggle.hidden = true;
  viewToggle.dataset.cliffViewToggle = '';
  viewToggle.setAttribute('aria-controls', controls.id);
  viewToggle.setAttribute('aria-expanded', 'false');
  actions.insertBefore(viewToggle, moreToggle);
  actions.insertBefore(look, viewToggle);
  viewToggle.addEventListener('click', () => {
    if (!controls.hidden) { closeView(); return; }
    api.closeMore?.();
    controls.hidden = false;
    viewToggle.setAttribute('aria-expanded', 'true');
    perspective.focus({ preventScroll: true });
  });
  moreToggle?.addEventListener('click', closeView);

  function closeView() {
    controls.hidden = true;
    viewToggle.setAttribute('aria-expanded', 'false');
  }
  viewport.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || controls.hidden) return;
    closeView();
    viewToggle.focus({ preventScroll: true });
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  viewport.addEventListener('pointerdown', event => {
    if (!controls.hidden && !controls.contains(event.target) && !viewToggle.contains(event.target)) closeView();
  }, true);

  let renderer, yaw = 0, pitch = 0, follow = CLIFF_FOLLOW_DISTANCE;
  let aimYaw = 0, aimPitch = 0, aimFollow = follow;
  let active = false, unavailable = false;
  const held = new Set();
  let sceneKey = '', drag, checkedAt = -Infinity, focus, lastHeading;
  const inArea = rockyEdgeInPerspectiveArea;
  const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

  function focusTarget(player, travel) {
    if (!travel.mounted) return { worldX: player.worldX, worldY: player.worldY,
      cameraHeight: seatedFacing() === undefined ? 0 : -6, followScale: 1 };
    const { cart } = travel, seat = cliffCartSeat(cart);
    const nearSeat = 1 - Math.min(1, follow / CLIFF_FOLLOW_DISTANCE);
    return { worldX: cart.worldX + (seat.worldX - cart.worldX) * nearSeat,
      worldY: cart.worldY + (seat.worldY - cart.worldY) * nearSeat, cameraHeight: 20 + 18 * (1 - nearSeat), followScale: 1.32 };
  }
  function rotate(x, y) {
    aimYaw += x;
    aimPitch = bounded(aimPitch + y);
    api.requestRender();
  }
  function zoom(target) {
    aimFollow = Math.max(0, Math.min(126, target));
    perspective.textContent = aimFollow === 0 ? 'Third person' : 'First person';
    api.requestRender();
  }
  function switchCamera() {
    if (active) zoom(aimFollow === 0 ? CLIFF_FOLLOW_DISTANCE : 0);
  }
  function clearInput() {
    drag = null;
    held.clear();
  }
  function lookoutPitch(player, cliff, target, cameraFollow) {
    const vertical = rockyCliffHeight(cliff, player) + 26 + 43 * Math.min(1, cameraFollow / CLIFF_FOLLOW_DISTANCE);
    const pitch = -Math.atan2(vertical - (target.elevation ?? 0), distance(target, player) + cameraFollow);
    return target.elevation == null ? bounded(pitch) : Math.max(-.47, pitch);
  }
  function viewLookout() {
    const edge = geometry(), { player } = api.state();
    if (!active || !edge?.cliff) return;
    const target = edge.natural ? naturalVista(edge, player) : edge.cliff.lowland?.view ?? edge.bay;
    if (!target) return;
    const bearing = Math.atan2(target.y - player.worldY, target.x - player.worldX);
    aimYaw = yaw + angleDelta(yaw, bearing);
    aimPitch = lookoutPitch(player, edge.cliff, target, aimFollow);
    api.requestRender();
  }
  function updateEntry(site, player) {
    activate.hidden = active || unavailable || !canUse() || !inArea(site, player);
    if (activate.hidden) return;
    const label = site.natural ? 'Explore in 3D' : 'Explore Rocky Edge in 3D';
    if (activate.title !== label) {
      activate.title = label;
      activate.setAttribute('aria-label', label);
    }
  }
  function leave() {
    if (!active) return;
    active = false;
    clearInput();
    canvas.hidden = true;
    delete viewport.dataset.cliffView;
    closeView();
    api.closeMore?.();
    viewToggle.hidden = true;
    look.hidden = true;
    updateEntry(geometry(), api.state().player);
    api.requestRender();
  }
  function fail() {
    unavailable = true;
    leave();
    say('3D view is unavailable in this browser. You can walk the trail in the top-down view.');
  }
  function enter() {
    const site = geometry(), { player } = api.state();
    if (unavailable || !canUse() || !inArea(site, player)) return;
    try { renderer ||= createCliffRenderer(canvas); } catch { fail(); return; }
    const travel = vehicle();
    const vista = travel.mounted ? null : site.natural ? naturalVista(site, player)
      : distance(site.cliff.lookout, player) <= 32 ? site.cliff.lowland?.view : null;
    const approach = site.natural ? site.cliff.lookout : (distance(site.turn, player) >= 125 && distance(site.bay, player) >= 110
      && distance(site.cliff.origin, player) >= 220 ? site.turn
      : distance(site.cliff.origin, player) >= 105 ? site.cliff.origin : site.cliff.lookout);
    const facing = vista ?? approach;
    aimYaw = yaw = travel.mounted ? travel.cart.heading
      : seatedFacing() ?? Math.atan2(facing.y - player.worldY, facing.x - player.worldX);
    aimPitch = pitch = vista ? lookoutPitch(player, site.cliff, vista, aimFollow) : travel.mounted ? -0.35 : -0.27;
    follow = aimFollow;
    lastHeading = travel.mounted ? travel.cart.heading : undefined;
    focus = focusTarget(player, travel);
    active = true;
    checkedAt = -Infinity;
    canvas.hidden = false;
    viewport.dataset.cliffView = 'true';
    viewToggle.hidden = false;
    activate.hidden = true;
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    say(travel.mounted
      ? touch ? 'Drag on the left to steer and roll. Drag on the right to look around.'
        : 'Use A/D to steer and W/S to roll. Drag to look around.'
      : touch ? 'Drag on the left to walk and on the right to look around.'
        : 'Walk with WASD or the arrows. Drag to look around. Scroll to change camera distance.');
    api.requestRender();
  }

  const capture = { capture: true };
  const overScene = target => target === viewport || target.matches?.('[data-owner-forest-canvas]');
  viewport.addEventListener('contextmenu', event => { if (active && overScene(event.target)) event.preventDefault(); });
  viewport.addEventListener('pointerdown', event => {
    if (!active || drag || !overScene(event.target)) return;
    const { left, width } = viewport.getBoundingClientRect();
    const lookGesture = event.pointerType === 'touch' || event.pointerType === 'pen'
      ? event.clientX >= left + width / 2 : event.button === 0 || event.button === 2;
    if (!lookGesture) return;
    api.focus();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    viewport.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopImmediatePropagation();
  }, capture);
  viewport.addEventListener('wheel', event => {
    if (!active || !overScene(event.target) || event.ctrlKey) return;
    const scale = event.deltaMode === 1 ? 3 : event.deltaMode === 2 ? 28 : 0.25;
    zoom(aimFollow + Math.max(-35, Math.min(35, event.deltaY * scale)));
    event.preventDefault();
  }, { passive: false });
  viewport.addEventListener('keyup', event => { if (held.delete(event.key)) event.preventDefault(); });
  viewport.addEventListener('blur', clearInput);
  window.addEventListener('blur', clearInput);
  viewport.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    rotate((event.clientX - drag.x) * 0.007, (drag.y - event.clientY) * 0.006);
    drag.x = event.clientX; drag.y = event.clientY;
    event.preventDefault();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    viewport.addEventListener(type, event => { if (drag?.id === event.pointerId) drag = null; });
  }
  canvas.addEventListener('webglcontextlost', fail);
  return {
    active: () => active,
    rotation: () => active ? yaw * 180 / Math.PI + 90 : 0,
    direction({ x, y }) {
      return active ? { x: -y * Math.cos(yaw) - x * Math.sin(yaw), y: -y * Math.sin(yaw) + x * Math.cos(yaw) } : { x, y };
    },
    advance(elapsed, reducedMotion) {
      if (!active) return false;
      const travel = vehicle();
      if (travel.mounted) {
        const heading = travel.cart.heading;
        aimYaw += lastHeading === undefined ? angleDelta(aimYaw, heading) : angleDelta(lastHeading, heading);
        lastHeading = heading;
      } else lastHeading = undefined;
      for (const key of held) {
        const [x, y] = LOOK_KEYS[key];
        aimYaw += x * 1.9 * elapsed;
        aimPitch = bounded(aimPitch + y * 1.35 * elapsed);
      }
      const nextYaw = reducedMotion ? aimYaw : ease(yaw, aimYaw, elapsed, 24);
      const nextPitch = reducedMotion ? aimPitch : ease(pitch, aimPitch, elapsed, 24);
      const nextFollow = reducedMotion ? aimFollow : ease(follow, aimFollow, elapsed, 12);
      let changed = yaw !== nextYaw || pitch !== nextPitch || follow !== nextFollow;
      yaw = nextYaw;
      pitch = nextPitch;
      follow = nextFollow;
      const target = focusTarget(api.state().player, travel);
      for (const key of ['worldX', 'worldY', 'cameraHeight', 'followScale']) {
        const next = reducedMotion ? target[key] : ease(focus[key], target[key], elapsed, 17);
        changed ||= focus[key] !== next;
        focus[key] = next;
      }
      return changed;
    },
    key(event) {
      if (!active || event.ctrlKey || event.altKey || event.metaKey) return false;
      if (Object.hasOwn(LOOK_KEYS, event.key)) {
        if (!held.has(event.key)) {
          const [x, y] = LOOK_KEYS[event.key];
          rotate(x * 0.045, y * 0.04);
          held.add(event.key);
        }
        return true;
      }
      switch (event.key) {
        case 'v': case 'V': if (!event.repeat) switchCamera(); break;
        case '+': case '=': zoom(aimFollow - 12); break;
        case '-': zoom(aimFollow + 12); break;
        case 'Escape': leave(); break;
        default: return false;
      }
      return true;
    },
    update(player) {
      const site = geometry();
      if (active && (!canUse() || !inArea(site, player, 35))) leave();
      updateEntry(site, player);
      const mounted = active && vehicle().mounted;
      look.hidden = !active || mounted || (site.natural ? !naturalVista(site, player) : distance(site.cliff.lookout, player) > 32);
      if (!look.hidden) {
        const label = site.cliff.lowland ? 'Look over the rim' : 'Look down at the road';
        if (look.textContent !== label) look.textContent = label;
      }
    },
    render({ player, placements, terrain, playerMotion, reducedMotion, gesture }) {
      if (!active) return false;
      const site = geometry();
      if (!site?.cliff) { leave(); return false; }
      try {
        const now = window.performance.now();
        if (now - checkedAt > 500) {
          checkedAt = now;
          const { origin } = site.cliff;
          const rocks = terrain.depthItems({ x: origin.x - 980, y: origin.y - 980, width: 1960, height: 1960 })
            .flatMap(p => p.rock ? [p.rock] : []);
          const record = site.natural ? site : read().rockyEdge;
          const pieces = read().pieces || [];
          const location = site.natural ? site.id : `${record.version}:${record.cliff}`;
          const key = `${location}:${record.seed}:${rocks.map(p => p.id).join(',')}:${placements.map(p => p.id).join(',')}:${JSON.stringify(pieces)}`;
          if (key !== sceneKey) {
            const trees = api.writingTreeAppearance ? placements.map(api.writingTreeAppearance) : placements;
            renderer.build(site, record.seed, trees, rocks, api.worldSeed, pieces);
            sceneKey = key;
          }
        }
        const view = forestCliffCamera(focus, site.cliff, yaw, pitch, follow * focus.followScale);
        const benchFacing = seatedFacing();
        const pose = benchFacing === undefined ? { motion: playerMotion, reducedMotion, gesture }
          : { motion: { ...playerMotion, facingRadians: benchFacing, speed: 0 }, reducedMotion, sitting: true };
        if (!renderer.render(site, player, view, pose,
          { ...vehicle(), elevationAt: p => terrain.elevation(p) }, wholeDock.offsetHeight)) {
          fail();
          return false;
        }
      } catch { fail(); return false; }
      return true;
    },
    leave
  };
}
