# Daily Page — Community Architecture & Product Development Roadmap

**Version** 1.7 · Updated January 1, 2027

M0 through [M2A](community-m2a-public-contract.md) are deployed in production. The independent [avatar upload security fix](avatar-upload-security.md) shipped in #588. [M2B — Public Profile and Writing](community-m2b-public-writing.md) is implemented locally and awaiting review. The approved M2 sequence is unchanged. Each later slice requires separate authorization.

**Scope:** The writing platform, community experience, and interfaces connecting them to the Activity Forest; subscription-aware architecture and a provisional commercial launch.

[M0 architectural assessment and visual baseline](community-m0-assessment.md)

## 1. Executive summary

Daily Page should evolve from a primarily founder-authored, publicly accessible illustrated publication into a welcoming, member-driven creative community: a place to read, learn, write, discuss, discover people, and eventually explore and shape a shared virtual world.

The objective is not to reproduce AI Lounge, nor to abandon Daily Page's existing literary identity. The design study of AI Lounge is a reference for lowering participation barriers, giving membership personal meaning, and helping initially guided actions turn into genuine relationships. Daily Page should adapt those mechanisms to its own broader intellectual, literary, scientific, multilingual, and artistic purposes.

The central strategic shift is from **a platform on which the founder creates value** to **a platform on which members can create value for themselves and one another**. The existing article catalogue, rooms, quests, reading trails, and Activity Forest provide a foundation for doing this even before there is a large community.

The guiding phrase already associated with Daily Page captures the aspiration:

> A quiet place for writing, reading, and returning.

More functionality should make the site feel richer, not louder.

**Commercial direction (A):** Daily Page should become a sustainable independent business through optional memberships that expand personal creative capacity and, eventually, Forest capabilities. Preserve substantial free value. Design for future entitlements now, deepen tangible value through community and workspace development, and launch paid plans only when their benefits are ready. One paid tier initially is sufficient; a second is exploratory.

### Recommended implementation strategy

Do not undertake a single site-wide rewrite. Begin with a codebase audit and a sequence of small, independently shippable vertical slices. Prioritize:

1. A coherent visual/component foundation and safe navigation.
2. Radically reduced friction to create, save, and publish a contribution.
3. Beautiful reading experiences and credible, discoverable member identities.
4. Shared social primitives (following, reactions, comments, saving).
5. Compact discovery feeds and distinct authenticated experiences.
6. Context-aware registration, onboarding, and member activation.
7. Additional contribution formats, achievements, portfolios, collaborative experiences, and eventual forest integration.

This is a recommended ordering, not a commitment that every step must precede the next. In particular, lightweight authentication continuity and onboarding improvements can ship early, and profile foundations can be implemented alongside the composer in separate branches.

## 2. Evidence, approval status, and scope boundaries

### Design study basis

The founder joined AI Lounge and described the motivations, onboarding, social interactions, and publishing experience firsthand. The study also reviewed screenshots of Daily Page's public and authenticated homepages, private dashboard, public profile, room directory and creation flow, post editor, published post and creator views, and registration page, plus the founder's description of first login.

Other members' profiles were reviewed conceptually because they currently resemble the founder's public profile and there is little independent member-generated content to inspect. A dedicated room-level review remains outstanding, although the directory and room-based creation friction were discussed.

This roadmap consolidates the conversation. It is not a live interface or repository audit. Counts, specific implementation details, and feature availability mentioned in the conversation are snapshots, not guarantees of current production behavior. Confirm them against the checked-out code and test environment before making changes.

### Decision vocabulary

- **Agreed direction (A):** The founder endorsed the design direction in the conversation. Implementation details remain subject to review.
- **Recommended implementation (R):** A proposed first version, sequence, technical approach, or acceptance target that implements an agreed goal; not yet a binding engineering specification.
- **Exploratory (E):** A potentially valuable idea requiring more design, evidence, safeguards, or prerequisites. Do not build by default.
- **Deferred (D):** Out of the initial community launch scope unless explicitly reprioritized.

The founder expressed broad agreement with the prior recommendations, especially global creation, unified creation/editing, multiple scales of contribution, personalized member home, richer profiles, reading-page improvements, reactions, and onboarding. This is agreement on the direction, not blanket authorization to change authentication, data models, visibility, voting, publication semantics, or the Activity Forest without reviewing the consequences.

The subsequent monetization discussion established agreement on optional paid memberships, capability-based entitlements, meaningful free participation, basic privacy for all and protection of the Forest economy. Exact plans, prices, limits and launch timing remain exploratory. No billing or repository changes are authorized by this amendment.

### Non-goals

- Copying AI Lounge's visual interface, proprietary assets, branding, or business-centric culture.
- Replacing the current stack merely to adopt fashionable tooling.
- Hiding the public article catalogue behind login.
- Forcing gamification, social networking, or gameplay on members who simply want to read or write.
- Building fake activity, fabricating community statistics, or aggressively scraping and emailing prospective members.
- Requiring a large active community before the product provides value.
- Refactoring unrelated terrain, structural, movement, or economy systems in the Activity Forest.
- Launching paid tiers, changing existing billing or introducing new advertising during the initial community implementation without explicit approval. Subscription-aware design is in scope; commercial implementation is separately gated under M11.

## 3. Product principles

| Principle | Practical implication |
|---|---|
| Quiet richness | Spacious, deliberate interfaces; no relentless notifications, engagement bait, or public popularity contests. |
| Participation before perfection | A question, reflection, link, or photograph can be as legitimate as a formal article. |
| Immediate standalone utility | A single member can read, save, publish, learn, and explore even if nobody else is online. |
| Community compounds value | Each member's contributions should create opportunities for discovery and genuine interaction. |
| Intellectual serendipity | Preserve Surprise me, related and unrelated reading, room exploration, and evergreen archives. Do not optimize solely for recency or clicks. |
| Identity belongs to the member | Profiles are useful creative portfolios; public presentation and private behavioral data are distinct. |
| Respect the reader | Public writing remains accessible, with contextual invitations rather than arbitrary login walls. |
| Preserve depth, reveal complexity gradually | Mathematical notation, code, Markdown, multilingual writing, maps, and collaboration remain supported without burdening simple compositions. |
| Meaningful progression | Use optional milestones to help people discover the platform, not to reward spam, social status, or compulsive checking. |
| One coherent ecosystem | Writing, discussion, quests, people, and the forest should be connected through shared identity and navigation. |
| Accessibility and internationalization by default | Mobile layouts, keyboard use, screen readers, light/dark themes, and translated UI are definition-of-done requirements. |
| Protect trust | Explicit permissions, privacy-conscious defaults, abuse controls, safe uploads, and careful account linking are foundational. |

Additional commercial principles (A):

- **Free participation is real participation:** public reading and publishing, ordinary social interaction, discovery, basic private drafts, security and enjoyable core Forest gameplay must not require payment.
- **Sell expanded capacity, not basic rights:** richer private workspaces, organization, creative tools, customization and optional non-exploitative game capabilities are candidate benefits.
- **Protect creative ownership:** cancellation or downgrade must not immediately destroy, expose or confiscate writing or creations; provide clear retention, access and export rules.
- **No pay-to-win:** do not sell direct competitive or economic advantages that undermine the shared world. Avoid manipulative upsells or artificial friction in free workflows.

### What motivated participation in AI Lounge

| Observed motivation | Daily Page opportunity |
|---|---|
| Feeling invited, recognized, or part of a meaningful group | Cultivate a recognizable identity for intellectually curious and creative members without requiring exclusionary access. |
| Connecting to people with shared aspirations | Interest- and room-based discovery; recognizable authors and meaningful conversations. |
| Potential career advancement | Public, shareable body of work and project portfolio; no requirement for professional credentials. |
| Low-friction GitHub signup | Secure third-party authentication plus independent email registration. |
| Inspiration from other people's work | Discover feed, featured writing, projects, archives, community quests, and people. |
| Guided starter actions and karma | Dismissible onboarding and optional milestones that lead to real participation. |
| Organic replies, playtesting, and follows | Make reciprocity and repeated encounters natural, not transactional. |

The recruitment email appeared to the founder to be automated and based on GitHub activity; that mechanism was not independently verified. The transferable lesson is recognizing existing interests, not necessarily the method of obtaining contact information.

### The participation loop

```mermaid
flowchart LR
  A[Discover or receive an invitation] --> B[Join with minimal friction]
  B --> C[Personalize or explore]
  C --> D[Read, create, save, or respond]
  D --> E[Discover a person or idea]
  E --> F[Return, connect, or contribute again]
  F --> D
  D --> G[Build a personal body of work]
  G --> F
```

The onboarding checklist should seed this loop, not become the permanent reason to participate.

## 4. Existing foundation and audit requirements

The study identified or reported existing functionality worth preserving: public articles and room directory; room-based post creation; Markdown editor and live saving; banner media URLs; tags, descriptions, languages and translations; publication/locking behavior and in-progress views; comments, reactions and votes; author profiles, avatars, bios, statistics, writing streaks, recent activity, starred rooms and quests; related reading, unrelated discovery and reading trails; account verification; and Activity Forest development.

Prior project context suggests Node/Express, Mongoose, MarkdownIt, EasyMDE, MathJax, highlighting, localization, S3-backed media, sitemap generation, and a test suite. Check actual dependencies, versions, templates, and models before choosing libraries or naming paths. Do not assume the current deployment is identical to the branch under development.

