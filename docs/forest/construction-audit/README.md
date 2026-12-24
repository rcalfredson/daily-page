# Activity Forest construction playtest · 24 December 2026

**Keep the continuous Timber run, one-click fill, free-form panels and walkable surfaces.**
The best moment was walking from grass up a ramp I had designed onto a lookout
above my own shelter. A reload put me back on the same triangle, 96 units up.
I used the same parts for the floor, walls, sloping cover and both routes up.

**First decision for Robert** — Should we make a failed Span explain which corner
prevents a fill? I recommend starting there. A one-unit error in my first beam
came back twice, first in the ramp and again in the roof. Both looked ready.
The tool gave me no way to tell whether I needed to click elsewhere, fix the
outline or use a different shape. The first change can leave geometry and saves alone.

[Lookout before access](side.webp) · [Completed lookout after reload](topreload.webp) · [First walkable deck](reload.webp) ·
[Two bays on the rim](revisit.webp) · [Audit brief](../construction-experience-audit.md)

## Scope and evidence

I ran the normal owner page at `/en/forest` on `de908f4` with Robert's Node
24.15.0 and headless Firefox BiDi. This is one guided evaluator walkthrough,
with automated mouse, keyboard and touch inputs. The required reading already
revealed the entry path. I tried the first platform before studying the interaction
code. Expectations below are mine, not measured player preferences. No physical
phone, new participant, screen reader or latency benchmark was involved.

- **Generation 6** — Fresh allowlisted disposable owner on `daily-page-test`,
  spatial enabled before entry, background jobs off, no posts or clearing. I
  confirmed generation 6 in the bootstrap. All linked screenshots are from
  this run. I made the builds with visible controls and read back the authenticated
  homestead projection to check coordinates, revisions and cost. I used the
  browser's saved player position to stage the distant overlook after locating
  it with the terrain sampler. This skips travel only. No direct construction
  writes, grants, prefabs or validation changes. I stopped the server and deleted
  the verified disposable account after testing.
