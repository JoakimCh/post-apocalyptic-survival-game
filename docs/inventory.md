# Inventory, guns and sounds

What the survivor carries, what the dog carries, and what stays in the car's trunk. Code:
`src/inventory.js` (rules and saving, tested in `test/inventory.test.js`), `src/gear-models.js`
(the gear shown on the bodies) and `src/inventory-panel.js` (the Gear panel, key **I**).

## Body slots, all visible on him

- **Pistol**: in the right thigh holster.
- **Rifle**: slung diagonally across his back, outside the backpack.
- **Four magazine pouches** on the front of the belt. Each holds either a pistol or a rifle
  magazine, or stays empty, so he chooses the mix.
- **Backpack**: small (6 slots) or large (10 slots, with a bedroll).
- **Lantern**: on his hip by day, in his hand from dusk. Without it there is no light at night.

The dog can wear **saddlebags** (4 slots). The **trunk** holds 24 items.

## Rules

- An item can go into an **empty** body slot anywhere.
- **Swapping** what fills a body slot, taking a bag off, or reaching into the trunk needs him on
  foot within about 2 m of the car's rear.
- The backpack opens anywhere. The saddlebags open when the dog is within 4 m.
- Bags hold loose items in simple slots, and stacks of the same kind merge (food, water, rounds).
  Bulky things (guns, bags, fuel cans) only fit in the trunk.
- Carried weight is shown in the panel, ready for stamina later.

## The panel

Touch-first: tap an item, then tap where it goes (a slot, a free space, or a stack to add to).
Tap it again to cancel. The panel pauses the game like the menu. When a move is not allowed it
says why, such as "Go to the trunk of the car".

## Saving

Saved per world seed in the browser's local storage (`wasteland-inventory-v2:<seed>`), never in the
URL. Missing, blocked or corrupt storage starts a fresh survivor: a loaded pistol and rifle, two
spare magazines for each in the pouches, a small backpack with water, food, bandages and pistol
rounds, and the lantern. The trunk starts with a spare magazine for each gun, a large backpack, the
dog's saddlebags, rounds and supplies.

## Guns and magazines

Each gun holds the magazine it is loaded with (`mag`), so rounds are counted. Reloading swaps in
the fullest matching magazine from the pouches and puts the one taken out in its place, so empty
magazines stay with him. Dropping loose rounds on a magazine, or on a gun, in the Gear panel fills
it up, anywhere.

## Shooting (src/weapons.js)

| Action | Keyboard and mouse | Touch | Gamepad |
|---|---|---|---|
| Draw the pistol / rifle, or holster | 1 / 2 (same key again holsters) | Gun (cycles) | RB (cycles) |
| Aim over the shoulder | Hold the right button; move the mouse to aim | Aim (toggle); drag to aim | Hold LT |
| Fire | Left click while aiming | Fire | RT |
| Reload | R | Reload | LB |

He fires only while aiming, one shot per press. Aiming turns him to face the view, slows him to a
careful step, and tightens the camera over his right shoulder with a crosshair. A shot is a ray
from the middle of the view (Rapier), scattered a little more for the pistol and while moving. A
gun is put away when he gets in the car or flies. The shoulder buttons on a pad only climb and
speed up in flight, so on foot they work the guns.

## Practice ranges

Every roadside fuel station has a range beside it: a plank on two rusty barrels with five tin cans,
a lean-to shack behind, and a firing-line board about 15 m nearer the road (`rangeParts` in
src/roadside-sites.js). Within 70 m the cans become physics bodies (src/shooting-range.js). They
stand fixed until a shot hits one, then it spins off the plank. Walking up to the plank sets them
up again.

## Sounds (src/sound-effects.js)

All made in code with the Web Audio API, so there are no recordings or licences: pistol and rifle
shots with a rolling echo, a dry click when empty, reload clacks, tin can pings, dirt hits, a hawk's
scream in the movie style from the nearest scavenger bird every half minute or so, a rattlesnake's
rattle close by now and then out in the open (not in towns), and the dog barking at the rattle, at
the first shots after a quiet spell, and sometimes at the hawk. Sounds placed in the world fade,
lose their highs and arrive later with distance, and pan with the view. Audio starts on the first
click or key press, as browsers require, and goes quiet while a menu or the map is open.
