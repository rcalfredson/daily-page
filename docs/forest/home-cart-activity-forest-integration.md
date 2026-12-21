# Home, cart and companion: first Activity Forest integration

November 15, 2026. Follows the accepted saved construction and physical companion milestone.

## Playable boundary

The ordinary `/forest` page now composes the existing forest runtime with shared home, construction,
cart and companion modules. The development study imports the same modules; the game no longer
needs `/__study` scripts. The ordinary page keeps its existing entrance and canonical writing/marker
return resolution. It does not move the player to the parked cart on every visit.

With `FOREST_SPATIAL_DEV=true`, allowlisted local owners start in **Plan** even before
choosing a clearing. Use **View** to rotate, zoom or switch to **3D**. Each camera keeps
its own angle and zoom during the visit, including across **Build space** sessions.
For comparison, open `/forest?forestView=classic` to use the pixel-art exploration view.
This option leaves the development gates in place. The flat renderer also handles
WebGL fallback and activities that still require the original controls, including
cart driving, marker placement and planting.

New accounts in the local development allowlist receive an explicit **Make my clearing** choice.
Establishment uses the existing transactional site planner and reservations, rather than replacing
terrain or moving writing/garden objects. No suitable site means establishment cannot complete;
there is no fallback that deletes existing content. An unresolved establishment keeps the same
operation identity across reload, including when it committed before its response was lost.

Established homes/cart/Mallow use the same revision checks, material accounting, exact retries,
parking authority and recognition as the saved study. Initial read failure holds entry until retry
so an unread saved house cannot disappear from collision. Unsafe parking offers recovery through
**Menu → Cart**. Saved construction remains intact. New establishment can be disabled without hiding existing
homes in the development environment.

The normal interface omits study instructions, destination scenery, the pale test trail, performance
snapshots and network simulation. Workshop controls appear near home, boarding appears near the
cart, and driving controls appear while mounted. Choose Home or your cart under **Menu → Navigation**. Find **Recover
cart at home** under **Menu → Cart**. The center-return action retains its ordinary meaning and asks the
player to step out if mounted. The companion retains physical greetings/following and the small
contextual dock. The top-down camera leaves room for the dock based on viewport size. Garden and marker
previews respect home/access/parking reservations locally as well as through server validation.

## Availability and local review

This is application integration behind a **development-only** account gate. It does not authorize
production activation or a deployment. `FOREST_HOMESTEAD_DEV_OWNER_IDS` is a comma-separated list of
canonical account IDs. Both `NODE_ENV=production` and a production database flag disable new access.
The application API derives ownership from authentication and keeps the existing same-origin JSON
mutation requirement. Existing development homesteads retain read/mutation access when their ID is
removed from the creation allowlist. Compatible readers/reservations must remain installed.

```bash
source /home/robert/.nvm/nvm.sh
nvm use 24.15.0
npm run forest:homestead-application
```

The dedicated preview is `http://127.0.0.1:4185/en/forest`. It binds only to loopback, refuses the
production database, and uses reserved test owner `...a097` with username
`forest_homestead_application_preview`. Its explicit test authentication is confined to this script.
It retains saves and seeds one real writing projection (`...a098` block, `...a099` group). The
original saved construction study on port 4184 and its `...a095` owner remain separate. The
standalone preview installs the main page handler and real forest APIs; it does not install the
rest of Daily Page's writing-page routes.

## Verification and next increment

`checkForestHomesteadApplication.js` exercises the main page and real database-backed APIs with
only the reserved integration identity: establishment, ordinary entrance, home navigation, design
save, boarding, careful controls, parking/reload, a real writing inspection/return locator, garden
preservation, reserved-space rejection, malformed-command rejection, and 320/390px containment.
It writes review images to `/tmp/forest-homestead-application-review`. The saved companion browser
walkthrough still exercises physical contact, cancellation, following/waiting, reunion, exact save
retry/conflict recovery, reduced motion and native emulated touch through the shared modules.
The rendering checker retains the 639 angle/pose regressions. Focused service/UI specs cover gate
behavior, existing-home continuity, safe parking recovery and unresolved establishment retries.

