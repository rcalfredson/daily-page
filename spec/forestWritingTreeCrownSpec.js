import { paintCrownClusters } from '../public/js/forest-writing-tree-crown.js';

describe('pixel writing tree crowns', () => {
  function faces(sprays) {
    const result = [];
    const model = { quad: (a, b, c, d) => result.push([a, b, c, d]) };
    paintCrownClusters(model, (...point) => point, sprays, [], 70, false);
    return result;
  }

  it('shares corners and drops interior faces even where dense foliage meets sparse foliage', () => {
    // The first spray also adds an inner tier at y=4, snapping to y=7.
    const mesh = faces([[0, 0, 0], [0, 0, 0], [0, 0, 0], [7, 0, 0]]);
    expect(mesh.length).toBe(3 * 6 - 2 * 2);
    for (const axis of [0, 1]) {
      const seam = mesh.filter(face => face.every(p => p[axis] === 3.5));
      // Only the exposed side of the third cube remains on this plane.
      expect(seam.length).toBe(1);
      expect(seam[0].every(p => p[1 - axis] >= 3.5)).toBeTrue();
    }
  });

  it('keeps adjacent stepped highlights and block faces free of coplanar overlap', () => {
    const mesh = faces([[0, 0, 0], [7, 7, 0], [7, 7, 0], [0, 7, 0], [0, 7, 7], [0, 7, 7]]);
    const boxes = mesh.map(face => [0, 1, 2].map(axis => {
      const values = face.map(p => p[axis]);
      return [Math.min(...values), Math.max(...values)];
    }));
    for (const [i, box] of boxes.entries()) {
      const normal = box.findIndex(([lo, hi]) => lo === hi);
      for (const other of boxes.slice(i + 1)) {
        if (other[normal][0] !== box[normal][0] || other[normal][1] !== box[normal][1]) continue;
        expect(box.some(([lo, hi], axis) => axis !== normal &&
          (hi <= other[axis][0] || lo >= other[axis][1]))).toBeTrue();
      }
    }
  });
});