**Codex discovery task (read-only):**

- Map current routes, controllers, middleware, database schemas, templates, styles, frontend modules, localization keys, tests, and feature flags to all eight surfaces.
- Trace creation from room selection through draft creation, autosave, visibility, public listing, publication/locking, translation, and post deletion. Determine whether the date-based or midnight-UTC lifecycle applies and where.
- Trace ownership, rights to edit and collaborate, anonymous actions, moderators, reporting, notifications, and public rendering.
- Identify how room membership, stars, tags, quests, reading trails, activity events, and profile statistics are stored and fetched.
- Trace authentication, verification, password reset, sessions, existing return destinations, cookie and CSRF controls, account uniqueness, and email delivery.
- Identify image upload facilities, object-storage rules, renderer sanitization, allowed embeds, preview handling, and limits.
- Trace public URL generation, canonical URLs, structured data, hreflang/translation relations, sitemap inclusion, and indexing rules.
- Determine whether features already exist partially (e.g., bookmarks, replies, reactions, following, profile links), and reuse them where appropriate.
- Obtain a baseline test result and capture desktop/mobile light/dark screenshots with representative profiles and posts, including sparse/empty data.
- Report concrete paths and relevant symbols, risks, dependencies, missing tests, and a proposed first implementation slice; do not modify code during the audit.

**Subscription-aware audit extension (R):** locate any existing Stripe integration, customer/subscription records, billing routes, webhook verification, account settings, feature flags, storage limits and Forest access rules. Document actual state and reuse opportunities; do not assume billing is absent or production-ready. No payment calls, migrations or plan changes during M0.

## 5. Eight interface areas

### 5.1 Public homepage

**Current observation:** Public and authenticated homepages are nearly identical. The current homepage has a distinctive literary atmosphere, atmospheric images, discovery doors, Surprise me, trending tags, quest panels, and article cards. Large uniform cards and visible zero-activity counters can make exploration inefficient.

**Agreed direction (A):** Preserve the quiet illustrated journal aesthetic and public discovery; improve the ability to find both people and ideas. Make clear why membership matters without requiring membership to read.

**Recommended scope (R):**

- Keep the recognizable public identity, "Wander somewhere," room discovery, and serendipitous exploration where they remain useful.
- Introduce a concise value proposition and a non-intrusive invitation to join; communicate reading, writing, community, and the forest in proportion to their actual availability.
- Use compact, attractive content previews, preserving immersive imagery for full article views.
- Surface evergreen archive entries, reading trails, relevant rooms, selected quests, and real member contributions.
- Add author identity on cards and links to public profiles; allow public discovery of people who have opted into visibility.
- Where appropriate, show featured members and actual community activity; replace empty trending modules with curated content rather than fake statistics.
- Keep public content server-rendered/indexable where the existing architecture supports it; preserve search-friendly URLs and metadata.

**Acceptance criteria:**

- Anonymous members can discover and read existing public articles without account creation.
- Page clearly communicates Daily Page's purpose and has a discoverable signup path.
- Cards adapt to image/no-image, short/long title, multilingual content, and sparse metadata.
- No dead-end modules, invented statistics, or intrusive signup overlays.
- Existing public deep links, language versions, canonical and sitemap behavior remain correct; no accidental exposure of drafts.
- Responsive, keyboard-accessible layout with both themes.

### 5.2 Authenticated homepage

**Current observation:** Logging in mostly changes navigation and permissions; it does not yet create a distinct sense of personal home.

**Agreed direction (A):** Build a personalized community headquarters that answers "What's happening in my world?" rather than simply reusing the anonymous homepage.

**Recommended scope (R):**

- Global Create action plus a homepage prompt, e.g. share a thought, question, or longer piece.
- A compact, dismissible welcome/onboarding section and optional first-step progress, not a mandatory wall above content.
- Feed views such as Discover, Following, Recent, and Rooms; preserve an accessible chronological option.
- Type-aware cards, author avatars/identity, excerpts, optional media, interaction controls, timestamp, room and tags.
- Interleave occasional genuinely useful modules: suggested members/rooms with reasons, featured member, active conversations, unanswered questions, quests, archive entries, and relevant announcements.
- Personalize using declared interests, language and existing room preferences; include fallback archive content where follows or fresh posts are sparse.
- Surface a small amount of private dashboard information (continue draft, saved reading, forest entry) through reusable components, not duplicated implementations.
- Allow members to dismiss modules and adjust notification/feed preferences. Resurfacing posts with new replies should be meaningful and deduplicated.

**Acceptance criteria:**

- Logged-in and anonymous homepages differ intentionally while sharing common components.
- New members with zero follows still have useful feed content and clear next actions.
- Following view respects actual follow relationships; an empty view explains how to find authors.
- Personal recommendations have understandable reasons; private data and precise user location are not exposed to others.
- Feed handles pagination/cursors, loading, failure, empty states, and return navigation without duplication.
- Drafts and restricted content do not leak into public or other members' feeds.
- Long article cards no longer routinely consume an entire viewport; image-first posts can still display larger media where appropriate.
- No fabricated activity or compulsive infinite-feed requirement; user can reach navigation and footer.

### 5.3 Private member dashboard / personal workspace

**Current observation:** Dashboard already includes identity, bio editing, continue writing, recent activity, streaks, starred rooms, quest achievements, statistics, and account security. Much of this is useful but not organized by purpose.

**Agreed direction (A):** Make the dashboard inward-facing: a private workspace to cultivate creative life, resume pursuits, and manage personal preferences. Separate public presentation and account settings.

**Recommended scope (R):**

- Prioritize unfinished drafts and clear Continue writing actions, saved posts/collections, starred rooms, conversations, and relevant quest progress.
- Provide personal history and statistics (writing activity, streaks, posts, reader response) as optional context rather than a score of worth.
- New members receive useful recommended reading and starter steps instead of rows of zeros.
- Move private security, account linking, recovery, notifications, privacy, appearance, language, and subscription controls into logically grouped account settings.
- Link clearly to Edit public profile and View as visitor.
- Coordinate dashboard modules with authenticated homepage; avoid two competing "homes."
- Later: creative activity calendar and author analytics, with privacy controls.

**Acceptance criteria:**

- Only authorized account owner (and explicitly authorized operational access) can see private drafts, private saved items, settings, and behavioral analytics.
- A returning author can resume an existing draft directly; a new member has clear actions even without drafts.
- Public-profile preview accurately reflects guest visibility.
- Existing drafts, streaks, quest achievements, room preferences, and account security functions remain accessible.
- Account controls are discoverable but not mixed into the public identity showcase.
- Dashboard handles empty, many-item, and error states, mobile and localized labels.

### 5.4 Public member profile

**Approved M2 direction**. A shareable editorial portfolio should make an established author, a creative writer and someone with only a handle equally welcome. Give personal identity and writing priority. Keep empty modules off the public page and offer guidance privately.

- Preserve the exact handle and existing links. Offer a display name, headline, bio, avatar, optional cover artwork, declared room interests, languages and safe external links.
- Provide a private editor and a visitor preview. Keep the same public content for owners and visitors. Show owner controls separately.
- Lead with eligible published writing, with filters, pagination, room context, role attribution and up to three featured pieces. Keep the existing public archive reachable.
- Keep earned recognition for public quests. Keep private activity, progress, stars, streaks and account data off the public profile and public user API.
- Leave following to M5, persistent projects to later review and Forest connections to M10.

**Acceptance criteria:**

- A visitor can identify the author and browse all public published contributions directly from the profile.
- Featured items are authorized public items and gracefully disappear if removed or made inaccessible.
- Old profile URLs resolve correctly, and profile changes do not orphan posts or follow records.
- User-supplied text, URLs, and images are validated and rendered safely.
- Public output contains no private account details, drafts, hidden preferences, or settings.
- Sparse profiles still look complete; empty placeholders are conditional rather than misleading.
- Profile edit, preview, and public view work with missing avatar/banner, long names, localized text, and keyboard controls.

### 5.5 Other members' profiles / social relationships

**Current observation:** No separate screenshot inspection was needed; another member's profile is essentially the public view reviewed above. The founder reports little or no other member-generated content. Design for this cold start rather than assuming an established network.

**Agreed direction (A):** Improve ways to discover people, recognize familiar faces, and establish voluntary ongoing relationships.

**Recommended scope (R):**

- One-way member following: follow/unfollow, appropriate followers/following lists, and a Following feed.
- Reusable compact identity/byline component across articles, feed, replies, room activity, quests, and profile previews.
- Member discovery/search using public profile data, declared interests, languages, rooms, and eligible contributions; provide transparent recommendation reasons (e.g. "Also interested in physics").
- Choose privacy policies for discoverability, follower lists, and notifications before rollout.
- Integrate mentions, replies, follow notifications, and respectful controls; support mute/block/report before introducing interactions likely to enable unwanted contact.
- For early community sizes, prioritize human-curated introductions, archives and founder-led participation; never invent members to fill cards.
- (E) Optional shared projects, collaboration requests and private messaging, only after spam, privacy, blocking and moderation are ready.
- (E) Location-based discovery or local events only with explicit opt-in, coarse geography and a demonstrated need. Not a prerequisite.

