# Activity Forest development roadmap

**Next playtest** — Use [terrain-aware foundations](independent-construction.md#foundations-on-uneven-ground)
to build a pier and extend it into a footbridge. Can a new player cross both
ways after reloading on a phone? Repeat the courtyard and tower to check that
flat builds remain easy. The [courtyard follow-up](building-on-uneven-ground.md)
places flexible slopes and landings next, followed by stairs and split levels.
See the [owner construction playtest](construction-audit/README.md) for the baseline.
The [audit brief](construction-experience-audit.md) retains the repeatable baseline.

**Navigation** — Revisit the player compass with crafting. Leave acquisition,
materials and needle behavior open until then. For spatial development accounts,
append `?navDebug=1` to the forest URL to show the camera heading, avatar X/Y
and elevation Z. The gold tip beside View points north during this test.

This is the shared planning document for the next several branches. The snapshot below
reflects `master` at `997a67d` on 2026-12-23. Treat the next month as a planning horizon.
The sequence expresses priorities and dependencies. Reassess it as playtest evidence comes in.

The [long-term vision](activity-forest-long-term-gameplay-vision.md) describes why writing
belongs at the center of this world. A useful test for near-term decisions is whether a
player can revisit a tree grown from their writing, find a place they love nearby, and
build something of their own there. They should also be free to keep exploring.

## Starting point

| Area | Working today in the development forest |
| --- | --- |
| Presentation | Plan and 3D Orbit share the owner scene. Desktop and touch controls, two-thumb movement, pinch zoom, responsive sizing and optional immersive mode are in place. Keep the classic fallback usable. |
| Writing and the living world | Inspectable Pixel Woodland writing trees, wind and reduced motion, seeded meadow cover, wildflowers, shorelines, bridges and Tansy Rook's encounter are playable. |
| Geography | Fresh eligible spatial development worlds start with generation 6 (`bb507f3`). Existing worlds retain their terrain generation. The [terrain walkthrough](../testing/forest-live-terrain-walkthrough.md) also covers earlier generations. |
| Building | Independent construction landed in `cf2cb0d`. Players can build at multiple sites, save, pack, traverse elevated surfaces and use furnishings without accepting a clearing. Sites share materials and limits. |
| Home | The generated clearing is optional for building. Some transport and progression systems still depend on it. A movable, player-designated home remains future work. |

Read [independent construction](independent-construction.md) before changing saves.
The homestead API still coordinates edits. Independent builds live in
`ForestOwnerWorld.construction`. Accepting a clearing transfers them into the
homestead save, including the balance and operation history. Keep one authoritative
source per world and preserve both paths.

## Why building comes next

Independent construction changed the order of work. A player can now walk past the
suggested clearing, discover a river bend and start building there. We can finally
ask how much of that experience feels like designing a cabin and how much feels
like working out how to operate the tools.

| Workstream | What players gain | Why this order |
| --- | --- | --- |
| [Building](#building-experience-and-architectural-range) | Freedom to turn a chosen site into something personal | Playable today. A handful of real builds can reveal which interactions and support rules need work. |
| [Geography and biomes](#geography-and-biomes) | Reasons to explore farther and choose one site over another | A hillside cabin and a river crossing give us concrete requirements for slopes, water and access before we generate more extreme terrain. |
| [Environmental life](#environmental-life-and-simulation) | Reasons to linger and revisit familiar places | Small experiments can run alongside geography. Wider simulation will benefit from knowing which habitats and conditions exist. |
| [Player-directed home](#player-directed-home-workstream) | A preferred destination without losing the freedom to live elsewhere | Untangle each activity as it comes up. Ordinary construction no longer needs to wait for the entire homestead migration. |

## Recommended sequence

| Order | Focus | Evidence to bring back |
| --- | --- | --- |
| 1 | Construction experience audit | A first-time playthrough, observed obstacles and a ranked proposal for the first small change. |
| 2 | Building workflows | Repeating the same build takes fewer avoidable actions, with understandable previews, mistakes and recovery on desktop and touch. |
| 3 | Terrain support and architectural range | A player can build, traverse, edit and reload representative structures on land and across changes in elevation. Client previews agree with server decisions. |
| 4 | Geographical foundations | Seeded landforms and waterways produce distinct, reachable places. Test travel and building across boundaries, including distant sites. |
| 5 | Biomes and transitions | A walk through three or four contrasting environments shows gradual changes in vegetation and terrain. Writing trees remain recognizable. |
| 6 | Environmental life | Ordinary vegetation, animals and ambient effects make places feel inhabited within measured rendering and simulation budgets. |
| 7 | Exploration and discovery | A player can recognize, record and revisit a discovery. Consider a map revealed through exploration alongside existing markers and guidance. |
| 8 | Gathering, crafting and skills | Resources and learning give players reasons to explore. An optional lean-to plan can teach construction with ordinary reusable parts. |
| 9 | Settlement and social systems | Travelers, companions, visitors, trade and villages use the locations and relationships established through play. |

The order allows some flexibility. A small experiment with riverside vegetation
could follow a construction branch while the findings from a larger terrain
playtest settle. Keep the outcome of each branch independently testable.

## Building experience and architectural range

### 1. Can a new player build what they imagine?

Start with the [audit brief](construction-experience-audit.md). Give a new player
a simple goal, such as building a rectangular platform beside a writing tree.
Watch how they find Build, choose the first corner, set the height and close the
last edge. Then ask them to extend the platform by one bay.

Count selections, adjustments, camera changes, confirmations and corrections.
Choosing the direction of a deck is a creative decision. Re-entering the same
height for every upright may be avoidable work. Look for that distinction in
each part of the workflow.

| Moment | Questions for the playtest |
| --- | --- |
| Entering and leaving Build | Can players find the tools through Menu or Satchel, understand the terminology and return to exploring without committing an unfinished edit? |
| Choosing a target | Can they distinguish a ground point from an elevated joint, select a member behind another and see where the next connection will land? |
| Setting dimensions | Can they control height, orientation, snapping and alignment, then repeat a length or slope without losing their reference point? |
| Correcting a mistake | Does a rejected preview explain the obstacle? Can they cancel, move, modify or pack a piece and predict what happens to connected pieces and materials? Where would undo or redo help? |
| Building on a phone | Can they see the intended joint above the tool panel, adjust the camera without placing a piece, then resume aiming in portrait and landscape? |

### 2. Which architectural capabilities would unlock new designs?

A difficult roof might need clearer snapping, a way to repeat a slope, a new
panel shape or a change to support rules. Reproduce the difficulty with the
existing tools first. The following are candidates to evaluate, including some
capabilities the current system already provides.

| Category | Possibilities to investigate |
| --- | --- |
| Foundations | Adjustable supports, footings and stilts of different heights |
| Framing | Connected frames, beams and diagonal braces |
| Floors | Continuous decking and irregular footprints |
| Walls | Full and partial panels, openings and partitions |
| Roofing | Sloped surfaces, ridges and eaves |
| Access | Stairs, ramps, ladders and transitions between levels |
| Openings | Doors, windows and shutters |
| Furnishings | Beds, tables, shelves and storage, with room to reach and use them |
| Exterior | Porches, fences, gates and paths |

### 3. A portfolio of builds to revisit

Use the same player-facing components across these examples. Start with the
platform and rectangular frame as quick checks, then revisit the larger portfolio
as the tools mature. Record where the current system stops a build.

| Build | What it should tell us |
| --- | --- |
| Primitive lean-to | Can a few ordinary parts form a recognizable shelter with a sloping cover? |
| Woodland cabin | Can players enclose and furnish a space while preserving an entrance and a view of the surrounding trees? |
| Riverside fishing platform | Can a level deck extend from a bank over water on supports of different heights? |
| Footbridge | Can the player connect two real banks and walk across both landings after reloading? |
| Hillside cabin on stilts | Do the preview, saved foundation heights and walkable floor agree on uneven ground? |
| Two-storey lookout tower | Can players reach the upper level, target parts below it and safely revise a connected structure? |

Compare client previews with server validation, including edits that remove
support. Revisit a distant site after building elsewhere. Check that unloaded
terrain, shared balances and earlier saves all behave consistently.

Keep the temporary development material allocation while evaluating creative
freedom. Later, an optional lean-to plan could teach the very same operations.
Players should be free to explore, write, gather or build before choosing a home
or constructing any particular shelter.

## Player-directed home workstream

This track can progress as individual activities come up for development. The
[home clearing dependency audit](home-clearing-audit.md) records what still depends
on the house, road, parking, reservations and save format.

A home designation expresses the player's preferred place. Physical sites and progress
survive changes to that preference.

| Capability | Requires a designated home? |
| --- | --- |
| Building, sleeping, resting, furniture, storage, crafting and weather shelter | No. Each activity may have its own physical requirements. |
| Return Home shortcut and naming a primary residence | Yes. Keep the existing center and marker destinations available independently. |
| Default arrival, receiving visitors or deliveries, companion return destination | Open. Home could supply a convenient default when the player wants one. |

### H1. Give activities their own prerequisites

For each activity, ask what it needs in the world and what belongs to the player.
The following are proposed boundaries for future branches.

| Activity | Proposed dependency |
| --- | --- |
| Cart ownership | Player inventory or world state |
| Cart parking and recovery | A valid physical location and a way to recover a stranded cart |
| Cart construction or repair | Materials and, if useful, a workshop |
| Companionship | The player's relationship and progress with that companion |
| Companion resting place | An optional assigned location |
| Orchard and outings | Discoverable geographical sites and their access routes |
| Village | A settlement with its own location and progression |
| Tansy's directions and progression | Traveler encounters, quest state and destinations that remain reachable |
| Crafting | Appropriate tools or stations |
| Storage and item transfers | Physical containers and accessible counters |
| Sleeping or resting | Suitable furniture or shelter |

### H2. Let the player designate a home

Begin with setting, naming, navigating to, reassigning and clearing a preferred
destination. A safe point is a promising first experiment because a campsite, a
favorite tree or a cluster of buildings might all feel like home. Whether a
qualifying structure is required remains open.

Decide whether the shortcut guides or transports the player. If default arrival
becomes an option, resolve how it interacts with resuming a session and returning
from a post. Test an occupied destination, a removed structure, two dwellings and
an existing clearing. Changing the preference must never replay establishment,
reissue materials or relocate physical structures.

### H3. Retire the generated clearing workflow

Keep the offer until dependent activities have independent alternatives or an
explicit retirement decision. Then reconsider automatic house generation, the
predetermined site and the Home & building menu. Preserve existing houses,
roads, parking, activity progress and geographical protections. Check Amber
Clearing guidance, companion recovery and counter transfers before retiring
their old entry points.

### H4. Add conveniences when there is a use for them

Visitors, deliveries, companion return behavior and multiple named residences
can each arrive with their corresponding gameplay. A useful first question is
what happens to a delivery when the player changes homes while it is in transit.

## Geography and biomes

Imagine cresting a ridge and seeing a river wind through a valley. There's a
ledge above a waterfall, a patch of open ground in the woods and an island in
the lake beyond. Can the player choose a destination by sight, find a route
there and build something that takes advantage of that particular place?

Use a journey like this to evaluate the following four layers together.

### 1. Landforms

Start with broad shapes that players can recognize from a distance. Rolling
hills and valleys can guide travel, mountain ranges and escarpments can frame
a view, and ravines can give a bridge a purpose. Plateaus, rocky outcrops and
lakeside plains should offer different opportunities for settlement. Check the
view from the valley floor as well as the ridge in both camera modes.

### 2. Hydrology

Follow a spring downstream through narrow streams, tributaries and wider river
bends into a lake. Look for places where waterfalls, ponds, floodplains, marshes
and varied banks make sense. Islands and coastlines are longer-term possibilities.
Test whether players can follow a bank, find a crossing and return from the far
side. Consult the [river and lake design](live-river-lake-slice.md) before changing
water geometry.

### 3. Environmental conditions

Generate continuous properties from world seeds and coordinates. These are
candidate influences. Decide which ones affect gameplay and which can stay visual.

| Property | What it could influence |
| --- | --- |
| Elevation | Landforms, temperature and vegetation zones |
| Moisture | Plant density, grass color and wetland vegetation |
| Temperature | Species distribution, snow and regional palettes |
| Ruggedness | Exposed rock, cliffs and traversability |
| Fertility | Abundance of vegetation and future agricultural potential |
| Drainage | Soil conditions, streams and where water collects |
| Exposure | Wind, shelter and the shape of vegetation |

### 4. Biomes and transitions

Start with three or four strongly differentiated environments. One test route
could connect the following places.

| Place | What a player might notice on approach |
| --- | --- |
| Flowering meadow | The existing grasses and wildflowers open up long views. |
| Deciduous woodland | Tree cover thickens, grass gives way to ferns and moss, and a clearing becomes a landmark. |
| River marsh | Reeds, damp soil and shallow pools gather along low ground beside the river. |
| Rocky highland | Trees thin out, heather and exposed stone become more common, and sightlines open again. |

Walk the route in both directions. The change in species, density, palette and
ground cover should be legible before crossing into the next region. Later
possibilities include pine forests, birch groves, golden grassland, heather moors,
temperate rainforest, alpine meadows, snowy peaks and arid scrubland.

### Technical checks for world generation

- Revisit the same coordinates from different directions and check continuity
  across tile boundaries, including at distant and negative coordinates.
- Keep generation local and repeatable. Bound active simulation and caches as
  the player travels. Measure frame time, memory and server work, including
  mobile playtests.
- Version changes to authoritative geography. Account for existing placements,
  saves, terrain protections and access routes before changing the surface
  beneath a player's structures.

## Environmental life and simulation

Geography gives players places to discover. Life gives them reasons to pause
there and to revisit somewhere familiar. A single riverbank is a useful site
for the first experiments. Keep the camera still and ask what changes over a
minute, then return later and ask what makes the spot recognizable.

### Vegetation and writing trees

Try ordinary woodland trees, bushes, shrubs, ferns, mushrooms and additional
grasses. Use reeds and water lilies along the water, with vines, mosses, lichens
and fallen logs in sheltered areas. Seasonal flowers could later mark time.

Writing trees should remain distinctive landmarks in dense woodland. Experiment
with silhouette, scale, branching, color or subtle qualities tied to the writing.
Preserve the Pixel Woodland character, graceful wind motion and the ability to
find a tree, inspect its post and return to the same place. Test recognition
among ordinary trees at a distance before relying on a nearby prompt.

### Wildlife

Butterflies and bees could follow flowering patches. Fireflies might make a
familiar clearing worth visiting at dusk. Birds, fish and frogs could help
players recognize woodland and water habitats. Rabbits, squirrels and deer
raise further questions about movement, cover and reactions to the player.
Try one behavior in one habitat before expanding the catalog.

### Ambient simulation

Consider drifting pollen, falling leaves, localized wind, ripples and moving
cloud shadows for short observations. Mist settling in valleys, rain, snow,
daylight, seasons and environmental soundscapes could change how a place feels
over longer periods. Check reduced motion, visual clarity around construction
targets and the cost of animating a busy scene on a phone.

## Using this roadmap across branches

Start each thread from current repository evidence. Read the relevant subsystem docs,
check the branch and worktree, then identify one player-visible outcome and the
systems that must keep working. Use the [fresh forest guide](../testing/forest-test-account.md)
or isolated fixtures. Preserve development gates and production exclusions.

When work lands, update the starting point and next decision where they changed.
Link the implementation or findings, record what was playtested and what remains
uncertain, and keep unselected ideas marked as candidates. Put detailed test procedures
and design decisions in the relevant subsystem document so the next thread can find them.
