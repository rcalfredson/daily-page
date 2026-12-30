# Daily Page — M0 discovery and architectural assessment

- **Roadmap reviewed:** [Community Architecture & Product Development Roadmap v1.1](community-architecture.md), in its entirety.
- **Repository:** `master` at `9e565b0`, aligned with `origin/master`.
- **Investigation status:** Read-only assessment completed. No repository changes made.

> **Status addendum — December 29, 2026**
>
> The assessment below records the investigation at `9e565b0`. Its recommendations and closing status refer to that baseline. Security details have been summarized for public release.
>
> Both follow-up fixes have since been merged and manually smoke-tested. PR 0A (`792331b`) restricted public Block API response fields. PR 0B (merged in `06a52d4`) denied report-list access by default pending an explicit moderation policy. Report submission and quest administration were unchanged.
>
> Historical management-token invalidation was deferred, leaving a residual risk from possible prior disclosure. The other review items in section 13 remain separate work. M1A, publication lifecycle decisions and private drafts are outside these fixes.

I distinguish **verified observations** from **engineering recommendations** and **open product decisions** throughout this assessment.

---

## 1. Executive summary

Daily Page is in a considerably stronger architectural position than the design study alone might suggest.

The platform already contains most of the underlying machinery required for the first several community milestones. In particular, publishing, collaborative editing, multilingual content, social interaction, notifications, account security, discovery, and Activity Forest integration have substantive existing implementations.

**The appropriate development strategy is incremental extension of the current architecture.** I found no compelling reason to replace the application stack, introduce a separate publishing system, or undertake a general frontend rewrite.

There are, however, several findings that materially affect the implementation plan.

| Finding | Engineering consequence |
|---|---|
| Publication is currently closely tied to locking and visibility. | Private drafts and explicit publication require a deliberate lifecycle decision. |
| Public in-progress posts are intentionally discoverable and indexable. | Changing draft semantics could affect the existing catalogue and SEO. |
| The collaborative editor already uses PeerJS and CRDTs. | A unified composer must preserve considerably more than a Markdown textarea. |
| Comments, replies, reporting, reactions and notifications already exist. | M5 can concentrate on extending and consolidating social infrastructure. |
| Starred rooms are currently exposed publicly. | Profile privacy requires careful compatibility decisions. |
| Authentication uses persistent, revocable server-side sessions. | Authentication continuity can build on a sound existing foundation. |
| Stripe subscription processing already exists for financial support. | M11 has reusable infrastructure, although account entitlements are absent. |
| Activity Forest already has a substantial writing integration. | Publishing changes must respect existing Forest contracts from the outset. |
| Some public API responses require security attention. | A small protective implementation should precede wider promotion of creation. |

My overall recommendation is to **retain the roadmap's milestone structure**, introduce a very small security-oriented foundation slice, and then proceed directly to M1 Global Create.

---

## 2. Investigation baseline

### Verified technology stack

| Layer | Existing implementation |
|---|---|
| Runtime | Node.js 24 |
| Application framework | Express 5 |
| Database | MongoDB with Mongoose |
| Server rendering | Pug |
| Frontend | Vanilla JavaScript, ES modules, esbuild |
| Editor | EasyMDE, CodeMirror, PeerJS, custom CRDT implementation |
| Content rendering | MarkdownIt, MathJax, Highlight.js |
| Localization | Custom middleware and JSON translation bundles |
| Authentication | Persistent MongoDB-backed sessions, bcrypt, TOTP |
| Email | Mailgun |
| Media | S3, Sharp, Multer, externally hosted images |
| Payments | Stripe |
| Testing | Jasmine, JSDOM, ESLint |

The application is organized as a modular Express monolith. Route handlers generally perform controller responsibilities, with database access and business logic distributed between `server/db/`, `server/services/`, and `server/utils/`.

The distinction between these directories is somewhat historical, but it does not presently justify reorganizing them.

### Test baseline

I used Node **v24.15.0** via NVM.

I deliberately bypassed `npm test` because its `pretest` script invokes ESLint with `--fix`, which could change repository files.

| Check | Result |
|---|---:|
| Full Jasmine suite | 1,796 specifications |
| Passed in the initial execution | 1,793 |
| Blocked by sandbox process restrictions | 3 |
| Blocked specifications rerun successfully | 3/3 |
| Remaining observed test failures | **0** |
| ESLint without automatic fixes | **Passed** |
| Git working tree | **Clean** |

The three affected tests were in `spec/blockJobStartupSpec.js`. They required child processes to verify background-job startup behavior. All passed when rerun with the necessary execution permission.

**Baseline qualification:** Four locally installed dependencies differ from their locked versions.

| Dependency | Installed | Lockfile |
|---|---:|---:|
| Axios | 1.20.0 | 1.23.0 |
| MongoDB driver | 7.7.0 | 7.9.1 |
| Mongoose | 9.11.4 | 9.13.4 |
| sanitize-html | 2.18.1 | 2.18.2 |

I left dependencies untouched. A clean lockfile-based test run should be obtained before treating this as the definitive release baseline.

### Visual baseline

I captured 28 offline Firefox screenshots using the existing Pug templates, local stylesheets, localization bundles, and synthetic data.

- Desktop at 1366 × 900
- Mobile at 390 × 844
- Light and dark themes

| View | Desktop | Mobile |
|---|---|---|
| Sparse public profile | [Light](assets/m0-baseline/profile-light-desktop.png) · [Dark](assets/m0-baseline/profile-dark-desktop.png) | [Light](assets/m0-baseline/profile-light-mobile.png) · [Dark](assets/m0-baseline/profile-dark-mobile.png) |
| Empty dashboard | [Light](assets/m0-baseline/dashboard-light-desktop.png) · [Dark](assets/m0-baseline/dashboard-dark-desktop.png) | [Light](assets/m0-baseline/dashboard-light-mobile.png) · [Dark](assets/m0-baseline/dashboard-dark-mobile.png) |
| Room directory | [Light](assets/m0-baseline/directory-light-desktop.png) · [Dark](assets/m0-baseline/directory-dark-desktop.png) | [Light](assets/m0-baseline/directory-light-mobile.png) · [Dark](assets/m0-baseline/directory-dark-mobile.png) |
| Creation form | [Light](assets/m0-baseline/create-light-desktop.png) · [Dark](assets/m0-baseline/create-dark-desktop.png) | [Light](assets/m0-baseline/create-light-mobile.png) · [Dark](assets/m0-baseline/create-dark-mobile.png) |
| Long technical article | [Light](assets/m0-baseline/article-light-desktop.png) · [Dark](assets/m0-baseline/article-dark-desktop.png) | [Light](assets/m0-baseline/article-light-mobile.png) · [Dark](assets/m0-baseline/article-dark-mobile.png) |
| Short Spanish article | [Light](assets/m0-baseline/short-light-desktop.png) · [Dark](assets/m0-baseline/short-dark-desktop.png) | [Light](assets/m0-baseline/short-light-mobile.png) · [Dark](assets/m0-baseline/short-dark-mobile.png) |
| Creator’s article view | [Light](assets/m0-baseline/author-light-desktop.png) · [Dark](assets/m0-baseline/author-dark-desktop.png) | [Light](assets/m0-baseline/author-light-mobile.png) · [Dark](assets/m0-baseline/author-dark-mobile.png) |

