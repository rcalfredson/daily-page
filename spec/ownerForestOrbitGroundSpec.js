import { spatialPanel } from '../public/js/forest-spatial-panels.js';
import { square } from '../public/js/forest-play-build.js';
import { buildOwnerOrbitGroundTile, ownerGroundContext, ownerOrbitGroundWindow } from '../public/js/owner-forest-orbit-ground.js';

const empty = { terrain: { streams: [], bridges: [] } };
const build = (tile, seed, owner = empty) =>
  buildOwnerOrbitGroundTile(tile, seed, () => 0, ownerGroundContext(tile, owner));

describe('world-anchored owner orbit ground', () => {
  it('clears meadow plants only where a deck reaches them and restores them on removal', () => {
    const tile = { x: 0, y: 0 };
    const deck = z => spatialPanel('play/deck', square({ x: 240, y: 240, z }));
    const context = panels => ownerGroundContext(tile, empty, panels);
    const plants = panels => buildOwnerOrbitGroundTile(tile, 'owner-orbit', () => 0, context(panels)).plantCount;
    const low = [deck(.25)], high = [deck(48)];
    const before = plants([]);
    expect(plants(low)).toBeLessThan(before);
    expect(plants(low)).toBeGreaterThan(0);
    expect(plants(high)).toBe(before);
    expect(context(low).key).not.toBe(context(high).key);
    expect(context(low).key).not.toBe(context([]).key);
    expect(context([spatialPanel('play/remote', square({ x: 720, y: 240, z: 0 }))]).key).toBe(context([]).key);
    expect(plants([])).toBe(before);
  });

  it('reuses the overlapping tiles across a signed origin shift', () => {
    const west = ownerOrbitGroundWindow({ worldX: -1, worldY: 30 });
    const east = ownerOrbitGroundWindow({ worldX: 1, worldY: 30 });
    expect(west.origin).toEqual({ x: -480, y: 0 });
    expect(east.origin).toEqual({ x: 0, y: 0 });
    expect(east.tiles.length).toBe(25);
    expect(east.tiles.filter(tile => west.tiles.some(p => p.x === tile.x && p.y === tile.y)).length).toBe(20);
  });

  it('matches height and pigment on both sides of the same tile seam', () => {
    const height = ({ worldX, worldY }) => worldX / 4 + worldY / 8;
    const west = { x: -480, y: 0 }, east = { x: 0, y: 0 };
    const atSeam = tile => {
      const { vertices, count } = buildOwnerOrbitGroundTile(tile, 'owner-orbit', height, ownerGroundContext(tile, empty));
      const mesh = vertices.subarray(0, count * 6);
      const samples = new Map();
      for (let i = 0; i < mesh.length; i += 6) {
        if (tile.x + mesh[i] === 0) samples.set(mesh[i + 2], [mesh[i + 1], ...mesh.slice(i + 3, i + 6)]);
      }
      return samples;
    };
    expect(atSeam(west).size).toBe(21);
    expect(atSeam(west)).toEqual(atSeam(east));
  });

  it('regenerates a bounded meadow at distant signed coordinates', () => {
    const tile = { x: -480000000, y: 960000000 };
    const { vertices, count, plantCount } = build(tile, 'fern');
    expect(plantCount).toBeGreaterThan(0);
    expect(plantCount).toBeLessThanOrEqual(20 * 20 * 5 * 21);
    expect(vertices.length).toBe(count * 6 + plantCount * 7);
    expect(vertices.every(Number.isFinite)).toBeTrue();
    const same = build(tile, 'fern').vertices;
    expect(vertices.every((v, i) => v === same[i])).toBeTrue();
    expect(build(tile, 'heather').vertices[3]).not.toEqual(vertices[3]);
  });

  it('keeps the bank, water and home clear while planting adjacent ground', () => {
    const tile = { x: 0, y: 0 };
    const pool = [{ x: -100, y: -100 }, { x: 200, y: -100 }, { x: 200, y: 600 }, { x: -100, y: 600 }];
    const owner = {
      terrain: { streams: [{ id: 'pool', waterPolygons: [pool] }], bridges: [] },
      home: { minX: 355, maxX: 500, minY: 0, maxY: 480 }
    };
    const { vertices, count, plantCount } = build(tile, 'fern', owner);
    expect(plantCount).toBeGreaterThan(0);
    for (let i = count * 6; i < vertices.length; i += 7) {
      expect(vertices[i]).toBeGreaterThan(200);
      expect(vertices[i]).toBeLessThan(359);
    }
    expect(ownerGroundContext(tile, owner).water.distance(213, 2)).toBe(13);
  });
});
