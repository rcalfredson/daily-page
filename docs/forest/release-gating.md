# Activity Forest private development

M1D separates the public introduction from participation in experimental worlds. See the
[community roadmap](../roadmaps/community-architecture.md). No database migration, terrain
activation, world reset or manual backfill belongs in this release.

## Grant an account access

1. Sign in to the intended **environment** with the verified account that owns the existing
   world. Open `/api/v1/auth/me` on that same origin. Confirm the username and copy only
   `id`. Keep credentials, cookies and the full response private. Repeat for each approved
   developer or tester. Local, staging and production IDs can differ.
2. Set the following variables in your untracked local `.env` or the process environment.
   Replace the examples with **all** intended IDs. A single ID is valid.

   ```dotenv
   FOREST_RELEASE_STAGE=development
   FOREST_DEVELOPMENT_OWNER_IDS=<owner-id>,<second-owner-id>
   ```

3. Restart every serving process and job runner with identical settings. Configuration is
   read once per process. Recheck the account using the original login and its usual
   `/forest` bookmark. An unexpected introduction or an empty world is a reason to check the
   environment and account before doing anything else. Do not initialize a replacement.

Only the exact stage `development` is implemented. Each ID must have 24 lowercase hexadecimal
characters. Spaces around entries are trimmed and duplicates ignored. One invalid or empty
entry, a trailing comma, a missing variable or any other stage closes **all** gameplay and
progression. The server warns without printing the list. A well-formed ID for the wrong
account can grant it access, so verify the identities. Future closed alpha, public preview
and general availability require new policy and tests.

Keep the usual runtime environment. Production uses `NODE_ENV=production` and reads config
from its process environment. Existing local `FOREST_HOMESTEAD_DEV_OWNER_IDS` and
`FOREST_SPATIAL_DEV=true` have separate checks. Neither grants participation. The release
allowlist alone never enables those experiments. Production runtime or `USE_PRODUCTION_DB=true`
disables the development flags. New generation 6 spatial worlds also require
`daily-page-test`. See the [fresh playtest guide](../testing/forest-test-account.md).

## What happens to a world

- The navigation link keeps pointing to localized `/forest`. Gameplay and `/forest/writing`
  (including hidden and marked views) require a verified matching session and grant. Others
  reach `/forest/about` without any return locator. This localized, indexable page does no
  world reads. Its optional entry link varies by session, so even this HTML uses private
  no-store caching. Game pages and endpoints stay out of search.
- The Forest API returns JSON 401 without a valid session or 403 for a restricted account.
  Developer preview routes in the app also check access. Existing resource ownership and
  feature restrictions still apply. Mutations require same-origin JSON, including tree
  inclusion. HEAD on garden and homestead can only read.
- Normal posts, edits, translations, quest participation and deletions retain their normal
  community behavior. A paused owner's writing skips Forest enqueue before the ledger fence.
  The workers filter owners before claiming jobs or selecting sweeps. Existing saves, pending
  work and interrupted sweep state stay in place. Revocation takes effect when **all** old
  processes retire. It cannot retract data already delivered to an open tab.
- A grant alone creates nothing. For a new owner, choosing **Enter my forest** or processing
  the first eligible writing group can establish the world. Existing active primary worlds
  resume normally. The group worker runs every minute. Every five minutes the sweep worker
  checks for expired runs and worlds due for reconciliation (never completed or last completed
  at least six hours ago). Work is bounded and large histories can take several passes.
- Catch-up uses current eligible writing and existing tree identities. An owner's qualifying
  translations in the same group share a tree. Removed posts and superseded edits have no
  historical replay guarantee. See the [convergence contract](owner-convergence-sweep-contract.md).
  Experimental worlds still carry no promise of permanent compatibility.
- Account deletion and cleanup continue regardless of grants. Leave
  `DISABLE_BACKGROUND_JOBS` at its intended environment setting. It controls unrelated
  maintenance too. Never use it as the release switch.

## Verify before merging

Use Node 24, a clean lockfile install and a local `mongod` binary (tested with MongoDB 8.0.16).
The isolated check starts its own temporary single-member loopback replica set, uses synthetic
accounts in fresh processes, and removes only its temporary database. It accepts no database URI.

```sh
source /home/robert/.nvm/nvm.sh
nvm use 24
npm run build
npm run lint
./node_modules/.bin/jasmine
MONGOD=/absolute/path/to/mongod npm run forest:release-check
```