External assets and live services were deliberately excluded. Consequently, externally loaded icons, MathJax rendering, live authentication, collaboration, and database-backed interactions remain outside this visual verification.

The full production-equivalent persona matrix, particularly moderation and active collaborative editing, remains outstanding.

---

## 3. Existing architecture and functionality map

### 3.1 Application structure and shared interface

The main entry point is [app.js](../../app.js), especially lines 108–260 and 555–849.

```text
Express application
├── Shared middleware
│   ├── Cookies and CORS
│   ├── Language resolution
│   ├── URL normalization
│   ├── SEO policy
│   └── Localization
├── HTML routes
│   ├── Rooms and posts
│   ├── Users and dashboards
│   ├── Search and discovery
│   ├── Quests and reading trails
│   └── Activity Forest
├── Versioned JSON APIs
├── Mongoose models and domain services
├── Pug templates and shared partials
└── Background processing
```

The current separation between HTML routes and JSON APIs is useful. It allows Daily Page to retain server-rendered public content while progressively enhancing authenticated experiences.

#### Shared interface files

| Responsibility | Principal files |
|---|---|
| Page shell | `views/layout.pug` |
| Navigation | `views/navLinks.pug` |
| Responsive navigation behavior | `public/js/navigation-drawer.js`, `public/js/auth.js` |
| Shared styling and theme variables | `public/css/style.css` |
| Theme switching | `public/js/theme.js` |
| Authentication presentation | `public/css/auth.css` |
| Localization | `server/services/i18n.js`, `server/services/localeContext.js` |
| Language-prefixed URLs | `server/middleware/uiPrefix.js`, `server/services/localizedPaths.js` |
| Shared translation dictionaries | `i18n/{locale}/nav.json`, `layout.json`, `modals.json` |

There are **25 supported UI languages**, including RTL languages.

The existing stylesheet already contains design variables, theme overrides, responsive navigation rules and layering conventions. The Pug partials already provide a rudimentary component system.

**Recommendation:** Extract or improve shared components as individual milestones require them. Introducing another styling framework or component framework would add migration cost without solving the immediate product problems.

#### Important navigation finding

Authenticated navigation is currently resolved through two mechanisms.

1. Some routes pass `user` into the rendered template.
2. Other routes render without a user and rely on `public/js/auth.js` to retrieve `/api/v1/auth/me`.

For example, `server/routes/rooms.js:10–37` renders the room directory without `optionalAuth`. The public profile handler also resolves authentication but does not pass `user` into its render model.

A simple `if user` addition to `views/navLinks.pug` would therefore produce inconsistent availability of Global Create.

This is directly relevant to M1.

---

## 4. Publishing architecture and lifecycle

This is the most important architectural finding of the investigation.

### 4.1 The existing post model

The platform calls a post a **Block** internally.

Principal implementation files:

- [server/db/schemas/BlockSchema.js](../../server/db/schemas/BlockSchema.js)
- `server/db/models/Block.js`
- [server/db/blockService.js](../../server/db/blockService.js)
- [server/utils/block.js](../../server/utils/block.js)
- [server/services/blockVisibility.js](../../server/services/blockVisibility.js)

The existing model already supports:

| Capability | Current storage |
|---|---|
| Title | Required, 3–100 characters |
| Description | Optional |
| Markdown content | String |
| Tags | Indexed string array |
| Room | Required `roomId` |
| Creator | `creator` username and optional `userId` |
| Authorship lifecycle | `live`, `deleted-author`, `anonymous` |
| Collaboration | `collaborators` array |
| Anonymous management | Management credential |
| Visibility | `public`, `unlisted` |
| Editorial state | `in-progress`, `locked` |
| Voting | Embedded votes and aggregate `voteCount` |
| Publication-related timestamps | `createdAt`, `updatedAt`, `lockedAt` |
| Translations | `groupId`, `lang`, `originalBlock`, `originalAuthor` |
| Editorial classification | Cluster, role, sequence and related blocks |
| Banner | Image or Street View media |
| Discovery | Pinning, language metadata and text indexes |

There is a unique compound index on `groupId` and `lang`.

**Assessment:** The existing Block is an appropriate foundation for articles, discussions, questions and reflections. Future contribution types should initially extend this model through optional, backward-compatible fields.

A replacement `Post` model would introduce significant unnecessary duplication.

### 4.2 Creation through publication

The verified flow is:

```text
Room directory
    ↓
Room dashboard
    ↓
GET /rooms/:room_id/blocks/new
    ↓
Creation form
    ↓
POST /api/v1/rooms/:room_id/blocks
    ↓
Persist Block with in-progress status
    ↓
GET /rooms/:room_id/blocks/:block_id/edit
    ↓
Collaborative editing and periodic persistence
    ↓
Manual locking or inactivity locking
    ↓
Article view and applicable discovery surfaces
```

#### Relevant implementation references

| Stage | Files and references |
|---|---|
| Room dashboard | `app.js:555–670`, `views/rooms/blocks-dashboard.pug:95` |
| Creation page | `server/routes/blocks.js:31–72` |
| Creation form | `views/rooms/create-block.pug` |
| Form submission | `public/js/create-block.js:65–99` |
| Creation API | `server/api/v1/blocks.js:137–288` |
| Persistence | `server/db/blockService.js:105–137` |
| Editor route | `server/routes/blocks.js:75–185` |
| Editor template | `views/rooms/block-editor.pug` |
| Content updates | `server/api/v1/blocks.js:396–421` |
| Metadata updates | `server/api/v1/blocks.js:424–505` |
| Manual locking | `public/js/lock-block.js` |
| Automatic locking | `server/services/blockService.js` |
| Deletion | `server/api/v1/blocks.js:507–534` |

