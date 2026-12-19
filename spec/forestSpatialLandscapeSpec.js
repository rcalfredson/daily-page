import { createSpatialStudyLandscape, spatialStudyGround } from '../public/js/forest-spatial-study-ground.js';
import { createSpatialStudyState } from '../scripts/lib/forestSpatialStudy.js';
import { spatialBuildProblem } from '../public/js/forest-spatial-construction.js';

describe('spatial study landscape', () => {
  const seed = 'abcdefghijklmnopqrstuvwxyzABCDEF';
  const bounds = { minX: -900, maxX: 1300, minY: -920, maxY: 1250 };

  it('regenerates identical features in the overlap of two render regions', () => {
    const landscape = createSpatialStudyLandscape(seed);
    const next = createSpatialStudyLandscape(seed);
    const shifted = { ...bounds, minX: bounds.minX + 480, maxX: bounds.maxX + 480 };
    const original = landscape.features(bounds);
    const overlap = features => features.filter(p => p.x >= shifted.minX && p.x <= bounds.maxX);
    expect(overlap(original).length).toBeGreaterThan(30);
    expect(overlap(original)).toEqual(overlap(next.features(shifted)));
    expect(original).not.toEqual(createSpatialStudyLandscape('a different seed').features(bounds));
    for (const feature of original) expect(feature.z).toBe(landscape.ground(feature.x, feature.y).z);
  });

  it('keeps the ramp and construction clearing on their original grade', () => {
    const landscape = createSpatialStudyLandscape(seed);
    for (const [x, y] of [[-96, 30], [409, 115], [23, -209], [0, 0]]) {
      expect(landscape.ground(x, y)).toEqual(spatialStudyGround(x, y));
    }
    expect(spatialBuildProblem(createSpatialStudyState(true), landscape.ground, landscape.obstacles())).toBe('');
    expect(landscape.ground(1801, 0)).toBeNull();
    expect(landscape.elevation(1200, 960)).not.toBe(createSpatialStudyLandscape('another seed').elevation(1200, 960));
  });

  it('preserves writing trees and excludes generated trees from their immediate surroundings', () => {
    const tree = createSpatialStudyLandscape(seed).features(bounds).find(p => p.kind === 'tree');
    const writingTree = { id: 'writing-tree', worldX: tree.x, worldY: tree.y, collisionRadius: 10 };
    const landscape = createSpatialStudyLandscape(seed, { writingTrees: [writingTree] });
    expect(landscape.features(bounds).some(p => p.id === tree.id)).toBeFalse();
    expect(landscape.obstacles().find(p => p.id === writingTree.id)).toEqual({
      id: writingTree.id, x: tree.x, y: tree.y, z: tree.z, radius: 10, height: 70
    });
  });
});
