import { rampLayout } from './forest-ramp.js';
import { spatialGroundHit, spatialTargetAt } from './forest-spatial-view.js';
import { SPATIAL_MAX_SPAN, timberWithinReach } from './forest-spatial-construction.js';

const point = ({ x, y, z }) => ({ x, y, z: Math.round(z) });
const run = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const above = (p, rise) => point({ ...p, z: p.z + rise });
export function liftedTimberEdit(start, end, player) {
  if (!timberWithinReach(start, end, player)) return { problem: 'Walk closer to the timber.' };
  const id = 'preview';
  if (start.id && end.id) return { id, action: 'connect', ends: [start.id, end.id] };
  if (start.id || end.id) {
    const free = start.id ? end : start;
    return { id, action: 'extend', from: start.id || end.id, point: point(free), grounded: Boolean(free.grounded) };
  }
  if (!run(start, end)) return { id, action: 'establish', point: point(start), height: end.z - Math.round(start.z) };
  return { id, action: end.grounded ? 'lay' : 'incline', start: point(start), point: point(end) };
}

// Continue a free end along its incoming line, stopping at terrain.
export function continuation(start, members, ground) {
  const links = members.filter(m => m.ends.includes(start.id));
  if (links.length !== 1) return null;
  const m = links[0], other = m.from.id === start.id ? m.to : m.from;
  const distance = Math.hypot(start.x - other.x, start.y - other.y, start.z - other.z);
  const at = t => ({ x: start.x + (start.x - other.x) * t, y: start.y + (start.y - other.y) * t,
    z: start.z + (start.z - other.z) * t });
  const scale = Math.min(1, 188 / distance);
  const tip = at(scale);
  if (start.grounded && other.grounded) return { ...tip, z: ground(tip.x, tip.y)?.z ?? tip.z, grounded: true };
  if (tip.z <= (ground(tip.x, tip.y)?.z ?? -Infinity)) {
    let low = 0, high = scale;
    for (let i = 0; i < 16; i++) {
      const mid = (low + high) / 2, p = at(mid);
      if (p.z > ground(p.x, p.y)?.z) low = mid;
      else high = mid;
    }
    if (high * distance < 12) return null;
    const p = at(high);
    return { ...p, z: ground(p.x, p.y)?.z ?? p.z, grounded: true };
  }
  return point(tip);
}

