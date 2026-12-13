# Inventory, guns, health and sounds

[The Living Wasteland](living-wasteland.md) · WebGPU design

**Implemented.** The [WebGPU build](../web-root/webgpu-version/README.md) shares inventory rules for carried gear, food, water, tools, cans and storage. It supports personal lighting and transfers near the car. Wreck searching currently differs between solo and party play. The older source paths below describe historical work.

**Agreed direction.** A purchase, meal, delivery or change of accommodation alters actual belongings. Show who owns an item, where it is, how much is available and what consuming it will do.

## Proposed transfers and survival

Use one transfer operation for personal gear, dog storage, trunk, shop stock, rented lockers and collection storage. Check reach, permission, capacity, weight and stack room for all resulting containers before committing. A failed exchange preserves both sides. A portable fuel can stores a quantity distinct from lamp oil and from the vehicle tank. Commercial cargo belongs to the contract even when carried in a personal vehicle.

Food reduces hunger, water relieves thirst and rest reduces fatigue. Give clear warnings and gradual effects on stamina and recovery. Offer food at carts, water at stores and paid work to stranded travelers. Explicitly show the time and commitments affected by sleep. Use [lodging](businesses-and-lodging.md) for tenancy and [trade](economy-and-trade.md) for pricing.

**Checks.** Split and recombine a stack, refuse an overweight purchase, consume a meal once, partially empty a can and recover a previous tenant's items as their rightful owner. Reload during a purchase and compare both inventories. Test simultaneous requests for the last unit.

**Later.** Perishable batches and regional food specialties.

## Original game reference

What the survivor carries, what the dog carries, and what stays in the car's trunk. Code:
`src/inventory.js` (rules and saving, tested in `test/inventory.test.js`), `src/gear-models.js`
(the gear shown on the bodies), `src/weapon-rig.js` (the gun in his hands) and
`src/inventory-panel.js` (the Gear panel, key **I**).

## Body slots, all visible on him

- **Pistol**: in the right thigh holster.
- **Rifle**: slung diagonally across his back, outside the backpack.
- **Four magazine pouches** on the front of the belt. Each holds either a pistol or a rifle
  magazine, or stays empty, so he chooses the mix.
- **Backpack**: small (6 slots) or large (10 slots, with a bedroll).
- **Light**: the lantern or a flashlight, on his hip by day and in his hand from dusk. Without one there is no light at night (see Lights below).

The dog can wear **saddlebags** (4 slots). The **trunk** holds 24 items.

## Rules

- An item can go into an **empty** body slot anywhere.
- **Swapping** what fills a body slot, taking a bag off, or reaching into the trunk needs him on
  foot within about 2 m of the car's rear.
- The backpack opens anywhere. The saddlebags open when the dog is within 4 m.
- Bags hold loose items in simple slots, and stacks of the same kind merge (food, water).
  Bulky things (guns, bags, fuel cans) only fit in the trunk.
- Carried weight is shown in the panel, ready for stamina later.

## The panel

Touch-first: tap an item, then tap where it goes (a slot, a free space, or a stack to add to).
Tap it again to cancel. The panel pauses the game like the menu. When a move is not allowed it
says why, such as "Go to the trunk of the car".

## Saving

Saved per world seed in the browser's local storage (`wasteland-inventory-v3:<seed>`), never in the
URL. Missing, blocked or corrupt storage starts a fresh survivor: a loaded pistol and rifle, two
spare magazines for each in the pouches, a small backpack with water, food and bandages, and the
lantern. The trunk starts with one more magazine for each gun, a medkit, a large backpack, the
dog's saddlebags, a flashlight, lamp oil, two sets of batteries and supplies. His health is saved with it (`condition`).

## Guns and magazines

Each gun holds the magazine it is loaded with (`mag`), so rounds are counted. Reloading swaps in
the fullest matching magazine from the pouches and puts the one taken out in its place. An empty
magazine is used up: he lets it fall to the ground, and its pouch is left empty. There are no loose
rounds: ammunition comes only as loaded magazines, found in wrecks.

## Shooting (src/weapons.js)