**Acceptance criteria:**

- Repeated follow/unfollow requests are idempotent and authorized; no duplicate edges or self-follow.
- Following feed and discovery honor block, privacy, publication, and deletion rules.
- Recommendations use only permitted signals and gracefully fall back when no matches exist.
- Follow and mention notifications deduplicate, respect preferences, and never reveal restricted content.
- Account deletion/deactivation has documented cleanup or archival behavior.
- No public precise-location inference; no mandatory real name or linked account disclosure.

### 5.6 Post creation and editing

**Current observation:** Creation starts through a room, often after navigating grouped categories in the room directory. A field-heavy creation screen is followed by a separate continuous Markdown editor with description, banner URL, toolbar and metadata. In-progress posts are exposed through a dedicated site view according to existing rules. This creates considerable procedural friction and may make short contributions feel undeserved.

**Agreed direction (A):** Make creation globally accessible, with a unified creation/editing canvas; support multiple contribution scales; progressively reveal sophisticated options instead of presenting a form for every property.

**Recommended scope (R):**

1. **Global entry point:** Add an accessible Create action to authenticated navigation and relevant homepage/room contexts. Room creation preselects that room. Begin composing without navigating the directory first; allow room selection before publish, subject to existing requirements.
2. **Unified workspace:** One composer for new posts, resumed drafts, and authorized edits. Start with title/body and lightweight context; retain room, description, cover, tags, language, visibility and other settings using secondary panels or a publication review step.
3. **Room selector:** Search by localized names/categories and applicable aliases, show recent/starred rooms, optionally suggest relevant destinations. Keep full directory browse available. Do not expose inaccessible rooms.
4. **Writing and preview:** Retain Markdown as a dependable authoring format, with a usable preview that reflects actual published rendering. Expand toolbars for headings, emphasis, lists, links, blockquotes, code, images and supported embeds; retain equations, maps/Street View, and translations.
5. **Editor affordances:** Render actual cover image preview (not only a URL). Add safe upload, paste, drag/drop, URL insertion and clear removal. Consider accessible rich-text Write mode alongside Markdown only when round-trip fidelity is demonstrated.
6. **Autosave and reliability:** Discreet saving/saved/error states, retry and recovery, protection from lost or stale edits, and clear handling of navigation away. Avoid creating publicly visible empty posts just by opening Create.
7. **Publication:** Make draft vs public publication explicit. Preserve permissions and existing collaborative/locked-post behavior until a separate lifecycle decision. Prefer private new drafts by default if product rules permit; intentionally exposed collaborative drafts may be distinct. Visibility and editing permission are separate axes.
8. **Contribution presets:** Begin with Article, Discussion, Question and perhaps a short Reflection using the same underlying entry entity. Expand to Resource (URL), Project update, Milestone and media posts as justified. Preserve title/body on switching types, expose only relevant optional fields, and adapt action language.
9. **Publication review:** Keep room selection, language, visibility, collaborator access, tags, and preview easy to confirm. Do not force optional fields for simple contributions once rules are deliberately updated.
10. **(E) Revision history and collaboration:** Explicit invitations, permissions, authorized editing, conflict handling, shared drafts, and revision/archive behavior; optional passage-specific feedback later.

**Acceptance criteria:**

- From any authenticated page, a user can reach the composer in one clear action; room context is retained if applicable.
- Creating a post, editing an existing draft, and authorized editing of a post use a consistent workspace and preserve existing editorial capabilities.
- A writer can share a short contribution without completing irrelevant fields; required fields and validation are explained.
- Entered text survives mode/type changes, autosave cycles, safe navigation/reload where promised, and recoverable connectivity errors.
- Markdown rendering and math, code, tables, embedded maps, images, multiple languages, and existing article formatting have regression coverage.
- Cover/inline media updates are reflected visually; uploads are validated, authorized, limited, and errors are recoverable.
- Public visibility transitions are intentional; drafts, in-progress and restricted content follow documented rules; existing locking/collaboration tests pass.
- Concurrent/stale writes cannot silently overwrite newer content without a conflict policy.
- Existing create/edit endpoints, URLs and legacy posts retain compatibility or have documented migrations.
- Composer is usable via mobile and keyboard, including focus, labels, dialogs and errors.

### 5.7 Published posts and social interaction

**Current observation:** Public posts have banner art, content, related-reading sidebar, author metadata, translations, votes, emoji reactions and comments. Creator actions are additionally visible. Wide text lines, fragmented metadata and ambiguous/redundant reactions weaken reading and engagement.

**Agreed direction (A):** Treat an article as both a destination and doorway into the community. Improve reading typography, editorial hierarchy, reactions, conversations, author discovery, saving and navigation.

**Recommended scope (R):**

- Reading measure initially target roughly 65–80 Latin-script characters per line, body font ~17–19 px and line height ~1.6–1.8; test actual readability across scripts and devices. Consider optional serif reading typography. Preserve wider breakout layouts for math, diagrams, code, tables, Street View/maps and media; do not constrain all content indiscriminately.
- Editorial header: room/type context, title, description as subtitle/standfirst (no unnecessary database labels), author avatar/name/headline, date, reading time where useful, translation availability and clear post status.
- Unified actions: React, Discuss, Save, Share; Follow author prominently but unobtrusively. Overflow creator edit/delete/management actions; destructive operations require appropriate confirmation. Guest actions should preserve intended destination after authentication.
- Reactions: meaningful, recognizable labels with accessible names and tooltips. Candidate vocabulary: Loved, Insightful, Inspiring, Thought-provoking, Well crafted, Amusing, Surprising, Relatable. Labels communicate intent; emoji/icons complement rather than replace semantics. Show only useful nonzero counts, allow undo, and consider whether one or multiple per account.
- Decide relationship between reactions and existing up/down votes; avoid redundant prominent scores. Preserve historical data and any ranking dependency until explicitly decided. Separately assess votes for quests/proposals.
- Invite comments with a conversational prompt; use a friendly empty state, not conspicuous zeros. Add or improve replies, threading, mentions, formatting, comment reactions, author responses, edit/delete semantics, notifications, rate limiting and moderation in increments.
- Author endcard: public bio, profile link, follow action, selected other work; use sparse fallbacks.
- Preserve Related reading vs Elsewhere on Daily Page, a distinct serendipitous discovery mechanism. Improve thumbnails/density; relocate recommendations naturally on mobile. Optional table of contents or reader mode for longer articles.
- (E) Personal collections, explicit references between posts, continuation/response links, passage-specific discussions and richer author analytics.
- (E) Optional forest doorway from articles whose writing is represented in the Activity Forest; no gameplay prerequisites for reading.

**Acceptance criteria:**

- Article text is comfortably readable on typical desktop/mobile widths without unintended horizontal overflow; wide technical content remains usable.
- Existing titles, descriptions, author attribution, translations, content and media render correctly, with canonical navigation preserved.
- Author identity and contribution discovery are easy to reach from both header and endcard.
- Reactions are interpretable without relying on color or emoji alone; selected state and counts are consistent across feed/article.
- Anonymous reading and sharing stay accessible; social actions enforce server-side authorization.
- Creator-only controls never appear to or work for unauthorized visitors.
- Comment creation and replies respect moderation, permissions, block/mute and notification preferences; no accidental duplicate submit.
- Existing related-reading logic, tags and reading trails are preserved, or deliberately migrated with tests.
- Zero/empty states encourage meaningful actions without fake engagement or public ranking pressure.

### 5.8 Registration and first login

**Current observation:** Minimal email/username/password registration; email verification leads to a success message, then requires logging in again; first login simply redirects to a sparse dashboard. No special onboarding or third-party authentication.

**Agreed direction (A):** Retain registration simplicity but make it an invitation into the community. Reduce friction, preserve intent, and give first-time members immediate value. Add independent, optional social sign-in.

**Recommended scope (R):**

- Refresh registration/login appearance using the existing identity and atmospheric artwork. Explain why joining is worthwhile without overcrowding the form. Keep independent email/password and accessible labels, password management, terms/privacy navigation and recovery.
- Preserve validated intended destination/action across sign-in, signup, verification, and provider callbacks. Someone signing up to comment should return to the original article and composer, not be trapped in a wizard.
- Brand verification email and confirmation interface; allow a verified pending session to continue in the original browser when security design permits. Cross-device verification and expired sessions may require login; no bypass of authentication.
- Add Google first for broad applicability, then GitHub for technical/scientific creators. Provider identity is independent of the Daily Page account; use stable provider identifiers, verified claims where appropriate, explicit secure linking/unlinking and recovery.
- Optional short first-login experience: choose interests, optionally personalize profile (avatar/bio/headline), then choose reading, writing, discovery or forest. All steps skippable and resumable where useful.
- Persist an onboarding completion/dismissal state so welcome flows do not reappear indefinitely; surface a dismissible checklist on member home/dashboard.
- Detect meaningful starter actions automatically (profile, choose interests, explore a room, read/save, react, comment, follow, publish, forest visit as available). Do not require every path; acknowledge that some members are readers, creators, conversationalists, or explorers.
- (E) Personal achievements and progression for meaningful actions. Avoid making public popularity or point totals central to membership.
- (E) Apple, passkeys, and additional providers if justified by member demand.
- Separate Activity Forest onboarding/tour from site registration. Do not demand game knowledge to read an article.
- Instrument privacy-conscious activation funnel: signup started, account created, verified, first authenticated visit, first meaningful action, return within 7 days. Treat metrics as experiments, not surveillance.

