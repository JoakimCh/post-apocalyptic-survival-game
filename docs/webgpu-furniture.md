# Reusable furniture in WebGPU

A building requests a model by name, local position and orientation. The model owns its dimensions, materials, wear and small fittings. Furniture is scenery. A dresser has no inventory and an appliance consumes no power.

## Why this design

The WebGPU renderer already has one indexed box mesh, a compute pass that selects visible instances, and a worker that builds interiors only when needed. A cabinet and a school desk can therefore share a draw with the building. Reusing those systems also keeps the host's collision worker independent of graphics settings.

| Approach | Tradeoff |
| --- | --- |
| Expand recipes into existing prop records | Uses the current draw, lighting, culling, room shading and storage. Each extra part still costs worker time, upload space and a visibility test. This is the implementation here. |
| Bake a mesh for each reusable form | Fewer records for high part counts, better for curved upholstery and porcelain. Requires mesh ranges, per-part materials, additional batching and a way to switch damaged geometry. Worth comparing if profiling points to record traffic. |
| Import separate scene graphs for buildings | Can reuse authored assets but ties variation and ruin reuse to whole scenes. The cost of repeated materials, nodes and uploads depends on the importer and batching. |

The [WebGPU indirect indexed draw](https://www.w3.org/TR/webgpu/#dom-gpurendercommandsmixin-drawindexedindirect) lets the existing compute pass set the number of instances without a CPU readback. The [WGSL alignment and size rules](https://www.w3.org/TR/WGSL/#alignment-and-size) give a four-component 32-bit vector 16 bytes of size and alignment. The existing four-vector GPU record remains 64 bytes. The worker sends 48 bytes per part before tile metadata.

## Adding an object

1. Add the width, height and depth in metres to [furniture.js](../web-root/webgpu-version/furniture.js). Describe parts relative to the footprint, with the front at negative Z. The Y argument to a piece is its base. Pick a finish per part. Mark details optional only when the remaining pieces still communicate the object and its condition.
2. Use the same recipe for indoor and outdoor placements. The room reserves the footprint, rejects clashes and rotates the collision shape with the object. Top accessories depend on the supporting object being placed. Rugs do not obstruct movement.
3. Choose placements in [room-furniture.js](../web-root/webgpu-version/room-furniture.js). Local coordinates start at the front left of the building. Reserve stair landings, entrances, apartment dividers and damaged roof debris. Keep service floors intact. The adapter filters the shared plan's basic solid furniture by its interior and finish tags. Recheck this filter if those tags change.
4. Test new, worn and broken geometry in both modes. Keep the principal shape readable with detail disabled. The room and collision worker both use the same plan. The collision worker skips visual expansion.

## Variation and cost

The site centre and building detail seed select a coordinated palette per floor. The current generator exposes occupancy and damage, with no separate household income field. Unoccupied, explicitly poor or damaged buildings use worn furniture. Other occupied buildings have a 3.5% chance of new furnishings per floor. Where occupancy is unknown the chance is 1%. These are tuning choices. Ruins use broken models, with missing parts, exposed springs or empty shelving depending on the object. The wilderness adapter finds the first intact front wall in each run of adobe ruin panels. A change to how the shared generator emits walls should include a check of that adapter.

Furniture uses surface 7. The pitch word holds wear in bits 0–1, optional detail in bit 2 and the material group above it. Roll remains available. The GPU drops optional pieces in Simple before assigning a draw slot. Both modes retain the same input records and collision shapes. Detailed prop shading uses the existing wear map for grime, oxidized metal and wood grain. The sketch preset retains the baked patina and damaged geometry.

The number of open buildings and the total GPU buffer space are separate constraints. A large building can use the shared allocation even when only two buildings may open. If the entire allocation fills, nearer buildings take priority.

## Measuring changes

Run `node tools/furniture-census.mjs 20261201` from the repository root. It enumerates generated settlements, excluding roadside and wilderness props. Normal and Simple count constituent pieces before distance and screen-size culling. Peak room counts include the architecture for one whole building. Neither figure measures frame rate.

### Seed 20261201

| Sample | Normal pieces | Simple pieces | Reduction |
| --- | ---: | ---: | ---: |
| 1,290 houses | 329,076 | 202,138 | 38.6% |
| 632 apartment buildings | 578,241 | 388,049 | 32.9% |
| All 3,135 buildings | 1,076,824 | 724,406 | 32.7% |

41 buildings had at least one new-looking furnishing. The largest school used 2,830 total prop records, which exceeds the old allowance of 2,048 when two buildings were enabled. The shared reserve is 16,384 records.

For a device check, hold the view fixed in a furnished house, switch detail and compare render-pass time, time spent in culling and frame rate. Repeat in a six-storey apartment building and near several open buildings. Check camera clearance and collision with a second player using different settings. Cloud software rendering can verify geometry but cannot establish tablet speed.
