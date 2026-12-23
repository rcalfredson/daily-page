import ForestOwnerWorld from '../server/db/models/ForestOwnerWorld.js';
import ForestTerrainProtection from '../server/db/models/ForestTerrainProtection.js';
import { createForestOwnerWorld } from '../server/services/forestOwnerWorldCreation.js';
import { forestTerrainDescriptor } from '../server/services/forestOwnerTerrainRegion.js';
import { queryOwnerTerrain, sampleOwnerTerrain } from '../public/js/owner-forest-terrain-authority.js';

const ownerUserId = '507f1f77bcf86cd799439011';
const environment = { NODE_ENV: 'development', USE_PRODUCTION_DB: 'false',
  FOREST_HOMESTEAD_DEV_OWNER_IDS: ownerUserId, FOREST_SPATIAL_DEV: 'true' };
const seed = 'abcdefghijklmnopqrstuvwxyzABCDEF';
const drySeed = '6a5e3da7-0691-45bf-b296-3b3e9999cbe7';

function setup(name = 'daily-page-test') {
  const WorldModel = { db: { name }, create: jasmine.createSpy('world').and.callFake(async ([value]) => {
    const document = new ForestOwnerWorld(value);
    await document.validate();
    return [document];
  }) };
  const ProtectionModel = { create: jasmine.createSpy('protection').and.callFake(async ([value]) =>
    new ForestTerrainProtection(value).validate()) };
  return { WorldModel, ProtectionModel, ownerUserId, session: {}, environment, generateWorldSeed: () => seed };
}

describe('fresh owner world terrain', () => {
  it('commits the ready descriptor and just the entrance under the same owner transaction', async () => {
    const options = setup();
    const generateWorldSeed = jasmine.createSpy('seed').and.returnValues(drySeed, seed);
    const world = await createForestOwnerWorld({ ...options, generateWorldSeed });
    expect(world.worldSeed).toBe(seed);
    expect(world.nextCandidateSlot).toBe(0);
    expect(world.terrain).toEqual(jasmine.objectContaining({ generationVersion: 6, phase: 'ready', state: 'active' }));
    expect(forestTerrainDescriptor(world).token).toBe(world.terrain.activationId + ':1');
    expect(options.WorldModel.create.calls.first().args[1].session).toBe(options.session);
    const entrance = { id: 'entrance', x: 0, y: 0, radius: 80 };
    expect(options.ProtectionModel.create).toHaveBeenCalledOnceWith([{
      schemaVersion: 1, ownerUserId, forestId: world.forestId, activationId: world.terrain.activationId,
      sourceKey: entrance.id, x: 0, y: 0, radius: 80, districtX: 0, districtY: 0
    }], { session: options.session });
    const scene = queryOwnerTerrain({ seed, generationVersion: world.terrain.generationVersion,
      bounds: { minX: 0, maxX: 0, minY: 0, maxY: 0 }, records: [entrance] });
    expect(scene.features[0].bridges.length).toBeGreaterThan(0);
    expect(sampleOwnerTerrain(scene, entrance, 11).walkable).toBeTrue();
  });

  it('leaves the normal creation path unchanged outside spatial development on the test database', async () => {
    for (const [name, flags] of [['daily-page', {}], ['daily-page-staging', {}],
      [undefined, { NODE_ENV: 'production' }], [undefined, { USE_PRODUCTION_DB: 'true' }],
      [undefined, { FOREST_HOMESTEAD_DEV_OWNER_IDS: '' }], [undefined, { FOREST_SPATIAL_DEV: 'false' }]]) {
      const options = setup(name);
      const world = await createForestOwnerWorld({ ...options, environment: { ...environment, ...flags } });
      expect(world.terrain).toBeUndefined();
      expect(options.ProtectionModel.create).not.toHaveBeenCalled();
    }
  });

  it('propagates a failed entrance write to abort the transaction', async () => {
    const options = setup();
    options.ProtectionModel.create.and.rejectWith(new Error('entrance failed'));
    await expectAsync(createForestOwnerWorld(options)).toBeRejectedWithError('entrance failed');
  });
});
