# Enemies

## Feral dogs

The first enemies, and not part of any mission: packs of feral dogs live out in the open desert.

- **Code.** The pack logic is plain JavaScript, tested in Node (`src/feral-dogs.js`,
  `test/feral-dogs.test.js`). The bodies and animation are in `src/feral-dog-view.js`: his dog's
  skinned model (`src/dog-model.js`, `FERAL_COATS`) and its animator with hostile poses added
  (`src/dog-animation.js`).
- **Game wiring.** The connection to the game is in `src/main.js` (the "Feral dogs" section): shots,
  bites, the car, his dog, and the sounds.

### Where they live

- The world is split into 360 m cells. About two cells in five have a den, seeded by the world
  seed and the cell, so the same den is always in the same place.
- Dens are never in a town, in water, or within 70 m of a road.
- A den holds a pack of 2–4 dogs in one of four coats (coyote grey-tan, red-brown, ash grey,
  sandy), each a slightly different size.
- Packs exist only within about 240 m of him and are dropped past 330 m.
- Dogs he killed stay dead for 20 minutes, even if he leaves and comes back.
- **By day** the pack rests at the den: lying down or standing about. **From dusk (19:30) to dawn**
  it roams up to about 60 m from the den, and now and then a pack howls somewhere out there.

### How a fight goes

1. **Noticing him.** A pack sees him on foot within 30 m. It sees him further at night (×1.35) and
   when he runs (×1.6). A gunshot within 150 m brings packs to see.
2. **Stalking.** The dogs spread round him on a slowly turning ring, about 10 m out and closing to
   6.5 m. They take on a hostile stance: head low, ears pinned back, crouched, tail down. They growl.
3. **Attacking.**
   - Every 2.6–5.4 s one dog charges at a gallop; in a pack of three or more, now and then two do.
     The pace quickens when he is badly hurt.
   - The charging dog snarls, then lunges from about 2.6 m: a half-second leap towards where he
     stood.
   - If he is still within 1.25 m at the top of the leap, it bites for 7–14. About half of bites
     open a bleeding wound.
   - Sometimes it hangs on and shakes for another 5.
   - Then it backs off and takes up the ring again. Running sideways out of a lunge dodges it.
4. **Getting shot.**
   - A dog has 60 health. A pistol does 34 and a rifle 80; a head shot does 1.8× as much.
   - A hit dog yelps and flinches. One badly hurt limps away on three legs, whimpering and
     leaving a blood trail.
   - A dead dog cries out and falls on its side.
   - **Blood.** A hit dog bleeds like he does:
     - a red spray where the bullet lands, and a splash on the ground;
     - a dark stain matted into the coat where it was hit (the side, a foreleg or the neck, on
       the side facing him);
     - drips under it, fast at first and slowing over about 25 s; a badly hurt dog keeps dripping;
     - a pool slowly spreading under a dead one.
5. **Breaking.** Shots, hits and deaths add to the pack's fear. A pack has a courage of 1.3–2.2.
   When fear passes it, the pack runs about 110 m away and stays calm for a while.
6. **Out of reach.** In the car, in the air, or up on something over 1.4 m high (a car roof, a
   tall rock), he is out of reach. The dogs circle and give up after about 18 s.
   - They also give up if he gets 170 m from their den.
   - If he passes out, they leave.
7. **The car.** Driving into a dog at over 5 m/s kills it.

**His dog.** It stands up, faces the nearest hostile dog with the same bristling stance, and
growls.

**Obstacles.** The dogs check ahead at knee height against the physics world, so they go round
rocks, wrecks and walls. Lunges are the exception.

### Sounds (src/sound-effects.js)

All synthesised, like the rest of the game's sounds:

| Sound | How it is made |
| --- | --- |
| Growl | A throat (sawtooth and breath noise through vocal-tract resonances), pulsing 18–26 times a second |
| Snarl | Higher and harsher, as a dog charges |
| Yelp | A sharp rising and falling "kai"; three or four falling ones when a dog dies |
| Whimper | A hurt dog's whine |
| Bite | A snap of teeth and a tear |
| Howl | Far off at night, one to three voices |
