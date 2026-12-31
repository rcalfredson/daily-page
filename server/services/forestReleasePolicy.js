// Development is the only implemented stage. Never infer a grant from NODE_ENV,
// an experimental feature flag, a username, or a default for a future release.
const OWNER_ID = /^[a-f0-9]{24}$/;

export function createForestReleasePolicy(environment) {
  const raw = environment.FOREST_DEVELOPMENT_OWNER_IDS;
  const ids = typeof raw === 'string' ? raw.split(',').map(id => id.trim()) : [];
  const valid = environment.FOREST_RELEASE_STAGE === 'development'
    && ids.length > 0 && ids.every(id => OWNER_ID.test(id));
  const allowed = new Set(valid ? ids : []);
  const owners = Object.freeze([...allowed]);
  return Object.freeze({
    canPlay: id => allowed.has(id),
    canProgress: id => allowed.has(id),
    progressionOwnerIds: owners
  });
}

// Snapshot after dotenv (or an isolated fixture's setup), before the first job or request.
let configured;
export function forestReleasePolicy() {
  configured ??= createForestReleasePolicy(process.env);
  return configured;
}

export function requireForestProgression(ownerUserId) {
  if (!forestReleasePolicy().canProgress(ownerUserId)) {
    throw Object.assign(new Error('Forest progression is paused.'), { code: 'FOREST_ACCESS_RESTRICTED' });
  }
}