Owner playtesting should assess discovery and control crowding in this ordinary forest flow.
The current preview's terrain is the ordinary terrain-free account configuration; the existing
river/bridge study remains available for crossing review. Broader qualification on dense and
terrain-enabled personal forests, full writing-page round trips and an explicit production reader/
writer rollout remain release work.

Verification for this pass: **63 focused specs** passed. The full Jasmine run exercised **1,601
specs**: **1,598 passed** inside the sandbox, and the three subprocess-startup specs passed when
rerun with subprocess access. Both Firefox walkthroughs described above passed, as did all **639
rendering cases**, scoped lint and whitespace checks. Desktop and narrow-screen review images were
visually inspected. These checks establish local integration behavior; owner playtesting and
production qualification remain distinct.

November 17 follow-up: [Unified navigation](unified-navigation-increment.md) replaces the independent
home/cart guides with a shared destination picker and compass, including contextual plant guidance.

## First-time homestead

Use one suggested clearing per search. The site planner already checks the yard, parking space
and approaches against the owner's world. The shared compass and a ground marker let the player
inspect the suggestion before confirming it. Multiple sites would add comparison and navigation
work before playtesting has shown that location choice matters. The server rechecks the same
site when the player confirms. If it has changed or become unavailable, the player can search
again.

Player-led placement is a future enhancement. See the [home geography
design](home-cart-expedition-implementation-brief.md#7-spatial-foundation-home-area-route-and-destination).

| What the player sees and does | Feedback and saved state |
| --- | --- |
| Enter at the usual forest entrance or writing return. Choose **Find a home clearing**, follow the compass, and select **Make my clearing** near the marked spot. On mobile or after choosing **Later**, use **Menu → Home & building**. | The house appears, the compass destination becomes Home, and the confirmation saves the chosen site, reservations and editable house. The parking area is empty. |
| At the workshop, choose **Menu → Home & building → Unpack starter supplies**. **Shape house** is available as soon as the clearing is yours. | The Satchel gains 96 timber and 24 cloth, enough for every basic cart design. A confirmation shows the balance. The supply claim and credit save together. House finishes are free and house edits save independently. |
| Open **Build first cart**, choose a design and select **Assemble cart**. | The editor previews the parts and costs. Assembly leaves a visible parked cart and updates the Satchel. The design, parking and material commitment save together. Canceling the preview costs nothing, and redesigning refunds the stored commitment for reuse. |
| Approach the mule and choose **Offer hand**, then **Come along**. These actions can happen before cart assembly. | Mallow physically approaches for the greeting and follows after the invitation. The introduction and invitation save as separate facts. The cart reminds the player to invite Mallow until **Enter cart** becomes available. Parking still saves when the player steps out. |

The increment uses the existing development allowlist, normal forest entrance, workshop, Satchel,
compass and companion controls. Every saved step can resume after a return. The compass and
unsaved previews are visit-local. Revisions and operation receipts protect material and encounter
saves when a response is lost or two tabs act at once. Existing records keep their house, cart,
parking, material balances, companion stage and prior cart access without a data migration.

## Meet Tansy Rook

Tansy rests off to one side of the ordinary forest entrance. Her hood and joke about burying
boots come from the development scene. The ochre patchwork canopy is the landmark, and the cart
stays parked. Tansy and the cart block movement at ground level. The conversation runs along
the bottom of the forest view and frames the player, Tansy and her cart above it. Tansy looks
toward the canopy as she talks about its patches.
Players can find her as soon as they can walk in the forest, including before claiming a home.

The development allowlist enables the encounter and its save. After the canopy story, Tansy offers
a spare **Ridge frame**. **Maybe later** records the introduction and keeps the offer available.
**Take the frame** records the introduction and permanent ownership together on the owner’s forest.
That single ownership fact makes repeated acceptance safe, including before a clearing exists.
The open dialogue and campsite coordinates are visit-local. The forest checks a bounded set of
resting spots against terrain, the entrance approach, and existing objects and home reservations.
A spot may change if it becomes occupied. If none fits, the forest continues without a campsite.

The workshop lists the Ridge frame under **Supports** once it’s owned. It makes a tall, peaked
canopy or leaves two exposed timber gables and a ridge beam on an open cart. It fits every bed
size, costs the same timber as bentwood bows, and uses the existing ground clearance, driving,
and parking rules. The new Supports choice uses the existing version-1 cart design, so saved
designs load as written. Ownership stays available when switching back to basic supports. Tansy comments
on the peak when the player talks to her with a saved, fitted cart parked nearby. The response is
based on the cart present at the visit.

### Local playtest

Run the application preview command above and open `http://127.0.0.1:4185/en/forest`.

1. Walk out from the entrance and look for the patched ochre canopy, or choose **Covered cart**
   under **Menu → Navigation**. Approach on foot and press **T** or select **Talk to Tansy**.
2. Select **Did you make that canopy?**, then **Maybe later**. Reload, follow **Tansy Rook** in the
   compass, and talk to her again. She should remember the conversation and offer the frame again.
3. Select **Take the frame** and reload. You can do this before making a clearing or after building
   a cart. If you have no cart yet, claim a clearing and unpack starter supplies at the workshop.
4. Park at home if you already have a cart. Open **Build first cart** or the cart editor, choose
   **Supports → Ridge frame**, and toggle the canopy between **Open sky** and a cover. Cancel,
   reopen the editor, and check that your saved supports are still selected or that you still have
   an unbuilt cart. Select the Ridge frame again and choose **Assemble cart** or **Save design**.
5. Invite Mallow if needed, drive toward Tansy, and step out in clear ground within about 100
   steps of her. Walk over and talk. She should say, “You fitted the ridge frame! Look at that peak.
   Your cart wears it well.” Reload and talk again to check the parked cart still gets the response.

The preview retains the introduction, ownership, and saved cart. Use a fresh allowlisted development
account to repeat the entire first meeting.

## First expedition to Amber Clearing

Tansy’s **Know any good roads?** choice is available before or after cart assembly and frame
acceptance. Choose **Remember the clearing** to save the tip. Once you have a homestead,
**Amber Clearing** appears in **Menu → Navigation**, including after reload. This saves one
fact on the owner world. The compass selection and the inspection stay visit-local.

1. Start the [application preview](#availability-and-local-review), find Tansy, and remember the
   clearing. Reload, then check the destination picker. If you still need a home, claim a clearing,
   build a cart with the starter supplies, and invite Mallow.
2. Board at home and choose **Amber Clearing → Guide me**. Drive along the pale trail. When the
   compass shows **Bend in … steps**, follow the trail into the turn.
3. Look for the split gray stone with amber reeds. Stop near the end of the trail and **Step out**.
   Walk over and choose **Listen at the split stone**. The description replaces the button while
   you’re nearby, and movement works immediately. Step away and come back to listen again.
4. Reboard and choose **Home → Guide me**. Follow the same trail back and step out in the yard.
   Repeat with the Ridge frame fitted. **Recover cart at home** remains available in **Menu → Cart**.

The original planner samples an 84-step half-width corridor, a turning square at the bend and
a 210-by-210 endpoint square. Version 1 saves only the axis-aligned route centerline from home
parking, with up to one bend, and uses its last point as the destination. Placement protects the
rounded 84-step buffer around the route. The stone sits on that protected shoulder. The original
sampled squares are larger than the saved buffer in places, and the route is walking-clearance
evidence rather than a fresh check of every cart pose. Live collision, loading, parking and
dismount checks still govern the trip. The stone’s base blocks walking and carts. Old parking
that overlaps the stone can be cleared with **Recover cart at home**.

While mounted near the route, the compass can point to the saved bend in either direction and
then to the destination. Away from the route it gives a direct bearing. On foot, Amber Clearing
guides to the stone. Steering remains manual. Harvesting, new materials and finishes, and
lanternbell crafting and gifting are later work.

The application Firefox checker completed the bent route in both directions with bentwood bows
and with the Ridge frame, including a saved park, dismount and inspection at the clearing.
It also checked clue persistence on reload independently of the rest of the save. These round
trips used the terrain-free test owner.

## Orchard Fork prototype

The orchard uses the ordinary forest and the existing development allowlist. Tansy describes a
quince tree beyond a cairn, and **Mark the orchard fork** checks and saves an extension to the
homestead road. The planner checks the yard plots, fork, branch corridors, and parking aprons
against the forest’s terrain and existing objects. An unavailable site leaves the save intact.
Published homesteads keep their original layout and Amber Clearing.

The ready-to-drive preview uses its own reserved test owner and retains your playtest progress.

```bash
FOREST_APPLICATION_ORCHARD_REVIEW=true FOREST_APPLICATION_PREVIEW_PORT=4173 npm run forest:homestead-application
```

Open `http://127.0.0.1:4173/en/forest` with Node 24.15.0 and the local test database configured as
described above.

1. With a homestead, cart, and Mallow ready, ask Tansy **Seen any fruit trees?** and **Mark the
   orchard fork**. Board at home and follow the pale road to the cairn. **Orchard Fork**
   is in **Menu → Navigation** if you want the compass.
2. At the cairn, take the left branch for quince, or investigate the blue flowers by the right
   branch for damson. The cairn is solid and sits off the cart's turning area. The wheel tracks
   fade near the fork. Look for a worn parking patch and a fruit tree beyond it. Step out and
   collect a seed.
3. Open **Satchel** on foot and select **Choose spot** beside a seed. Hover around your
   avatar to aim the preview, or walk and turn to position it with keys or touch. Plant on
   clear, dry ground anywhere in your forest. For an easy spot near home, follow the compass
   to the seed’s suggested spot. Small stones mark it, and **Suggested spot** snaps the preview
   there when you’re close. Click the ground to plant where you’re aiming, press **Enter**,
   or choose **Plant here**.
   **Cancel** or **Escape** puts the seed away. Use **Menu → Navigation** to find your planted
   tree again and pick its first fruit.
4. Open **Customize cart** at the workshop, choose a cover and the new option under **Cloth
   color**, and save. Reload to check the tree and the canopy. The other branch stays open
   for another trip.

A forest’s stable seed identity picks one variety from each of two tree families. The choices
vary fruit shade, tree silhouette, and cloth color. A newly planted quince bears its first
fruit after 24 hours. Damson fruit is available at planting. The resulting dye remains reusable.
Seasons, markets, and trading are outside this prototype.

The updated bounded layout search found an orchard in 22 of 24 synthetic cases with valid
homesteads, up from 8 in the previous version. It can choose different lengths for the two
branches and put the fork before Amber Clearing on an already reserved stretch when clear
ground beyond the stone is scarce. The counts by terrain were 8 of 9 terrain-free, 7 of 8
generation 3, and 7 of 7 generation 4. Three additional fixtures lacked a valid starting
homestead. All 22 selected routes passed swept clearance checks with the largest Ridge cart,
including the branch turns and dismounts. These are synthetic coverage checks. The review
account uses terrain-free ground.
Existing mapped routes, planted trees, and dye unlocks keep their saved state.
Each planted tree has a saved identity, position, and picking history. Older plantings keep
their original appearance and compass destination. The dye belongs to the variety.

## Walled orchard outing

The provisioner’s stall tests the outward trip in the ordinary development-gated forest. A
ready-to-drive homestead can get a stall beside the road toward Amber Clearing. If the stall is
available when you enter the forest, Tansy stays there for the visit and still offers the frame
and the Amber Clearing tip. Otherwise, look for her cart near the entrance.

```bash
source /home/robert/.nvm/nvm.sh
nvm use 24.15.0
FOREST_APPLICATION_OUTING_REVIEW=true FOREST_APPLICATION_PREVIEW_PORT=44317 npm run forest:homestead-application
```

1. Open `http://127.0.0.1:44317/en/forest`. The reserved preview owner starts with a cart and
   Mallow. Head along the pale road toward Amber Clearing, or select **Provisioner’s stall** in
   **Menu → Navigation**.
2. Pull off beside the stall, step out, and ask Tansy **Seen any fruit trees?** Choose
   **Remember the orchard road**. The compass points toward Orchard Fork. Stop at the split
   stone if the route takes you there and you feel like exploring.
3. At the cairn, look for the track that carries on beyond the original two branches. Use
   **Orchard wall pull-off** in **Menu → Navigation** if you want a bearing to the parking patch.
4. Step out and explore the wall on foot. If you find quince and have yet to collect a seed for
   that family, collect one and choose a planting spot from your Satchel. You can also bring it
   past the stall and ask Tansy for directions to a suggested spot at home. You can inspect the wild trees again after
   collecting. Reload to check the saved outing and seed or tree.

The preview retains progress. Existing Orchard Fork saves may add the spur without changing
their fork, trees, or dyes. With the spur mapped, the original quince is a landmark and the
walled quince supplies the family’s seed. Damson still grows on its own branch. An existing
quince seed, planting, or dye counts as the same family discovery. The server checks and reserves
the new space when you remember the road. If there’s no clear layout, the original forest and
its saved routes remain available.

The Firefox walkthrough exercised Tansy’s stall clue, parking and leaving the lay-by, driving to
the wall, entering on foot, picking up a seed, and reloading. The reserved walkthrough used
terrain-free ground. It also checked containment at 390px with keyboard input.

### Preserving hearth

Use the same outing preview. Pull into the stall bay and walk the short path around the counter.
At the hearth, choose **Set out a clean jar**. The jar stays on the workbench across visits, even
if the orchard road is still unmapped.

Inside the orchard wall, **Pick a quince** adds fruit to the Satchel. The tree supplies one quince
per day in your browser’s time zone, and you can carry one at a time. Picking and collecting
a seed are separate actions. Back at the hearth, **Keep the quince** leaves it in the Satchel.
**Make quince jam** spends it and puts a jar in your Satchel. Each new batch adds its own jar.

The first fruit from a quince you planted still unlocks the cloth dye. Once Tansy’s hearth is
available, return to your tree on a later day and choose **Pick a quince**. Trees harvested before
daily picking was introduced start ripe. After a harvest, your tree and the walled tree each ripen
at midnight in your browser’s time zone.
They share the same one-fruit slot in the Satchel, and fruit from either tree uses the same jam recipe.
With a quince in the Satchel, **Save a seed** uses the fruit and adds a seed you can plant with
**Choose spot**. You can carry one seed saved from fruit at a time. Planting uses the seed after
the spot is confirmed. Find the new tree under **Menu → Navigation**. It bears its first quince
24 hours after planting and can supply another seed or another batch of jam.
If an older save showed a jar on Tansy’s stall shelf, walk to the counter and choose
**Take your jar from Tansy’s shelf**. It stays claimable even after you make another batch.

The hearth fits alongside the existing stall when the ground, walking approach, and saved
parking allow it. Other saves can still use the stall and orchard. When a player first uses the
hearth or picks a quince, the server rechecks and reserves the site. The existing development
allowlist gates the actions and the hearth.

### Your stand and the two-jar playtest

The barter preview uses the ordinary forest with the development allowlist. On its first run,
the reserved local test owner has Mallow, a cart, the orchard route, and two jars already in the
Satchel. The preview retains what you do across reloads and restarts.

```bash
source /home/robert/.nvm/nvm.sh
nvm use 24.15.0
FOREST_APPLICATION_BARTER_REVIEW=true FOREST_APPLICATION_PREVIEW_PORT=44317 npm run forest:homestead-application
```

1. Open `http://127.0.0.1:44317/en/forest`. Use **Menu → Navigation → Provisioner’s stall** to find
   the lay-by. Park, step out, and follow the path around the counter to the hearth.
2. Open **Your stand** and **Set out quince jam** on the **Shelf**. Read what Tansy says. Switch
   to **Barter mat** and watch the jar move forward. Try taking it back into the Satchel and
   setting it down again. The trade appears when quince jam is on the mat.
3. Open the **Satchel** and **Eat quince jam** while on foot. Walk with the usual controls and
   watch the countdown. The boost is 25% for 20 seconds. The displayed jar is still on the stand.
4. Choose **Trade one jar for woven trim**. Bring the cart home, step out, and choose **Fit woven
   trim** by the workshop. Look for the woven band on the cart rails. You can remove it and fit
   it again from the same spot.
5. Reload. The cart should still have its trim. Revisit the stand to see the empty barter mat
   and Tansy’s completed trade. The trade spends one jar. If you kept the other, the stand shows
   that it’s still in your Satchel, and you can display it and take it back. Any time left on the
   boost follows the original expiry time.

After trying both uses, ask what you want your next batch for. Would you take a jar on a trip,
keep one on the stand, or look for someone else to trade with?

Player-run shops can reuse item locations, capacity-limited display slots, and the ability to
offer or reclaim displayed goods. A common market can reuse item-based offers and confirmed
exchanges. Exchanges between owners would also need authority over both inventories and a
transaction that commits both sides together.

### Rocky Edge cliff and 3D view

#### Regional relief preview

Terrain generation 5 places basins from the forest seed. The first is east of the forest
center, and its shape continues across loading district boundaries. In top-down view, look
for the upper lip, shaded rock face, and creek among the trees below. At the rim, choose
**Explore in 3D** and look for the creek below. You can switch back to the top-down view
in place. Leave a marker on clear upper ground if you want to guide yourself back later.
This terrain is present as soon as the area loads and has no preset compass destination.

The reserved Walled Orchard account still opens generation 5 with the usual preview command.
A separate preview uses generation 6, where the nearest drop opens onto a broader lower
forest shelf. Find the ridge east of the center, skirting the water toward the northeast.

```sh
FOREST_APPLICATION_ESCARPMENT_REVIEW=true FOREST_APPLICATION_PREVIEW_PORT=44318 npm run forest:homestead-application
```

The saved Rocky Edge outing described below applies to older terrain generations.

The development homestead shares a compact dock across both views. The cart action is available
directly when nearby. Open **Menu → Home & building** for Build, the workshop and starter
supplies. Choose **Satchel** in the dock to pick a planting spot for a seed. The menu
scrolls vertically and expands one category at a time.

Use the walled orchard preview above with a mapped orchard and
[live terrain](../testing/forest-live-terrain-walkthrough.md). Restart the preview to pick up
server changes. It accepts an already activated development save. On entry, the forest checks
for a safe fit for the basin beyond the two-rock pass. Existing turnouts, approaches, and rocks
keep their positions. If the basin would conflict with a saved feature or existing terrain,
the forest keeps its previous Rocky Edge. The chosen layout is saved before the visit begins.

1. Choose **Rocky Edge turnout** in **Menu → Navigation** while mounted. **Explore Rocky Edge in 3D**
   becomes available on the last stretch of the cart road. In 3D, use A/D or left/right to
   steer and W/S or up/down to roll. Use **Menu → Cart → Careful driving** for a tighter
   approach.
   Park at the turnout and choose **Step out**. The view stays in 3D during the parking save,
   as you dismount, and when you board again.
2. Follow the trail through the two-rock pass and along the upper ground to **Rocky Edge overlook**.
   Walk with WASD, the arrow keys, or the touch movement control.
   The original pixel-art avatar appears in third person with softened outlines and scene lighting.
   Drag to look around while walking with the keyboard. On touch, drag on the left to walk and on
   the right to look.
   Scroll to move the camera smoothly in or out, or choose **View → First person** to move all
   the way in. Find Mallow’s nearby actions under **Menu → Mallow**.
   Hold the bracket keys to turn or Page Up and Page Down to tilt the camera.
3. At the overlook, choose **Look over the rim** and try first person to see the creek winding
   through the trees below. Use **View → Top-down view** or Escape to switch back at the same
   spot. Check that the rim is visible in top-down and blocks passage into the basin in both
   views. Choose **Parked cart** to follow the trail back.
4. Reload and revisit in both views. The rim, trail, and creek should agree across visits.
   Check that a saved marker or writing-tree link near the approach still takes you to the
   place you remember.

The prototype uses simplified 3D scenery around the final road approach, turnout, and cliff.
The road follows its saved coordinates, and the ground colors use the forest's existing habitat
sample. The live terrain, cart clearance, parking, and compass use the same world coordinates
as the top-down view.
