# Independent construction on the owner forest

On a local development server, enable `FOREST_SPATIAL_DEV=true` and include the
owner in `FOREST_HOMESTEAD_DEV_OWNER_IDS`. The production environment and
production database exclusions still apply. Enter an established forest at
`/forest` and tap **Build** beside Satchel. The same experiment is
available through **Menu → Home & building → Build → Build space**.

## Two ways to build

- **Floor** starts with one tile. Tap a + on an edge to extend that floor.
  Pick **Wall** or **Ramp** and tap a + to attach it to the highlighted tile.
- **Tower** starts with an open storey. Tap ↑ to stack another. Try a single
  storey and a ramp down to the grass, then choose **Done** and walk up.

To remove a temporary wall, hold the panel until the ring fills, then release.
Drag away to cancel. Undo restores that wall and keeps later construction.

Tap any floor to work there. The camera turns around the selected floor.
Drag to turn and pinch or scroll to zoom. Undo and redo operate on whole
taps, including the ramp landing. Done returns the camera to the player.
Reopen Build to continue. Reloading discards the experiment.

The first tap sets grid height and orientation is fixed to the world axes.
Try flat open grass. The prototype allows overlap with scenery and does
not check whether the entire route is walkable. It costs no materials and
never writes the temporary pieces or their support IDs to a save.
Earlier construction remains visible and walkable. The old editing UI and
gesture prototype are archived at `fbd7058`.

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
redo, ramp placement and camera control without changing the save. The fixture adds a ramp, deck and bench through the command
service, then checks traversal, seating and recovery after reload.
