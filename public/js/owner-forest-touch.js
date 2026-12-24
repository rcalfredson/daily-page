import { forestTouchGestureIntent, touchMovement } from './forest-scene-math.js';

// Each thumb owns its original role until release, even across the midpoint.
// Two fingers on one side can pinch. Across the split, distinguish a pinch
// from independent thumbs by their initial motion along the line joining them.
export function createOrbitTouch({ drag, zoom, stick }) {
  const fingers = new Map();
  let walker, pair, spacing;
  const span = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const dragged = distance => forestTouchGestureIntent(distance) === 'drag';

  function start(event, bounds, lookOnly = false) {
    if (fingers.size >= 2 || pair === 'released') return false;
    const { clientX: x, clientY: y } = event;
    const finger = { x, y, startX: x, startY: y, walking: !lookOnly && x <= bounds.left + bounds.width / 2 };
    const [first] = fingers.values();
    if (first) {
      first.multi = finger.multi = true;
      spacing = span(first, finger);
      if (first.walking === finger.walking || spacing === 0) pair = 'pinch';
      else pair = first.dragging ? 'dual' : 'pending';
    }
    fingers.set(event.pointerId, finger);
    if (finger.walking && !walker) walker = finger;
    if (pair === 'pinch') stick(null);
    return true;
  }

  function move(event) {
    const finger = fingers.get(event.pointerId);
    if (!finger || pair === 'released') return;
    const previousX = finger.dragging ? finger.x : finger.startX;
    const previousY = finger.dragging ? finger.y : finger.startY;
    finger.x = event.clientX;
    finger.y = event.clientY;
    const dx = finger.x - finger.startX, dy = finger.y - finger.startY;
    if (pair === 'pending' || pair === 'pinch') {
      const [a, b] = fingers.values();
      const distance = span(a, b);
      if (pair === 'pending') {
        const ux = (b.startX - a.startX) / spacing, uy = (b.startY - a.startY) / spacing;
        const along = p => (p.x - p.startX) * ux + (p.y - p.startY) * uy;
        const travel = p => Math.hypot(p.x - p.startX, p.y - p.startY);
        const radial = p => Math.abs(along(p)) > travel(p) * 0.7;
        // Pointer moves arrive one finger at a time. Give the other finger
        // its first sample before committing a radial motion to either role.
        const other = finger === a ? b : a;
        if (radial(finger) && !travel(other) && !finger.moved) {
          finger.moved = true;
          return;
        }
        if (radial(a) && radial(b) && along(a) * along(b) < 0 && dragged(Math.abs(distance - spacing))) {
          pair = 'pinch';
        } else if (dragged(travel(finger))) pair = 'dual';
        else return;
      }
      if (pair === 'pinch') {
        if (distance > 0 && spacing > 0) zoom(distance / spacing);
        spacing = distance;
        return;
      }
    }
    if (!finger.dragging && !dragged(Math.hypot(dx, dy))) return;
    finger.dragging = true;
    if (finger.walking) stick(finger);
    else drag(finger.x - previousX, finger.y - previousY, event);
  }

  function end(id) {
    const finger = fingers.get(id);
    if (!finger) return false;
    fingers.delete(id);
    if (finger === walker) {
      walker = null;
      stick(null);
    }
    pair = pair === 'pinch' && fingers.size ? 'released' : null;
    return !finger.multi && !finger.dragging;
  }

  return {
    start, move, end,
    has: id => fingers.has(id),
    active: () => fingers.size > 0,
    direction: () => walker?.dragging && pair !== 'pinch' && pair !== 'released'
      ? touchMovement(walker.x - walker.startX, walker.y - walker.startY) : { x: 0, y: 0 },
    clear() {
      fingers.clear();
      walker = pair = null;
      stick(null);
    }
  };
}
