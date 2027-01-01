# Daily Page

Daily Page is a collaborative writing app for keeping a public, textual record of each day. It began as a fork/descendant of the [Conclave project](https://github.com/conclave-team/conclave), but has grown into a room-based writing space with live editing, archives, profiles, reactions, comments, search, multilingual UI/content support, community quests, and a small amount of editorial curation.

The reference instance lives at [dailypage.org](https://dailypage.org).

## What it is

Daily Page is built around a simple idea: each day deserves a place where people can write together, leave fragments, and gradually form a shared record. The app has gone through two shapes:

- Legacy daily pages, where a date maps to a concatenated collaborative document.
- Current room-based posts, where each room can host many smaller pieces of writing for a date/topic, with public browsing, comments, reactions, votes, translations, and archives.

The long-term direction is less "private notes app" and more "small civic/cultural memory tool": lightweight enough for casual participation, structured enough to archive, search, translate, and curate later.

## Current Features

- Real-time collaborative Markdown editing using a CRDT-derived model and PeerJS/WebRTC signaling.
- Rooms and topical dashboards for browsing in-progress and locked writing posts.
- Community quests for coordinating shared writing goals, reserving quest items, submitting posts for review, tracking progress, and crediting contributors with leaderboards and badges.
- Automatic locking of inactive posts after roughly seven days.
- Public archives by date, room, month, and year.
- User accounts with server-side auth sessions, remembered-device login, email verification, password reset, profile editing, writing streaks, and starred rooms.
- Anonymous post creation/editing with short-lived edit tokens.
- Comments, comment notifications, reactions, votes, reports, and basic rate limiting.
- Tags, text search, trending tags, featured content, and homepage activity modules.
- Multilingual UI files under `i18n/`, language-prefixed routes, hreflang/SEO helpers, and post translation grouping.
- Google Drive-backed content routes used by the reference instance for side collections such as baseball/music notes.
- Optional S3 profile image uploads.
- Optional Mailgun transactional email.
- Optional TURN credentials for better WebRTC connectivity.

## Tech Stack

- Node.js, Express, Pug, plain browser JavaScript, and CSS.
- MongoDB Atlas-style connection strings through Mongoose.
- PeerJS for collaboration signaling.
- esbuild for browser bundles.
- Jasmine for specs.
- ESLint for linting.

The app is an ES module project and currently declares Node `^24` in `package.json`.

## Repository Layout

```text
app.js                    Express app, routes, middleware, PeerJS server
config/config.js           Environment variable mapping
lib/                       Browser collaboration/editor code and shared helpers
server/api/v1/             JSON API routes
server/routes/             Rendered page routes
server/db/                 Mongoose models, schemas, and data services
server/services/           Email, Google, cron jobs, i18n, uploads, etc.
server/middleware/         Auth, locale, SEO, and routing middleware
server/utils/              Rendering, URL, block, and archive helpers
views/                     Pug templates
public/                    Static CSS, images, fonts, and generated bundles
i18n/                      Locale JSON files
spec/                      Jasmine specs
scripts/                   Dev helpers and migrations
```

## Requirements

- Node.js 24.x. If you use `nvm`, install/use the version from the repo root:

  ```sh
  nvm install 24
  nvm use 24
  ```

- npm.
- A MongoDB deployment reachable from your machine. The current connection helper assumes:
  - username: `daily-page-admin`
  - host from `MONGO_DB_ADDR`
  - password from `MONGO_DB_PW`
  - database name: `daily-page-test` outside production, `daily-page` when `NODE_ENV=production`

For a personal dev instance, MongoDB Atlas is the path of least resistance because the code builds an `mongodb+srv://...` URI.

## Local Setup

1. Clone the repository and enter it.

   ```sh
   git clone https://github.com/rcalfredson/daily-page.git
   cd daily-page
   ```

2. Use Node 24.

   ```sh
   nvm install 24
   nvm use 24
   ```

3. Install dependencies.

   ```sh
   npm install
   ```

   `postinstall` runs `npm run build`, which writes browser bundles into `public/js/`.

4. Create a `.env` file. For a minimal bootable local instance:

   ```sh
   MONGO_DB_ADDR=your-cluster.mongodb.net
   MONGO_DB_PW=your-mongodb-password
   PORT=3000
   BACKEND_URL=http://localhost:3000
   BASE_URL=http://localhost:3000
   RATE_LIMIT_SALT=replace-with-another-random-secret
   ```

   The current startup path also initializes Google Drive. Until that is made lazy/optional, provide either a local `credentials.json` file in the repo root or set `GOOG_CREDS` to serialized service-account JSON. `credentials.json` is gitignored.

5. Start the app.

   ```sh
   npm run local
   ```

6. Open [http://localhost:3000](http://localhost:3000).

The app connects to `daily-page-test` by default. `NODE_ENV=production` changes cookie security,
compression, view caching, and dotenv loading, and selects `daily-page` by default. Use the explicit
staging target below to run those settings against an isolated database.

For read-only local diagnostics against the production database, keep development mode and disable scheduled jobs:

```sh
USE_PRODUCTION_DB=true DISABLE_BACKGROUND_JOBS=true npm start
```

`USE_PRODUCTION_DB` changes only database selection. `DISABLE_BACKGROUND_JOBS` prevents scheduled cleanup, expiry, featured-content, block-lifecycle, and cache-warming jobs from starting. HTTP write routes remain available, so avoid editing content and use read-only database credentials when possible.

### Disposable test accounts

For testing features that do not require an inbox, create a verified login with a generated
password and a placeholder email address. Creation sends no email.

```sh
npm run test-account -- create forest
npm run test-account -- list
npm run test-account -- delete <account-id>
```

The label is optional. Sign in locally with the printed username and password. The list
command shows disposable accounts and their IDs. Activity Forest gameplay and writing-derived
progression require `FOREST_RELEASE_STAGE=development` and an explicit comma-separated list of
verified account IDs in `FOREST_DEVELOPMENT_OWNER_IDS`. See the
[release policy and pre-merge checklist](docs/forest/release-gating.md). For a new world, follow the
[fresh forest playtest guide](docs/testing/forest-test-account.md) to start with regional
terrain and construction, optionally add three writing trees, and clean up afterward.
For current priorities and branch handoffs, see the
[Activity Forest development roadmap](docs/forest/development-roadmap.md).

Delete permanently removes that disposable account and its writing, revokes its sessions, and
runs the usual forest and profile cleanup. The command only operates on accounts it created in
`daily-page-test`. If cleanup is interrupted, repeat the delete command with the same account ID.

## Database Notes

The app does not currently ship with a one-command seed for a complete demo instance. An empty database can boot, but pages such as the rooms directory and room dashboards become useful after inserting room metadata and creating posts.

The [room management guide](docs/roadmaps/community-m1e-rooms.md) covers changes to the existing catalog. For a minimal local setup, create documents like this in `room-metadata`.

```json
{
  "_id": "general",
  "topic": "Writing",
  "name": "General",
  "description": "Open daily writing and observations."
}
```

Then visit `/rooms/general/blocks/new` to create posts through the UI, or use the room-scoped block API. The block schema requires title, room, creator, language, group ID, and other fields; using the app/API is easier than hand-writing block documents.

## Staging with Production Settings

Provision a `daily-page-staging` database on a MongoDB deployment that supports transactions.
Give the staging application a dedicated MongoDB user with `readWrite` access scoped to
`daily-page-staging`. Store the connection string as `MONGODB_STAGING_URI` in the staging service's
secrets. Its database path must be `/daily-page-staging`. The staging target requires that URI
and rejects conflicting database settings before connecting.

Build with `npm run build`. Set `NODE_ENV=production`, `MONGODB_TARGET=staging`, and
`DISABLE_BACKGROUND_JOBS=true`, then start the normal app with `npm start`. Production mode reads
these settings from the process environment. Serve it over HTTPS and use the staging origin for
`BASE_URL` and `BACKEND_URL`. Google Drive initialization is skipped on staging. Use separate test
credentials for optional services you exercise, such as email or file uploads.

### Local HTTPS with Caddy

Production mode sets secure sign-in cookies. Use HTTPS for the browser smoke test. A hosted
staging service can terminate TLS at its ingress. For local testing, Caddy can serve HTTPS in
front of the app. [Caddy local HTTPS](https://caddyserver.com/docs/automatic-https#local-https)

With `MONGODB_STAGING_URI` exported, start Daily Page on port 3001.

```sh
NODE_ENV=production USE_PRODUCTION_DB=false MONGODB_TARGET=staging \
  DISABLE_BACKGROUND_JOBS=true PORT=3001 \
  BASE_URL=https://localhost:3443 BACKEND_URL=https://localhost:3443 \
  npm run local
```

In a second terminal, start the HTTPS proxy.

```sh
caddy reverse-proxy --from https://localhost:3443 --to 127.0.0.1:3001
```

Trust Caddy's local certificate authority in your browser and open `https://localhost:3443`.

### Forest smoke test

With the same staging URI in the environment, create a synthetic account and writing room.

```sh
NODE_ENV=production MONGODB_TARGET=staging npm run staging:seed
```

The command creates a verified synthetic login and reuses a staging writing room. Set
`FOREST_RELEASE_STAGE=development` and include the printed Account ID in
`FOREST_DEVELOPMENT_OWNER_IDS` on staging only. For the full writing-to-tree check, restart
the isolated staging app with `DISABLE_BACKGROUND_JOBS=false`. Saving a
post queues tree reconciliation, and the background worker runs once a minute. Sign in with
the printed credentials, create a few public placeholder posts in `/en/rooms/forest-smoke`, and
open `/en/forest`. Choose **Enter my forest** if it appears. After the worker runs, refresh and
check that you can open a post from its tree and return to it, and that garden and marker
changes survive a reload.

## Environment Variables

### Required for the core app

| Variable | Purpose |
| --- | --- |
| `MONGO_DB_ADDR` | MongoDB Atlas host, for example `cluster0.example.mongodb.net`. |
| `MONGO_DB_PW` | Password for the hard-coded Mongo user `daily-page-admin`. |
| `USE_PRODUCTION_DB` | Selects `daily-page` instead of `daily-page-test` without requiring production mode. |
| `MONGODB_TARGET` | Set to `staging` explicitly to select `daily-page-staging` regardless of `NODE_ENV`. |
| `MONGODB_STAGING_URI` | Dedicated MongoDB connection string for the staging target. |

### Strongly recommended

| Variable | Purpose |
| --- | --- |
| `PORT` | Express port. Defaults to `3000`. |
| `BACKEND_URL` | Base URL passed to the browser editor. Defaults to local port. |
| `BASE_URL` | Public canonical URL for emails, notifications, and SEO helpers. |
| `RATE_LIMIT_SALT` | Salt for hashed rate-limit identifiers. Falls back to `MONGO_DB_PW` if absent. |
| `DISABLE_BACKGROUND_JOBS` | Disables all scheduled and startup background jobs when true. |

### Optional integrations

| Variable | Purpose |
| --- | --- |
| `METERED_TURN_USERNAME` | TURN username for WebRTC connectivity. |
| `METERED_TURN_CREDENTIAL` | TURN credential for WebRTC connectivity. |
| `MAILGUN_API_KEY` | Sends verification, password reset, notification, and room-request emails. |
| `AWS_ACCESS_KEY_ID` | S3 profile image upload access key. |
| `AWS_SECRET_ACCESS_KEY` | S3 profile image upload secret. |
| `AWS_REGION` | S3 region. |
| `S3_BUCKET_NAME` | S3 bucket for profile images. |
| `GOOG_CREDS` | JSON Google service-account credentials, serialized as one env var. Currently needed at startup unless `credentials.json` exists. |
| `BASEBALL_FOLDER_ID` | Google Drive folder for the `/baseball` side collection. |
| `MUSIC_FOLDER_ID` | Google Drive folder for music metadata/content. |
| `ARTISTS_FOLDER_ID` | Google Drive folder for artist metadata. |
| `ALBUMS_FOLDER_ID` | Google Drive folder for album metadata. |

The optional services are not all gracefully mocked. For a polished public instance, provision them; for local development, avoid routes/features that depend on missing integrations. Google credentials are the main exception today: Drive-backed routes are instance-specific, but `google.init()` still runs during boot.

### Homepage cache warming

The web process warms `en` and `es` every two minutes and rotates three other
languages through each cycle. Warming runs at most two cache operations at a
time, waits for stale background refreshes between batches, pauses between
languages, and skips a scheduled cycle if the previous one is still running.
Startup uses the same bounded cycle instead of warming every language at once.

### Tag-page performance profiling

Set `PERF_TAGS=1` to emit one JSON `request_stage_profile` log for each sampled
tag detail or trend request. Detail logs split time across the tagged-block
aggregation, preview rendering, distinct group count, and trend aggregation.

| Variable | Purpose |
| --- | --- |
| `PERF_TAGS` | Enables tag request stage profiling when set to `1`, `true`, `yes`, or `on`. |
| `PERF_TAGS_SAMPLE_RATE` | Fraction of requests to profile, from `0` to `1`. Defaults to `1`. |
| `PERF_TAGS_SLOW_MS` | Logs only profiles at or above this total duration. Errors are always logged. Defaults to `0`. |

For example, profile 10% of requests that take at least one second:

```sh
PERF_TAGS=1 PERF_TAGS_SAMPLE_RATE=0.1 PERF_TAGS_SLOW_MS=1000 npm start
```

Use the read-only explain audit to see index selection, examined keys/documents,
blocking sorts, collection scans, and disk spills for the same three query shapes:

```sh
npm run audit:tag-queries -- --tag performance --timeframe 30d
```

Production analysis requires an explicit guard and applies a 15-second maximum
to each explain operation by default:

```sh
npm run audit:tag-queries -- \
  --prod --authorized-production-read \
  --tag performance --timeframe 30d
```

Use `--max-time-ms` to change that guard. Run the production audit for one
representative tag at a time because `executionStats` executes the query.

## Cloud Resources for Your Own Instance

A reasonably complete independent deployment needs:

1. MongoDB, ideally Atlas, with a `daily-page-admin` database user and network access from your host.
2. A Node hosting target that supports long-running HTTP/WebSocket-ish traffic. The app starts an Express HTTP server and mounts PeerJS at `/peerjs`.
3. A stable public URL and HTTPS termination. Set `BASE_URL` and `BACKEND_URL` to that URL.
4. Transactional email, currently Mailgun, if you want account verification, password resets, comment notifications, and room-request emails to work.
5. Object storage, currently S3, if you want profile picture uploads.
6. TURN service credentials if users will collaborate across restrictive networks.
7. Google Cloud service-account credentials for current boot compatibility, plus Drive folders if you want the reference instance's Google Drive-backed side content to work.

## Scripts

```sh
npm run build              Build browser bundles into public/js/
npm run local              Build bundles, then start the server
npm start                  Start app.js with trace deprecation output
npm test                   Run Jasmine specs
npm run lint               Run ESLint over app/server/lib/spec paths
npm run audit:tag-queries  Explain the three tag-detail database query shapes
npm run room-i18n:export   Export room i18n source data
npm run room-i18n:migrate  Populate localized room metadata
npm run visibility:migrate-unlisted -- --write
                           Migrate legacy visibility=private posts to unlisted
npm run block-language:backfill
                           Dry-run/report source-language family metadata
```

Note: `npm test` runs `pretest`, and `pretest` currently invokes ESLint with `--fix` on a small set of files. Be aware of that before running tests in a dirty worktree.

## Development Workflow

- Server-rendered pages live in `views/` and route files under `server/routes/`.
- JSON endpoints live in `server/api/v1/`.
- Mongoose schemas and most query behavior live under `server/db/`.
- Browser editor/collaboration code lives under `lib/` and is bundled by esbuild.
- Locale strings live under `i18n/<lang>/`.
- Generated browser bundles in `public/js/` are build artifacts.

For frontend work, run `npm run build` after changes to files in `lib/`, or use `npm run local` to rebuild before starting the app.

### Development View Previews

Rare UI states can be previewed without manufacturing matching database or collaboration conditions. While the app is running outside production, open:

- `/en/__dev/views/tag-detail` to preview the tag-detail trend chart with representative fixture data.
- `/en/__dev/views/home-discovery` to preview the Wander Somewhere shelf with fixed Street View, image, placeholder, long-copy, and right-to-left card fixtures.
- `/en/__dev/views/full-post-capacity` to preview the message shown when a post editor has reached its collaborator limit.
- `/en/__dev/views/toasts` to trigger neutral, success, error, long-message, and stacked toast states.
- `/en/__dev/views/inactive-warning` to preview the editor inactivity warning in light and dark modes.

Replace `/en/` with another supported UI-language prefix when checking localized layout behavior. These routes render the real application templates and shared frontend assets, but use development fixture data where needed.

The preview router is mounted only when `NODE_ENV !== 'production'`; these routes are unavailable in production deployments. Add future rare-state previews in `server/routes/devViews.js`, with dedicated templates under `views/dev/` when a reusable production template is not already available.

## Collaboration Model

The editor traces back to Conclave's CRDT approach. Posts are edited in Markdown, local edits become CRDT operations, and peers exchange updates through the collaboration layer. The server also exposes endpoints for persistence and session/peer discovery.

Post bodies support Google Maps Street View embeds with a restricted Markdown
directive:

```md
@[streetview](https://www.google.com/maps/embed?pb=...)
```

Only HTTPS URLs on `www.google.com` with the exact `/maps/embed` path and a
single `pb` parameter are accepted. Raw iframe HTML remains disabled. Full post
pages render the interactive panorama, while post-list previews render a link.

Post banners may also use the same validated Google Maps embed URL by selecting
the Google Street View banner type. Street View banners render as interactive
panoramas on full posts and as lazy-loaded, click-through panoramas on cards.
Existing banner metadata without a type continues to render as an image.

When a post has been inactive for about seven days, a cron job marks it `locked`. Locked posts are treated as archive/browsing material rather than active writing surfaces. `public` posts appear in public browsing while editable; `unlisted` drafts stay out of public browsing until they lock.

## Community Quests

Community quests turn open-ended writing into shared, trackable projects. A quest can ask the community to reach a count-based goal, such as creating a certain number of posts, or complete a defined set of quest items, such as covering every place, topic, or prompt in a prepared checklist.

Quest items can be claimed by contributors, attached to posts, submitted for review, sent back for changes, approved, rejected, withdrawn, or revoked. Approved quest posts count toward quest progress and can appear in quest-specific browsing, contributor leaderboards, and profile achievements.

The review workflow is designed for moderated collaborative projects rather than fully open posting. Quest administrators can review pending submissions, inspect the submitted post and its history, leave comments, approve contributions, request revisions, or reject work that does not fit the quest guidelines.

Quest support currently includes:

- Count-based and set-based quest types.
- Claim/release flows for set-based quest items.
- Contributor submission statuses, including draft, pending, changes requested, approved, rejected, withdrawn, and revoked.
- Administrator review queues with review history.
- Progress displays, approved-post listings, contributor leaderboards, and badge tiers.
- Quest-related in-site and email notification strings in the i18n layer.

## Internationalization

Daily Page separates UI language from post content language. UI strings are stored in `i18n/`, routes can be language-prefixed, and block groups can contain translations in multiple languages. Room metadata also supports localized `name_i18n`, `description_i18n`, and `topic_i18n` maps.

Useful migration scripts:

```sh
npm run room-i18n:export
npm run room-i18n:migrate
```

## Production Caveats

This is a personal project that has grown into a real app, not a turnkey SaaS kit. Before running a public instance, review:

- Secret management and production dotenv behavior.
- MongoDB permissions, backups, indexes, and network access.
- Email sender/domain configuration. The current Mailgun service is opinionated around `dailypage.org`.
- CORS origins in `app.js`; the whitelist currently includes `https://dailypage.org` and `http://localhost:3000`.
- Cookie security and HTTPS proxy behavior.
- S3 bucket permissions and profile image upload limits.
- Abuse controls around comments, reports, anonymous editing, and room requests.
- Whether Google Drive routes are relevant to your fork. If not, consider making `google.init()` lazy or feature-flagged before deploying.

## Tests

Run:

```sh
npm test
```

Specs currently cover the CRDT/editor core, version vectors, controller behavior, broadcast behavior, block editorial context, room editorial clusters, and room i18n migration helpers.

## License

MIT.
