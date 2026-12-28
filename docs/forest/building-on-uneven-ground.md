# Building with faces on uneven ground

The [owner prototype](independent-construction.md#foundations-on-uneven-ground)
now includes local foundation heights, level extensions and short automatic
supports. Players can choose between upper and lower ramp landings directly
in the scene. Descents can adapt to the remaining drop and include a short
connection to walkable valley ground. Variable runs and stairs remain proposals.

The courtyard is a useful benchmark. One ring of horizontal faces made a roof,
a walkable upper gallery and a ceiling over a sheltered path. An opening in
the middle kept the courtyard usable. Preserve the ability to walk **on and
under** the same structure as the terrain changes.

## Keep the player's choices small

Think of the empty space as bays, each 80 by 80 and one 48-unit storey high.
A floor covers a horizontal face. A wall occupies the shared edge between two
bays for one storey. A ramp connects two parallel edges across two bays
with up to one storey of rise or fall. Tower is a shortcut for a floor with posts. A bridge is an ordinary
sequence of floors that happens to cross a gap.

The important distinction is **starting versus extending**.

- Tap bare land to start a level foundation at that site. Preview the whole
  footprint against the ground, including high spots between corners. Show
  short footings to the downhill side. Keep an entrance within stepping reach,
  or show the connecting slope before placement.
- Tap a floor's + to keep exactly its height, even over water or a drop.
  Never tilt adjacent floors independently. Show the span over open space.
  Try automatic short posts to solid ground first. Leave deep spans clear
  underneath. Keep supports editable through their parent floor and avoid
  automatic collapse when a neighbor is removed.
- At the far bank, show a short sloping connection when the height difference
  is small enough to walk. Tap the visible landing to take it, or keep extending
  straight. If a hillside cuts through the deck, highlight the intersection
  and show an uphill option. Leave camera drag and pinch available throughout.

## First experiment in the owner scene

Start with the [roadmap's fishing platform and footbridge](development-roadmap.md#3-a-portfolio-of-builds-to-revisit).
Use a real bend away from an existing crossing. [Generation 4 channels](live-river-lake-slice.md#landscape-and-presentation)
are often 83–199 units wide, so a few bays should reach across. Stop halfway
for the pier, then continue to the opposite bank. Keep water impassable off
the deck. Check the full width of each approach, both side edges, the path
underneath where accessible, and the return trip after reload. Remove a
middle tile and undo it. Verify that losing support over water returns the
player to a safe spot.

Then repeat on a hillside with a cabin uphill and a lookout over a valley.
Start a second site below the first, climb two storeys with a switchback,
span a ravine and come back down. This tests the [geography goals](development-roadmap.md#geography-and-biomes)
without requiring a mountain generator to test the first crossing.

On phone and desktop, give the destination and watch. Can a player predict
where the next floor will go, reach the other side and get back without
help? Count camera corrections, accidental placements and undo taps.
Repeat the courtyard as a check that ordinary flat builds stayed easy.

## What needs to change underneath

1. [Version 2](independent-construction.md#grid-layout-versions) keeps
   horizontal alignment, signed height increments, post lengths and ramp
   direction. Next, let a slope connect edges with different runs and rises.
   Keep old geometry exact when reading earlier layouts.
2. Resolve terrain contact once for preview, authoritative validation and
   walking. Distinguish land, water, empty space and unloaded terrain. Wait
   for missing samples. Check headroom, protected trees, entrances and paths
   at their actual heights. Show the specific conflict in the scene. The
   [older construction checks](independent-construction.md#save-boundary-for-existing-structures-and-furnishings)
   provide a reference. Play saves currently validate layout only.
3. Test the two ramp previews on a cliff and on top of a tower. Can the
   player build two descents in succession, turn on a landing and climb back?
   Check overlapping projections in Plan and 3D, especially on a phone.
   Walk onto the valley floor and back up. Reload below and repeat the climb.

## Creative range after the crossing

Revisit the lean-to and woodland cabin next. Try two opposing slopes sharing
a ridge without compulsory landings, then a wall that can become a doorway
or window in place. Test a low wall as a parapet on the gallery. Give the
lookout a purpose with a reading seat, a sign or a framed post on an existing
face. These draw on the [long-term building vision](activity-forest-long-term-gameplay-vision.md#building-system),
which also calls for materials, furnishings, paths and eventually earthworks.
Keep reshaping land and water separate until saved structures and traversal
survive terrain upgrades.

## Steps after slopes

Keep a single storey at eight increments. Once the two-bank crossing works,
test a staircase as another way to connect the same two edges. Generate
treads automatically. Try individual steps, porches and split levels before
adding controls for finer adjustments. Test jumping separately. Ordinary
entrances should work with walking alone.