| Action | Keyboard and mouse | Touch | Gamepad |
|---|---|---|---|
| Draw the pistol / rifle, or holster | 1 / 2 (same key again holsters) | Gun (cycles) | RB (cycles) |
| Aim over the shoulder | Hold the right button; move the mouse to aim | Aim (toggle); drag to aim | Hold LT (draws a gun if none is out) |
| Fire | Left click while aiming | Fire (shown while aiming) | RT |
| Reload | R, or fire when empty | When empty, Aim (or Fire while aiming) turns into Reload | LB, or RT when empty |
| Heal | H | Heal (shown while hurt with a bandage or medkit to hand) | Left stick press |

With an empty gun the touch Aim button (or Fire, while aiming) reads Reload. With no loaded
magazine left in his pouches, pressing it says so (fresh ones may be in the trunk).

He fires only while aiming, one shot per press. Aiming turns him to face the view, slows him to a
careful step, and tightens the camera over his right shoulder with a crosshair. A shot is a ray
from the middle of the view (Rapier), scattered a little more for the pistol and while moving. A
gun is put away when he gets in the car or flies. The shoulder buttons on a pad only climb and
speed up in flight, so on foot they work the guns. Buttons can be changed in Menu › Controller
(src/gamepad-mapping.js, src/gamepad-menu.js).

## Guns in his hands (src/weapon-rig.js)

The pistol and rifle models (src/gun-models.js) are shared by the holstered gear and the guns in
his hands. Each has named points: where each hand holds it, the rifle's butt plate, the muzzle and
the ejection port.

Each frame, after the animator has posed his torso, head and legs (src/survivor-animation.js), the
rig works in three steps:

1. It places the gun from his chest: the rifle's butt in his right shoulder, or the pistol at
   arm's length.
2. It points the gun at the point under the crosshair, about 30 m out.
3. It bends both arms with two-bone inverse kinematics so each fist closes on its grip, with the
   elbows steered by pole hints.

The rifle is shot bladed: hips, spine and chest turn the left shoulder forward. His cheek drops
onto the stock.

It also animates the gun handling:

- **Drawing:** his right hand reaches the pistol in the thigh holster, or the rifle's grip at his
  right hip. The gun comes up and round to the ready, and the left hand joins it.
- **Holstering:** the same in reverse. While the gun travels, the holstered copy stays hidden.
- **Recoil:** the gun kicks back and up about the grip. The pistol's slide cycles, and locks back
  on an empty magazine until the reload.
- **Reloading:** the gun dips and rolls. The left hand pulls the magazine, swaps it at the left belt
  pouch, then pushes the fresh one home. An empty magazine instead drops out and falls to his feet,
  where it lies for a while; the hand fetches the fresh one from the pouch.

A shot shows a muzzle glow and a star of flame along the barrel for at least two frames. A brass
case flicks out of the port and bounces once at his feet (src/shot-effects.js).

## Searching wrecks (src/wreck-loot.js)

Walk up to a wreck and the action button (F, or the button that otherwise reads Get in or Call
car) reads **Search wreck**: whichever is nearer, the wreck or the car, wins. Searching forces the
boot, tailgate or cargo doors open with a creak, and they stay open. The Gear panel then shows a
**Wreck** section: take what you want into empty slots or the backpack, or leave things in it.

The first search rolls the wreck's loot from a weighted table:

- About a third of wrecks were picked clean long ago.
- The rest hold one to four finds: mostly canned food, water and bandages, then pistol and
  rifle magazines (rarely full), now and then dog food, a medkit, a fuel can or a tool roll.
- Pickups carry more tools and fuel, and vans one find more.

The roll is seeded by the world seed and the wreck's place, so a wreck always holds the same loot
and reloading never rerolls it. What is left in searched wrecks is saved with the inventory
(`wrecks`, by wreck id; the oldest are forgotten after 600).

## Health (src/health.js)

There is no health bar: how hurt he is shows on him.

| Health | Level | What shows |
| --- | --- | --- |
| above 70 | fine | nothing, or old bandages until he heals past 95 |
| 41–70 | hurt | a limp on the left leg; he cannot run |
| 16–40 | badly hurt | a stoop and a heavier limp; he only walks slowly |
| 0–15 | critical | the screen's edges grey and darken, pulsing with a heartbeat |