**Acceptance criteria:**

- Email registration, verification, login, recovery, and existing accounts continue working safely.
- Verification links are expired/single-use as required by the design, and pending sessions cannot be hijacked or upgraded on the wrong account/device.
- Safe internal return destinations work; external/open redirects and tampered/expired state are rejected. No duplicate comments or other unintended side effects.
- Provider integration uses validated callback state and appropriate PKCE/nonce as applicable, identity uniqueness and anti-takeover linking safeguards; no credentials or tokens in logs. Verify actual provider requirements when implementing.
- User can skip onboarding and use the site immediately; optional profile/interest fields save and can be edited later.
- A new member with no content/follows receives real recommendations and useful first steps.
- Existing members are not involuntarily sent through new-user onboarding or stripped of preferences.
- Checklists reflect actual actions, not fake progress, and can be dismissed.
- Analytics exclude raw private message/post content, credentials, and unnecessary identifiers; retention and privacy choices are documented.

## 6. Cross-cutting product systems

These systems cut across all eight interfaces. Implement underlying capabilities once, then expose them through reusable components and surface-specific presentation.

### 6.1 Room architecture, discovery, and navigation

The directory is useful as a structured catalogue but currently requires navigating grouped categories to create posts. Preserve the room concept while reducing the cost of choosing one.

- Searchable room picker, browseable directory, starred/recent rooms, contextual preselection, meaningful empty states.
- Review individual rooms later: description, featured/evergreen writing, current discussions, relevant quest or reading trail, room-specific create action, and people who publicly express interest.
- Distinguish private star/bookmark preferences from public membership or follow relationships. Do not introduce mandatory joining if it serves no product purpose.
- Existing categories, identifiers, URLs, public snippets and translations remain valid.
- Navigation should scale with the richer product: Create, read/discover, rooms, forest, notifications, profile/dashboard, and settings. Determine desktop/mobile hierarchy through a focused design pass, not by filling the top bar with every feature.

### 6.2 Shared entry model and contribution types

Prefer a common entry/post abstraction with a small type discriminator and type-specific validated fields, rather than seven independent publishing services. This is a conceptual decision pending schema audit, not a directive to rename existing models.

| Contribution intent | Suggested type | Special requirements | First-release recommendation |
|---|---|---|---|
| Develop a substantial thought | Article | Full Markdown/media, description optional per policy, reading time | Keep existing type as compatibility default |
| Exchange perspectives | Discussion | Conversation-oriented presentation | Early |
| Seek understanding | Question | Prompt/context; answer status optional | Early |
| Share a short reflection or observation | Reflection | Minimal required fields | Early if justified |
| Share a resource | Resource | External URL, safe preview, commentary | After link/media infrastructure |
| Share something built or underway | Project update | Optional project reference, URL, media | Later |
| Celebrate an accomplishment | Milestone | Short narrative/photo | Later |
| Solicit a choice | Poll | Validated options, vote model, closure/results/privacy | Later |
| Share art, photograph, map or creative experiment | Media contribution | Media-aware card | Preset initially; separate model not necessary |
| Contribute to shared undertaking | Quest contribution | Existing quest relation and progress | Integrate existing functionality |

A persistent project is potentially a separate entity: profile portfolio item, ownership/permissions, description, external links, media, status and a feed of related updates. Do not equate the project itself with a one-time announcement. Validate the demand for persistent projects before creating a new service/model.

Shared entry capabilities: author, title/body, room association, language/translation, tags, media, visibility, publication state, timestamps, moderation, search, reactions, comments, saves, notifications, links, and feed rendering. Reuse existing identifiers and canonical routes where practical.

### 6.3 Publication lifecycle and editorial preservation

A proposed conceptual lifecycle:

```mermaid
flowchart LR
  D[Private draft] --> P[Published]
  D --> C[Collaborative draft optional]
  C --> P
  P --> R[Revision or archive if supported]
```

This is an exploratory model, not a representation of current locking behavior. Decide whether Daily Page's original time-limited collaborative writing is an explicit optional format rather than a rule applying to every entry. Preserve legacy semantics until intentionally migrated.

Open issues: draft creation timing, autosave concurrency, editability after publish, publication/locking date, anonymous and collaborator permissions, public in-progress listing, archive visibility, canonical URLs, translations, rights to delete, revision retention, and policy for edits after comments/reactions. Model **read visibility**, **edit permission**, and **lifecycle state** separately, even if existing storage uses different fields.

### 6.4 Shared design system

- Audit current CSS/token/component organization before introducing new abstractions. Build on the existing typography, imagery, light/dark themes, iconography and internationalization.
- Shared tokens: spacing, text hierarchy, reading measure, line-height, interactive states, contrast, focus, radii, borders, surfaces, media ratios.
- Shared components: avatar/byline, profile summary, entry card, room/tag chip, action bar, accessible reaction picker, comment composer, compact recommendation card, media upload/preview, empty state, loading/error state, dialog/overflow menus, searchable selectors and dismissible modules.
- Use real data, optional labels, and honest empty states; avoid decorative badges, gratuitous counters, filler copy.
- Preserve rich mathematical and multilingual rendering. Test long localized strings, non-Latin scripts and RTL if supported, line wrapping, pluralization, locale-specific dates and keyboard focus.
- Use a distinct Daily Page visual language rather than copying AI Lounge. Retain the calm illustrated editorial identity and adapt layout density to purpose.

### 6.5 Social primitives, engagement, and trust

| Primitive | Surfaces consuming it |
|---|---|
| Member identity/profile summary | Profile, homepage, entry header/card, comments, search, room and quest summaries |
| Following | Profile, byline, recommendations, Following feed, notifications, onboarding |
| Reactions | Entry detail, feed, activity, author notifications, achievements |
| Comments/replies/mentions | Posts, discovery, notifications, dashboard, moderation |
| Bookmarks | Entry action bars, personal workspace, optional collections, onboarding |
| Interests/room preferences | Onboarding, profile, discovery, feed, room selector |
| Draft/publication service | Create, editor, dashboard, profile, feed, SEO/indexing |
| Media and preview rendering | Editor, article, profile, feed cards, projects |
| Meaningful activity events | Notifications, onboarding, progress, analytics, recommendations |
| Access control and moderation | All public/private surfaces and background jobs |

Establish interaction constraints and policies before scaling: abuse/rate limiting, spam, report handling, moderation tools, block/mute semantics, account deletion, content deletion, notification opt-ins, and visibility enforcement. Treat every action as server-authorized; client UI alone is not security. Design accessibility and respectful disagreement intentionally.

### 6.6 Achievements, progression, and member activation

AI Lounge's useful design pattern is guided starter tasks with clear progress, contextual actions, meaningful descriptions, earned dates, repeatable achievements, selectable featured achievement, and distinction between public earned and private locked goals.

Daily Page need not implement all these at once.

**R — first version:** Dismissible checklist that recognizes completed actions automatically, links to the relevant interface, and works before a large community exists. Provide multiple valid ways to participate. No points engine needed for the initial checklist.

**E — subsequent achievements:**

| Example | Meaning |
|---|---|
| Scribe | First published entry |
| Curious Mind | Meaningful reading/exploration milestone |
| Conversationalist | First substantive comment or reply |
| Polymath | Exploration across subjects |
| Polyglot | Writing in more than one language |
| Scholar | Writing milestone |
| Pioneer | Early membership, if the community values it |
| Forester / Architect | Verified forest exploration or building milestone |
| Benefactor | Meaningful community contribution with suitable criteria |

Distinguish participation experience from social reputation and specific achievements. Exact names, images, criteria, counters, repeats, levels, secret achievements, public visibility, and any scoring remain undecided. Do not reward meaningless clicks or raw posting volume; consider eligibility, event idempotency, deletion, reversals, anti-farming and opt-outs. Keep leaderboards, recruitment incentives, public comparative streaks and competitive reputation deferred. A person's worth is not their metrics.

### 6.7 Activity Forest integration boundary

Keep Activity Forest development as a parallel initiative with distinct engineering milestones. Community Architecture should not block or refactor the current forest structural/terrain work.

Potential connections, all contingent on game readiness and product decisions:

- Common account identity and optionally visible profile/avatar/forest presence.
- A profile's Visit forest or visit homestead link, subject to world access and consent.
- Article links to the corresponding tree/place if writing-to-tree mapping exists and the location can safely be exposed.
- Optional post-publication invitation to visit an associated tree, not an interruption to publishing.
- Meaningful cosmetic commemorations of contributions (bookshelf item, plaque, decorative object), rather than gameplay power for posting volume.
- A separate, optional first-entry forest welcome/tutorial, oriented toward navigation and discovery.
- Shared quests, collaborative creative projects, and encounters that connect intellectual and spatial identities.

**Acceptance gate before integration:** Stable entry points, identity mapping, permissions, unavailable-world fallback, and a decision on what geographic/world data is public. No rewards that encourage spam or compromise game economy; no profile or article dependence on live game availability.

### 6.8 Memberships, entitlements and sustainable revenue

