# M1E · Room taxonomy and editorial refresh

Implementation review on `feat/community-room-taxonomy`. The approved directory is in [the English catalog](../../config/rooms/m1e/en.json). The [manifest](../../config/rooms/m1e/manifest.json) records each stable ID, action, topic or suggested destination, and inventory checks. Deployment and production changes still require authorization.

| Action | Count | Effect |
| --- | ---: | --- |
| Update | 35 | Retain IDs and URLs. Seven titles change, including Fiction and Food & Cooking. Keep earlier names as search aliases. |
| Add | 16 | Create new IDs with translated metadata. |
| Archive | 31 | Preserve metadata and history. Add a notice and a link to an active destination. |
| After apply | 82 | 51 active rooms, ten topics and 31 archived rooms. |

## Reading and writing

An absent archive flag means active. Direct reads, old date routes, article and family URLs, and existing preferences keep using the original IDs. A member can remove an existing star. The directory, flat room API, counts, recent and featured choices, Create and indexable room landings use active rooms. Opening an old composer link and submitting a saved form both require a fresh room check. This includes guest posts, translations and quest contributions. The server checks new stars, quest definitions, claims, contribution starts and submissions. Existing reading trails and quest records stay in place.

Each [locale file](../../config/rooms/m1e) supplies one label per topic and 51 name/description pairs. English also supplies the base fields. The importer retains prior names from the live localized maps. In Create, a retired name such as *Francia* offers *Geografía y viajes* with an explanation of the match. Only the active destination is selectable.

## Icons

![The 51 room symbols grouped under ten topics](assets/m1e-room-icons.png)

The [SVG sprite](../../public/assets/img/room-icons.svg) assigns each symbol its room ID. The [shared mixin](../../views/partials/_room_icon.pug) follows the surrounding text color, including in dark mode. The visible name labels the link. The SVG is decorative and hidden from assistive technology. Directory cards, picker results and the full starred list share the same drawing. Compact starred shortcuts keep just the name. Add a unique 24-unit symbol when introducing a room and update the catalog coverage test and overview together.

## Verification and operational limits

- Run `npm run lint`, `node_modules/.bin/eslint scripts/lib/{roomCatalog,roomInventory,questImport}.js scripts/rooms/manageRooms.js` and `node_modules/.bin/jasmine` under Node 24. The [catalog specs](../../spec/roomCatalogSpec.js) cover the files, icon assignments, source checks, duplicate keys, unsafe dependencies, preservation, repeat execution and reversal. Route and service tests cover stale choices, guest and signed-in writes, removing stars, search and quest eligibility.
- The isolated replica set used synthetic data based on the December 31 inventory. It included 66 original IDs, 292 editions in 214 families, 350 dated pages, 13 stars and one quest. Apply, a zero-change preview, rollback, a zero-change rollback preview and reapplication succeeded. All original documents were restored and the four dependent collections retained their hashes. A new star prevented rollback. An incorrect digest and an existing backup file each prevented apply.
- Firefox rendered the directory and picker at 360 pixels in every locale. Desktop and mobile samples included English, German, Spanish and right-to-left Arabic in light and dark themes. These were local Pug fixtures with simulated sign-in. The synthetic history covers English and selected translated names. The new translations have structural and layout checks. Independent native-language review remains useful.
- The inventory guards compare base name, description and topic plus aggregate blocks, stars, pages, pages containing writing and quest references. They cannot identify changes to old translations or same-count substitutions before the first production preview. Review the current localized metadata against the approved snapshot where available. The plan digest binds the target, complete room documents, dependency counts and proposed changes from preview onward.
- The utility checks all editions, stars, allowed/default quest rooms, room sessions, dated writing and room paths in block and page bodies. Every block prevents retirement, including hidden, draft and quest work. Blank dates remain in place. External links and indirect references outside those collections require independent checks. Only `room-metadata` is written.
- For another catalog, use a new directory and version 1 manifest. Omitted IDs remain untouched unless `completeInventory` is true, which makes an unexpected ID an error. M1E requires the original inventory. It cannot seed an empty database. Never replay older single-language exports over this catalog.

## Proposed production procedure

**No production action is authorized by this document.** Use the reviewed release artifact and a single operator. Keep previews, digests and backups on protected storage outside the checkout. Do not log credentials. The CLI opens a native driver directly, without application startup. Its default target is `mongodb://127.0.0.1:27017/daily-page-room-rehearsal`. Only the port may vary via `ROOM_REHEARSAL_URI`. A replica set with snapshot reads and transactions is required.