Opening the existing creation page does not persist a Block. Persistence occurs when the form is submitted.

The creation API also coordinates:

- Translation-family assignment.
- Quest submission creation.
- Anonymous management tokens.
- Activity Forest reconciliation.
- Writing streak updates when initial content is supplied.

These side effects are a strong reason to reuse the existing creation path in M1.

### 4.3 What visibility and locking actually mean

The shared visibility predicate is defined in [server/services/blockVisibility.js](../../server/services/blockVisibility.js).

Its behavior is explicitly covered by `spec/blockVisibilitySpec.js`, `spec/seoPolicySpec.js` and `spec/sitemapSpec.js`.

| Visibility | Status | Public discovery | Direct-link reading | Content editing |
|---|---|---|---|---|
| Public | In progress | Yes | Yes | Open collaboration |
| Public | Locked | Yes | Yes | Logged-in creator |
| Unlisted | In progress | No | Yes | Open collaboration by link |
| Unlisted | Locked | Yes | Yes | Logged-in creator |

This table describes the general rule. Quest restrictions and authorship state can further restrict editing, and individual discovery services may use stricter eligibility criteria.

**There is currently no genuine private draft capability.**

An unlisted draft is temporarily excluded from public discovery. Anyone possessing its link can ordinarily read and collaborate on it. Locking makes it publicly discoverable.

This behavior is intentional and described in `i18n/en/createBlock.json:46–57`.

### 4.4 Automatic locking

The current Block lifecycle does **not** use a midnight-UTC publication deadline.

[server/services/blockService.js](../../server/services/blockService.js) defines a scheduled job that:

- Runs every five minutes.
- Finds in-progress Blocks whose `updatedAt` is more than seven days old.
- Changes them to `locked`.
- Sets `lockedAt`.

The job is started through `server/services/cron.js:207–213`, subject to the `DISABLE_BACKGROUND_JOBS` startup setting.

The older date-based Page system remains in historical and archive routes, including `app.js:449–539`.

Two consequences deserve attention:

1. Automatic locking can make unlisted writing public without another explicit author action.
2. Inactivity is measured using the general `updatedAt` timestamp. Metadata and other document updates can influence that timestamp.

Manual locking sends a status update through the metadata endpoint. I did not find equivalent explicit `lockedAt` assignment in that path.

**Recommendation:** Preserve these behaviors during M1. Before M3 introduces new publication semantics, define an authoritative transition policy and decide which timestamp represents publication.

### 4.5 Editing and collaboration

The editor is one of Daily Page's most technically substantial existing systems.

| File | Responsibility |
|---|---|
| `lib/main.js` | EasyMDE and PeerJS initialization |
| `lib/controller.js` | Collaboration coordination, hydration, backup and inactivity handling |
| `lib/editor.js` | Editor changes and writing interactions |
| `lib/crdt.js` | Collaborative document representation |
| `lib/broadcast.js` | Peer-to-peer synchronization |
| `lib/versionVector.js` | Distributed version tracking |
| `lib/backendHelper.js` | Persistence and presence requests |
| `server/db/sessionService.js` | Editor peer presence |
| `server/api/v1/peers.js` | Peer endpoints |

The editor currently:

- Supports real-time collaborative editing.
- Limits the editor to six peers at the page-entry level.
- Selects a designated peer to persist document content.
- Attempts content backups every 16 seconds.
- Refreshes the displayed backup status every five seconds.
- Detects locking and redirects inactive editors.

Relevant references include `lib/controller.js:59–75`, `301–357`, and `710–730`.

The current persistence endpoint accepts a complete content replacement. I found no server-side revision precondition preventing a stale persisted document from overwriting a newer version.

Peer synchronization addresses an important part of collaboration. Persistence conflicts, network partitions, concurrent browser tabs, failed saves and recovery still deserve separate consideration.

**Recommendation:** Preserve the collaborative core during composer work. Improve the surrounding workspace and save reliability incrementally before considering any replacement editor.

### 4.6 Authorization and deletion

`server/utils/block.js` provides useful existing permission helpers:

- `isLoggedInBlockCreator()`
- `canManageBlock()`
- `canEditBlockContent()`

Ownership prefers stable user IDs, with a username fallback for legacy records.

The distinction between editing content and managing metadata is already partially established.

Quest submissions introduce additional constraints through:

- `server/db/questBlockMutationService.js`
- `server/db/questSubmissionPolicy.js:226–253`
- `server/db/questSubmissionService.js:763–808`

Pending, changes-requested and approved submissions can restrict mutations. Quest revision workflows can also reopen locked Blocks.

Account deletion has an extensive existing workflow in `server/services/accountDeletion.js`, including content disposition, attribution, associated interactions, media, sessions and Forest cleanup.

Ordinary post deletion follows a separate quest-aware path. I did not establish equivalent comprehensive cleanup for every associated social record in that path.

**Recommendation:** Treat ordinary deletion and account deletion as distinct contracts that must both be extended when new social records are introduced.

---

## 5. Rooms, discovery and reading

### 5.1 Rooms

The existing room architecture is immediately reusable for M1.

| Responsibility | Implementation |
|---|---|
| Room schema | `server/db/schemas/RoomSchema.js` |
| Localized room metadata | `server/db/roomService.js:65–119` |
| Cached grouped directory | `server/db/roomService.js:143–178` |
| Room directory route | `server/routes/rooms.js` |
| Room JSON API | `server/api/v1/rooms.js` |
| Recent activity | `server/db/sessionService.js:202–247` |
| Directory interface | `views/rooms.pug`, `public/js/room-directory.js` |
| Room styling | `public/css/rooms.css`, `blocks-dashboard.css` |
| Stars | `server/api/v1/users.js:202–221`, `public/js/star-room.js` |

Rooms have stable string identifiers, localized names, descriptions and topics.

`fetchAndGroupRooms(uiLang)` already performs localization, grouping, locale-aware sorting and caching. It is a strong candidate for the first Global Create room picker.

I found no dedicated room-membership relationship or general room-access-control model. Stars are stored on the User.

The recently active room feature combines editing presence and recent publicly visible post activity. It represents site-wide activity rather than an individual member's room history.

