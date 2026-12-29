# Independent construction on the owner forest

On a local development server, enable `FOREST_SPATIAL_DEV=true` and include the
owner in `FOREST_HOMESTEAD_DEV_OWNER_IDS`. The production environment and
production database exclusions still apply. Enter an established forest at
`/forest` and tap **Build** beside Satchel. The same experiment is
available through **Menu → Home & building → Build → Build space**.

## Two ways to build

- **Floor** starts with one tile. Tap a + on an edge to extend that floor.
  For a flat roof, select **Floor**, tap a wall, then tap the + on the
  side you want to cover. Extend from that panel across the room. These
  panels double as a walkable upper floor and add no tower posts.
  Pick **Wall** or **Ramp** and tap a + to attach it to the highlighted tile.
- **Tower** starts with an open storey. Tap ↑ to stack another. Try a single
  storey and a ramp down to the grass, then choose **Done** and walk up.

### Compact grid (40 units)

Tap **Ramp** and an edge + to add one sloping panel. Each panel normally rises or
falls 12 units. Across a one-panel gap, the ramp can rise or fall just
6 units to meet a facing floor. Four in a row span a storey. When both directions fit,
choose ↑ or ↓. An uphill-only edge builds immediately. Downhill-only
edges ask for confirmation.

Keep **Ramp** selected and tap the exposed + to continue straight. Switch
to **Floor** and tap that + to make a landing wherever you want to turn.
An existing floor at exactly the right height serves as the landing.
Tap an unfinished ramp to resume after reloading. Undo steps back one
panel at a time. Older long ramps keep their original spans.

A floor above a ramp needs at least 48 units of clearance across the
whole panel. If the high end of the ramp comes closer, the + for that
direction disappears.

### Original grid (80 units)

With **Ramp**, tap a + on the edge you want to leave. When both directions
fit, tap the gold upper landing (↑) or the blue lower landing (↓). Drag to
look around. Tap away or press Escape to cancel. If only Down fits, tap ↓ to confirm.
If only Up fits, the edge tap builds it immediately. Undo removes the ramp and any landing it
added in one go.

To join two platforms, line up their edges and leave two empty tiles
between them. Tap **Ramp** and the facing + on either platform. The slope
matches the other floor's height up to one storey away. For a difference
of half a storey or less, a single empty tile also works. If the floors
are more than a storey apart, leave three empty tiles for a rise up to
two storeys, or four for up to 2⅝ storeys. Select the facing + before
adding intermediate landings. The preview spans the gap in one piece.
If a previous attempt left a landing in the gap, remove it as well as
its ramp. Undoing the connection
keeps both existing platforms.

Free-standing ramps span two bays. A descent normally drops one storey. Near land, the
tool tries a smaller drop in six-unit increments so the landing clears
the hillside. Where a level landing leaves a gap at the center of its
far edge, a short narrower slope can connect it to the ground. Walk down
the middle. Extending that edge hides the short slope. Removing the ramp
or landing also removes that connection.

### Traversal and removal

Try descending from a cliff in a switchback. The spatial building prototype
allows walking on gentle valley ground reached by a ramp. The rim and steep
faces remain closed to ordinary ground travel. Start a new valley floor on nearby walkable land. Generated valley pines that overlap panels disappear until
the panels are removed. This leaves writing trees and planted trees alone.

To remove a wall, floor or ramp, hold it until the ring fills and release.
Drag away to cancel. Removing a ramp keeps its landing. Removing a tower
floor takes its posts with it. Other floors and walls stay put, even if this
leaves them floating. Undo restores the removed piece.

Build opens at the player, even after reloading a distant project. Walk with
WASD or the arrow keys and drag with the mouse to turn. On touchscreens,
drag on the left to walk and on the right to turn. Pinch or scroll to zoom.
Tap on either side to build.

Tap land to start or tap a floor to work there. The camera follows the
player with up to 32 units of movement toward the selection. Only ramp
previews can temporarily increase camera distance (up to 15%). Walking
cancels a preview. You can approach a new landing with Build still open.

The half-size trial uses layout version 3 with 40-unit panels and a separate
browser position. Versions 1 and 2 retain 80-unit panels. Each world uses one
grid. Both grids retain 48-unit storeys and 6-unit height increments.

Reach is 120 units (three trial panels or 1½ original panels) from approximate eye level, including
vertical distance. Floors, walls and ramps require a reachable point on the
attachment edge. A tower stacks from the supporting floor. A new site needs
part of the snapped foundation within reach. Long ramps can finish beyond
reach, so walk up to the landing before extending it. A gray … marks an
out-of-reach action. Hold to remove a piece if any part of its face is
within reach.
Undo and redo operate on whole taps, including the ramp landing.
Done puts away the tools.
Reopen Build and tap a site to continue. Undo and redo history lasts until reload.

## Foundations on uneven ground

