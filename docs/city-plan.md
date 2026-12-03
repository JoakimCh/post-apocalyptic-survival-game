# City plan

This plan replaces the fixed building gallery with generated cities that differ in size, layout and character, and whose streets join the highways.

## Where cities sit today

- Each state reserves one **city site** at the centre of a Mosaic cell (`world-definition.js`). Cells are 1152 m across, and the highways run along the cell edges, so a city centre is about 576 m from each of the four surrounding highways. Some edges have no highway (`missingU`/`missingV`).
- The terrain flattens a broad shelf around the site: fully flat within about 250 m, blending back to the land by about 480 m (`cityBlend` in `terrain.js`).
- The first site holds the **building gallery** (`city-gallery.js`): five fixed lots on a short street that does not reach the highways. The other sites are empty.

## City profile: the variables

Every city gets a profile, rolled from the seed and its state, so two cities rarely look alike. Each value can also be fixed by hand in the world definition.

| Variable | Range | What it changes |
|---|---|---|
| `size` | hamlet, town, city | Radius (about 100, 220 or 420 m), number of blocks, how far the flattened shelf reaches. Also where the city sits in its cell: see below. |
| `layout` | grid, main street, crossroads, organic | Street pattern: a regular grid; one long main street with short side streets; two main streets crossing at a square; or curving streets on an irregular grid, as in an old town. |
| `connections` | 1 to 4 highways | Which of the cell's open highway edges get a road into town. The busiest becomes the main street. |
| `blockSize` | 50 to 120 m | Street spacing in the grid and side streets. |
| `mainStreet` | width 2 or 4 lanes, sidewalks, median | How grand the main street is. |
| `density` | 0 to 1 | Share of lots built on, against empty lots, slabs and fenced yards. |
| `height` | 1 to 6 storeys | Tallest buildings, highest near the centre and falling off outwards. |
| `districts` | weights | Mix of residential, commercial, industrial, civic and roadside (motels, diners, fuel), and where each sits (commercial on the main street, industry near one highway, houses on the outskirts). |
| `style` | weights | Building materials: brick, cast concrete, timber, adobe and stucco. Older towns lean to brick and timber, newer to concrete. |
| `condition` | intact to ruined | Share of damaged, burned and collapsed buildings, debris and broken windows. |
| `sand` | 0 to 1 | How deeply sand has drifted over streets and against walls. |
| `greenery` | dead to surviving | Street trees and yards: dead snags, or trees still alive where the ground is damp. |
| `landmark` | one or none | A feature to spot from afar: water tower, grain elevator, church, radio mast, rail depot, mine headframe or a stadium. |
| `power` | 0 to 1 | Share of lamps still working at night, which uses the existing city lighting. Most cities are dark; a few have survivors running generators. |
| `settled` | abandoned, squatters, rebuilding | Whether people live there now. A rebuilding town has patched roofs, gardens, barricades, working lamps and its own services. |
| `law` | none, ruined station, sheriff's post | A pre-collapse police station left in ruins (worth searching), or a rebuilt sheriff's post with a lockup. See below. |

Examples: a **hamlet** with one highway connection, a main street of timber and adobe, half-buried in sand, with a water tower. A **town** on a crossroads with a brick commercial square, a church and a few lit windows. A **city** in a concrete grid of four-storey blocks, an industrial district by the east highway, mostly burned out.

## Size and placement

- **Hamlets and small towns hug a highway.** They have a single connection, and their centre moves from the middle of the cell towards that highway: a hamlet sits about 60–120 m off it, with its main street running straight from the junction or alongside the highway. The flattened shelf moves with the centre.
- **Large towns and cities stay near the middle of the cell**, where there is room for blocks on every side, and have two to four connections.
- **One cell per city for now.** The largest city (about 420 m across) fits inside the 1152 m cell with room for the shelf to blend back into the hills. Cities spanning several cells come later, if the cost of drawing and streaming that many buildings proves acceptable. The terrain notes already allow a multi-cell city footprint.

## Shared buildings in rebuilding towns

A town that is being rebuilt cannot afford a building for every service, so services share buildings, often old buildings put to new use. The building is chosen first, and each service it takes on adds its own rooms and signs:

- **Sheriff's post with lockup.** The `law` variable's rebuilt option. The front room is an office with a desk, a gun rack and a notice board, and the back holds two or three barred cells. It might be the old police station repaired, or an old bank whose vault serves as the cell. In a hamlet it may be one room with a single cage in the corner.
- **Town hall and courthouse.** Meetings and trials can share the sheriff's building in a small town, or take over a church or school in a larger one.
- **Clinic, trading post and water store.** Other candidates for the same treatment, decided by a `services` list in the profile, so the town can show what it has with very few buildings.

In abandoned cities, `law` can instead give a pre-collapse police station: a larger concrete building with a sally port, cell block and a looted armoury. It's a natural place to search for supplies.

## How the streets are built

- **Straight in the world, turned to fit.** Region space is warped, so highways wind in the world. Streets are laid out straight in world metres in the city's own frame. A town beside a highway is turned to follow it, so its main street meets the road square or runs beside it. Spokes run straight out until they reach the highway; one that would leave the cell through another side first is dropped.
- **Roads like the highways.** `terrainAt` measures the distance to the nearest street in the city's cell, scaled so that every road shares one test: `roadDistance < ROAD_HALF_WIDTH` means on the pavement. Spokes carve valleys through the hills like highways, while washes stay out of town. Driving, tyre marks, dust, plants, grass and car summoning all read `roadDistance`, so they treat streets as roads with no changes of their own.
- **Shader.** Each terrain vertex near a street carries its position along and across that street, its half width and the distance to the next junction (`cityRoad`). The road shader takes the nearer of the highway and the street and draws both the same way. Minor streets have no centre line, and paint and repairs keep out of junctions.
- **Route planning.** A city waypoint is reached by the highway junctions of its spokes, then along a spoke into town.
- **Cost.** Sampling the terrain in a city cell takes about 3.3 µs against 1.3 µs elsewhere.

## Steps

1. **Profile and street plan** (done). A worker-safe `city-plan.js` rolls the profile and builds the street network as data: segments in world space, with spokes running from the city to each connected highway. The world map draws the city streets, and a test checks that every spoke meets an open highway. The gallery's menu link goes away.
2. **Streets in the terrain** (done). The terrain grades the spokes and streets into the land like the highways (flat across, smooth along), the road shader draws their asphalt, and they count as pavement for driving, tyre marks and dust. Plants and grass stay off them. Route planning on the map can use them.
3. **Lots and buildings.** Blocks are split into lots, each lot gets a type from the district weights, and the modular buildings take the storey count, style and condition from the profile. Buildings stream in by chunk like the roadside stops, rather than as one gallery chunk. The gallery's five building types (fuel stop, diner, apartments, motel and works) become the first lot types.
4. **Street dressing.** Lamps, sidewalks, wrecks, fences, rubble, drifts and trees, scaled by the profile's `condition`, `sand`, `greenery` and `power`. The city lighting already keeps only the nearest 8 lamps lit, so many cities cost no more than one.
5. **New building types and landmarks.** Houses, shops with awnings, warehouses, a church, a school, and the landmarks in the table.
6. **Distance and performance.** Simple block shapes for far-off cities so skylines show from the highway, with a check of frame time on the tablet.

## Open questions

- Should every state keep exactly one city, or should towns and hamlets also appear in cells outside states?
- What happens inside a sheriff's post depends on how the player meets other survivors. That design is still open in `survivor-simulation.md`.