1. **Prepare the release.** Confirm the target cluster, replica set health, recovery point, ability to drain every writer and inventory of running web processes, workers and scheduled jobs. Verify the configured production host `MONGO_DB_ADDR` and secret `MONGO_DB_PW` through the normal secret store. Remove rehearsal and staging overrides from the operator environment. Confirm the production database is `daily-page`. Have an access-controlled database snapshot available. Arrange a maintenance window and prevent automatic deployment of older builds.
2. **Preview with read approval.** Run the following command. Record the release revision, environment, time, counts, changed paths and digest. Expect 35 updates, 16 additions and 31 retirements on first apply. Compare the baseline below. Stop on unexpected metadata, dependencies, target, counts or collisions. Reconcile and review changed inputs before proceeding. Obtain explicit approval for deployment and separately for the exact production write plan.

```sh
npm run rooms:manage -- --catalog config/rooms/m1e --prod --authorized-production-read
```

3. **Deploy the compatible code first.** Put traffic behind maintenance, drain requests and editor sessions, stop queued and scheduled writes, and pause imports, scripts and other administrative writers. Include posts, translations, stars, quests, pages and room edits. Confirm quiescence across all instances. Install the archive-aware release and assets on the entire fleet. Verify that the old 66 rooms are readable before changing metadata. Keep old processes out of rotation. Hold the write freeze through verification. The flag below records an operator assertion. MongoDB snapshot isolation alone cannot prevent a new reference in a different collection.
4. **Preview again under the freeze.** Repeat step 2. A changed digest requires fresh review and approval. Set `PLAN` to the exact approved 64-character digest and `BACKUP` to a new absolute file path in a private directory. Run once.

```sh
npm run rooms:manage -- --catalog config/rooms/m1e --prod --apply \
  --authorized-production-write --writers-drained --digest "$PLAN" --backup "$BACKUP"
```

5. **Confirm the commit.** The utility creates an exclusive mode-0600 before/after backup, rechecks the digest inside a transaction, patches changed fields, verifies the result before a majority commit and checks a fresh snapshot afterward. Run the preview again and require zero changes. On an error, timeout or uncertain commit, keep writes paused, retain the backup and inspect a fresh preview before deciding to retry or reverse. A backup alone does not establish commit success.
6. **Invalidate every cache.** Restart every web and worker process after the commit, including any that warmed before it. A CLI process cannot clear another process's directory, recent-room, metadata, total, featured, SEO or sitemap caches. Purge any reverse proxy or CDN copies of affected pages, API responses, sitemap, CSS, JavaScript and sprite. Warm and verify each instance directly before returning it to rotation.
7. **Verify and reopen.** Run the checks below against each instance with maintenance bypass and read-only requests. Re-enable jobs and traffic only after all checks pass. Monitor errors, unavailable-room responses, quest starts and cache counts. Keep the backup with the protected release record.

### Acceptance checks

- Confirm 82 room documents, the exact 51 active IDs from the manifest, 31 archived IDs and 10 consistent topic groups in each of the 25 languages. Verify the API at `/api/v1/rooms`, home totals, `/en/rooms`, localized `/create`, signed-in shortcuts and the full starred list. Check the sprite loads and stale links to `/en/rooms/france/blocks/new` return 404.
- Open `/es/rooms/france`, its archive and a historical date. Check the notice, suggested destination and absence of a local compose button. Check the existing Fiction and Food & Cooking URLs, the Letters Unsent writing from March 16, 2025, and representative post and family links.
- Compare the immediate before/after counts and IDs. The original inventory had 214 families, 292 editions, 350 dated pages including 17 with writing, 13 stars, seven quest submissions and seven rooms linked to trails. Check the active `virtual-road-trip` quest still targets `united-states`. Confirm 19 eligible localized room URLs in `/sitemap.xml` if the inventory is unchanged, along with stable article canonical and alternate links. Compare with the approved live preview if activity changed. Do write-path tests only on isolated data.

### Rollback

Keep or re-establish the same freeze. Retain the archive-aware application. Preview against the original trusted backup with read approval. The utility checks its checksum, target and current documents. A checksum detects accidental corruption. Protect access to the original file.

```sh
npm run rooms:manage -- --rollback "$BACKUP" --prod --authorized-production-read
```

Stop on later room edits or new dependencies. Preserve new contributions and preferences and review a forward correction if reversal would affect them. With separate authorization for the rollback digest, set `UNDO_PLAN` to that digest and `UNDO_BACKUP` to another unused protected path.

```sh
npm run rooms:manage -- --rollback "$BACKUP" --prod --apply \
  --authorized-production-write --writers-drained --digest "$UNDO_PLAN" --backup "$UNDO_BACKUP"
```

Repeat the rollback preview and require zero changes. Verify the original 66 rooms and metadata. The 16 additions stay archived under their own IDs. Repeat the fleet restart, purge, warm-up and preservation checks before reopening. An older application that ignores archive flags would expose those 16 rooms. Keep a compatible release running.