- **Damage.** Only falls for now: landing faster than 15 m/s (a drop of about 4.5 m or more)
  hurts, more the harder he lands. A jump never does, and dropping out of flight always lands
  softly. A hit of 20 or more opens a wound: a blood stain on his shin, thigh, forearm or side
  (src/injury-models.js) that bleeds until treated. He presses his free left hand to it.
- **Bleeding** takes about half a point a second, but never below 5 on its own.
- **Blood on the ground** (src/blood-drops.js). A fresh wound leaves a small splash where he
  landed, then drips under him, fast at first and slowing until it stops after about 30 s, or
  at once when treated. The drops soak away after a couple of minutes.
- **Natural healing.** Eight seconds after the last hurt, and not bleeding, he heals slowly by
  himself, but only up to 55. Above that takes treatment.
- **Treatment** (H, the Heal button on a touch screen, or pressing the left stick in): he
  crouches and winds a bandage on.
  - A bandage takes 2.4 s and heals 15.
  - A medkit takes 4.5 s and heals 60. It is used when he is at 40 or below, or has no bandages.
  - Either one stops the bleeding and leaves white bandages over the wounds.
  - Supplies come from the backpack, from the saddlebags when the dog is beside him, or from
    the trunk when he stands at it.
  - Not while aiming or running. Moving, jumping or drawing a gun stops it, and nothing is used up.
- **Passing out.** At 0 the screen goes black for a few seconds. He comes to at 25 with the
  wounds tied off.
- **Sleeping.** In the car at night, stopped, Z (or the Sleep button) sleeps until 06:30. A night's
  sleep heals him up to 55 if he is lower, and any dogs about leave. He can't sleep while
  bleeding.

## Lights (src/lantern.js)

The light slot takes the lantern or a flashlight (one starts in the trunk, and a few turn up in
wrecks). Either lights itself from dusk; **L** (R3 on a pad, the Light button on a touch screen)
switches it off to save fuel, and on again.

- **Lantern**: hangs from his right hand and lights all round him, about 11 m. With a gun out it
  hangs lit from his belt.
- **Flashlight**: a cone of light about 34 m long. With no gun out he holds it out in front of
  him, pointed where he faces and tipped with the view. With a gun out it is clipped to the gun
  (under the pistol's frame, on the rifle's right side) and points where the barrel does. He then
  carries the gun a little higher at the ready so the beam reaches ahead; aiming puts it on what
  the crosshair is on. A faint cone shows the beam in the dusty air.

Both use the same cheap "lit surfaces" light as the lantern always has (terrain, plants,
characters and gear take it in their shaders); Graphics › Lantern light › Real light uses a real
three.js light for either instead.

Lit, a lantern burns a full fill of **lamp oil** in 15 real minutes (about two and a half nights)
and a flashlight a set of **batteries** in 10 (about a night and a half). The Gear panel shows
what is left. Low on oil the flame shrinks; failing batteries dim and stutter. Once empty, it
takes fresh oil or batteries from his backpack (or the saddlebags with the dog near, or the
trunk at the car) by itself; with none it stays dark until he finds some. Wrecks hold both,
batteries more often. The trunk starts with one oil and two sets of batteries.

## Practice ranges

Every roadside fuel station has a range beside it: a plank on two rusty barrels with five tin cans,
a lean-to shack behind, and a firing-line board about 15 m nearer the road (`rangeParts` in
src/roadside-sites.js). Within 70 m the cans become physics bodies (src/shooting-range.js). They
stand fixed until a shot hits one, then it spins off the plank. Walking up to the plank sets them
up again.

## Sounds (src/sound-effects.js)

All made in code with the Web Audio API, so there are no recordings or licences: pistol and rifle
shots with a rolling echo, a dry click when empty, reload clacks, tin can pings, dirt hits, now and then a ricochet whining off a stone or a can, a hawk's
scream in the movie style from the nearest scavenger bird every half minute or so, a rattlesnake's
rattle close by now and then out in the open (not in towns), a rusty hinge when a wreck is forced
open, a thud when he lands hard, cloth tearing for a bandage, and a heartbeat when critical. The dog is quiet for now: the
synthesised bark did not sound right. Sounds placed in the world fade,
lose their highs and arrive later with distance, and pan with the view. Audio starts on the first
click or key press, as browsers require, and goes quiet while a menu or the map is open.
