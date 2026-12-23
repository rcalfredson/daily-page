# Home clearing dependency audit

Scope is the owner forest with independent spatial construction enabled.
The design goal is that designating a home adds conveniences. Players should
retain access to activities if they never designate a home or later change it.

## What accepting a clearing does today

The clearing is a generated house and transport layout. It is also the
storage boundary for several activities. It cannot yet serve as a movable
preference. Removing the offer now would strand players who want those
activities.

| Responsibility | Without a clearing | After establishment |
| --- | --- | --- |
| Spatial construction | Build, edit, pack, traverse, and sit at multiple sites | Same tools, with additional obstacles and activity restrictions |
| Placed pieces | Place, move and pack pieces, including fence runs | Same commands plus quince jam transfer |
| Materials | 96 timber and 24 cloth shared across sites | New spatial clearings preserve the balance immediately in either order |
| Legacy shelter editor | Unavailable | Separate post and covering commands require a layout. The spatial UI replaces this editor in spatial mode |
| House and cart | No generated house or personal cart workshop | Fixed house site, nearby design controls, cart parking, recovery and companion encounter |
| Exploration | Regional terrain and traveler interaction work independently | The generated road anchors Amber Clearing guidance, orchard, outing, village and legacy rocky edge content |
| Navigation | Center, markers and optional suggested site guidance | Home guidance targets parking. Cart recovery can reposition the player. Neither is a configurable default arrival preference |
| Persistence | First edit writes world construction | Establishment moves construction into the homestead record. There is no move or relinquish command |

## Findings for this branch

1. **Resolved the starter allocation discrepancy.** In
   [the command service](../../server/services/forestHomestead.js),
   `establish` carries over the independent allocation from `loadState`,
   including the projected balance before the first edit. It marks supplies
   claimed in the same transaction. Existing saves and non-spatial guided
   starts keep their original supply rules.
2. **Keep ordinary building independent.** The command allowlist admits
   spatial edits and piece commands except item transfer. The
   [shared tools](../../public/js/forest-construction-extension.js) use local
   terrain, support and occupancy. The workshop proximity rule in the
   [established scene](../../public/js/forest-homestead-extension.js) applies
   to house and cart design and unpacking. Building elsewhere is supported.
   The separate legacy shelter editor does not need porting for spatial parity.
3. **Keep clearing discovery optional.** In the
   [owner startup flow](../../public/js/owner-forest.js) the spatial offer
   starts dismissed on desktop and lives in the menu on compact screens.
   Site lookup happens on request. The server recomputes the suggested site
   and checks the submitted parking point. There is no free site selection.
   Keep the menu entry while the cart and orchard still depend on it.

## Land and save compatibility

- [Site planning](../../server/services/forestHomesteadGeography.js) accounts
  for saved builds. A suggestion does not reserve land. Recheck it after edits.
- [Placement rules](../../public/js/forest-home-reservations.js) protect
  pieces and spatial footprints even without a layout. A layout adds the
  house, parking apron, approach, cart route and activity-specific exclusions.
  Generated writing trees also avoid a wider yard. The entire yard is not
  off limits to the player.
- [Terrain protections](../../server/services/forestHomesteadStore.js) cover
  independent builds and add layout and activity geometry when present.
  Moving a future home preference must leave physical protections in place.
- Establishment upgrades the world from version 1 to 2, clears the embedded
  construction field and retains revision and operation history in the
  homestead save. Readers reject conflicting sources. A future change of
  preference should never replay establishment or reissue materials.

## Follow-up design boundary

Separate the preferred destination from physical locations and activity
progress. Keep existing roads, houses, carts, gardens and progression intact.
Give each activity its own prerequisites before retiring the generated site.
Include the [traveler's directions](../../public/js/forest-traveler.js),
companion state and counter transfers in that review.

A shortcut, optional default arrival, visitors and deliveries are candidates
for consumers of a preferred destination. Leave the point versus qualifying
structure decision open. Test changing and clearing the preference with
multiple dwellings, an occupied destination and a legacy homestead.

## Evidence

The [service specs](../../spec/forestHomesteadSpec.js) cover distant builds,
placement protection, packing, transfer into a clearing and guided supplies.
The [owner walkthrough](../../scripts/dev/checkForestWritingReturn.js) covers
construction without establishment. Both establishment orders have regression coverage.