**Recommendation:** Reuse localized room metadata and retain existing room identifiers. Avoid introducing mandatory membership, personal room history, aliases or recommendation infrastructure in the first slice.

One implementation gap deserves correction before expanding creation. The existing creation-page GET validates room existence, while the ordinary creation POST does not appear to perform the equivalent authoritative room lookup.

### 5.2 Public and authenticated homepages

The homepage is implemented primarily in:

- `app.js:681–849`
- `server/services/homepage.js`
- `server/services/homeDiscovery.js`
- `server/db/homeActivityService.js`
- `views/home.pug`
- `views/partials/_home_discovery_shelf.pug`
- `views/partials/_home_activity.pug`
- `public/js/home-discovery.js`
- `public/css/home.css`

The current homepage already supports:

- Pinned and ranked posts.
- Language-specific selection and source-language fallback.
- Trending tags.
- Recent comments and reactions.
- Quest summaries.
- Featured content.
- A discovery shelf and serendipitous reading.

It also already uses shorter homepage previews and suppresses some sparse activity modules.

Relevant configuration includes `HOME_SHOW_FEATURED_POST`, `HOME_SHOW_FEATURED_ROOM`, `HOME_SHOW_SUPPORT` and `HOME_SOURCE_FALLBACK_LIMIT` in `config/config.js:98–101`.

Authenticated users receive some personalized presentation, including voting state, but the primary content selection remains broadly shared.

**Recommendation:** M6 should extend the current discovery services and retain their cold-start value. Personalized results should be assembled separately from shared public cache entries.

### 5.3 Published article experience

Principal files:

- `server/routes/blockView.js:167–365`
- `views/rooms/block-view.pug`
- `views/partials/_block_list.pug`
- `server/utils/markdownHelper.js`
- `server/db/blockRecommendationService.js`
- `public/js/block-recommendations.js`
- `public/css/block-view.css`
- `public/css/block-common.css`

The article view already includes author identity, avatars, publication information, translations, reactions, comments, voting, reporting, editorial relationships and reading-trail navigation.

Related and unrelated recommendation lanes are already distinct.

The content-rendering architecture supports Markdown, code, mathematical notation, tables, images and controlled Street View embeds.

Raw HTML is disabled in the main MarkdownIt configuration. The editor preview also uses MarkdownIt where available, with shared Street View and table plugins.

The main regression risk is divergence between server rendering, editor preview, metadata preview and abbreviated card rendering.

**Recommendation:** M3B editorial reading improvements can begin independently of the full composer redesign.

### 5.4 Translation, SEO and reading trails

Existing infrastructure is more advanced than a basic multilingual article site.

| Area | Relevant files |
|---|---|
| Canonical post paths | `server/utils/canonical.js` |
| Translation resolution | `server/services/postTranslationResolver.js` |
| Language switching | `server/middleware/resolveBlockLangParam.js` |
| SEO eligibility | `server/services/seoPolicy.js` |
| SEO middleware | `server/middleware/seo.js` |
| Structured article metadata | `server/utils/postSeo.js` |
| Sitemap | `server/routes/seo.js`, `server/services/sitemap.js` |
| Search | `server/db/searchService.js` |
| Reading trails | `server/db/readingTrailService.js`, `server/db/schemas/ReadingTrailSchema.js` |

The application supports stable individual article URLs and `/posts/:group_id` language-resolution URLs.

Canonical metadata, hreflang, structured data and sitemap eligibility depend on existing visibility and translation rules.

There is also an important difference between discovery surfaces:

- General discovery and SEO permit public in-progress and locked unlisted Blocks.
- Ordinary homepage discovery candidates, reading-trail entries and recommendation candidates apply stricter public/locked criteria in relevant paths.

These are distinct editorial eligibility rules and should be preserved until reviewed.

Reading trails reference translation groups. Quests associate submissions with individual Blocks. Activity Forest uses an owner-and-group identity.

This distinction must remain intact when introducing new content types, filtering and feeds.

---

## 6. Identity, dashboards and authentication

### 6.1 Public member identity and private workspace

The foundation is already present in:

- [server/db/schemas/UserSchema.js](../../server/db/schemas/UserSchema.js)
- `server/routes/users.js:120–515`
- `server/db/userService.js`
- `views/profile.pug`
- `views/dashboard.pug`
- `views/users/blocks.pug`
- `views/users/account-security.pug`
- `public/js/dashboard.js`
- `public/js/edit-user-bio.js`
- `public/css/dashboard.css`

Existing capabilities include:

- Unique usernames and email addresses.
- Profile pictures and bios.
- Public profile URLs.
- Post and collaboration statistics.
- Recent activity.
- Writing streaks.
- Resume-writing links.
- Starred rooms.
- Quest achievements.
- Separate account-security controls.

The dashboard retrieves up to five recent author-owned in-progress Blocks through `findDraftsByUser()` in `server/db/blockService.js:1022–1043`.

The public writing list currently includes authored and collaborated-on work, with translation-family deduplication.

#### Privacy finding

Starred rooms are presently public in two places:

- `server/routes/users.js:150–158` provides a starred-room preview to public profiles.
- `server/api/v1/users.js:33–42` includes starred rooms in the public user representation.

The profile also changes its query behavior when the viewer owns the profile. Consequently, an owner viewing their own profile does not necessarily see the same content as a public visitor.

**Recommendation for M2:** Establish an explicit public member representation with an allowlist of approved fields. Keep stable usernames and URLs, introduce optional display information, and provide a genuine visitor-preview mode.

The visibility of existing stars requires a product decision under D02. They should not automatically become declared public interests.

### 6.2 Authentication and session management

The existing authentication implementation is substantial.

| Responsibility | Files |
|---|---|
| Registration and verification | `server/api/v1/users.js:49–150` |
| Login, logout and password recovery | `server/api/v1/auth.js:124–307` |
| Two-factor authentication | `server/api/v1/auth.js:309–469` |
| Session management | `server/services/authSessions.js` |
| Session persistence | `server/db/schemas/AuthSessionSchema.js` |
| Required authentication | `server/middleware/auth.js` |
| Optional authentication | `server/middleware/optionalAuth.js` |
| Email delivery | `server/services/mailgunService.js` |
| Authentication interfaces | `views/login.pug`, `views/signup.pug`, `views/users/verify-email.pug` |

Verified behavior includes:

