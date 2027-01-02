# M2B — Public Profile and Writing

Ready for review on `feat/community-m2b-public-writing` from `f275bef`. The [community roadmap](community-architecture.md) records M2A (#587) and the independent upload protections (#588) as deployed. This slice still needs release approval.

## Reading a profile

- The existing localized `/users/:username` page uses the exact handle, saved photo and biography, public quest medals and eligible writing. A member with no published collection gets a centered identity with the Daily Page mark. Empty sections disappear. If the member has public work in progress, its archive remains reachable.
- The first result in the current sort has a tinted background and, where available, the room illustration. Changing the order changes the lead piece. There is no selection or ranking implied. The small mobile layout gives that space to the title and excerpt.
- Authored and collaborative filters appear together when both roles exist. Creation dates refer to the displayed edition. Families sort by their newest qualifying creation date and concrete post ID, including in reverse order. A translated family can therefore appear out of sequence by the displayed edition date.
- The existing public archive keeps its page, sort and direction options. `?state=working` selects public work in progress before grouping, including when a finished sibling exists. The private dashboard retains the full management view.
- The owner can open `/dashboard/profile/preview` from the dashboard or profile. It reads the signed-in account by ID and shows saved public content in the same renderer, with a return bar and no member navigation, hydration or management controls. Sorting and paging remain in preview. Ordinary links leave preview and retain the user's existing session.

## Data boundaries

The subject uses [M2A’s public projection](community-m2a-public-contract.md). The preview is authenticated, private, non-cacheable and excluded from indexing. The public profile retains its localized canonical URL. Filter, order and cursor variants are excluded from indexing. No API, write permissions, uploads, storage, schema, dependency or environment settings change.

[Writing](../../server/db/profileWriting.js) applies the existing public visibility policy, participation and room existence before grouping. Locked public and locked unlisted contributions are eligible. Unlisted work in progress stays out. Archived rooms remain readable. Missing rooms are excluded from profile writing, public archive results and counts, and original-source links.

A live author must match by stable ID, with exact creator fallback only when the ID is absent or empty. Collaboration relies on the existing exact username array, excluding self-duplicates and ambiguous anonymous cookie identifiers. This legacy evidence confers no new rights. A surviving contributor may appear on a work with a deleted author. Anonymous, deleted and missing actors never inherit another member's identity.

Only qualifying editions participate in language resolution and alternate links. [Bylines](../../server/services/memberIdentity.js) resolve authors in batches for profiles, room lists and articles. Original credits require a separately verified locked, visible record in the same family. A missing ID match cannot transfer credit to a new holder of an old handle.

Shared avatars accept the current configured regional S3 upload origin under `/profile-pics/` and simple local image paths. Default, broken, external or unrecognized legacy URLs fall back to the first grapheme. Stored values remain unchanged. Names accompany decorative portraits. Native links and a disclosure support keyboard navigation, with visible focus, isolated mixed-direction text, and localized labels in all 25 UI languages.

## Cost and verification

- The first aggregation reads small fields and returns ten families plus a sentinel. The second rechecks eligibility and reads capped text segments for page editions. Room labels, identities, source credits and quest requirements are batched. The two writing aggregations each have a five-second limit. A database timeout returns a localized 503 and Retry-After.
- Grouping can still scan a member's qualifying history. On isolated MongoDB with 6,028 synthetic records, including 1,000 additional contributions and 5,000 unrelated posts, one warm writing read took 70 ms for ten entries and three database calls. The initial cursor examined 1,027 keys and 2,037 documents. The planner selected existing indexes, with no hint or new index. Room cache misses and source credits can add batch reads. This sample excludes the rest of the page and provides no production latency guarantee.
- The 1,930 Jasmine specs passed across the full run and an isolated rerun of the three startup specs blocked by sandbox child-process restrictions. Lint and whitespace checks passed. Isolated route tests covered all 25 locales, guest and saved-preview parity, viewer separation, language and role selection, visibility combinations, missing and archived rooms, archive access, pagination, dashboard and bylines.
- Offline Firefox checks covered 12 scenes at 320, 390, 768 and 1366 pixels, both themes, keyboard sorting and preview navigation. Automated axe checks on the profile or byline regions in 13 captures reported no WCAG 2.0/2.1 A or AA violations. Additional browser, screen-reader and native-language review remains useful.

## Release checklist

Before merging

- [ ] Review established, creative and sparse profiles, long mixed-script usernames, translated work, light and dark themes, Arabic or Hebrew and narrow layouts. Test keyboard focus and a screen reader.
- [ ] Confirm the target deployment's existing bucket and region match a known photo URL. Check the current dashboard and upload safeguards in staging.
- [ ] Run `npm run lint`, `node node_modules/eslint/bin/eslint.js public/js/member.js`, `node node_modules/jasmine/bin/jasmine.js` and `git diff --check`.

After approval, release server, templates, static assets and all locale bundles together. Refresh application workers and cached assets, including room and article styles. Preserve private cache headers. No migration, reindexing, backfill or storage operation is required.

After deployment

- [ ] Open a legacy profile URL as guest, another member and owner. Check the same eligible work, owner-only links, medals, image fallback and absence of private data. Verify localized canonicals, no-store and preview noindex.
- [ ] From the dashboard, compare saved preview with a signed-out visit. Test sort, roles, next and previous, language links, original credits, ongoing work and the private management link.
- [ ] Open a room and article. Check the byline, a known existing photo, a sparse account and an RTL mobile view in both themes.
- [ ] Compare errors, 503s and latency for profile, archive, room and article routes with baseline. On regression, restore the previous release including #587 and #588, refresh workers and assets, and repeat the privacy checks. No data rollback is needed.

M2C owns optional personal fields, covers, editing and unsaved preview. M2D owns member-selected features. M2E owns avatar lifecycle operations. M2F remains a provisional illustrated portrait concept. Each requires separate review.