**Agreed direction (A):** one coherent membership across writing and the Forest, with a substantial free experience. Design for one or more paid tiers without committing to a second paid tier. Commercial launch is not a prerequisite for community development.

#### Candidate membership structure (E)

| Capability | Free | Plus (illustrative $8/month) | Patron (illustrative $15/month) |
|---|---|---|---|
| Public reading, writing, discovery and social participation | Included | Included | Included |
| Basic private drafts, privacy, account security and export | Included | Included | Included |
| Personal workspace | Useful baseline | Expanded private notebooks, collections and organization | Higher capacity, if justified |
| Creative tools and profile customization | Core tools | Additional tools and customization | More extensive options |
| Activity Forest | Enjoyable core gameplay | Optional additional creative capabilities, cosmetics or ad-free experience if ads exist | Expanded world-building/customization only if fair |
| Supporter recognition | Not required | Optional | Optional patron recognition |

Names, prices, quotas, advertising arrangements and feature allocations are hypotheses, not launch requirements. No new ads are authorized. Prefer a single paid plan until a distinct second-tier value proposition is demonstrated. Do not promise unfinished Forest functionality or sell advantages in scarce resources, progression, trading or competitive outcomes without a separate economy review; direct pay-to-win advantages are excluded.

#### Entitlement architecture (R)

- Separate account identity, authentication provider, billing customer/subscription, resource ownership, access permissions and commercial capabilities. Link billing to a stable internal account, not an email or OAuth provider identity.
- Centralize capability and quota evaluation rather than scattering checks for plan names. Conceptual interfaces: `entitlements.can(user, 'writing.privateCollections')` and `entitlements.getLimit(user, 'forest.structureCapacity')`. Names are illustrative; audit existing abstractions first.
- Enforce permissions and entitlements on the server for all relevant reads/writes and realtime operations; UI checks are explanatory only. An entitlement never overrides ownership, privacy, moderation or collaboration permissions. Enforce quotas atomically where concurrent writes are possible.
- Keep plan-to-capability mapping separate from provider price IDs. Support future plan changes, trials, complimentary access and grandfathering without rewriting feature code; implement these extensions only when needed.
- During M0 establish contracts and inventory existing code. Introduce the smallest reusable entitlement abstraction when the first real gated feature requires it. Do not build speculative billing infrastructure or gate existing free functionality as part of unrelated PRs.
- Define downgrade and cancellation behavior per resource type before charging: retain private visibility and ownership, allow reading/export/deletion, and consider restricting new over-limit creation rather than deleting existing content. Forest assets require explicit safe persistence and economy rules. Disclose retention policies before purchase.
- Billing integration, when approved, must handle verified and idempotent webhooks, duplicate/out-of-order events, reconciliation, failed payments, grace periods, refunds and cancellation. Do not grant access solely from a client checkout success redirect. Avoid storing card data; use provider-hosted payment flows where appropriate.

#### Cross-feature touchpoints (R)

| Milestone | Design consideration, not automatic implementation scope |
|---|---|
| M0 | Audit billing and establish entitlement/privacy invariants. |
| M2 | Allow optional supporter recognition and future customization without status pressure. |
| M3 | Keep privacy, publication lifecycle, editing and collaboration distinct from commercial access. |
| M4 | Stable identity across authentication methods and secure account linking. |
| M5 | Preserve ordinary social participation for all. |
| M7 | Basic private drafts for everyone; richer private workspaces and quotas are candidate paid value. |
| M8 | Consider storage and creative-tool capacity without weakening basic publishing. |
| M10 | Review premium capabilities against game fairness, persistence and economy contracts. |
| M11 | Implement approved commercial offering once tangible value and operational readiness exist. |

**Acceptance gate:** free users retain meaningful participation and basic privacy; paid capabilities cannot bypass access controls; downgrades preserve existing data and privacy; the Forest remains enjoyable without payment; no subscription dependency on unfinished game services.

## 7. Dependency map and sequencing

```mermaid
flowchart TD
  A[M0 audit and shared foundations] --> B[M1A global create and room picker]
  B --> B1[M1B navigation and mobile drawer]
  B1 --> B2[M1C Meridian and Orchard identities]
  B2 --> B3[M1D Activity Forest release gating]
  B3 --> B4[M1E Room taxonomy and editorial refresh]
  B4 --> B5[M1F Room experience and discovery]
  B5 --> C[M2 public identity and profile]
  A --> D[M4 authentication continuity]
  B --> E[M3 unified composer and article presentation]
  C --> E
  E --> F[M5 shared social actions]
  C --> F
  D --> F
  E --> G[M6 compact discovery and homepage]
  F --> G
  C --> G
  G --> H[M7 onboarding and private workspace]
  D --> H
  F --> H
  E --> I[M8 additional types and media]
  H --> J[M9 achievements and community experiments]
  I --> J
  J --> K[M10 optional forest and advanced systems]
  A --> L[M11 provisional memberships]
  H -. candidate writing value .-> L
  K -. only for Forest benefits .-> L
```

Arrows indicate meaningful dependencies, not a prohibition on parallel branches. M1 can reuse existing creation routes without waiting for the final composer; M3 can ship reading improvements before following is available. M4 can be shipped at any point after M0. Public homepage improvements and dashboard empty states can ship independently in earlier phases. Each milestone below should be subdivided into small PRs, each of which has its own working behavior and tests.

| Dependency | Why it matters |
|---|---|
| Access/lifecycle → editor, feeds, profiles, sitemap | Prevent draft leakage and unauthorized edits; preserve previously published content. |
| Identity/profile → social discovery and byline | Consistent display names, avatars, handles, links, and visibility. |
| Follow service → Following feed, suggestions, notifications | Shared authoritative graph; no duplicated relationship logic. |
| Interests/room semantics → profile, onboarding, suggestions | Avoid conflating private bookmarks with public interests. |
| Renderer/media → creation, preview, article, feeds | Safe consistency, no divergent Markdown or embed behavior. |
| Reaction/comment service → cards, notifications, activity | One source of truth for counts and permissions. |
| Authentication continuity → guest social actions | Return people to the action that motivated signup. |
| Meaningful activity events → onboarding/achievements/analytics | Shared idempotent event definitions; no conflicting counters. |
| Content types → cards/filters/search | Backward-compatible type handling; no premature schema fragmentation. |
| Forest contracts → profile/article/game integration | No dependency on unfinished or unauthorized world services. |

M11 requires a validated paid value proposition, stable identity/access contracts and operational billing readiness, not completion of M1–M10 in numerical order. M7 is a likely source of initial paid writing value; M10 is conditional on selling Forest benefits. No commercial dependency should delay M1–M6.

## 8. Incremental implementation milestones

Priorities: P0 = launch foundation or major friction reducer; P1 = important community value; P2 = enrichment; P3 = exploratory/deferred. Effort is relative only: S, M, L; estimate after audit. Each milestone lists candidate PR slices, minimum ship criteria and what is explicitly excluded. The milestone numbers are stable roadmap IDs, not estimated dates.

### M0 — Baseline and foundation (P0, M)

**Goal:** Establish what really exists and prevent accidental cross-system regressions.

- Complete read-only audit in §4 and document concrete code paths, current states, schema contracts, available tests and open decisions.
- Establish baseline screenshots and test fixtures for: anonymous visitor, new member, existing author, second active member, moderator, sparse/long posts, multilingual/technical content.
- Select small shared tokens/components and navigation conventions based on existing stack; do not start an unrelated style rewrite.
- Establish access-control invariants and migration/rollback approach.
- Document the subscription-aware audit and capability boundaries in §§4 and 6.8; no speculative entitlement service or billing implementation required.
- Identify analytics/event definitions and moderation gaps; add only infrastructure needed by the next slice.

**Ship criteria:** Audit and test baseline documented; proposed next PR is narrowly scoped; critical existing behavior identified; no unplanned data or SEO changes. If new foundational code is implemented, baseline routes and tests remain working.

### M1A — Global Create & room selection (P0, S–M)

**PR slices:** (1) authenticated navigation Create entry point, with existing room flows intact; (2) searchable/contextual room chooser or route-neutral composer launch; (3) direct links from homepage/dashboard and accessibility polish.

**Ship criteria:** One obvious action opens creation from any authenticated page; room context remains correct; unauthorized users or rooms are handled safely; existing post creation and editing still work. No publication lifecycle change needed to ship this milestone.

### M1B — Navigation and mobile drawer

Merged in #582. Create, account controls, discovery and utilities share a responsive toolbar and mobile drawer, including RTL layouts.

### M1C — Visual identity

Merged in #583. Meridian identifies Daily Page and Orchard identifies Activity Forest. Both belong in the shared navigation and work in both themes.

### M1D — Activity Forest release gating (P0)

Merged in #584. Keep Forest visible while the community platform grows independently. Guests and ordinary members reach a localized illustrated introduction. Explicitly approved owners retain their direct route to experimental worlds. A folded letter connects Meridian with Orchard in the public artwork.

The [release policy and deployment checklist](../forest/release-gating.md) record the approved M1D-D1 through M1D-D5 decisions. These cover a dedicated server-side owner allowlist, deferred progression with historical reconciliation, preservation of paused worlds, separate public and private routes, and original concept artwork. Account deletion continues independently. Closed alpha invitations, opt-in preview and general availability require future decisions about participation and persistence. M10 remains separate.

