import { createForestSpatialView } from './forest-spatial-view.js';
import { emptySpatialBuild, spatialGeometry } from './forest-spatial-construction.js';
import { coveringCorners } from './forest-structure.js';

const emptyBuild = emptySpatialBuild(0);
const emptyContent = {};

export function createOwnerForestOrbit(api, canvas, { available, plan, readContent, readEntities, readTraveler }) {
  const style = new URLSearchParams(window.location.search).get('treeStyle');
  const treeStyle = ['woodland', 'pixel', 'grove'].includes(style) ? style : 'current';
  let previousRecord, geometry = spatialGeometry(emptyBuild), structure;
  function read() {
    const { record, spatialView, paint } = readContent() ?? emptyContent;
    if (record !== previousRecord) {
      const structures = record?.structures ?? [];
      geometry = spatialGeometry(record?.spatial ?? emptyBuild);
      structure = {
        posts: structures.filter(piece => piece.kind === 'post').map(({ footing, height }) => ({ point: footing, height })),
        coverings: structures.filter(piece => piece.kind === 'covering').map(piece => ({ corners: coveringCorners(structures, piece) }))
      };
      previousRecord = record;
    }
    return spatialView?.() ?? { geometry, paint, record: { revision: record?.revision ?? 0, benches: record?.spatial?.benches ?? [] } };
  }

  return createForestSpatialView(api, canvas, null, read, undefined, {
    ownerAvailable: available,
    ownerPlan: plan,
    ownerScene(bounds, placements) {
      const { terrain } = api.state();
      const inView = p => p.worldX >= bounds.x && p.worldX <= bounds.x + bounds.width
        && p.worldY >= bounds.y && p.worldY <= bounds.y + bounds.height;
      const { trees, markers, plants } = readEntities(bounds, placements.filter(inView));
      const visibleMarkers = markers.filter(inView);
      const { record, home, actors } = readContent() ?? emptyContent;
      const terrainScene = terrain.orbitTerrain(bounds);
      return {
        key: [
          terrainScene.key,
          trees.map(p => [p.id, p.worldX, p.worldY, p.assetKey, p.scale, p.spatial?.version, p.height]),
          visibleMarkers.map(p => [p.objectId, p.worldX, p.worldY, Boolean(p.writingLink)]),
          plants.map(p => [p.plantId, p.worldX, p.worldY, p.stage])
        ],
        treeStyle, trees, markers: visibleMarkers, plants, terrain: terrainScene, home, actors, structure,
        traveler: readTraveler(),
        pieces: record?.pieces
      };
    }
  });
}