- Bcrypt password hashing.
- Email verification with a 24-hour expiration.
- Password reset with a one-hour expiration.
- Verified-account login requirements.
- TOTP and recovery-code support.
- Revocable server-side sessions.
- Hashed session tokens.
- HTTP-only cookies with SameSite Lax and production Secure behavior.
- Standard 24-hour sessions.
- Remembered sessions with 30-day idle and 90-day absolute limits.
- Session revocation following applicable security changes.

The application also has an important distinction between `AuthSession`, which represents authentication, and `Session`, which supports collaborative editor presence.

These must remain separate.

#### Missing authentication capabilities

I found no complete implementation of:

- Context-preserving login and registration.
- Validated return-to-action state.
- Pending-session continuation after verification.
- Google or GitHub account identity linking.
- A persistent first-login onboarding workflow.

The existing login form directs the user to the dashboard through `views/login.pug:18` and `public/js/login.js:56–57`.

**Recommendation:** Bring the first M4 slice forward. Safe return-to-action support can improve the registration experience well before external authentication providers are introduced.

### 6.3 Personalization and onboarding

The existing User model contains useful starting signals:

- `preferredUiLang`
- `starredRooms`
- Writing streak information
- Existing contributions and collaborations
- Quest participation

`optionalAuth` already remembers UI-language preferences.

There is no established general interest taxonomy, onboarding completion state, dismissible starter checklist, personal reading history or reusable activation-event system in the reviewed implementation.

**Recommendation:** Build the first onboarding checklist from existing authoritative records wherever possible. Introduce persistent event infrastructure only when a meaningful action cannot reliably be derived from existing data.

Opening Create, making a meaningful draft and publishing should eventually be distinguishable events. A generic `updatedAt` change is insufficient evidence that any of these actions occurred.

---

## 7. Social interaction and community infrastructure

This is an area where the actual implementation materially reduces the roadmap's estimated work.

### Existing social primitives

| Capability | Verified implementation |
|---|---|
| Reactions | Four reaction types, toggle behavior, per-user state and batch counts |
| Votes | Up/down voting and aggregate scores |
| Comments | Verified-member commenting with pagination |
| Replies | One level of threaded responses |
| Comment editing | Ownership checks |
| Comment deletion | Soft deletion with reply handling |
| Comment reporting | Unique reports and automatic hiding threshold |
| Post reporting | Persistent Flag records |
| Notifications | Persistent in-site notifications and unread counts |
| Notification email | Comment, reply and quest-related delivery |
| Quest administration | Explicit administrator and submission-state policies |

#### Principal implementation references

| Area | Files |
|---|---|
| Reactions | `server/db/reactionService.js`, `server/api/v1/reactions.js`, `server/db/schemas/BlockReactionSchema.js` |
| Comments | `server/db/commentService.js`, `server/api/v1/comments.js` |
| Rate limiting | `server/db/rateLimitService.js` |
| Notifications | `server/db/notificationService.js`, `server/api/v1/notifications.js` |
| Notification schema | `server/db/schemas/NotificationSchema.js` |
| Votes | `server/api/v1/votes.js`, `server/db/blockService.js:1358–1393` |
| Reporting | `server/db/flagService.js`, `server/db/schemas/FlagSchema.js` |
| Client interaction | `public/js/comments.js`, `reactions.js`, `notifications.js`, `vote-controls.js` |
| Presentation | `views/partials/_comments_section.pug`, `_reaction_bar.pug`, `_vote_controls.pug` |

### Reactions and votes

The existing reaction vocabulary is `heart`, `leaf`, `wow` and `laugh`.

A unique compound index enforces one reaction per user, Block and reaction type. A member can currently use several different reaction types on the same post.

The existing reaction API uses toggle semantics. Repeated requests do not necessarily represent the same desired outcome, which matters for retries and future feed controls.

Votes are also inputs to discovery and ranking. See `server/recommendations/contentRanker.js:101–131` and `server/services/homeDiscovery.js:59`.

**Recommendation:** Preserve stored votes and ranking behavior until D08 is resolved. Reaction labels and accessible presentation can improve independently of a data migration.

### Comments and notifications

The existing comment system supports more functionality than the roadmap's preliminary observations suggested.

`server/db/commentService.js` implements parent validation, thread serialization, ownership checks, editing, deletion and reporting. Comments are limited to 1,500 characters. Three distinct reports trigger automatic hiding.

Comment creation includes database-backed user, IP and link-related rate controls.

Notifications support comments, replies and six quest-related event types. Quest notifications have dedicated deduplication support.

These are valuable foundations for M5 and M7.

### Genuinely missing social infrastructure

I found no general implementation of:

- Member following relationships.
- Private post bookmarks.
- A Following feed.
- Member blocking and muting.
- Mentions.
- General notification preferences.
- Public member discovery based on declared interests.
- A comprehensive community moderation workflow.

Quest administrator privileges are scoped to quests. They are not a general-purpose moderation role.

Following and bookmarks will require new durable relationships, indexes and lifecycle cleanup. They can remain within the existing database and service architecture.

---

## 8. Media and creative tools

### Existing facilities

- Profile-picture uploads use authenticated Multer requests, Sharp resizing and S3 storage.
- Banner images support external HTTP/HTTPS URLs.
- Street View banners and embedded content use dedicated validation.
- Markdown supports inline images.
- The editor already exposes image, Street View and table insertion controls.

Relevant files include:

- `server/services/uploadProfilePic.js`
- `server/api/v1/users.js:223–241`
- `server/db/bannerImage.js`
- `lib/streetViewEmbed.js`
- `server/utils/markdownHelper.js`
- `views/rooms/block-editor.pug:78–176`
- `public/js/edit-banner-image.js`

### Gaps and risks

The avatar upload implementation should not be copied directly into a general publishing upload facility. Its resource limits need review before reuse.

General creative uploads will require decisions concerning media ownership, validation, storage limits, deletion, retention, authorization and private-object access.

External resource previews would introduce a new server-side fetching responsibility and additional security requirements.

**Recommendation:** Ship visual previews of already-supported media before expanding upload infrastructure. Defer arbitrary external previews until their safety and resource policies are specified.

---

## 9. Subscription infrastructure and future entitlements

### Verified existing implementation

Daily Page already contains a meaningful Stripe integration.

