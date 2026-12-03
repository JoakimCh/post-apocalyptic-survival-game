# Plant life plan

This plan covers what grows in the wasteland, how the object system places and draws it, and the next steps towards a more natural look.

## How plants work today

- **Placement** (`vegetation-data.js`) runs in the terrain worker. Each chunk is 128 m, split into 8 m cells. A cell gets at most one plant (with an occasional companion shrub) and one rock. Placement is chosen by seeded random rolls weighted by the ground: slope, uplands, washes, settlements, roads and the terrain's surface weights (`surfaceAt`: rock, gravel and scrub). Plants never grow on roads, in water, in roadside clearings or out of rocks.
- **Kinds**:
  - dry scrub;
  - dead trees;
  - cacti;
  - rocks and boulders;
  - leafy bushes and living trees, on green ground;
  - succulents (agave, yucca, ocotillo, prickly pear) and dead wood (logs and stumps);
  - grass tufts and dry stubble, near the camera only;
  - soft contact shadows under all of them.
  Each kind has four seeded shape variants.
- **Worker rule:** `vegetation-data.js` and `ground-cover.js` run in the terrain worker, which has no import map, so they must not import three.js. A test checks this. Plant meshes live in the main-thread modules (`vegetation.js`, `leafy-plants.js`, `desert-plants.js`).
- **Drawing** (`vegetation.js`) uses one instanced mesh per kind, level of detail and variant, rebuilt only when the camera crosses into a new chunk. Plants switch to simpler shapes at 120 m and 300 m. Each instance list is sorted largest first, so distance culling keeps a prefix, and the shader fades small plants out sooner than large ones.
- **Physics** (`plant-colliders.js`): boulders are climbable convex hulls, and tree trunks and cacti are capsules. Shrubs, bushes, grass, succulents and dead wood are walk-through.

## Living plants on green ground (done)

The terrain's green patches (its `scrub` weight, about a tenth of the land) now hold living plants instead of dry ones:

- **Leafy bushes** (`BUSH`): a few thin stems under lumpy clumps of leaves.
- **Living trees** (`LEAFY_TREE`): a short trunk forking into limbs with a broad, flat-bottomed crown, like mesquite or desert willow.
- Dead trees and dry scrub give way to them as the ground gets greener, and cacti thin out.

The shapes live in `leafy-plants.js`. Bark and leaf colours are vertex colours with baked shading: lighter on top and outside, darker underneath and inside the crown. Each plant has its own tint, from fresh green to dusty olive. Leafy plants sway in the wind like the shrubs. The replacement keeps the number of plants the same, so the cost is a few hundred extra triangles per nearby tree.

## Second pass (done)

1. **Green where the water is.** `moistureAt` in `terrain.js` rates how damp the ground is from wash banks, reservoir shores (`terrainAt` now returns `shore`) and the foot of slopes. The green surface weight leans on it, so about 70% of green ground now lies where water collects, and dry flats rarely turn green. Reservoir shores get a belt of living trees.
2. **Ground cover** (`ground-cover.js`). Green ground grows tufts of bunchgrass and open ground a little dry stubble: about 900 tufts per tile on average, scattered in the worker at about 2.5 ms per detailed tile. They are drawn only in the tiles around the camera and fade out by 60 m. The list is shuffled, so **Graphics → Ground cover** can thin it: Off, Sparse (half, the default) or Dense. Each tuft is a fan of two-sided blades, built from paired triangles rather than a double-sided material, so the backs are not darkened.
3. **More desert plants** (`desert-plants.js`):
   - **Succulents:** agave, yucca, ocotillo and prickly pear. Agave and ocotillo favour rocky slopes, and prickly pear and yucca the flats.
   - **Dead wood:** fallen logs, a branch pile and stumps, on wash banks and hillsides.
   Both kinds carry their own vertex colours and have three levels of detail. They have no colliders yet.
4. **Wind across the land.** The plant shader rolls gust fronts along one wind direction: plants lean as a front passes and sway back between fronts. Leafy crowns and grass also flutter. This is shader-only.
5. **Detailed foliage** (**Graphics → Foliage**). Detailed replaces the solid clumps of nearby trees and bushes with alpha-tested leaf cards (five per clump), as a second geometry group with its own material. Leaves and grass have no specular reflection, which would otherwise wash them out against a low sun. The lumpy clumps stay the default. **Large leaves** sits between the two: the first card version, with three cards of big leaves per clump (a 128 px texture) and no solid clumps, about 40% fewer card pixels than Detailed.
6. **Tumbleweeds** (`tumbleweeds.js`). Six roll and bounce downwind near the camera, faster in the same gust fronts, and start again upwind once out of view. They avoid water, settlements and green ground. They share the **Birds, bones and tumbleweeds** toggle.
7. **Distant trees** (`tree-impostors.js`, **Graphics → Distant trees to the horizon**, off by default). Each tree variant is rendered once into a small atlas and drawn as a card that faces the camera beyond the object distance:
   - The cards cross-fade with the real trees through the same dither, and take the terrain's haze.
   - With the option on, coarse tiles beyond the props range load their trees only, as a fourth stream detail level. This adds about 0.7 ms to a 1.9 ms coarse tile build in the worker.

## Ideas for later

- Colliders for logs and stumps, so he steps over them instead of through them.
- Seasons or a dryness setting per world that shifts the greens towards straw.
- Tumbleweeds that bump off rocks and tree trunks.
- Leaf litter and fallen needles darkening the ground under living trees.
- Lit stand-ins: a normal map in the distant-tree atlas so the cards shade with the sun.

## Checking a change

Use the self-improvement loop (`docs/graphics-self-improvement.md`). For seed 20261201, a large green patch with living trees is around x −190, z 320 (chunk −2, 2). For example: `?x=-192&z=250&y=63&yaw=3.14&pitch=-0.12&time=11&weather=clear`.
