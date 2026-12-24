# Construction experience audit

The [December 24 playtest report](construction-audit/README.md) records the first
pass, screenshots, coverage gaps and proposed first increment for discussion.

**First deliverable** — A ranked assessment of building on the normal owner `/forest`
page and a proposal for one independently testable improvement. Discuss the evidence
with Robert before undertaking a substantial redesign. This brief leaves the choice
of interaction model open.

Suggested branch: `feat/forest-construction-experience`, based on updated `master`.
Check the current branch and preserve unrelated work. Read the
[development roadmap](development-roadmap.md), [independent construction notes](independent-construction.md)
and [home clearing audit](home-clearing-audit.md). Review relevant changes since those
documents were written.

## Start as a new player

Use the [fresh forest playtest guide](../testing/forest-test-account.md) for an eligible
disposable owner on `daily-page-test`. Set the spatial flag and owner allowlist before
the world is created. Leave real player accounts, existing forests and production data
untouched. Use an isolated fixture for established-home comparisons.

Begin without accepting a clearing. Try to discover how to build a small rectangular
platform before reading the tool instructions. Record what you expect each control
to do, where you hesitate and how you recover. Repeat with knowledge of the tools.
Compare the Menu and Satchel entry points.

Exercise Plan and Orbit, keyboard and mouse, and touch in portrait and landscape.
Check embedded and expanded views. Capture the moments where a preview becomes
ambiguous, a panel hides the target or an edit is difficult to reverse. Label
automated touch testing and physical-device observations separately.

## Build with ordinary components

Start with the platform and frame. Use the remaining examples to identify limits.
Record the first blocker if an example is impossible or impractical. A failed attempt
is useful evidence. Avoid prefabs or direct save edits that bypass the interaction.

| Attempt | What to observe |
| --- | --- |
| Wooden platform | Count actions from opening Build to walking on a finished surface. Can the player tell when the perimeter is complete? |
| Rectangular timber frame | Repeat equal lengths and heights, align corners, select shared joints and correct one misplaced upright. |
| Lean-to | Connect unequal heights and cover a slope. Can the player see which edge will receive the next piece? |
| Woodland cabin | Enclose a usable space, leave an entrance, add a roof and furnish it. Compare placed pieces with spatial tools. |
| Riverside deck | Place supports at different elevations, distinguish shore from water and interpret any placement rejection. |
| Footbridge | Attempt a crossing over real water. Check support, both landings, traversal and what happens when a support is packed. |
| Hillside cabin | Level a floor above uneven ground. Compare the preview, accepted save and reloaded geometry. |
| Lookout tower | Build a second level and reach it. Check occlusion, elevated targeting, access and position recovery. |

For comparable attempts record the site, terrain generation, camera, input, intended
dimensions, actions, camera adjustments, retries, material use and final result.
Count deliberate selections, drags and confirmations separately from corrective work.
Distinguish a confusing control from a legitimate resource or placement limit.

## Investigate the cause

- Can players understand Timber, Span, Move joint and Pack from the labels and previews?
  How do they select a member beneath another, start or end a run, align a piece,
  switch between ground and elevation, or cancel safely?
- Can they keep the target visible while adjusting the camera? Check the division
  between walking, aiming, tapping, rotating and zooming while tools are open.
- What happens after an invalid placement, accidental edit or failed save? Check
  whether the player can recover and what packing, undo or redo would need to restore.
- Compare a second, distant site with the first after save and reload. Include a
  previously established clearing where relevant. Check that balances remain shared,
  valid work persists and the absence of a designated home imposes no building gate.

Trace observations through the [owner construction integration](../../public/js/forest-construction-extension.js),
[tool interactions](../../public/js/forest-spatial-scene.js), [camera and projection](../../public/js/forest-spatial-view.js),
[construction rules](../../public/js/forest-spatial-construction.js), [panels](../../public/js/forest-spatial-panels.js)
and [server command service](../../server/services/forestHomestead.js).

## Verification and handoff

Use Robert's Node 24 environment from the repository root.

```bash
source /home/robert/.nvm/nvm.sh
nvm use 24
node_modules/.bin/jasmine spec/forestSpatial*Spec.js spec/forestHomesteadSpec.js
```

For a repeatable baseline, start Firefox with a fresh temporary profile and BiDi port
9224 as described in the [owner walkthrough](../../scripts/dev/checkForestWritingReturn.js).
Then run the isolated fixture from the same Node environment.

```bash
export FOREST_RETURN_SCREENSHOT_DIR="$(mktemp -d)"
echo "$FOREST_RETURN_SCREENSHOT_DIR"
FOREST_SPATIAL_OWNER_BROWSER=true FOREST_TERRAIN_GENERATION=4 \
FOREST_TOUCH_ORBIT=true FOREST_PRESENTATION=true FOREST_TANSY_BROWSER=true \
node scripts/dev/checkForestWritingReturn.js
```

The walkthrough uses in-memory models and generation 4 for this scenario. Separately
playtest fresh generation 6 terrain for relief and actual persistence. Record any
coverage gaps. Keep authorization, owner isolation, revisions, retries, material
balances, placement protections and server validation intact. Recheck writing trees,
markers, Tansy, traversal and the classic fallback when an interaction change touches them.

Report what works well first. For each issue include steps, observed behavior, player
cost, evidence and the smallest plausible remedy. Classify it as discoverability,
interaction, missing geometry, terrain or structural support, or persistence. Rank
by frequency, severity and dependency. Recommend one first change with acceptance
checks and list what can wait. Keep home migration, resource progression, tutorials
and new biome generation in their own workstreams.