| Component | Existing file |
|---|---|
| Stripe webhook endpoint | `server/api/v1/stripe.js` |
| Subscription processing | `server/db/supportFundingService.js` |
| Persistent subscription records | `server/db/schemas/SupportSubscriptionSchema.js` |
| Processed event records | `server/db/schemas/StripeWebhookEventSchema.js` |
| Support configuration | `config/config.js:98–115` |
| Support interface | `views/support.pug` |
| Homepage funding display | `app.js:125–155`, `views/home.pug` |

The current implementation supports:

- Signed webhook verification using raw request bodies.
- Stripe customer and subscription identifiers.
- Configured support-price filtering.
- Subscription lifecycle events.
- Invoice payment and failure handling.
- Processed event tracking.
- Aggregate recurring funding calculations.

The webhook is registered before the application JSON parser in `app.js:219–222`, an important existing integration detail.

### What is missing

The support subscription schema does not establish an authoritative relationship to a Daily Page user account.

I found no general account entitlement service, commercial quota enforcement, member subscription-management interface, or established downgrade policy.

Existing event deduplication is useful, but the check/process/record sequence still requires concurrency, ordering and reconciliation review before it can govern feature access.

### Recommended architectural boundary

Preserve the following conceptual separation:

```text
Daily Page account
├── Authentication methods
├── Resource ownership
├── Access permissions
├── Optional billing relationship
└── Commercial capabilities
```

Future commercial capabilities should operate against stable internal account IDs. Ownership, privacy and moderation rules must remain authoritative regardless of subscription status.

**No entitlement service is necessary for M0 or M1.**

Existing financial support should continue independently. Prices, plan names, premium allocations, quotas and commercial timing remain exploratory or separately gated under M11.

No payment calls were made during this assessment.

---

## 10. Activity Forest integration

### Verified finding

The Activity Forest is already significantly connected to writing.

Principal integration references:

- `server/routes/forest.js`
- `server/routes/forestWriting.js`
- `server/api/v1/forest.js`
- `server/services/forestOwnerWritingPolicy.js`
- `server/services/forestWritingLifecyclePolicy.js`
- `server/services/forestOwnerGroupEvidence.js`
- `server/services/forestOwnerGroupReconciliationQueue.js`
- `server/services/forestOwnerTreeInclusion.js`
- `views/partials/_forest_writing_return.pug`
- `public/js/forest-writing-navigation.js`

Existing functionality includes:

- Authenticated owner access.
- Writing-to-tree identity mapping.
- Translation-variant selection.
- Tree inclusion and hiding.
- Writing-linked navigation and article return paths.
- Background reconciliation.
- Account deletion integration.
- Separate development availability controls for advanced Forest features.

The logical Forest writing identity is based on:

```text
ownerUserId + translationGroupId
```

The owner-writing policy recognizes both existing publication states and both visibility values.

The Block creation, status-update and deletion APIs enqueue reconciliation work at `server/api/v1/blocks.js:247`, `492` and `527`.

This has two important implications.

First, creating a persisted Block can have Forest consequences before it has been locked.

Second, introducing a new visibility or lifecycle value without reviewing the Forest policy could cause existing classification logic to treat writing as unresolved.

**Recommendation:** Keep M10's advanced integrations deferred while treating existing Forest compatibility as an immediate regression requirement.

In particular, Global Create must not create empty Blocks merely because a member opened the interface.

There is no reason for M1 to modify Forest terrain, structures, movement, economic systems or owner-world behavior.

---

## 11. Consolidated capability assessment

| Capability | Assessment | Suggested approach |
|---|---|---|
| Public article publishing | Existing | Preserve and improve |
| Global creation | Missing | Add shared entry point |
| Localized room discovery | Existing | Reuse |
| Searchable room picker | Partial | Extend directory data |
| Unified composer | Partial | Combine existing workflows incrementally |
| Autosave | Existing, limited reliability | Improve recovery and conflict handling |
| Real-time collaboration | Existing | Preserve |
| Genuine private drafts | Missing | Separate lifecycle decision |
| Explicit publication lifecycle | Partial | Define transitions |
| Multilingual content | Existing | Preserve family contracts |
| Rich article rendering | Existing | Improve reading presentation |
| Public profiles | Existing | Extend |
| Private workspace | Existing, partial | Reprioritize and expand |
| Public portfolio | Partial | Reuse writing queries with stricter selection |
| Authentication and recovery | Existing | Preserve |
| Authentication continuity | Missing | Extend current sessions |
| External identity providers | Missing | Add after linking design |
| Reactions and voting | Existing | Consolidate presentation |
| Comments and replies | Existing | Improve interaction and moderation |
| Notifications | Existing | Extend event types and preferences |
| Following | Missing | New relationship model |
| Private bookmarks | Missing | New relationship model |
| Member blocking and muting | Missing | New relationship and policy infrastructure |
| Personalized feed | Partial | Extend existing discovery |
| Onboarding | Missing | New optional member state |
| Achievements | Partial | Build on quest achievements |
| General publishing uploads | Missing | Extend media infrastructure deliberately |
| Stripe support processing | Existing | Preserve and audit |
| Member entitlements | Missing | Defer until demonstrated need |
| Forest writing integration | Existing | Preserve compatibility |
| Advanced social Forest integration | Exploratory | Defer |

---

## 12. Important cross-milestone dependencies

The highest-value architectural work consists of establishing a few dependable boundaries.

| Shared dependency | Affected milestones | Recommended direction |
|---|---|---|
| Publication and visibility policy | M1, M2, M3, M5, M6, M7, M8, M10 | Separate discoverability, direct reading, editing and publication state |
| Public member representation | M2, M3, M5, M6, M7 | Explicit public fields and stable account identity |
| Room selection | M1, M3, M6, M7 | Reuse localized room metadata |
| Authentication continuity | M1, M4, M5, M7 | Validated internal destinations |
| Markdown and media rendering | M3, M6, M8 | Preserve shared rendering behavior |
| Relationship records | M5, M6, M7 | Indexed, idempotent relationships |
| Notification policy | M5, M6, M7, M9 | Shared access and preference checks |
| Meaningful activity | M6, M7, M9 | Derive from existing records where possible |
| Account and content deletion | All persistent additions | Extend existing cleanup contracts |
| Translation-family identity | M2, M3, M6, M8, M10 | Preserve group and individual Block identities |
| Commercial capabilities | M7, M8, M10, M11 | Separate permissions from optional commercial access |

None of these dependencies requires a new microservice, general event bus or wholesale schema redesign.

---

