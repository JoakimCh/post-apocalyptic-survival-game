# City plan

[The Living Wasteland](living-wasteland.md) · WebGPU design · [Jump to Living settlements](#living-settlements)

This plan replaces the fixed building gallery with generated cities that differ in size, layout and character, and whose streets join the highways.

## WebGPU implementation

WebGPU calls `createGeneratedWorld(seed)` for every plan, including the one sent to the map and workers. Its first city uses the same street and lot rules as the other cities. The original build still uses the gallery. The implementation notes below about the gallery, Three.js and BatchedMesh describe that build.

- `shared/city-lots.js` assigns services, occupation and electricity to individual buildings. `shared/modular-building.js` adapts their ground floors while keeping the upstairs rooms. These are places to enter and explore. NPC services and an economy remain separate gameplay work.
- `webgpu-version/settlement-models.js` places structures on clear terrain, reserves churches through the lot generator, dresses yards and streets and locates wrecks. The same wreck list supplies drawing, collision and searches. Freight depots have a derelict siding independent of the working railway.
- The terrain shader reads crossing clearance, sidewalks and drifting sand from the road data. Emissive fittings follow the day cycle. `settlement-light.js` chooses nearby lights for local illumination.
- To inspect seed 20261201, visit Copperwell near (-519, -599) for a grid city or Silver Creek near (-4581, 16141) for an adobe junction town with a water tower and repurposed buildings.

## Where settlements sit

There are three kinds (`world-definition.js`). Each one is a record with a profile and streets, and `worldCities(world)` lists them all.

- **Roadside towns and hamlets** (`planTown`, `kind: 'roadside'`). The highway is the main street. Side streets cross it square, a block apart, so the town lies on both sides of the road and across the cell edge. A town also has back streets a block out on each side, which follow the highway's bends in 20 m pieces. On the inside of a tight bend the back street is left out. A hamlet has a few side streets only, sometimes on one side of the road.
- **Junction towns** (`kind: 'junction'`). These sit where three or four highways cross, at the corner of four cells. Each open highway is an arm with short side streets, like four small hamlets around the crossing.
- **Cities** (`planCity`). Only the big ones keep a Mosaic cell of their own, with a street grid in the middle and spokes out to the highways. A state has one or two.

Each state has its cities and a few towns. Up to 32 more towns are scattered through the open country around and between the states, about two cells apart, so the long stretches between states are mostly empty. Towns stay off cells with a reservoir, a mountain pass or a ridge road, and away from the starting area.

- **Ground.** Most settlements keep the shape of the land (`ground: 'natural'`). The hills are softened by about 40% through town, and the highway's rolling hills settle out. Streets still cut level across like the highways. About one city in three levels a flat shelf for itself (`ground: 'levelled'`), as all cities did before. Towns are always natural.
- **Finding the settlement at a point.** `citiesNear(world, u, v)` indexes settlements by the cells their streets and edge reach, so the terrain checks only the few nearby. A town that spans four cells is found from each of them.
- The first city holds the **building gallery** (`city-gallery.js`) on a levelled shelf: five fixed lots on a short street that does not reach the highways.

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

- **Hamlets and towns live on the highways**, as described above. A junction town is more often a town than a hamlet (60%), and a roadside one more often a hamlet (65%).
- **Cities keep the middle of their cell**, where there is room for blocks on every side, and have two to four connections. The largest (about 420 m across) fits inside the 1152 m cell. Cities spanning several cells come later, if the cost of drawing and streaming that many buildings proves acceptable.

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
- **Cost.** About 50 settlements per seed. Building the world definition takes 30–70 ms, and sampling the terrain averages about 2.8 µs over a stretch with towns, against 1.3 µs in open country.

## Steps

1. **Profile and street plan** (done). A worker-safe `city-plan.js` rolls the profile and builds the street network as data: segments in world space, with spokes running from the city to each connected highway. The world map draws the city streets, and a test checks that every spoke meets an open highway. The gallery's menu link goes away.
2. **Streets in the terrain** (done). The terrain grades the spokes and streets into the land like the highways (flat across, smooth along), the road shader draws their asphalt, and they count as pavement for driving, tyre marks and dust. Plants and grass stay off them. Route planning on the map can use them.
2b. **Settlements on the highways** (done). Roadside and junction towns, natural ground by default, towns in the open country, and lookup by distance rather than by cell. The map lists open-country towns in the picker and names hamlets only when zoomed in.
3. **Lots and buildings** (done, with the five gallery types). `city-lots.js` walks every street as a path: a straight street, a back street's chain, or the highway through a town. Along each side, a lot takes a type from the district weights (more shops and fuel on main streets, more works towards the edge), turns to face the street, sits back from the asphalt, and keeps clear of every street and lot as an oriented rectangle. `density` leaves lots empty; towns and cities add to it (0.15 and 0.2) and keep at least 0.9 and 0.94 along main streets, where lots also stand closer together, so street frontage reads as built up. A building stands on a pad at the highest ground under it, with a foundation of up to about 2.7 m on the downhill side, and is skipped where the land falls more than 2.4 m across it. Apartments rise two to six storeys with a flight of stairs between each, and motels and fuel stops one or two. The buildings of a chunk that face the same way share a site in the roadside format, so they stream, draw and collide like the roadside stops. Colliders are built only when physics or the car asks. The gallery city keeps its fixed lots until step 4.
   - **Cost.** About 1,800 buildings per seed; laying out every settlement's lots takes about 0.3 s in total, spread over the chunks that load them. Beyond 240 m a town site draws one batch of plain boxes and roofs instead of its textured walls, details and signs. Over the middle of the largest city a frame takes about 230 draw calls (380 without the far batches), about 100 seen from 500 m out, and about 75 in open country.
4. **Street dressing.** Lamps, sidewalks, wrecks, fences, rubble, drifts and trees, scaled by the profile's `condition`, `sand`, `greenery` and `power`. The city lighting already keeps only the nearest 8 lamps lit, so many cities cost no more than one.
5. **New building types and landmarks.** Five town types are in (`TOWN_BUILDING_TYPES` in `modular-building.js`), each with its own windows, roof and furnishings:
   - **House**: one or two storeys, a pitched roof with stepped gable ends, a front porch. Residential districts, with apartment blocks mostly in cities.
   - **Shop**: one to three storeys, display windows, a raised false front (about a third with a STORE sign), and an awning on most. Commercial and roadside districts.
   - **Warehouse**: one tall storey, roller doors stuck part way down, high windows. Industrial districts, with the works.
   - **Church**: one tall storey, tall narrow windows, a pitched roof, a bell tower at the front corner, pews.
   - **School**: two storeys (three in cities), rows of classroom windows, an entrance canopy, a flagpole, desks.

   Every settlement has at most one fuel stop, motel, church and school, and one diner (two in a city); hamlets have no church or school (`TYPE_LIMITS` in `city-lots.js`). Once these are built, their lots go to shops, flats, houses and warehouses.

   **Adobe villages.** About three in five hamlets and one in ten towns, where adobe leads the profile's styles, build every building in adobe: earth-plaster walls in ochre, rose, pale clay or whitewash, flat roofs behind a thick parapet, roof beams through the walls, chimneys and water barrels on the roofs, and at most two storeys. Their church has a mission bell wall over the door instead of a tower, and they have no factories. Cities are never adobe; elsewhere adobe's share of the style builds in concrete.

   Houses, shops, churches, diners and motels can be timber (painted boards); the rest are brick or concrete. The original build still lacks the landmarks in the table.
6. **Distance and performance.** Each settlement draws from a pool of up to 48 shared designs, in one `BatchedMesh` per material with far boxes per building beyond 240 m. [Building performance](building-performance.md) has the benchmark, its results on a desktop, a phone and a tablet, and ideas still unmeasured: hidden faces, a middle level of detail.

## Open questions

- The [reputation guide](reputation-and-law.md) describes civic duties. Which local customs distinguish individual offices remains open.

## Living settlements

**Implemented.** Settlement profiles already vary architecture, condition, law, service assignments and occupancy. Some homes now have [working farms](survivor-simulation.md). A generated business is still a physical location awaiting staff and trade.

**Agreed direction.** Preserve lonely roads and ruined districts while giving each state a functioning, reachable community at world creation. Generate all settlements. An adobe village can farm, trade and operate an inn without needing its own bespoke layout.

## Proposed population and development

A check of seeds 20261201 through 20261220 found 41 of 100 states without a rebuilding settlement, including 13 with only abandoned settlements. Check actual services after lot generation. For each underserved state use the best connected existing site with usable ground, breaking ties by stable ID. Replan its occupation and service assignments, then validate again. Try the next candidate if required. Ensure road access, staffed food, water, trade, lodging, fuel and a feasible link to another market. Share premises in small places. A reachable roadside stop can supply a missing service. Keep the guarantee a starting condition so later events can change the region.

Distinguish settlement condition (abandoned, squatters, rebuilding) from livelihoods (farming, mining, industry, oil, trading) and control (independent, civic, faction). Include independent homesteads, temporary camps and [underground societies](underground-locations.md). Use real homes and beds for households before assigning jobs. An empty building can be genuinely vacant.

Maintain population, housing, employment, food and clean water reserves, fuel, power, medicine, wealth, transport links, infrastructure, morale, preparedness, neighbors, incidents and [standing per player](reputation-and-law.md). Derive totals from households and stores. Avoid a second spendable copy of local goods.

A water project consumes parts and labor. Once completed it supplies more farms. Surplus supports a market and incoming workers occupy vacant homes. Reverse the process over prolonged shortages, with reduced hours, darkened streets, departures and abandoned homes. Allow recovery through repairs, migration and reoccupation. A sheriff's post can coordinate reports and restitution.

**Checks.** Across seeds inspect usable doors, travel costs, service staffing and housing. Simulate a week of scarcity and a week of recovery. Verify changes in opening hours, lighting, local work and occupied homes. Compare quiet regions with active ones.

**Later.** Property ownership, festivals, market calendars and community-led expansion.
