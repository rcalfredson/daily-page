// Explicit dispatch keeps generation 3 immutable for previously activated worlds.
import { queryTerrainProof, sampleTerrainProof, terrainProofMovementAllowed, buildTerrainProofProtections }
  from './owner-forest-terrain.js';
import { queryRegionalTerrain, sampleRegionalTerrain, regionalMovementAllowed, buildRegionalProtections }
  from './owner-forest-terrain-regional.js';
import { hasRegionalRelief } from './owner-forest-relief.js';
import { rockyCliffHeight } from './forest-rocky-cliff.js';
import { FOREST_BRIDGE_DEFINITION_ID, forestBridgeProfileHeight } from './forest-bridges.js';
export const isRegionalTerrain = version => version === 4 || hasRegionalRelief(version);
export function queryOwnerTerrain({ generationVersion = 3, ...args }) {
  if (generationVersion === 3) return queryTerrainProof(args);
  if (isRegionalTerrain(generationVersion)) return queryRegionalTerrain({ ...args, generationVersion });
  throw new Error('Unsupported terrain generation.');
}
export const sampleOwnerTerrain = (scene, p, radius) => isRegionalTerrain(scene.generationVersion)
  ? sampleRegionalTerrain(scene, p, radius) : sampleTerrainProof(scene, p, radius);
export function ownerTerrainReliefHeight(p, relief) {
  return rockyCliffHeight(relief?.near(p)?.cliff, { worldX: p.x, worldY: p.y });
}
export function ownerTerrainSurfaceHeight(p, bridge, relief) {
  if (!bridge) return ownerTerrainReliefHeight(p, relief);
  const along = (p.x - bridge.x) * bridge.ux + (p.y - bridge.y) * bridge.uy;
  return forestBridgeProfileHeight({ definitionId: FOREST_BRIDGE_DEFINITION_ID, halfLength: bridge.halfLength,
    maximumElevationPixels: 16 }, along);
}
export const ownerTerrainMovementAllowed = (scene, from, to, radius) => isRegionalTerrain(scene.generationVersion)
  ? regionalMovementAllowed(scene, from, to, radius) : terrainProofMovementAllowed(scene, from, to, radius);
export const buildOwnerTerrainProtections = (records, generationVersion) => isRegionalTerrain(generationVersion)
  ? buildRegionalProtections(records) : buildTerrainProofProtections(records);
