# Inventory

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

Saved per world seed in the browser's local storage (`wasteland-inventory-v1:<seed>`), never in the
URL. Missing, blocked or corrupt storage starts a fresh survivor: a pistol with two magazines, a
small backpack with water, food and bandages, and the lantern. The trunk starts with a rifle, three
rifle magazines, a large backpack, the dog's saddlebags, rounds and supplies.