export function createTimberPrototype({ tools, canvas, screen, geometry, player, ground, active, refresh, line, ring, place }) {
  const bar = tools.querySelector('[data-space-confirm]').parentElement;
  const buttons = ['Beam', 'Ramp'].map(label => {
    const button = document.createElement('button');
    button.type = 'button';
    button.innerHTML = label === 'Beam'
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17 17 4l3 3L7 20Z"/></svg> Beam'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 19 15 6h7v13Z M15 7v12"/></svg> Ramp';
    button.dataset.shape = label;
    button.hidden = true;
    button.onclick = () => {
      if (!active() || kind === label) return;
      const keep = start?.id && !start.grounded ? start : null;
      clear(label);
      start = keep;
      refresh();
    };
    return button;
  });
  bar.prepend(...buttons);
  let kind, start, tip, post, drag, notice;
  function clear(tool = 'Beam') {
    kind = tool;
    start = tip = drag = null;
    post = false;
    notice = '';
  }
  clear();
  const ramp = () => kind === 'Ramp';
  const near = (view, cursor, p) => {
    const q = p && view.project(p);
    return q && run(cursor, q) <= 23;
  };
  function guide() {
    return !ramp() && start?.id ? continuation(start, geometry().members, ground) : null;
  }
  function joint(view, cursor, except) {
    const from = player();
    const candidates = [...geometry().joints.values()].filter(p => p.id !== except?.id && (!ramp() || !p.grounded)
      && timberWithinReach(except || p, p, from)).map(point => ({ point, id: point.id }));
    return spatialTargetAt(view, cursor, candidates, 22)?.point;
  }
  function land(view, cursor) {
    const p = spatialGroundHit(view.ray(cursor), ground, player().z);
    if (!p) return null;
    const x = Math.round(p.x), y = Math.round(p.y);
    const sample = ground(x, y);
    return sample && { x, y, z: sample.z, grounded: true };
  }
  function aim(event) {
    const view = screen(), cursor = view.pointer(event);
    const straight = guide();
    tip = !ramp() && joint(view, cursor, start) || (near(view, cursor, straight) ? straight : land(view, cursor));
    notice = tip ? '' : 'Point at visible ground or switch to Plan.';
    refresh();
  }
  // Own gestures begun on a joint or a draft. A tap on grass grows a post.
  // Dragging between two points instead lays a beam along the ground.
  canvas.addEventListener('pointerdown', event => {
    if (!active() || drag || event.button !== 0 || !event.isPrimary) return;
    const view = screen(), cursor = view.pointer(event);
    const saved = { start, tip, post };
    const handle = near(view, cursor, tip);
    const base = !handle && post && near(view, cursor, start);
    notice = '';
    if (!start) {
      start = joint(view, cursor) || (!ramp() && land(view, cursor));
      if (!start || !timberWithinReach(start, start, player())) {
        start = null;
        notice = ramp() ? 'Pick a nearby high joint.' : 'Move closer to the start.';
      }
    }
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, handle, base, saved, moved: false };
    canvas.setPointerCapture(event.pointerId);
    event.stopPropagation();
    event.preventDefault();
    refresh();
  });
  function move(event) {
    if (!active() || !start || drag?.id !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    drag.moved = true;
    if (drag.base) {
      const view = screen(), p = land(view, view.pointer(event));
      if (p) {
        start = p;
        notice = '';
        refresh();
      }
    } else if (drag.handle && post) {
      const height = drag.saved.tip.z - Math.round(drag.saved.start.z) + Math.round((drag.y - event.clientY) / 2);
      tip = above({ ...tip, z: start.z }, Math.max(24, Math.min(84, height)));
      refresh();
    } else {
      post = false;
      aim(event);
    }
  }
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    move(event);
    const gesture = drag;
    drag = null;
    if (!active() || !start || gesture.moved) return;
    if (gesture.handle) { place(); return; }
    if (gesture.base) return;
    if (gesture.saved.start) { post = false; aim(event); }
    else if (!start.id) { post = true; tip = above(start, 48); }
    refresh();
  });
  canvas.addEventListener('lostpointercapture', event => {
    if (drag?.id !== event.pointerId) return;
    ({ start, tip, post } = drag.saved);
    drag = null;
    refresh();
  });
  function command() {
    if (!tip) return null;
    for (const p of [start, tip]) {
      if (!p.id) continue;
      const current = geometry().joints.get(p.id);
      if (!current || current.z !== p.z || run(current, p)) return { problem: 'A joint changed. Pick it again.' };
    }
    if (!ramp()) return liftedTimberEdit(start, tip, player());
    if (!timberWithinReach(start, tip, player())) return { problem: 'Walk closer to the ramp.' };
    return { action: 'ramp', id: 'preview', from: start.id, point: point(tip) };
  }
  function hint() {
    if (notice) return notice;
    if (tip) return post ? 'Pull the top up or the foot sideways. Tap the top to build.'
      : 'Drag the ring to move it. Tap it to build.';
    if (ramp()) return start ? 'Pick where to step on.' : 'Drag from a high joint to the grass.';
    if (start) return guide() ? 'Tap the dashed end to continue, or pick a new end.' : 'Pick the other end.';
    return 'Tap grass for a post. Drag to join two points.';
  }
  function paint(ctx, view, ink) {
    const from = player();
    if (!tip) {
      for (const p of geometry().joints.values()) {
        if (p.id !== start?.id && (!ramp() || !p.grounded && !start) && timberWithinReach(start || p, p, from)
          && !view.occluded(p)) ring(ctx, view, p, '#ffedb0', 7);
      }
      const straight = guide();
      if (straight) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        line(ctx, view, start, straight, '#ffedb0', 4);
        ring(ctx, view, straight, '#ffedb0', 11);
        ctx.restore();
      }
    }
    if (start) ring(ctx, view, start, '#fff3bd', post ? 13 : 9);
    if (!tip) return;
    const layout = ramp() ? rampLayout(start, point(tip), SPATIAL_MAX_SPAN) : {};
    if (layout.panels) {
      ctx.save();
      for (const face of layout.panels) {
        const corners = face.map(p => view.project(p));
        if (!corners.every(Boolean)) continue;
        ctx.beginPath();
        for (const p of corners) ctx.lineTo(p.x, p.y);
        ctx.closePath();
        ctx.fillStyle = ink + 'aa';
        ctx.fill();
        ctx.strokeStyle = '#57391e';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }
    for (const [a,b] of layout.rails || [[start, tip]]) {
      line(ctx, view, a, b, '#382e22', 7);
      line(ctx, view, a, b, ink, 4);
    }
    ring(ctx, view, tip, ink, 13);
    ring(ctx, view, tip, ink, 6);
  }
  return {
    command, hint, paint, clear, reset: () => clear(kind),
    origin: () => start, pinned: () => Boolean(tip),
    update(visible, blocked) {
      tools.toggleAttribute('data-lifting', visible);
      for (const b of buttons) {
        b.hidden = !visible;
        b.disabled = blocked;
        b.setAttribute('aria-pressed', String(b.dataset.shape === kind));
      }
    },
    placed() { clear(kind); }
  };
}