The six phases cover deferred writing and translation, historical catch-up, session expiry and
revocation, cross-owner denial, paused saves with pending work, fully closed workers, repeated
reconciliation and deletion cleanup. For browser testing use the [isolated staging smoke
test](../../README.md#forest-smoke-test). Test guest and ordinary logins too. Check the
localized introduction, private redirects, normal writing and the authorized return from a tree.
Exercise mutations only on synthetic accounts in isolation.

## GitHub to Heroku deployment

These are operator steps. [Automatic deployments](https://devcenter.heroku.com/articles/github-integration)
can start as soon as the selected branch receives the merge. Verify the production app, selected
branch (expected `master`), CI wait setting, current release, runtime, canonical `BASE_URL` and
dyno counts **before merging**. Record the current configuration securely. The Procfile runs
`web: node app.js` and the scheduled jobs run inside the app.

1. In a private terminal, supply the verified production app name and the complete production
   ID list. Check the target and current state first.

   ```bash
   read -r -p 'Heroku app name: ' APP
   read -r -p 'Verified production owner IDs, comma separated: ' IDS
   heroku apps:info --app "$APP"
   heroku releases --app "$APP"
   heroku ps --app "$APP"
   heroku config:get NODE_ENV --app "$APP"
   heroku config:get BASE_URL --app "$APP"
   ```

2. Set both values in **one** change before merging. Confirm the exact values privately.
   [Config changes](https://devcenter.heroku.com/articles/config-vars) create a release and
   restart the app. The previous build ignores these keys and will still allow its old behavior.

   ```bash
   heroku config:set FOREST_RELEASE_STAGE=development FOREST_DEVELOPMENT_OWNER_IDS="$IDS" --app "$APP"
   heroku config:get FOREST_RELEASE_STAGE --app "$APP"
   heroku config:get FOREST_DEVELOPMENT_OWNER_IDS --app "$APP"
   ```

3. For a strict cutover on the Common Runtime, schedule a short outage. Record the web count
   as `N`. [Maintenance mode](https://devcenter.heroku.com/articles/maintenance-mode) blocks
   routed requests but leaves jobs running. Stop the old web processes and any separate
   runners or schedulers, and confirm they have stopped. This pauses other app operations too.
   Do not use the web-zero sequence on Private Spaces. With a normal rolling deploy the old
   access rules and jobs can persist until the last old process exits.

   ```bash
   read -r -p 'Recorded web dyno count: ' N
   heroku maintenance:on --app "$APP"
   heroku ps:scale web=0 --app "$APP"
   heroku ps --app "$APP"
   ```

4. Only after review and explicit merge approval, merge on GitHub. Watch CI and Heroku Activity
   for a successful build and release of the **merged SHA**. A config release or a failed build
   does not establish the gate. Confirm the two values again. Restore the recorded formation
   and separate runners only on the gated build. Check startup and logs before ending maintenance.

   ```bash
   heroku releases --app "$APP"
   heroku ps:scale web="$N" --app "$APP"
   heroku ps --app "$APP"
   heroku logs --num 100 --app "$APP"
   heroku maintenance:off --app "$APP"
   ```

5. Use read-only checks after release. Confirm `/en/forest/about` loads in a private window.
   Guests and ordinary members following `/en/forest` and `/en/forest/writing` should reach
   the introduction. GET `/api/v1/forest/garden` should return 401 and 403 respectively.
   Check an approved login reaches its existing world and writing directly. Check private
   caching, the public canonical, sitemap and job logs. No production test posts are required.

## Containment and recovery

On the gated build, remove a single grant by replacing the entire list with the remaining verified
IDs. For an emergency stop use `heroku config:unset FOREST_DEVELOPMENT_OWNER_IDS --app "$APP"`.
Confirm all processes restarted, the warning appears and private reads are denied. Fix an ID typo
by repeating step 2. Leave deletion maintenance enabled.

A [release rollback](https://devcenter.heroku.com/articles/releases) can restore old config as well
as code. Rolling back to pre-M1D code reopens gameplay and jobs even with an empty list. Keep the
app in maintenance with old runners stopped and fix forward if no known gated release exists.
Recheck configuration and smoke tests after any recovery. No world rollback is part of this plan.
