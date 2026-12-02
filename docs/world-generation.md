# Procedural world

## Agreed scope
Generate an explorable open landscape, mountains, roads, buildings, settlements or cities, caves and textures procedurally. The first milestone is a freely navigable 3D world with a flying camera and prototype driving. Sparse vegetation, survivor farms and eventual creatures belong to the world vision.

## In the current explorer

A warped, seeded grid sets the valley corridors and flat settlement sites. Worn two-lane roads connect the sites. The asphalt is about 8.4 metres wide and has narrow shoulders, dashed yellow markings, sand-filled breaks, and roadside wrecks. Bends and grades vary along each corridor, and selected exposed shoulders have guardrails. You can fly over the network or drive it. Buildings, populated settlements, and caves are still planned.

## A configurable state

The state is a square region where most settlements, landmarks, and points of interest are concentrated. The terrain continues beyond its boundary, and rivers, ridges, and routes can cross it. Far Cry 2 is a reference for how a drive can move between distinct landscapes and destinations. The state's dimensions are open. Use prototype drives to judge the spacing between destinations before choosing a size.

A **state definition** describes the features every generated version must contain and how they relate. For example, it could require a canyon, open flats, a river feeding a reservoir, a city site on buildable ground, two village sites, a road bridge over the river, and a railway linking the city to an outlying settlement. It can specify approximate placement or pin a landmark at a fixed location if the story calls for it. These are examples of requirements we can express. The full state's feature list is still open.

The **seed** determines the placement and shape of features within those constraints. Two seeds might put the crossing and village on different sides of the canyon, with different approach roads and views. Both should meet the same requirements. The same definition and seed should reproduce the same layout regardless of which chunks load first.

Plan the major landforms and water together, then reserve suitable ground for settlements. Route roads between those sites along gentler terrain, using passes and bridges where needed. Plan rail routes with gentler grades and broader curves. Check that the planned connections work before generating local detail. If a crossing or settlement site fails its constraints, try another candidate deterministically and report any required feature the generator cannot place.

The current grid ties mountain relief to distance from the valley roads, which creates recurring blocks when viewed from above. The new layout gives ridges, basins, and canyons their own shapes and routes roads through them. Existing terrain chunks, materials, vegetation, worn road surfaces, roadside objects, and driving physics can be reused. Road rendering, grading, roadside placement, and tire grip will need to query the same generated road layout.

### Canyon region prototype

Open **Canyon region preview** in the explorer menu. **Try the other seed** switches between seeds `20261201` and `20261202`. The URL accepts any integer `seed` with `world=canyon`. Photo links include the selected world and seed. **Drive car** starts on the main road west of the bridge.

The prototype covers a 3.2 km square for layout review. Land and the main road continue past it without a visible boundary. Its side road ends at a building-ready shelf. The region definition in [regional-layout.js](../src/regional-layout.js) sets the review extent, nominal crossing location, ridge height, and village radius. Seeded variation moves and reshapes those features. A future state definition can provide more required features and placement constraints.

The canyon terrain is shaped before routing. The highway searches both banks of the bridge for gentle grades and low cross slopes, then smooths the resulting route and limits changes in elevation. Road grading blends into the terrain near the shoulders. The village spur connects to a terrace chosen for its gentle ground. The two sides of the river vary independently in width, wall shape, and gravel deposits. Mountain ranges beyond the valley give the pilot a varied skyline.

#### Acceptance checks

- Define one small region with a long ridge, open flats, a canyon river, a road crossing, and a flat village site connected to the road. Leave the city, reservoir, and railway for the larger state.
- Generate the region with two seeds. Confirm that both layouts contain the required features and that changing the seed gives visibly different landforms and road approaches. Regenerate one seed in a different chunk load order to check reproducibility.
- Compare aerial views for the recurring square pattern. Drive both routes to check curves, grades, the crossing, and whether the landscape reads as distinct places along the way. Check continuity where the route crosses a chunk boundary.

## Proposed generation architecture
1. Generate a reproducible regional terrain and biome field from a world seed.
2. Derive suitable settlement locations and a road network from terrain constraints.
3. Generate buildings, ruins and architectural variation using modular procedural rules.
4. Generate caves using a separate volumetric or mesh-based representation connected to surface entrances.
5. Place sparse vegetation, debris and farming plots using environmental and settlement context.
6. Generate reusable material textures (asphalt, soil, rock, concrete, metal, wood) with seeded algorithms.
7. Stream local detail by chunk while keeping regional features consistent across boundaries.

Tunnels, bunkers, interiors, simulated historical decay, and persistent player modifications are longer-term proposals. Cave representation and generation parameters remain open.

## First milestone acceptance
- Launch in a browser and fly around a generated landscape.
- Inspect mountains, roads, buildings and a settlement; demonstrate cave generation as the system matures.
- Show procedural materials, mostly barren vegetation and a visible day-night cycle.
- Provide tablet-friendly navigation and measure actual performance on target hardware.
- Proposed developer controls: world seed, regeneration, graphics quality and performance statistics.

## Ruined civilization
Damaged roads and wrecked cars are the first visible remains of civilization. Burned buildings and larger ruins will add recognizable places with varied damage and abandonment. Functional scavenging and persistent loot are later work. See [ruins and resources](ruins-and-resources.md).

## Mosaic landscape preview

Choose **Mosaic landscape** in the explorer menu to try a variation on Classic. The seed assigns landforms to the warped grid. Each district keeps regular mountain cells and open flats, with one pair of cells joined into a longer mountain range. Some districts also have a reservoir with an irregular shoreline. The starting district always includes one so it is easy to find from the opening view. **Drive car** starts on a road alongside the joined range.

The shared edge inside a pair has no road or valley. The surrounding roads still connect, and terrain grading, asphalt, tire grip, and roadside objects all use the same layout. The district and water boundaries are calculated in world coordinates so they stay consistent as chunks load.

### Configurable Mosaic layouts

Mosaic is the preferred mode for the next world-layout experiments. A hand-authored state could use a two-dimensional array of area IDs, with a separate definition for each area's landform and settings:

```text
ridge  ridge  village
ridge  ridge  plains
lake   lake   plains
```

The four `ridge` cells form one 2×2 mountain area. Generate relief across the entire footprint, with room for broader slopes and higher peaks. The two `lake` cells share a basin and water level. A multi-cell city site can reserve one broad buildable footprint with roads entering at selected points. The seed can vary ridges, shorelines, and local terrain inside each footprint. Cells left unspecified can still use seeded Mosaic generation.

Later, a river could be defined by an ordered list of cells with rough entry and exit points in local cell coordinates. For example, it could enter near the northwest corner of a cell, cut across the interior, and exit halfway down the eastern edge. Neighboring segments would share a crossing point, allowing one continuous channel with a downhill profile. Road crossings can become bridge sites. The layout format and river generation are open design ideas.

### Roadside stops

Mosaic places occasional fuel stops, motels, diners, and small industrial buildings. A fuel stop can share a pull-in with a motel or diner. The generator tests several positions along existing roads and checks the plot, access slope, and building footprints. It skips wet or steep ground and uses low foundations on the accepted plots. Empty districts and the distance between candidates leave long stretches of open road.

The same seed recreates each stop's sites, combinations, sizes, finishes, and exterior details. Buildings have vehicle collision, and the access stays clear of roadside props. **Drive car** starts on the approach to the first stop when the starting district has a suitable site. This pass covers exteriors and vehicle access.
