import { CLIFF_FOLLOW_DISTANCE, createCliffRenderer, forestCliffCamera } from './forest-cliff-renderer.js';
import { rockyCliffHeight, rockyCliffOverlaps } from './forest-rocky-cliff.js';

const distance = (p, player) => Math.hypot(p.x - player.worldX, p.y - player.worldY);
const bounded = pitch => Math.max(-1.22, Math.min(1.22, pitch));
const LOOK_KEYS = Object.freeze({ '[': [-1, 0], ']': [1, 0], PageUp: [0, 1], PageDown: [0, -1] });

function ease(current, target, elapsed, rate) {
  return Math.abs(current - target) < 0.001 ? target
    : current + (target - current) * (1 - Math.exp(-elapsed * rate));
}

export function createCliffView({ api, dock, geometry, canUse, read, say, cart }) {
  const viewport = dock.closest('[data-owner-forest-viewport]');
  const wholeDock = dock.closest('[data-owner-forest-dock]') || dock;
  const canvas = document.createElement('canvas');
  canvas.className = 'forest-cliff-viewport';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  viewport.querySelector('[data-owner-forest-canvas]').after(canvas);
  const controls = document.createElement('div');
  controls.className = 'forest-cliff-controls';
  controls.hidden = true;
  const button = (name, action, parent = controls) => {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = name;
    control.addEventListener('click', () => { action(); api.focus(); });
    parent.append(control);
    return control;
  };
  const activate = button('Explore Rocky Edge in 3D', () => enter(), dock);
  activate.hidden = true;
  const perspective = button('First person', () => switchCamera());
  button('Top-down view', () => leave());
  const look = button('Look down at the road', () => viewRoad());
  look.hidden = true;
  const arrows = document.createElement('div');
  arrows.className = 'forest-cliff-look';
  for (const [symbol, label, x, y] of [['↶', 'Turn left', -0.26, 0], ['↷', 'Turn right', 0.26, 0],
    ['↑', 'Look up', 0, 0.17], ['↓', 'Look down', 0, -0.17]]) {
    button(symbol, () => rotate(x, y), arrows).setAttribute('aria-label', label);
  }
  controls.append(arrows);
  dock.append(controls);

  let renderer, yaw = 0, pitch = 0, follow = CLIFF_FOLLOW_DISTANCE;
  let aimYaw = 0, aimPitch = 0, aimFollow = follow;
  let active = false, unavailable = false;
  const held = new Set();
  let sceneKey = '', drag, checkedAt = -Infinity;
  const inArea = (site, player, margin = 0) => Boolean(site?.cliff)
    && (rockyCliffOverlaps(site.cliff, { ...player, radius: 110 + margin })
      || site.walk.some(p => distance(p, player) < 126 + margin));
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
  function viewRoad() {
    const edge = geometry(), { player } = api.state();
    if (!active || !edge?.cliff) return;
    const bearing = Math.atan2(edge.bay.y - player.worldY, edge.bay.x - player.worldX);
    aimYaw = yaw + Math.atan2(Math.sin(bearing - yaw), Math.cos(bearing - yaw));
    aimPitch = bounded(-Math.atan2(rockyCliffHeight(edge.cliff, player) + 26 + aimFollow / 6, distance(edge.bay, player)));
    api.requestRender();
  }
  function leave() {
    if (!active) return;
    active = false;
    clearInput();
    canvas.hidden = true;
    delete viewport.dataset.cliffView;
    controls.hidden = true;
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
    const facing = distance(site.cliff.origin, player) >= 105 ? site.cliff.origin : site.cliff.lookout;
    aimYaw = yaw = Math.atan2(facing.y - player.worldY, facing.x - player.worldX);
    aimPitch = pitch = -0.27;
    follow = aimFollow;
    active = true;
    checkedAt = -Infinity;
    canvas.hidden = false;
    viewport.dataset.cliffView = 'true';
    controls.hidden = false;
    activate.hidden = true;
    say(window.matchMedia?.('(pointer: coarse)').matches
      ? 'Drag on the left to walk and on the right to look around.'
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
      for (const key of held) {
        const [x, y] = LOOK_KEYS[key];
        aimYaw += x * 1.9 * elapsed;
        aimPitch = bounded(aimPitch + y * 1.35 * elapsed);
      }
      const nextYaw = reducedMotion ? aimYaw : ease(yaw, aimYaw, elapsed, 24);
      const nextPitch = reducedMotion ? aimPitch : ease(pitch, aimPitch, elapsed, 24);
      const nextFollow = reducedMotion ? aimFollow : ease(follow, aimFollow, elapsed, 12);
      const changed = yaw !== nextYaw || pitch !== nextPitch || follow !== nextFollow;
      yaw = nextYaw;
      pitch = nextPitch;
      follow = nextFollow;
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
      activate.hidden = active || unavailable || !canUse() || !inArea(site, player);
      look.hidden = !active || distance(site.cliff.lookout, player) > 32;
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
          const record = read().rockyEdge;
          const key = `${record.seed}:${record.cliff}:${rocks.map(p => p.id).join(',')}:${placements.map(p => p.id).join(',')}`;
          if (key !== sceneKey) {
            renderer.build(site, record.seed, placements, rocks);
            sceneKey = key;
          }
        }
        const view = forestCliffCamera(player, site.cliff, yaw, pitch, follow);
        if (!renderer.render(site, player, view, { motion: playerMotion, reducedMotion, gesture },
          cart(), wholeDock.offsetHeight)) {
          fail();
          return false;
        }
      } catch { fail(); return false; }
      return true;
    },
    leave
  };
}
