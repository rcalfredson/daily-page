# M2A — Public Contract and Viewer Isolation

Implementation for review on `feat/community-m2a-public-contract` from the M1F checkout at `acf0ffc`. See the [community roadmap](community-architecture.md) for the approved M2 sequence. This slice requires release approval.

## What a visitor can see

| Route | Contract |
| --- | --- |
| `/users/:username` | Exact handle, existing picture or default, optional bio, public posts link and earned medal tiers for publicly accessible quests. Active, completed and archived quests use approved contributions. Draft quests, progress totals, targets and next tiers stay off the public page. |
| `/users/:username/blocks` | Same eligible posts, counts, sorting and pagination for every viewer at the same language preference. Existing creator or collaborator match, including public work in progress and locked unlisted posts. Unlisted work in progress stays out. A translation must itself match the member and public visibility. |
| `/dashboard/blocks` | Authenticated member’s own complete list. The full dashboard retains stars, activity, streaks and quest progress. |
| `GET /api/v1/users/:userId` | Only `id`, `username`, `profilePic` and `bio`, even for the owner. Missing and malformed IDs return 404. Absent or invalid optional fields use the existing default picture and empty bio. |

HTML routes retain localized prefixes, legacy redirects and canonical URLs. Navigation represents the signed-in viewer. Only a matching account ID adds **Manage my posts** to the public profile and archive. Ownership never expands their data scope. Visiting these pages no longer saves a language preference. Normal session refresh can still occur.

The public user query selects four fields and constructs a new object. The profile omits the subject ID from its presentation model. Stars, streaks, activity, private counts, recent edits and account creation dates are absent from public profile output. Public post dates and vote counts remain. Existing article access, editing, account writes, stored preferences, publication rules and direct links are unchanged.

## Compatibility and release

Removing `starredRooms`, `streakLength` and `createdAt` from the v1 GET is an intentional breaking change under D02. A repository search found no first-party client consuming those fields from that GET. The existing authenticated write responses remain available to owners. External clients and live traffic were not inspected.

1. Before release, check known integrations and notify consumers of the removed fields. Update any dependent client first. If a legitimate owner-only read is needed, review it separately. Never put those fields back on the public endpoint.
2. After authorization, ship the server, Pug templates, CSS and all 25 profile bundles together. No schema, index, migration, backfill, dependency, storage or configuration change is required. Refresh every application worker, including production template caches. Avoid serving mixed versions.
3. Bypass shared caching and invalidate previously cached profiles, archives, dashboard pages and user API responses, including localized, legacy and query variants. Refresh the two changed stylesheets. Confirm `Cache-Control: private, no-store` and `Vary: Cookie` on normal, redirect and error responses. Preserve existing `Vary` dimensions such as Origin. The shared no-cache helper also applies these stricter headers to its existing callers.
4. Smoke-test with approved accounts and a guest session. Alternate viewers on the same URLs. Check guest-equivalent content, correct navigation, a working owner link, the four API keys, private dashboard data and no shared cached responses. Check page two, sorting, a missing user, a locale redirect, a public article and an RTL mobile layout. Monitor error rates, latency and cache behavior without logging private payloads.
5. If needed, revert presentation independently. Retain the public projection, recognition filter, archive isolation and cache controls in every rollback build. If those protections fail, disable the affected public reads until fixed and purge cached responses again. No data rollback is required.

## Verification

Use Robert’s nvm environment and run from the repository root. Direct Jasmine invocation avoids the package pretest auto-fix.

```sh
source /home/robert/.nvm/nvm.sh
npm run lint
node node_modules/jasmine/bin/jasmine.js spec/publicProfileSpec.js
node node_modules/jasmine/bin/jasmine.js
git diff --check
```

The contract tests exercise real route rendering with stubbed data, private marker values, viewer ID mismatches, redirects, canonical URLs, API shape, errors, quest badges, archive predicates, pagination, private dashboard access and all locale bundles. For a release rehearsal use a disposable database with synthetic owner, member and expired sessions. Include a translation by a different author, a collaboration, all four visibility and lock combinations, and more than 20 eligible families. Compare the full HTML, JSON and headers. Inspect sparse and long profiles, both themes and RTL layouts. Avoid using production data for rehearsal.

## Independent upload fix recommended before M2E

The owner guard runs before upload parsing in [the user API](../../server/api/v1/users.js). An authenticated upload still uses [Multer memory storage](https://expressjs.com/en/resources/middleware/multer/) without an application byte limit. [The upload service](../../server/services/uploadProfilePic.js) asks Sharp to resize before checking the client-declared type. A 500 × 500 output limit leaves input buffering and decoding exposed to oversized images. [Sharp’s input pixel limit](https://sharp.pixelplumbing.com/api-constructor/) is configurable and the default is much larger than needed for portraits. This risk exists on the current endpoint independently of profile editing.

Propose a separate small change with a single bounded file, explicit multipart limits and a matching request limit at the proxy with room for multipart overhead. Start review at 5 MiB and 20 megapixels, checking representative phone photos before finalizing limits. Verify actual single-frame JPEG or PNG content before resizing, enforce the pixel limit during decoding, reject malformed or mismatched inputs and re-encode to the correct output type without metadata. Preserve owner checks. Test localized 413, 415 and 422 feedback, valid uploads and no storage or profile changes on rejection. Leave removal, cleanup retries, deletion races and shared fallback behavior for M2E. M2A changes no uploads.
