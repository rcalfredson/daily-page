import { createOrbitTouch } from '../public/js/owner-forest-touch.js';

describe('owner forest 3D touch gestures', () => {
  const bounds = { left: 50, width: 300 };
  const point = (pointerId, clientX, clientY = 100) => ({ pointerId, clientX, clientY });
  let touch, drag, zoom, stick;
  beforeEach(() => {
    drag = jasmine.createSpy('drag');
    zoom = jasmine.createSpy('zoom');
    stick = jasmine.createSpy('stick');
    touch = createOrbitTouch({ drag, zoom, stick });
  });

  it('allows taps on either side without moving or looking', () => {
    for (const x of [120, 280]) {
      touch.start(point(1, x), bounds);
      touch.move(point(1, x + 3, 102));
      expect(touch.direction()).toEqual({ x: 0, y: 0 });
      expect(touch.end(1)).toBeTrue();
    }
    expect(drag).not.toHaveBeenCalled();
  });

  it('turns from either half while building and never places on a drag or pinch', () => {
    for (const x of [100, 250]) {
      touch.start(point(1, x), bounds, true);
      touch.move(point(1, x + 40));
      expect(drag).toHaveBeenCalledWith(40, 0, point(1, x + 40));
      expect(touch.end(1)).toBeFalse();
    }
    touch.start(point(1, 100), bounds, true);
    touch.start(point(2, 250), bounds, true);
    touch.move(point(2, 325));
    expect(zoom).toHaveBeenCalledWith(1.5);
    expect(touch.end(1)).toBeFalse();
    expect(touch.end(2)).toBeFalse();
    expect(touch.direction()).toEqual({ x: 0, y: 0 });
  });

  it('keeps each thumb on its original control across the split and after the other lifts', () => {
    touch.start(point(1, 120), bounds);
    touch.move(point(1, 225));
    touch.start(point(2, 280), bounds);
    touch.move(point(2, 170, 110));
    expect(drag).toHaveBeenCalledWith(-110, 10, point(2, 170, 110));
    expect(touch.end(2)).toBeFalse();
    expect(touch.direction()).toEqual({ x: 1, y: 0 });
    touch.move(point(1, 120));
    expect(touch.end(1)).toBeFalse();
    expect(touch.active()).toBeFalse();
    expect(zoom).not.toHaveBeenCalled();
  });

  it('supports looking first and walking second, then cancels both on blur', () => {
    touch.start(point(1, 260), bounds);
    touch.start(point(2, 140), bounds);
    touch.move(point(2, 140, 45));
    touch.move(point(1, 305));
    expect(touch.direction().y).toBe(-1);
    expect(drag).toHaveBeenCalledWith(45, 0, point(1, 305));
    touch.clear();
    expect(touch.direction().y).toBe(0);
    expect(stick).toHaveBeenCalledWith(null);
    expect(touch.end(1)).toBeFalse();
  });

  it('recognizes pinches on one side or across the split and suppresses the trailing touch', () => {
    for (const x of [80, 150, 220]) {
      touch.start(point(1, x), bounds);
      touch.start(point(2, x + 100), bounds);
      touch.move(point(1, x - 20));
      touch.move(point(2, x + 120));
      expect(zoom.calls.allArgs().reduce((scale, [ratio]) => scale * ratio, 1)).toBeCloseTo(1.4);
      expect(touch.end(1)).toBeFalse();
      touch.move(point(2, 30));
      expect(touch.direction()).toEqual({ x: 0, y: 0 });
      expect(touch.end(2)).toBeFalse();
      expect(drag).not.toHaveBeenCalled();
      zoom.calls.reset();
    }
  });
});