## 13. Architectural risks and unresolved decisions

### 13.1 Security and trust findings

These findings come from source inspection. I did not attempt live exploitation or access production data.

| Priority | Finding | Recommended response |
|---|---|---|
| **High** | Public Block API responses can serialize management-sensitive fields, including anonymous management credentials. | Introduce explicit response field allowlists and regression tests. |
| **High** | The Block flag-list endpoint lacks an evident moderator authorization requirement. | Restrict access to authorized moderation before expanding reporting. |
| **High** | Existing unlisted drafts become public when locked. | Never represent them as private drafts. Resolve D04–D05 before changing lifecycle semantics. |
| **High** | Autosave persistence lacks an evident server-side stale-write precondition. | Establish conflict handling before extending the composer. |
| **High** | Several social and peer endpoints depend on today's open-collaboration assumptions. | Establish target-resource authorization before private content becomes available. |
| **Medium** | Consistent CSRF coverage needs verification. | Review mutation protections and session-cookie behavior systematically. |
| **Medium** | Public profiles and user responses expose starred rooms. | Resolve D02 before using stars for public interests. |
| **Medium** | Profile upload size limits need verification. | Establish upload policy before generalizing media storage. |
| **Medium** | Cached discovery and authenticated personalization could become mixed. | Preserve viewer-independent caches and apply private state separately. |
| **Medium** | Ordinary post deletion has a narrower apparent cleanup scope than account deletion. | Define dependent-record cleanup before adding follows, saves or achievements. |

The response boundary and report-list authorization should both be addressed before promoting creation more widely.

These are narrowly addressable issues. They do not require an authentication rewrite.

### 13.2 Migration risks

The existing migration scripts provide useful precedent:

- `scripts/migrations/migratePrivateVisibilityToUnlisted.js`
- `scripts/migrations/backfillBlockLanguageMetadata.js`
- `scripts/migrations/cleanBlockCollaborators.js`
- `scripts/migrations/populateRoomI18n.js`

The first is particularly significant. It demonstrates historical use of the `private` visibility value and an existing migration toward `unlisted`.

Reintroducing that value casually could create ambiguity between historical records and newly promised privacy semantics.

I did not inspect live database contents, so the presence or number of legacy records remains unverified.

For future migrations, I recommend additive changes, explicit legacy defaults, dry-run counts, idempotent updates, representative fixtures, and a reviewed rollback or forward-fix plan.

M1 should require **no database migration**.

### 13.3 Decisions requiring product review

| Roadmap decision | Engineering recommendation |
|---|---|
| D01 — Handles | Preserve usernames and existing URLs. Add optional display names separately. |
| D02 — Profile visibility | Introduce explicit public fields. Review existing star exposure before changing it. |
| D03 — Room requirement | Retain the current single required room for the first Global Create implementation. |
| D04 — Locking | Preserve existing locking initially. Decide later whether time-limited collaboration becomes an optional format. |
| D05 — Draft privacy | Introduce genuinely private writing through an explicitly approved lifecycle design. |
| D06 — Editor | Retain Markdown as the canonical format. |
| D08 — Reactions and voting | Improve labeling first. Preserve vote data and ranking behavior. |
| D09–D10 — Relationships and comments | Define privacy, moderation and notification policies before broad social expansion. |
| D13–D14 — Authentication | Introduce safe contextual return first, followed by verification continuity and independent provider work. |
| D20 — Metrics | Prefer minimal, meaningful and privacy-conscious events. |
| D21 — Forest | Preserve current writing contracts and defer advanced experiences. |
| D24–D29 — Membership | Preserve the free baseline. Defer commercial implementation and allocations. |

---

## 14. Recommended milestone ordering

The roadmap's overall sequencing remains appropriate.

I recommend several small refinements based on the actual implementation.

| Order | Milestone | Recommendation |
|---|---|---|
| 1 | M0 | Complete discovery baseline and address the narrow API response security issue. |
| 2 | M1 | Global Create using existing room-based creation. |
| 3 | M2A | Shared member identity and public profile presentation. |
| 4 | M4A | Safe authentication continuity, independently deployable. |
| 5 | M3B | Editorial reading improvements. |
| 6 | M3A | Unified composer, initially preserving lifecycle and collaboration. |
| 7 | M3 lifecycle extension | Approved private-draft and publication changes with compatibility coverage. |
| 8 | M5 | Extend social primitives, introduce bookmarks and following with trust controls. |
| 9 | M6 | Personalized discovery and differentiated homepages. |
| 10 | M7 | Optional onboarding and expanded personal workspace. |
| 11 | M8 | Additional formats and expressive media, once composer foundations are stable. |
| 12 | M9 | Evidence-led progression and community experiments. |
| 13 | M10 | Optional advanced Forest connections. |
| Separate approval gate | M11 | Membership implementation when tangible value and operational readiness exist. |

### Why adjust the sequence?

**Bring authentication continuity forward.** Existing authentication is mature enough to support an independent return-destination improvement.

**Allow reading improvements before the full composer.** Typography, bylines and article hierarchy are relatively isolated from collaborative persistence.

**Treat lifecycle redesign as a separate approval gate within M3.** Its consequences extend into search, profiles, quests, account deletion, SEO and Forest identity.

**Consider private bookmarks before following.** Bookmarks deliver immediate value in a small community, require no established social graph, and provide useful dashboard and onboarding functionality. Following remains central to M5.

**Keep advanced Forest and subscription development independent.** Existing compatibility is required immediately. Additional integrations can wait for their own product and engineering decisions.

---

## 15. Proposed first implementation slice

I recommend two very small consecutive PRs. The first protects the existing system. The second delivers the first visible community improvement.

### PR 0 — M0: Protect public Block API representations

**Recommended as the first authorized code change.**

#### Objective

Ensure public Block responses contain only fields appropriate for their intended consumer, while retaining existing editor, creation and translation behavior.

#### Likely affected files

- `server/api/v1/blocks.js`
- `server/utils/block.js`
- `server/db/blockService.js`, only where projection changes are necessary
- New focused API response specifications
- `spec/blockPermissionsSpec.js`, if additional permission coverage is needed

#### Acceptance criteria

- Public article and listing responses exclude management credentials.
- Creation responses preserve all fields required by the current frontend.
- Existing editor hydration, save-status display and translation lookup continue working.
- Anonymous collaborative writing retains its current behavior.
- Authorized metadata management, locking and deletion remain functional.
- No publication, schema, routing or visual changes.
- No Forest or billing changes.

