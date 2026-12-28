
 // Development-only activation of the experimental 40-unit construction grid.
import crypto from 'node:crypto';
import mongoose from 'mongoose';

const [ownerIdentifier, ...flags] = process.argv.slice(2);

if (!ownerIdentifier
  || ownerIdentifier.length > 80
  || ownerIdentifier.startsWith('--')
  || flags.some(flag => flag !== '--write')
  || new Set(flags).size !== flags.length) {
  throw new Error(
    'Usage: npm run forest:compact-grid -- <username or owner ObjectId> [--write]'
  );
}

if (process.env.NODE_ENV === 'production'
  || ['true', '1', 'yes', 'on'].includes(
    String(process.env.USE_PRODUCTION_DB || '').trim().toLowerCase()
  )) {
  throw new Error('Refusing production compact-grid activation.');
}

mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);

const { initMongooseConnection } = await import('../../server/db/mongoose.js');
const { default: User } = await import('../../server/db/models/User.js');
const { default: World } = await import('../../server/db/models/ForestOwnerWorld.js');
const { validPlayLayout } = await import('../../public/js/forest-play-build.js');

try {
  await initMongooseConnection({
    useProductionDb: false,
    quiet: true
  });

  if (mongoose.connection.name !== 'daily-page-test') {
    throw new Error('Unexpected database.');
  }

  const user = await User.findOne(
    /^[a-f0-9]{24}$/.test(ownerIdentifier)
      ? { _id: ownerIdentifier }
      : { username: ownerIdentifier },
    { _id: 1, username: 1 }
  ).lean();

  if (!user) {
    throw new Error('Development account was not found.');
  }

  const ownerUserId = String(user._id);

  const world = await World.findOne({
    ownerUserId,
    worldRole: 'primary',
    status: 'active'
  }).lean();

  if (!world) {
    throw new Error('No active primary forest was found.');
  }

  if (world.reconciliation?.state !== 'idle') {
    throw new Error('Forest reconciliation is not idle.');
  }

  const previous = world.playBuild;

  if (previous?.layout?.version === 3) {
    console.log('Compact grid is already active. No changes performed.');
  } else {
    const layout = {
      version: 3,
      origin: null,
      pieces: [],
      focus: -1
    };

    if (!validPlayLayout(layout)) {
      throw new Error('Invalid compact-grid layout.');
    }

    const revision = (previous?.revision ?? 0) + 1;
    const operationId = crypto.randomUUID();

    const digest = crypto.createHash('sha256')
      .update(JSON.stringify({
        action: 'compact-grid-activation',
        operationId,
        layout
      }))
      .digest('base64url');

    const playBuild = {
      revision,
      operationId,
      digest,
      layout
    };

    console.log(JSON.stringify({
      database: mongoose.connection.name,
      username: user.username,
      ownerUserId,
      forestId: world.forestId,
      previousPlayBuild: previous ?? null,
      proposedPlayBuild: playBuild
    }, null, 2));

    if (!flags.includes('--write')) {
      console.log('No writes performed. Add --write to activate.');
    } else {
      const result = await World.updateOne({
        _id: world._id,
        ownerUserId,
        forestId: world.forestId,
        worldRole: 'primary',
        status: 'active',
        schemaVersion: world.schemaVersion,
        'reconciliation.state': 'idle',
        'playBuild.revision': previous?.revision ?? { $exists: false }
      }, {
        $set: { playBuild }
      }, {
        runValidators: true
      });

      if (result.matchedCount !== 1) {
        throw new Error('Forest state changed. Retry the preflight.');
      }

      console.log('Compact grid activated. Reload /forest in the development app.');
    }
  }
} finally {
  await mongoose.disconnect();
}