**Ship criteria** include server enforcement on private reads and writes, default denial for unknown configuration, isolated evidence of pause and recovery, and verified deployment settings for existing developers before the automatic deploy. Only the introduction belongs in search results.

### M1E — Room taxonomy and editorial refresh (P0)

Shipped. The directory has 51 active rooms across ten topics in 25 languages. M1E revised 35 existing rooms in place, introduced 16 and reversibly archived 31, preserving URLs, posts, dated pages, stars and quest bindings. Former names remain searchable in Create. Each active ID has a shared line icon.

**Ship criteria** include fresh server checks for every new selection, localized archive notices and destinations, and a rehearsed migration with drift checks, rollback and a coordinated refresh of every worker. The [implementation and rollout guide](community-m1e-rooms.md) separates code review from production authorization.

### M1F — Room experience and discovery (P0)

Successfully deployed in production. This closes Milestone 1. The directory shares Create’s localized search and presents open topics, direct links, up to three active starred shortcuts and a short list of rooms with recent public writing. Each room leads with its icon, description and available actions. Ranked posts and visible work in progress retain their selection rules. Search stays in reach, with the index, calendar and Best of under Browse.

**Ship criteria** include keyboard and mobile access, light and dark themes, all 25 languages, isolated member shortcuts, preserved search indexing and historical URLs, and a read-only dated-writing lookup. All 51 active rooms have individual illustrations and writing invitations. Empty rooms show both together. Populated rooms use the illustration in the header and keep the invitation behind an optional control. On narrow screens the star sits beside the breadcrumb. Archived rooms retain their notice, historical reading, valid active suggestion and removal of existing stars. No taxonomy migration or changes to publication, quests or Forest.

### M2 — Public identity and profile (P0/P1, M)

**Approved sequence**. Review and authorize implementation and release separately for each slice.

1. [M2A — Public Contract and Viewer Isolation](community-m2a-public-contract.md) shipped in #587. Narrow public reads, isolate viewer navigation and owner actions, and keep the complete list on the private dashboard. Retain existing presentation, public posts link and earned recognition.
2. [M2B — Public Profile and Writing](community-m2b-public-writing.md) is in review. The editorial layout adapts to sparse accounts, shares identity presentation across profiles, articles and rooms, and includes paginated writing and a saved visitor preview.
3. M2C — Identity Editing. Add optional fields and bundled cover choices, private editing, validation and unsaved preview. Preserve existing handles, photos and bios.
4. M2D — Featured Writing. Add selection, ordering, preview and removal of up to three eligible pieces.
5. M2E — Avatar Lifecycle. Harden photo replacement, removal, recovery and deletion. Retain the upload protections shipped in #588.

**Approved portfolio policy**. Showcase locked, publicly discoverable authored and collaborative writing, including locked unlisted work under the existing visibility rules. Keep visible work in progress in the public archive. Preserve direct access and editing rights. Verify author IDs with exact legacy creator fallback only where the ID is absent. Credit the member’s actual role and identify the original author where available. Resolve language within eligible editions and count each family once. Anchor each feature to a distinct concrete post, one per family. Recheck attribution, lock, availability and visibility on save and every read. Silently omit disqualified selections from public views, without substituting a sibling or exposing stale metadata.

**Ship criteria** include working legacy URLs and sparse accounts, visitor parity, safe rendering, keyboard access, responsive layouts, both themes and all 25 languages. No following or persistent project model is required.

**Provisional M2F — Illustrated Avatar Studio**. Subject to a separate design and implementation review. Offer an optional alternative alongside uploaded photos. The warm, geometric, slightly vintage storybook portrait of Lina Moss is the aesthetic reference. The subsequent illustration demonstrates customization only. Explore original, deterministic layered SVG artwork or equivalent composition with hairstyles, hair colors, skin tones, face shapes, eyes, noses, glasses, facial hair, clothing, accessories and backgrounds. No runtime generative AI. Keep avatar presentation independent of the authoring method. No studio infrastructure is planned in M2A–E.

### M3 — Unified composer + editorial reading foundation (P0, L)

Treat this as two independently deployable tracks.

**Composer PR slices:** (1) unify new/resume/edit shell using existing services; (2) progressive disclosure of metadata/room and visual cover preview; (3) save/recovery/error indicators and faithful Markdown preview; (4) publication review and any approved lifecycle changes behind a tested migration/feature flag.

**Reading PR slices:** (1) reading measure/typography responsive CSS and technical-media breakouts; (2) editorial header/byline and admin overflow; (3) related-reading/endcard improvements and translation integration.

**Ship criteria:** Existing posts render and edit correctly; composer begins as a canvas, not a full data-entry form; no silent content loss or public draft leaks; improved article typography verified with representative technical and multilingual samples. Rich-text engine replacement and new lifecycle policy are not required for the first release.

### M4 — Authentication continuity and signup refresh (P0/P1, M–L)

**PR slices:** (1) safe internal return-to-action flow for existing auth; (2) registration/login/verification copy and design; (3) secure improvement to pending-session verification continuity; (4) Google sign-in after account-linking design, tests and configuration; (5) GitHub provider in a separate later PR if appropriate.

**Ship criteria:** Existing email login/recovery unaffected; contextual signup returns to the intended destination; tampering, expiry, and account collisions are handled safely. Provider integration is independently reversible and not necessary for the first UX release. Confirm official provider specifications, secrets, callback domains and production configuration before activation.

### M5 — Shared social engagement (P1, L)

**PR slices:** (1) follow relationship model/API + profile action; (2) bookmark action/private saved list; (3) reaction vocabulary and consistent action bar with backward-compatible mapping or explicit versioned migration; (4) comment/reply improvements plus moderation and notification policies; (5) expose shared actions to feed/byline/endcard.

**Ship criteria:** Each social primitive can be exercised by two test accounts, is idempotent where appropriate, honors privacy/access rules, and updates consistently across surfaces. Existing votes remain unchanged until retirement/mapping policy is approved. No DMs, public leaderboard, or additional economy requirements.

### M6 — Community discovery and differentiated homepages (P1, L)

**PR slices:** (1) compact reusable entry cards, including image-less and short contributions; (2) public homepage improvements preserving discovery and indexing; (3) personalized member homepage and Discover/Recent/Following/Rooms views; (4) interest-based member/room suggestions with reasons; (5) controlled archive and conversation resurfacing.

**Ship criteria:** Visitor homepage retains literary purpose and public content; member home offers meaningful action, personalization, and discovery; Following feed works across zero/many relationships; archive fallback handles sparse communities; all queries respect content permissions and avoid unnecessary per-card lookups.

### M7 — Optional onboarding and evolving private workspace (P1, M–L)

**PR slices:** (1) new vs returning member state and skip/dismiss controls; (2) optional interest/profile onboarding; (3) honest starter checklist using available meaningful actions, with automatic completion and links; (4) dashboard prioritized drafts, saved reading, room preferences, conversations and account settings; (5) minimal activation instrumentation.

**Ship criteria:** New user can skip onboarding and still receive value, return to intended action, and complete checklist actions later; existing member experiences are undisturbed; real events update progress once, with documented data choices. No points or achievements engine required.

### M8 — Contribution formats and expressive media (P1/P2, L)

Start on earlier foundation when M3 is stable; do not wait for all of M7 if a small feature is independently useful.

**PR slices:** (1) add type discriminator/default compatibility and Discussion/Question/optional Reflection presets; (2) compact type-aware cards and filtering; (3) safe drag/drop/paste/uploads and external resource previews; (4) resource and project-update presets; (5) richer visual authoring only after Markdown round-trip proof; (6) polls/milestones/media types if supported by demand.

**Ship criteria:** Historic posts remain readable and editable; type switching preserves content; each new type creates meaningful distinct affordances; data validation and rendering are safe; existing math, code and maps survive. No separate duplicate editor for every type. Polls require a separate vote/visibility/moderation specification.

### M9 — Progression, community stewardship and experimental enrichment (P2, M–L)

**PR slices:** (1) carefully scoped personal achievements; (2) optional featured achievement, progress details and public/private controls; (3) editorial features such as curated recommendations or recurring prompts; (4) collections or explicit entry references, if validated; (5) evaluate persistent project portfolios, collaboration invitations, richer analytics or activity calendars.

**Ship criteria:** Achievements are earned from real, idempotent events; no point farming incentive, forced public rankings or private behavior exposure; initial outreach and qualitative feedback inform subsequent choices. Do not assume a points system, competitive ladder, public DMs or advanced collaborative annotation is required.

### M10 — Forest integration and longer-term features (P3, L)

Choose one independently useful connection after forest contracts and permissions are stable: profile-to-world link, article-to-tree link, onboarding into forest, or symbolic accomplishment display.

Further exploratory items: passage-specific comments, versioned public revisions, richer project portfolios, opt-in messaging, private/public collections, creator analytics, Apple sign-in/passkeys, complex collaboration, advanced recommendations. Revisit only after the community foundation is working.

**Ship criteria:** Existing literary features remain fully usable when forest is unavailable; no private world data exposed; no spam incentives or gameplay economy changes without explicit decision. Separate test coverage and rollback plan for each integration.

### M11 — Memberships and monetization (provisional, P2/P3, L)

