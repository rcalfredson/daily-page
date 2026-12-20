import { buildOwnerOrbitGroundTile, ownerOrbitGroundWindow } from '../public/js/owner-forest-orbit-ground.js';

describe('world-anchored owner orbit ground', () => {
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
      const mesh = buildOwnerOrbitGroundTile(tile, 'owner-orbit', height);
      const samples = new Map();
      for (let i = 0; i < mesh.length; i += 6) {
        if (tile.x + mesh[i] === 0) samples.set(mesh[i + 2], [mesh[i + 1], ...mesh.slice(i + 3, i + 6)]);
      }
      return samples;
    };
    expect(atSeam(west).size).toBe(21);
    expect(atSeam(west)).toEqual(atSeam(east));
  });
});
