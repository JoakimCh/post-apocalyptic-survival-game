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
  - soft contact shadows under all of them.
  Each kind has four seeded shape variants.
- **Drawing** (`vegetation.js`) uses one instanced mesh per kind, level of detail and variant, rebuilt only when the camera crosses into a new chunk. Plants switch to simpler shapes at 120 m and 300 m. Each instance list is sorted largest first, so distance culling keeps a prefix, and the shader fades small plants out sooner than large ones.
- **Physics** (`plant-colliders.js`): boulders are climbable convex hulls, and tree trunks and cacti are capsules. Shrubs and bushes are walk-through.

## Living plants on green ground (done)

The terrain's green patches (its `scrub` weight, about a tenth of the land) now hold living plants instead of dry ones:

- **Leafy bushes** (`BUSH`): a few thin stems under lumpy clumps of leaves.
- **Living trees** (`LEAFY_TREE`): a short trunk forking into limbs with a broad, flat-bottomed crown, like mesquite or desert willow.
- Dead trees and dry scrub give way to them as the ground gets greener, and cacti thin out.

The shapes live in `leafy-plants.js`. Bark and leaf colours are vertex colours with baked shading: lighter on top and outside, darker underneath and inside the crown. Each plant has its own tint, from fresh green to dusty olive. Leafy plants sway in the wind like the shrubs. The replacement keeps the number of plants the same, so the cost is a few hundred extra triangles per nearby tree.

## Next steps

These are ordered by how much they add for what they cost. Anything heavier gets a fast default and an opt-in richer version in **Graphics**, as AGENTS.md describes.

1. **Green where the water is.** The scrub weight is plain noise today. It would read more naturally if green followed moisture: wash banks, reservoir shores, the foot of slopes and shaded north faces. Reservoir edges could get a band of taller trees and reeds. This only changes placement, so it costs nothing at runtime.
2. **Ground cover.** Small grass tufts and dry stubble on green ground, drawn as cheap crossed cards with a short fade range (about 40 m). The default could be sparse, with a denser **Ground cover** option.
3. **More desert plants.** Yucca and agave rosettes, ocotillo, prickly pear, fallen logs and stumps beside the dead trees. Each one is a new variant set in the existing batches.
4. **Wind that moves across the land.** Gusts that travel as a wave over a field, so plants sway in sequence instead of each on its own phase. Leafy crowns could rustle more than dry scrub. This is a shader-only change.
5. **Richer foliage, as an option.** Alpha-tested leaf cards in the crowns for a softer outline up close, kept behind a **Foliage: Simple / Detailed** setting. The current lumpy clumps stay the default.
6. **Tumbleweeds.** A few rolling tumbleweeds on open, windy ground near the camera. Cheap, and a strong sense of place.
7. **Distant trees.** Beyond about 600 m, billboard impostors could replace the far shapes and let trees reach the full terrain distance.

## Checking a change

Use the self-improvement loop (`docs/graphics-self-improvement.md`). For seed 20261201, a large green patch with living trees is around x −190, z 320 (chunk −2, 2). For example: `?x=-192&z=250&y=63&yaw=3.14&pitch=-0.12&time=11&weather=clear`.