Tap land to start a new site at the local height. Tap **+** to continue at
the selected floor's height, even over water or a drop. Try building a pier
one bay at a time. On a slope, start on the higher side and extend downhill.
Short corner supports appear automatically and go away with the floor.
Look for a short, narrow entrance at the middle of an open edge. A new
foundation, floor extension or downhill landing can add one when the ground
is too low for a step. The floor uses the shallowest available entrance.
Building across it moves it to another suitable edge if one exists.
To reach an older raised landing, extend a floor toward nearby high ground.
If the hillside rises through an extension, start higher up or stack a storey.

The first site anchors a shared horizontal grid aligned to the world axes.
New foundations round up from the highest of 25 samples across the snapped
tile to the next six-unit increment relative to the first site. Floors keep
a quarter-unit lip. One storey is still 48 units. The walker can cross a
single increment plus the lip at a foundation edge. A higher drop still
needs an approach. Supports reach up to one storey. Water and deeper drops
stay open. Existing world generation is unchanged.

Sampling cannot rule out every protrusion. The prototype allows overlap with
scenery and does not check whether the entire route is walkable. Earlier construction remains
visible and walkable. The old editing UI and gesture prototype are archived
at `fbd7058`. The in-memory play prototype is archived at `6fefa05`.

## Automatic saves

Each edit, including undo and redo, saves to the signed-in owner's forest.
Wait for **Saved** before closing the tab. Returning to the same forest with
spatial development enabled restores the layout. Older tabs running the
in-memory prototype cannot autosave. The player position is browser-local.

The owner-only `play-save` command uses the homestead endpoint and stores
a versioned grid layout in `ForestOwnerWorld.playBuild`. The limit is 1,500
pieces per forest. A tower floor counts as one piece along with its posts.
Play builds spend no materials and have their own revision. They do not
reserve ground for other activities. The layout survives accepting a clearing.

A tab keeps one in-flight save and the latest queued layout in session storage
when available. It retries unconfirmed writes and recovers on reload. If a
different tab has already saved a newer revision, reload to use that version.
Changes from separate tabs do not merge.

### Grid layout versions

Version 1 uses nonnegative storeys. It loads with the original geometry,
including the old ramp direction and no added footings. The next edit writes
version 2. Each row records kind, bay X, bay Y, signed six-unit level and
direction. A foundation floor appends four corner drops in quarter units,
in the order returned by `square()`. An optional second array stores the
four entrance drops in quarter units in edge direction order. Zero means
no entrance on that edge. A standard ramp appends its signed rise in storeys
in eighths up to one storey. A descending ramp may append the drop of its
short exit slope in quarter units. Existing whole-storey ramps keep their
original geometry. A one-bay connection uses the `short-ramp` row kind with
a signed rise of at most half a storey. Longer connections use `ramp-3`
and `ramp-4` with the same signed eighths, capped at 32 units per bay.
These connections reuse existing floors and have no exit slope.
The service validates the grid layout and terrain token. It does not
independently recompute terrain clearance or reserve these sites.

## Save boundary for existing structures and furnishings

The authenticated `/api/v1/forest/homestead` adapter still coordinates commands.
For an owner without a home, a read returns `established: false` and projects
96 timber and 24 cloth for development. The first accepted construction edit
stores the balance, spatial geometry, furnishings, placed pieces, revision
and bounded operation receipts in `ForestOwnerWorld.construction`. Reads
leave the database unchanged. The world stays at version 1. All sites share
one budget and the existing piece limits.

The owner fence, forest identity, active world, terrain token, revision and
operation digest checks apply before publication. The world update matches
the previous construction revision or its absence on the first write.
Placement checks cover the entrance, plants, trees, markers, terrain and
existing structures. Writing allocation, gardening, marker placement and
new terrain activations use the saved footprints even when editing is off.
Run matching versions of these writers together in development. Older
version-1 readers do not know about the optional construction field.

The client previews edits against local terrain and the complete support
graph. The server checks the full build against authoritative geography
across occupied districts. A distant site can therefore stay outside the
client's loaded cells. The number of occupied districts still affects save
cost. Terrain generation and support rules are unchanged.

Existing version-2 worlds keep their homestead save. If a builder later
accepts a clearing, the planner considers existing construction and the
transaction transfers the balance, geometry and receipt history into that
save. Accepting a clearing before the first edit carries over the full
projected balance. Both paths mark starter supplies claimed so building
can continue immediately without a second allocation.

## Verification

Use Node 24 and run `node_modules/.bin/jasmine spec/*orest*Spec.js`.
For the owner walkthrough, start Firefox with a fresh temporary profile and
the BiDi port described in `scripts/dev/checkForestWritingReturn.js`, then run

```sh
FOREST_SPATIAL_OWNER_BROWSER=true FOREST_TERRAIN_GENERATION=4 \
FOREST_TANSY_BROWSER=true FOREST_TOUCH_ORBIT=true \
node scripts/dev/checkForestWritingReturn.js
```

The walkthrough uses isolated in-memory models and the owner page. Desktop
starts empty. Mobile starts with a distant saved post. Both test stacking, undo,
redo, removal, autosave, reload and camera control. The fixture adds a ramp,
deck and bench through the command
service, then checks traversal, seating and recovery after reload.