#### Testing strategy

- Response-contract tests using representative Block records.
- Guest, creator, second-member and anonymous-author scenarios.
- Locked and in-progress records.
- Public and unlisted records.
- Existing permission and translation tests.
- Full Jasmine and lint regression checks.

The flag-list authorization finding should receive its own focused correction immediately afterward or alongside this work if the moderation policy is agreed.

---

### PR 1 — M1A: Global Create with a lightweight room chooser

**Recommended as the first user-visible feature.**

#### Objective

Allow an authenticated member to begin creating a contribution from anywhere in the main Daily Page interface, without first navigating the complete room directory.

#### Proposed experience

```text
Authenticated navigation

    Create
       ↓
    Choose a room
    ┌────────────────────────────────────┐
    │ Search rooms…                      │
    │                                    │
    │ Starred rooms                      │
    │   • Mathematics                    │
    │   • Literature                     │
    │                                    │
    │ Browse by topic                    │
    │   • Arts                           │
    │   • Science                        │
    │   • Languages                      │
    │                                    │
    │ View full room directory           │
    └────────────────────────────────────┘
       ↓
    Existing localized creation form
       ↓
    Existing collaborative editor
```

The displayed room names are illustrative. The implementation would use actual available rooms.

When a member is already viewing a room, Create should preserve that room context and open its existing creation form directly.

I recommend a small authenticated, server-rendered chooser page, provisionally `/create`, with progressive client-side filtering.

A dedicated page fits the existing Pug architecture, handles mobile navigation naturally, and avoids introducing a new global modal system.

#### Existing functionality to reuse

- `fetchAndGroupRooms(uiLang)`
- `getRoomMetadata()`
- `getRoomMetadataByIds()`
- Existing starred-room preferences
- `uiPath()`
- `isAuthenticated`
- Existing creation and editor routes
- Existing theme variables and responsive navigation behavior

#### Likely affected files

| File | Proposed responsibility |
|---|---|
| `views/navLinks.pug` | Add the shared Create action. |
| `views/layout.pug` | Adjust header placement if required. |
| `public/js/auth.js` | Preserve correct visibility on client-resolved authenticated pages. |
| `server/routes/blocks.js` | Add authenticated chooser route. |
| `server/services/localizedPaths.js` | Register the localized creation destination. |
| `server/services/seoPolicy.js` | Classify the chooser as a non-indexable utility page. |
| `views/rooms/choose-room.pug` | New lightweight chooser interface. |
| `public/js/create-room-picker.js` | New localized client-side filtering behavior. |
| `public/css/create-block.css` or a small chooser stylesheet | Scoped presentation. |
| `i18n/{locale}/nav.json` | Localized Create label. |
| `i18n/{locale}/createBlock.json` | Chooser labels, instructions and empty states. |
| `server/api/v1/blocks.js` | Authoritative room validation for ordinary creation, if included in this slice. |

These are proposed paths, subject to implementation review.

#### Acceptance criteria

**Navigation**

- Authenticated members can reach Create from the shared desktop and mobile navigation.
- The action remains available on pages that resolve authentication after rendering.
- Guests retain existing public navigation and existing permitted anonymous contribution paths.
- The chooser itself enforces authentication server-side.
- Existing editor navigation does not introduce additional silent-loss risks.

**Room selection**

- Room names and topics are localized.
- Search works without a new database search service.
- Existing starred rooms are presented privately to their owner.
- Invalid or unavailable rooms are handled safely.
- Room context is preserved when creation starts from an individual room.
- The complete room directory remains available.

**Publishing compatibility**

- Opening Create persists no Block.
- Searching or selecting rooms creates no writing activity or Forest records.
- Existing creation, editing, locking, translation and quest workflows remain unchanged.
- Existing room and article URLs remain valid.

**Interface quality**

- Keyboard-accessible controls and visible focus.
- Mobile and desktop usability.
- Light and dark theme compatibility.
- Long localized labels and RTL layouts supported.
- Appropriate empty and failure states.
- No accidental sitemap or indexing changes.

#### Testing strategy

| Test area | Approach |
|---|---|
| Navigation | Extend `spec/navigationDrawerSpec.js` and add actual template-render tests. |
| Authentication | Test authenticated, guest, expired-session and client-resolved states. |
| Room chooser | JSDOM filtering tests and localized room fixtures. |
| Routing | Use the existing `spec/support/inject.js` pattern. |
| Creation compatibility | Retain `spec/createBlockFormSpec.js` and existing quest-aware creator tests. |
| Permissions | Run `spec/blockPermissionsSpec.js` and `spec/blockVisibilitySpec.js`. |
| SEO | Extend `spec/seoPolicySpec.js` and `spec/seoResponsesSpec.js`. |
| Localization | Verify required keys across all 25 locales. |
| Visual regression | Compare authenticated and guest desktop/mobile captures in both themes. |
| Integration | Exercise creation, resume, lock and translation with isolated test accounts. |
| Broader regression | Full Jasmine suite and ESLint, including Forest compatibility tests. |

#### Explicit exclusions

This slice should exclude:

- A new post schema.
- Private draft semantics.
- A redesigned editor.
- New publication rules.
- New collaboration permissions.
- Additional post types.
- Following and bookmarks.
- Authentication provider integration.
- Billing and entitlements.
- Activity Forest changes.

Rollback would consist of reverting the navigation, chooser and related presentation changes. No data migration or reverse migration should be necessary.

---

## 16. Final recommendation

Daily Page has already accumulated a considerable amount of reusable community infrastructure. The principal challenge is making those capabilities more coherent, discoverable and trustworthy.

I would proceed with the following immediate development boundaries:

1. **Protect management-sensitive Block API responses.**
2. **Ship Global Create using the existing publishing infrastructure.**
3. Establish shared public identity and authentication continuity.
4. Improve reading and composition through independent, incremental changes.
5. Resolve private drafts and publication semantics before introducing new visibility guarantees.

The roadmap remains a strong guiding reference. The investigation primarily changes our understanding of what is already implemented, where compatibility matters, and which decisions must precede particular changes.

**M0 discovery is complete at the source-code assessment level.** Production data validation, clean-install testing and fully interactive browser baselines remain outstanding.

No application code, documentation, database records, schemas, dependencies or configuration were changed. The repository remains clean, awaiting review and authorization of the first implementation slice.
