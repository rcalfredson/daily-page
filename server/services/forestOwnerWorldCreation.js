import { requireForestProgression } from './forestReleasePolicy.js';
import crypto from 'node:crypto';
import ForestTerrainProtection from '../db/models/ForestTerrainProtection.js';
import { forestSpatialDevelopmentEnabled } from './forestHomesteadAvailability.js';
import { FOREST_OWNER_GROVE_PLACEMENT_VERSION } from './forestOwnerGrovePlacement.js';
import { FOREST_OWNER_ENVIRONMENT_POLICY_VERSION, FOREST_OWNER_ENVIRONMENT_SCHEMA_VERSION,
  FOREST_OWNER_WORLD_GENERATION_VERSION } from './forestOwnerEnvironmentResolver.js';
import { ForestOwnerTerrainError } from './forestOwnerTerrain.js';
import { ESCARPMENT_GENERATION } from '../../public/js/owner-forest-relief.js';
import { ownerTerrainAccessBounds } from '../../public/js/owner-forest-terrain-access.js';
import { ownerTerrainMovementAllowed, queryOwnerTerrain } from '../../public/js/owner-forest-terrain-authority.js';

const entrance = { id: 'entrance', x: 0, y: 0, radius: 80 };
export const generateForestWorldSeed = () => crypto.randomBytes(32).toString('base64url');

// A new world has one protected place and no trees to route around. Certify the
// generator's straight exit with normal walking checks before publishing the seed.
function spatialSeed(generateSeed) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const seed = generateSeed();
    const query = bounds => queryOwnerTerrain({ seed, generationVersion: ESCARPMENT_GENERATION,
      records: [entrance], bounds });
    const origin = query({ minX: 0, maxX: 0, minY: 0, maxY: 0 });
    // A dry starting region is valid geography, but poor for testing water and bridges.
    if (!origin.features[0].stream) continue;
    const [start] = origin.protections;
    const scene = query(ownerTerrainAccessBounds(start));
    const end = start.accessEnd;
    const steps = Math.ceil(Math.hypot(end.x, end.y) / 256);
    let previous = start;
    for (let i = 1; i <= steps; i++) {
      const point = { x: end.x * i / steps, y: end.y * i / steps };
      if (!ownerTerrainMovementAllowed(scene, previous, point, 11)) break;
      if (i === steps) return seed;
      previous = point;
    }
  }
  throw new ForestOwnerTerrainError('FOREST_TERRAIN_ACCESS_UNAVAILABLE');
}

// Both entry paths call this only after an absent-world read under the owner
// fence. The world and its entrance must commit in the same transaction.
export async function createForestOwnerWorld({ ownerUserId, session, WorldModel,
  ProtectionModel = ForestTerrainProtection, generateUuid = crypto.randomUUID,
  generateWorldSeed = generateForestWorldSeed, environment = process.env }) {
  requireForestProgression(ownerUserId);
  const spatial = WorldModel.db?.name === 'daily-page-test' && forestSpatialDevelopmentEnabled(ownerUserId, environment);
  const forestId = generateUuid();
  const terrain = spatial ? { schemaVersion: 1, generationVersion: ESCARPMENT_GENERATION,
    activationId: generateUuid(), revision: 1, state: 'active', phase: 'ready', cursor: null } : null;
  const [created] = await WorldModel.create([{
    forestId, ownerUserId, worldRole: 'primary', status: 'active',
    worldSeed: spatial ? spatialSeed(generateWorldSeed) : generateWorldSeed(),
    placementPolicyVersion: FOREST_OWNER_GROVE_PLACEMENT_VERSION,
    nextCandidateSlot: 0, placementRevision: 1,
    environmentPolicyVersion: FOREST_OWNER_ENVIRONMENT_POLICY_VERSION,
    environmentSchemaVersion: FOREST_OWNER_ENVIRONMENT_SCHEMA_VERSION,
    worldGenerationVersion: FOREST_OWNER_WORLD_GENERATION_VERSION,
    ...(terrain ? { terrain } : {})
  }], { session });
  if (terrain) {
    await ProtectionModel.create([{ ownerUserId, forestId, schemaVersion: 1, activationId: terrain.activationId,
      sourceKey: entrance.id, x: entrance.x, y: entrance.y, radius: entrance.radius, districtX: 0, districtY: 0 }], { session });
  }
  return created.toObject ? created.toObject() : created;
}
