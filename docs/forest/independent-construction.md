# Independent construction on the owner forest

On a local development server, enable `FOREST_SPATIAL_DEV=true` and include the
owner in `FOREST_HOMESTEAD_DEV_OWNER_IDS`. The production environment and
production database exclusions still apply. Enter an established forest at
`/forest` and open **Menu → Home & building → Build → Build space → Timber**.
Build is also available in the Satchel. The home clearing remains optional for
the earlier cart and orchard systems.

See the [home clearing dependency audit](home-clearing-audit.md) for the remaining
site dependencies and follow-up design decisions.

## Build by touch experiment

Set `FOREST_TIMBER_PROTOTYPE=true` alongside the spatial flag and owner
allowlist above. Restart the development server and open **Build space →
Build by touch**. The original Timber tool stays available.

- **Beam** — Tap grass for a post. Pull the top to change height or pull
  the foot sideways to lean it. Drag from a joint to grass or another joint
  to join them. Tap a free end for a dashed continuation where available.
- **Ramp** — Drag from a high joint to flat ground. Move the lower ring to
  try another approach. A high joint and a destination can also be tapped
  separately. Use **View** to inspect from another angle.
- **Build** or a tap on the double ring confirms the preview. Cancel drops
  the draft. After placing a ramp, choose **Done** to walk up it.

For a tripod, lean the first post, then drag two more beams from its peak
to different spots on the ground. Leave room to approach the ramp.
The prototype builds a 48-unit-wide path with a square landing, one or two
panels down the slope and ordinary timber supports. The server checks the
whole edit together, including a walk up and down the center. The pieces
remain editable after turning the flag off. Packing is per piece.
There is no automatic grading of uneven ground or automatic switchback.

Add `FOREST_TIMBER_PROTOTYPE=true` to the owner walkthrough below to test
the tripod and ramp with a mouse and emulated touch.

## Tracing a roof

In Build space → Span, click or tap inside a frame for automatic fill. When
another opening gets in the way, choose **Trace joints** before picking any
corners. Select the roof joints in order around the edge. An interior click
can no longer fill a different opening while tracing. Choose **Fill frames**
before the first pick to switch back.

If the outline twists, a double ring marks the first corner that leaves the
plane defined by the earlier picks. Select it again to remove it from the
trace. Nothing is spent until a valid panel is placed. For a deliberately
twisted quadrilateral, try two triangles at 3 timber each. Each must pass
the normal checks. Start over or a successful placement restores automatic
fill. Walk closer or change the view if the joint itself is out of reach
or hidden.

The Firefox fixture shows the same raised fourth corner in
[desktop Orbit](span-orbit.webp) and [mobile Plan](span-plan.webp).

## Save boundary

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
starts empty. Mobile starts with a distant post so a new local timber tests
unloaded terrain. The fixture adds a ramp, deck and bench through the command
service, then checks traversal, seating and recovery after reload.
