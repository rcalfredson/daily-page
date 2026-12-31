import { createForestReleasePolicy } from '../server/services/forestReleasePolicy.js';

const owner = '507f1f77bcf86cd799439011';
const other = '507f1f77bcf86cd799439012';
const policy = (stage, ids) => createForestReleasePolicy({
  FOREST_RELEASE_STAGE: stage, FOREST_DEVELOPMENT_OWNER_IDS: ids,
  FOREST_HOMESTEAD_DEV_OWNER_IDS: other, FOREST_SPATIAL_DEV: 'true'
});

describe('Forest release policy', () => {
  it('uses only exact owner IDs and deduplicates a valid list', () => {
    const release = policy('development', ` ${owner}, ${owner} `);
    expect(release.progressionOwnerIds).toEqual([owner]);
    expect(release.canPlay(owner)).toBeTrue();
    expect(release.canProgress(owner)).toBeTrue();
    for (const invalid of [undefined, other, { id: owner }, [owner], 'admin', '']) {
      expect(release.canPlay(invalid)).toBeFalse();
      expect(release.canProgress(invalid)).toBeFalse();
    }
  });

  it('closes the entire policy on missing, malformed or unimplemented configuration', () => {
    const stages = [undefined, '', 'development ', 'closed-alpha', 'public-preview',
      'general-availability', 'production', 'Development'];
    const lists = [undefined, '', ' ', owner + ',', [owner], owner + ',*', owner + ',admin', owner.toUpperCase()];
    for (const release of [...stages.map(stage => policy(stage, owner)),
      ...lists.map(list => policy('development', list))]) {
      expect(release.progressionOwnerIds).toEqual([]);
      expect(release.canPlay(owner)).toBeFalse();
      expect(release.canProgress(owner)).toBeFalse();
    }
  });
});