**Goal:** Offer a sustainable paid membership that expands demonstrated member value without weakening free participation or trust. This is a separate approval gate, not a commitment to launch after M10.

Candidate incremental PR slices (R):

1. Validate willingness to pay and choose a concrete initial benefit bundle; document costs, free baseline, quotas, plan count and downgrade rules in a companion `docs/roadmaps/membership-and-monetization.md` when ready.
2. Implement or reuse the minimal server-side capability/limit service and test free, paid, expired and over-limit states independently of billing.
3. Integrate or audit existing payment-provider flows in test mode; map stable accounts to billing records, implement verified event processing, reconciliation and lifecycle transitions.
4. Build localized membership comparison, transparent pricing, checkout, account billing management and cancellation flows. Explain limits in context without interrupting normal free participation.
5. Pilot with explicit consent and support procedures; validate costs, reliability and member feedback before production launch. Add a second tier or Forest benefits only when separately justified and approved.

**Ship criteria:** approved pricing and benefits match actual available functionality; free participation and basic privacy remain intact; server-side entitlement tests cover direct requests and quota boundaries; duplicate/out-of-order events and payment failures cannot incorrectly grant or revoke access; account linking does not lose or transfer subscriptions; cancellation/downgrade preserves privacy and existing creations with documented access/export behavior; billing management and cancellation work; no pay-to-win or unapproved advertising; localization, accessibility, monitoring, support and rollback are verified. Production billing activation requires explicit approval.

**Excluded by default:** second paid tier, speculative game benefits, new advertising, marketplace commissions, paid currency and unrelated payment infrastructure.

## 9. Decision register

Do not silently settle these decisions while implementing a neighboring feature. Codex should surface a concrete recommendation plus alternatives, current-code implications, compatibility, and tests for decisions relevant to the active milestone.

| ID | Decision | Approved direction or open question | When |
|---|---|---|---|
| D01 | Public handle vs display name | Approved. Preserve stable existing handles and URLs. Display names are optional and confer no ownership. | M2 |
| D02 | Profile visibility | Approved. Remove stars, streaks, account creation date, recent edits and private activity statistics from public profiles and user responses. Keep earned public quest recognition. Follower visibility remains open under D09. | M2/M5 |
| D03 | Room requirement | Begin writing anywhere; determine if one or multiple rooms are required at publication and how to handle unassigned drafts. | M1/M3 |
| D04 | Existing locking/time-based lifecycle | Preserve initially; decide whether time-limited collaboration becomes optional format and whether published entries may be revised. | M3 |
| D05 | Draft visibility and collaboration | Explicit separation of read/edit access/state; private by default for genuinely new personal drafts if compatible; define collaborative public drafts. | M3 |
| D06 | Markdown vs visual editor | Markdown canonical initially; require tested round-trips before richer WYSIWYG editor. | M3/M8 |
| D07 | Entry taxonomy | Start with article plus a small set of valuable discussion/question/reflection presets; settle optional fields and default legacy type. | M8 (earlier if needed) |
| D08 | Reactions vs votes | Prefer clear labeled reactions; decide one/multiple, counts, mapping, old data retention, ranking effects and contexts retaining votes. | M5 |
| D09 | Followers and relationship visibility | One-way follows first; choose lists/count privacy, mute/block, notification policy and account deletion handling. | M5 |
| D10 | Comments | Thread depth, edits/deletion, mentions, formatting/media, moderation, notification behavior. | M5 |
| D11 | Bookmarks and collections | Private bookmarks first; sharing/collections later with intentional privacy. | M5/M9 |
| D12 | Feed ordering and pagination | Discover with understandable relevance, chronological Recent, relationship-based Following; no deceptive metrics or aggressive ranking. | M6 |
| D13 | Authentication and linking | Provider identities linked securely, explicit re-auth where necessary, no automatic unsafe email-based merges; choose recovery and provider support. | M4 |
| D14 | Verification session and return actions | Original pending session continuation if safe; cross-device behavior; validate return URLs and avoid replay of mutating actions. | M4 |
| D15 | Onboarding semantics | Optional, resumable/dismissible, preserve action-triggered signup; define existing-account defaults and versions. | M7 |
| D16 | Progress/karma | Checklist initially; optional achievements; points/reputation/levels and seasonal/secret challenges uncommitted. | M9 |
| D17 | Persistent projects | Standalone project vs post link, ownership/collaboration, portfolio visibility; require need before adding new model. | M8/M9 |
| D18 | External links and media | Upload limits, accepted formats, remote URL fetching/preview security, storage retention, image accessibility and copyright/reporting processes. | M3/M8 |
| D19 | Internationalized interests | Approved. Members can explicitly declare up to five active rooms independently of private stars. Use localized M1E room labels. No automatic inference or backfill. | M2/M6 |
| D20 | Metrics and privacy | Minimal event taxonomy, retention, deduplication, disclosure and opt-outs; no unnecessary precise location or raw private content. | M0/M7 |
| D21 | Forest connections | Determine identity/access mapping, location visibility, tree mapping, symbolic rewards and fallback behavior. | M10 |
| D22 | Private messaging and advanced collaboration | Defer until community need and moderation/privacy/abuse readiness. | M9/M10 |
| D23 | Membership structure | One paid tier initially vs two; validate names, pricing, billing intervals and benefits. $8/$15 are illustrative. | M11 |
| D24 | Free baseline and quotas | Preserve basic private drafts and public/social/core game access; define expanded workspace and storage limits. | M3/M7/M11 |
| D25 | Entitlement contracts | Reuse existing infrastructure; define capabilities, authoritative checks, quota semantics and exceptions. | M0/first gated feature |
| D26 | Billing lifecycle | Provider integration, tax/refund obligations, grace periods, reconciliation, cancellation and account linking. | M11 |
| D27 | Downgrade and portability | Preserve privacy, ownership, existing content and export; decide over-limit behavior and disclosed retention. | M7/M10/M11 |
| D28 | Forest premium fairness | Review cosmetics, capacity and conveniences against scarcity, progression and economy; no pay-to-win. | M10/M11 |
| D29 | Commercial readiness | Validate actual value, costs, support readiness and launch timing; decide advertising policy separately. | M11 |

## 10. Engineering and quality gates for every change

### Data and compatibility

- Audit actual schema/model and current data before migrations; choose additive, backward-compatible changes where feasible (e.g. optional fields and a legacy type default).
- Idempotent migrations/backfills with dry-run, test fixtures, counts, error handling and rollback/forward-fix plan; never mutate production data without an explicit deployment step.
- Preserve stable post/profile/room identifiers, legacy links, visibility/permissions, translations, authored text, media and existing forest associations.
- Validate and index new unique/relationship fields. Benchmark query patterns, pagination, and relevant indexes against representative sparse and busy data rather than assuming scale.
- Avoid converting private stars, reading history or drafts into public interests/activity without deliberate privacy review.
- Establish deletion behavior for new records (follows, saves, reactions, achievements and provider links) with existing account/content policy.

### Security and abuse prevention

- Server-side authorization for public/private reads, create/edit/publish/delete, follows, votes, comments, achievements, uploads, recommendations and administrative actions.
- CSRF, session fixation, XSS and injection protection; sanitize rendered Markdown/rich HTML and validate allowed media/embeds. Test input in translated titles, bios, comments, links, tags and previews.
- Rate limits and moderation for write-heavy and spam-prone actions; reasonable upload limits, file validation and object authorization.
- If fetching external preview URLs, enforce an explicit SSRF-resistant design (scheme, redirects, DNS/IP/private-address handling, timeouts, size limits and safe downstream rendering). Do not introduce arbitrary remote fetch by accident.
- Authentication changes require threat-model review, current official provider documentation, environment-appropriate callback configuration and non-secret tests. Do not log credentials, reset links, tokens or sensitive provider responses.
- Notification privacy, deduplication, preference controls, block/report awareness, and no automatic unwanted outreach.

### SEO, performance and existing editorial value

- Maintain public article discovery, canonical URLs, translation relationships/hreflang as implemented, sitemap behavior and structured data. Public drafts must not be indexed unintentionally.
- Authenticated personalized pages should not expose private data to crawler output or shared caches; test cache separation.
- Test actual server-rendered/public metadata and crawler-accessible article content after UI changes.
- Use responsive/lazy-loaded images with suitable dimensions, avoid loading unnecessary media or entire history lists, and avoid N+1 queries for feeds/suggestions.
- Preserve evergreen recommendations, Surprise me, reading trails and room/tag discovery. Recency is one useful signal, not the only signal.

### UI and accessibility

- Mobile/tablet/desktop, light/dark themes, keyboard navigation, focus order and visible focus, accessible names, semantic headings, forms, error feedback, and screen-reader announcements of meaningful async state.
- Contrast and readability; no color-only information; reaction icons paired with labels/tooltips.
- Validate with long and short titles, missing avatars, many tags, long translations, non-Latin scripts, long tables/code/equations, and sparse accounts.
- Compare before/after screenshots for the changed surface; avoid copying the density or branding of the external reference.

### Test matrix

At minimum, choose representative cases from this table for each affected feature, and retain/add automated coverage where the existing suite supports it.