- **Generation 4 control** — Ran the [documented Firefox command](../construction-experience-audit.md#verification-and-handoff)
  with a separate temporary profile. All 25 PASS lines completed, including
  1280 and 390 px owner Orbit targeting by a writing tree, rotating Plan,
  presentation, touch navigation, Tansy and marker checks. Mobile started with
  a distant post at (5000, 5000). The fixture supplies its ramp, deck and bench
  through the service for walking, seating and reload. Those are regression
  checks, excluded from the construction counts.
- **Additional controls** — 85 spatial and homestead specs plus 15 homestead
  integration specs passed. The isolated [service tests](../../../spec/forestHomesteadSpec.js)
  compare building before and after establishment, preservation on transfer,
  distant sites, protected placement and accounting. Established-home browser
  coverage was navigation in the fixture. I did not rebuild this cabin in a
  generated yard or test a live migration.

## First session and repeat

At 1280 × 900 in embedded Plan I expected a floor among the [Build cards](build.webp).
The first three were a bench, fence and counter. **Build space** was the route
to structural work. I tried Span on grass and got no surface. Its instructions
led me back to Timber. A distant click said “Walk closer to the start.”
Moving the target inward worked. The [Satchel alternative](sat.webp) took
two clicks to Build versus three via Menu → Home & building → Build. The
visible Satchel label emphasized cuttings. Both worked before choosing a home.

The table counts actual clicks from Menu, including mode switches. A mouse
click that also saves counts once. Walking counts key holds separately. No
camera changes or drags in this sequence. Diagnostic reads and screenshots
are excluded.

| Phase | Inputs | Server result |
| --- | --- | --- |
| Find Timber | 5 direct path clicks plus 3 for Span, empty ground and back, then 1 out-of-reach attempt | 96 timber |
| Make a roughly 64 × 72 deck | 1 start, 2 minus presses to 24, 1 Place timber, 4 consecutive endpoint clicks, back, Span, 1 interior click | Revision 6, 83 left. One post, four members around the top and a panel |
| Frame the approach | 16 clicks including switching tools, picking the top, On ground, a rejected footing, a wrong member, switching to Pack and removing it, then reconnecting from above | Revision 11, 77 left. The pack returned 2 |
| Cover the approach | Back, Span, 1 interior click, 4 corner picks, Start over, then twice through 3 picks and Place panel. 16 clicks | Revision 13, 71 left. Two triangles cost 6 |
| Walk on | Done, then six key holds W, W, A, S, A, S | From ground through the incline to (−67.27, 65.03, 24), same support on reload |

That is **20 clicks to a floor, 53 through Done and six movement holds to
stand on it**. From the open Build palette subtract three clicks. The first
floor alone would take 16 from Menu with the same height and no detours.
The run automatically carries the end forward. Keeping a free direction and
choosing the height felt worthwhile. Recovering from the invisible mismatch
consumed more effort than drawing the perimeter.

On the repeat at the overlook I used the default 48, then corrected the top
to 36 via Move joint, minus and Save move. Revision 31 → 32 preserved 41 timber.
The four beam clicks worked again. I clicked the projected base through the
middle of the opening, got [a single selected joint](repeat2.webp), chose Start
over and filled off-center. Extending by a bay took **nine clicks** from
Span with no retries or camera changes. Back, Timber, shared corner, three
endpoint clicks, back, Span, interior. The second bay reused its neighbor's
edge for 9 timber. This is a good baseline for future changes.

## Build log

Coordinates are world units. Balances are shared, with 24 cloth throughout.
Except where marked, inputs are desktop Plan mouse clicks. The scenarios
build on one another so the costs include real mistakes and corrections.

| Goal and site | What I tried and what survived |
| --- | --- |
| Platform and frame near the entrance | Started at (−113, 29, 0). Top corners at height 24 were (−113, 29), (−48, 30), (−49, 102), (−113, 102). The floor was level despite slightly skewed edges. With On ground active, clicking the apparent high corner instead laid a member ending at (−133, 9, 0). It visually closed the gap. Pack and restarting from the elevated end recovered it. |
| Lean-to on that deck | Four runs from deck corners with U, Place timber and New start between posts. Two plus presses on each rear post gave rises of 48 and 72. One four-corner roof failed. Two three-corner traces produced a [sloped open shelter](roofview.webp). Revision 20, 57 left, including a diagnostic down/up Move save that changed no coordinates. |
| Small woodland cabin | No writing trees in this fresh world. Three Plan wall attempts failed to produce a save, with selection carrying between attempts. I cannot attribute each miss to a particular joint. One switch to [Orbit](orbit.webp) let me trace three walls in 12 picks and 3 confirmations, leaving the ramp side open. Revision 23, 48 left. A [spatial bench attempt](inside.webp) on the occupied deck failed the level support/clearance check. Later the ground Timber bench switched to a [different top-down view](placed.webp), then [returned to Plan](furniture.webp) after Place. Revision 45, 7 left. Usable seating in this small interior remains unproven. |
| Lookout above the cabin | After packing a wall, tried to extend the high edge by about 74. On touch, one aim snapped to a lower corner and another joined a lower beam, splitting it at x ≈ −95.38. I confirmed both. A [phone triangle](tower.webp) intersected the roof. After revisiting, walking closer exposed [the missing targets](closer.webp). Three desktop picks and Place panel made a [level triangular lookout](loft2.webp) at 96. A grounded toe at x = −272 and a custom four-corner panel made an external 159-run ramp. [Standing in the preview](rampupper.webp) blocked placement. Three movement adjustments kept the selection and cleared it. Walked up to (−71.22, 125.71, 96) and reloaded there. [Packing the access](access.webp) was blocked. Revision 44, 13 left. Two usable levels, no internal stair. |
| Fishing deck and footbridge | Walked to (310, −97) and tried a water footing, a bank post, an elevated cantilever and a crossing. Water and a point close to the opposite shore failed. Two 48-high posts saved at (275, −145) and (458, −113). The [connection](bridge.webp) failed even with both ends snapped. Packed the far post and recovered 2. Revisions 28–30, 45 → 43 → 41 → 43. No player bridge to traverse, reload or destabilize. The background bridge is generated. |
| Hillside cabin foundation | Staged at (1950, 25). The [downslope footing](slope.webp) failed. Built a level substitute on the rim from (1869, 54) to (1942, 127), then extended to x = 1805. All six upper joints saved at 36. Two panels reappeared after reload, revision 41, 21 left. [Returning to center](return.webp) showed the shelter and bank post with that balance. No unequal-height downhill supports or hillside enclosure demonstrated. |

## Ranked findings and smallest changes

Rank reflects observed repetition, cost of recovery and how many builds depend
on the interaction. It does not estimate prevalence across players.

### 1. High · Span gives no useful diagnosis for a nearly flat outline

Close the ramp between the first two deck corners and ground points (−48, −34)
and (−113, −34). Click inside the [closed outline](gap.webp). Nothing fills.
[Trace the four corners](trace.webp) in order. “Trace a flat panel in order
around its edge” still leaves the player guessing. The top edge changes y by
one while the toe does not. Those lines cannot share a plane. The [roof](roof.webp)
repeated the problem with unequal runs. A three-point panel always avoids this
particular fourth-point error, but splitting increases cost and creates a seam.

I replayed both sets of coordinates through `spatialPanel` in Node. Both
four-point rings returned null, and both pairs of triangles passed. Changing
only the second corner's y from 30 to 29 in each in-memory example made both
four-point panels pass. This isolates the geometry error independently of picking.

[Panel construction](../../../public/js/forest-spatial-panels.js) tests
coplanarity at 0.001 tolerance and returns null for several different invalid
rings. Opening detection looks for coplanar cycles. The [edit validator](../../../public/js/forest-spatial-construction.js)
collapses a failed panel into one message. Preserve the rejection. Explain
the reason and highlight the point that breaks the plane.

### 2. High · Target depth and immediate edits make mistakes expensive

Compare the [out-of-reach upper corners](return.webp) with the closer view.
Even visible targets can overlap in projection. A grounded run filters choices,
and [picking](../../../public/js/forest-spatial-view.js) ranks eligible points by
screen distance then depth. Timber also picks member interiors. A split can
change a connected panel boundary. My floor grew from four to five boundary
IDs after the accidental join. Selecting the right height is harder than
choosing a direction. J cycles in some modes, while in Span it cycles openings.

In Orbit I clicked through the translucent wall toward the deck with Pack.
[The wall began saving](pack.webp) immediately. The same click then
[protected the occupied floor](protected.webp). A valid Pack is a one-click
mutation even though there is a refund button. No general undo or redo was
available. Show target type, height, affected piece and refund before removal.
Offer a deliberate confirmation for ambiguous picks. Preserve fast unambiguous
runs. A future undo must restore split membership, attachments, surfaces and
cost through a fresh validated command, including stance and revision checks.

### 3. High on short screens · Active tools cover the work

Start Timber on a high corner in [portrait Orbit](drag.webp). A one-finger
drag changed the endpoint while keeping the camera fixed. Touch required
Place timber, a useful pause. The initial hint still advertised J and Enter.
At 844 × 390 the [embedded panel](land.webp) occupied approximately x 200–631,
y 171–373, hiding the player and floor. [Expansion](wide.webp) recovered
the player but left the lower target area covered. [Expanded Plan](landplan.webp)
had the same conflict. [390 × 844 Plan](planphone.webp) restored space.
The anchor survived resizing, switching views and rotating with View.
Provide a compact aiming state and keep camera controls reachable with a
draft. Verify target visibility with both short and multiline status text.

### 4. Medium, frequent · Dimensions and entry language hide existing abilities

The repeated upright worked from a joint with U. “Level” appeared even
with a vertical preview until I used the shortcut. New start resets height
to 48. First posts adjust in 12s from 24 to 84. A level elevated run can
still drift sideways. [Tool state](../../../public/js/forest-spatial-scene.js)
and the projection guides distinguish ground, frame, upright and member
aims. Display rise, run, target and the active ground restriction with touch
equivalents for useful shortcuts. Test reusing a chosen height and matching a
parallel edge before adding global grid constraints. Label Build space with
examples such as floors, walls and roofs. Distinguish ground furniture from
the surface-aware bench and explain which clearance test failed.

### 5. High for crossings, site-specific · Geography rules block the design

The two bank posts are about 185.8 apart, inside the 12–190 member range.
[Regional sampling](../../../public/js/owner-forest-terrain-regional.js) excludes
water and a bank margin of 24 plus radius. [Owner integration](../../../public/js/forest-construction-extension.js)
and [server geography](../../../server/services/forestHomesteadGeography.js)
mark unplaceable ground reserved. Beam and panel samples reject reserved
land even overhead. Raising the endpoints cannot solve that. Start by
identifying the blocked ground in the preview. Separately design any permission
to span water with dry anchors, banks, approaches and other reservations tested
on both sides. Do not relax all reserved samples.

The [generation 6 escarpment](../../../public/js/forest-rocky-cliff.js) keeps the
footprint above the −2 lowland threshold. A local scan at 30 × 40 spacing
across x 400–3500 and y −800–800 found no pair of clear points 60 apart
along x with height difference between 3 and 32. This is evidence for this
site only. The rim test says little about leveling on a genuinely traversable
slope. Add an isolated sloping fixture before changing stilt geometry.

### 6. Persistence held up · Preserve the safeguards

At the bank I deliberately dropped one successful homestead POST response
in the browser after the server accepted it. The [pending UI](lost.webp)
showed 45 and retained the draft. An independent read showed revision 28
and 43. Retry save converged on 28 and 43 with one post. The two retry
controls are redundant. Keep the same operation identity and explicit pending
state. No duplicate charge or lost accepted edit observed. Client rejections
above did not exercise a server rejection. A live stale revision race and
an actual unloaded generation 6 district were not established by this run.

The [service](../../../server/services/forestHomestead.js) validates against
authoritative geography using the shared edit rules. Keep the single world
ledger, development exclusions, owner and terrain checks, revision fencing,
retry receipts and both [save locations](../independent-construction.md).
Support is a shortest horizontal path to grounding, capped at 260, with
panel links participating. Vertical rise alone does not exhaust it. The
[walking model](../../../public/js/forest-space.js) admits slopes up to 0.65.
A 96 rise needs roughly 148 run, explaining the space taken by the exterior
ramp. There is no dedicated stairs, ladder, hinged door, window cutout or
storage tool in this spatial palette. Separate panels can leave gaps. Compact
access and functional openings are stronger candidates than another roof part.

## Proposed increments for discussion

1. **Explain a failed custom Span.** Begin with ordered traces only. On the
   fourth noncoplanar point keep the selection, mark that point in both views,
   and say “This corner is off the plane. Adjust the joint or use two triangles.”
   Show how to deselect it. Use the shared geometric test without changing
   acceptance, automatically moving a joint or making a second purchase.
   A silent click inside an unrecognized frame can first suggest tracing.
   Defer automatic detection of malformed loops.
2. **Make selection predictable.** Replay the grounded mis-pick, split beam,
   hidden base and translucent wall. Require a visible choice for overlapping
   targets and safe cancellation before a destructive edit. Check refund and
   occupied-route protection. Count clicks on a clear run to prevent regressions.
3. **Recover short-screen space.** Repeat the same held corner across both
   orientations, Plan and Orbit, embedded and expanded. The endpoint and
   lower joint must remain targetable without saving, walking or losing the
   start. Include a physical phone before declaring touch resolved.
4. **Repeat dimensions and clarify the palette.** Rebuild the two bays and
   lean-to without keyboard-only aids. Verify parallel edges from the readback,
   matched post heights and fewer corrections. Retest ground and elevated seating.
5. **Test architectural additions separately.** First a compact route between
   the two levels, then a usable opening, then a controlled incline and finally
   a bank-to-bank exception if desired. Require traversable landings, support
   removal checks, reload and agreement between preview and server for each.

For the first increment, regress the recorded ramp and roof alongside a truly
planar slope, a flat skewed deck, a crossed ring and a valid concave outline.
Only the noncoplanar cases should get the new diagnosis. On mouse and touch
verify that a failed trace sends no command, spends nothing and can be corrected
without restarting. Confirm one valid panel still costs 3 once, survives reload,
and ordinary one-click filling and both save paths still pass. Repeat the
[baseline](../construction-experience-audit.md#verification-and-handoff) and
the lost-response check. No implementation or redesign is included here.