| Persona/state | Critical behaviors |
|---|---|
| Anonymous visitor | Read/search/share public article; guest action initiates safe sign-in; no private data. |
| Email account pending verification | Verification/retry/expiry; no inappropriate access. |
| New verified member | Skip/complete onboarding; create/save/follow where supported; sparse recommendations. |
| Returning author | Resume draft, edit authorized post, preserve uploads/translations and locking behavior. |
| Second member | Follow/unfollow, react/undo, comment/reply, bookmark and discover; no owner permissions. |
| Blocked/muted/restricted member | Access and notifications obey policy. |
| Collaborator/moderator | Existing explicit permissions, reporting and moderation; denied otherwise. |
| Legacy content/identity | Old profiles, URLs, articles, tags and translations remain valid. |
| Failure/concurrency | Network error, failed upload/autosave, duplicate requests, conflicting updates, expired auth. |
| Mobile/localized/technical | Layout, keyboard, translated strings, equations, code, maps/media, contrast. |

### Subscription-sensitive quality gates

For changes affecting paid capabilities, add tests for free/paid/expired accounts, ownership and privacy boundaries, direct API access, concurrent quota use and downgrade/export behavior. Billing changes additionally require test-mode lifecycle, webhook replay/order, reconciliation, cancellation and account-linking tests. Do not require billing infrastructure for unrelated community PRs. Never activate production prices or charges without explicit approval.

### Per-PR definition of done

- [ ] Scope and related roadmap IDs stated; unresolved decisions identified before writing code.
- [ ] Existing components/services reused where appropriate; unrelated changes avoided.
- [ ] User-visible acceptance criteria satisfied and evidence captured.
- [ ] Unit/integration/end-to-end tests as appropriate; baseline failures distinguished from new failures.
- [ ] Access, privacy, abuse, accessibility, localization, theme and performance consequences checked.
- [ ] Documentation, translation keys and feature flags/config maintained.
- [ ] Migration and rollback plan documented when data/schema changes; no production migration run without explicit authorization.
- [ ] Diff reviewed for accidental changes; semantically coherent commit/PR.
- [ ] Known limitations and next small slice communicated.

## 11. Community launch and learning strategy

A feature-rich interface alone will not bootstrap an active community. The existing writing catalogue gives Daily Page standalone value while personal outreach and reciprocal participation help seed its social fabric.

### Cold-start behavior

| Approximate stage (illustrative, not measured) | Design emphasis |
|---|---|
| 1–10 active members | Existing catalogue, individual creative workspace/portfolio, forest, curated recommendations, founder participation. |
| 10–100 | Recurring encounters, room conversations, shared projects/prompts, helpful moderation. |
| 100–1,000 | Following feeds, better personalized discovery, active topic communities. |
| 1,000+ | Richer social graph, specialized communities, scalable moderation and recommendation improvements. |

At every stage: show actual activity, not placeholder numbers; avoid suggesting nonexistent users; keep personal functionality useful; let social modules adapt as the community grows.

### Initial outreach experiment (R, non-engineering)

- Invite a small number of people whose existing interests genuinely fit Daily Page: independent writers, scientists, language learners, artists, developers, and other thoughtful creators.
- Make invitations personal and respectful; avoid scraping private data, mass unsolicited messaging, or implying exclusivity unsupported by reality.
- Ask what brought them, what they hoped to do, what confused them, and which action felt natural.
- Host occasional discussions, shared prompts or quest activities; respond thoughtfully to early contributions. Reward reciprocity socially rather than making interaction transactional.
- Do not delay every invitation until the entire roadmap is shipped. Start after a safe, coherent early slice is ready; feedback should change the next priorities.

### Measurement and feedback

Use minimal event instrumentation and qualitative feedback. Define measurement windows and denominators explicitly; never fabricate benchmark numbers. Suggested indicators:

| Question | Indicator |
|---|---|
| Is creation less daunting? | Create opened → meaningful draft → published; time-to-first-contribution; optional qualitative feedback. |
| Is onboarding useful? | Verified members reaching a first meaningful action; completion vs skip; 7-day return. |
| Is the site relieving founder content burden? | Share of published contributions by non-founder accounts; count of contributing members; repeat contributor rate. |
| Are relationships forming? | Repeat conversations between distinct members, accepted replies/follows, opt-in feedback about connection quality. |
| Is discovery working? | Saves, author/room profile visits, interest-based discovery clicks, archive exploration. |
| Is experience trustworthy? | Error rates, abandoned compose events where appropriate, moderation workload, notification opt-outs, reported issues. |

A first meaningful action can be reading with an intentional follow-up, saving, choosing a room, following, contributing, conversing or forest participation. Define the actual event precisely before measurement. Do not optimize for minutes consumed, raw clicks, reaction count or posting volume alone. Collect the least information useful for decision-making, and document retention and visibility.

### Commercial learning (R)

When a candidate paid benefit is usable, gather voluntary feedback on willingness to pay and actual use. Track paid conversion, retention, cancellation reasons, payment failures, support load and net contribution after payment/infrastructure costs alongside free-member activation and trust. Do not use private writing contents for analytics. No arbitrary subscriber-count prerequisite or revenue forecast is a launch gate; tangible value and operational readiness are.

## 12. Original kickoff and branch conventions

The following kickoff prompt is preserved for historical context. M0 and Global Create have shipped.

> Read the Daily Page Community Architecture roadmap, especially §§2–4, 7–10 and M0/M1. Start with a read-only audit of the checked-out branch. Locate the actual routes, schemas, templates, client modules, styles, localization files and tests related to public/authenticated navigation, room selection, creation/editing, content visibility and authentication. Explain the current lifecycle from opening creation through autosave and publication/locking. Identify existing reusable capabilities, security boundaries and the smallest viable implementation of M1 that exposes a global Create action without redesigning the editor or changing the publication lifecycle. Report concrete file paths, test baseline, risks, unresolved decisions, and a proposed narrowly scoped PR. Do not modify files or run production migrations until I approve the first implementation slice. Keep Activity Forest development isolated. Include the read-only subscription audit in §§4 and 6.8, but do not implement billing, tiers or speculative entitlement infrastructure in M0/M1.

After approval, use a milestone-specific prompt:

> Implement only the approved slice of [M#: description]. Read the relevant roadmap acceptance criteria and decision register. Preserve existing routes, permissions, localization, theme behavior, and legacy data. Identify any material unresolved decisions before changing behavior. Add appropriate regression tests, run the relevant suite and review the diff. Provide a concise summary of changed files, behavior, tests, known limitations, and a suggested commit message. Do not implement adjacent milestones or perform production data changes.

### Suggested branch and PR convention (R)

Follow the repository's established conventions if different. Small examples: `feat/community-global-create`, `feat/community-profile-foundation`, `feat/community-article-reading`. Keep branches independently reviewable where the current Activity Forest work permits. Avoid stacking broad unrelated changes on the forest development branch merely for convenience.

Track milestone status separately from design approval: `Not started`, `Audited`, `In progress`, `Shipped`, `Validated`, `Deferred`. Record PR/commit and decisions in this roadmap or a companion issue tracker as work progresses. Do not mark a feature shipped based on a mockup.

## 13. Initial backlog checklist

- [x] M0 — Audit, baseline and initial security remediation
- [x] M1A — Global Create and room selection (#579)
- [x] M1B — Navigation and mobile drawer (#582)
- [x] M1C — Meridian and Orchard visual identities (#583)
- [x] M1D — Activity Forest release gating (#584)
- [x] M1E — [Room taxonomy and editorial refresh](community-m1e-rooms.md) (deployed)
- [x] M1F — Room experience and discovery (deployed)
- [ ] M2 — Public identity and profiles (direction approved)
  - [x] M2A — Public contract and viewer isolation (#587, deployed)
  - [x] Independent [avatar upload security fix](avatar-upload-security.md) (#588, deployed)
  - [ ] [M2B — Public profile and writing](community-m2b-public-writing.md) (in review)
  - [ ] M2C — Identity editing and unsaved preview
  - [ ] M2D — Featured writing
  - [ ] M2E — Avatar lifecycle
- [ ] M2F — Illustrated Avatar Studio (provisional, outside the approved sequence)
- [ ] M3A: Unified creation/editing workspace
- [ ] M3B: Editorial article reading experience
- [ ] M4: Contextual authentication and registration refresh
- [ ] M4 extension: Secure Google/GitHub authentication
- [ ] M5: Reusable social primitives (follow, save, reactions, comments)
- [ ] M6: Compact feeds and distinct homepage experiences
- [ ] M7: Optional onboarding and private workspace
- [ ] M8: Additional contribution formats and expressive media
- [ ] M9: Achievements and evidence-led enrichment
- [ ] M10: Optional forest connections after contracts are ready
- [ ] M11: Provisional membership design and commercial readiness review
- [ ] M11: Approved entitlement/billing slices and separately authorized launch
- [ ] Dedicated room directory/individual room design review
- [ ] Early-member outreach and feedback experiment

Checked milestones have merged. The M0 assessment remains the historical technical baseline.

---

## Closing vision

Daily Page is more than a publication, social feed, or game. It can be a persistent place where people develop intellectual and creative identities, discover one another, and return to an evolving world.

The writing, the people, and the forest can give one another meaning. The test of the roadmap is not how closely the finished site resembles its inspiration, or how many new features exist, but whether real people find it easier to create something worthwhile, discover something unexpected, and feel that they have a place of their own.
