# Procedural world

## Agreed scope
Generate an explorable open landscape, mountains, roads, buildings, settlements or cities, caves and textures procedurally. The first milestone is a freely navigable 3D world with a flying camera and prototype driving. Sparse vegetation, survivor farms and eventual creatures belong to the world vision.

## The Mosaic world

Mosaic is the explorer's landscape generator. It uses a seeded grid of mountain ranges, open flats, reservoirs, and valleys with worn two-lane roads. Some adjoining cells form one range. Roads stay open along its outer edges. Roughly a third of these ranges also have a two-lane pass through the middle. The generator softens the pass ridge, chooses bends against the local relief on the climb, high traverse, and descent, and grades the roadbed between the valley junctions. The high stretch has small rises and dips. Some stretches cut into uphill rock while the ground falls away below the opposite shoulder. These roads stay on the surface. Other ranges have a ridge road that enters halfway along one short edge and exits halfway along the opposite short edge. These cells use a separate mountain profile. The slopes rise with seeded switchbacks whose number, spacing, and width vary between mountains. The mountain stands at road height across the band the switchbacks cover, so it narrows towards the summit where the bends tighten. Outside that band the flanks fall to the valleys along a wandering edge, cut into spurs and gullies by the cell's own relief style. Higher rocky peaks rise beside the crest road on spurs of their own, clear of the narrow bench that grades the roadbed into the slope. The navigator can route onto it at either junction. Geometry, road surfaces, vehicle grip, navigation, and roadside objects use the same generated roads.

Mountain cells differ in character, and the country varies from flat basins to high ranges.

- **Uplift.** Each region cell has an uplift from 0 (open basins, low hills) to 1 (high country), from smooth noise over a few districts (`cellUplift` in `src/region-warp.js`). The country round the starting point is always high. Pass cells keep a moderate uplift so their roads cross a modest saddle. Every relief algorithm reads it: a cell's mountain height (0.5× to 1.4×), its style odds, the massif and two-cell summits, and the switchback mountain's peaks. In high country the slopes also start a little sooner from the valley floor, so taller mountains rise without walls.
- **Styles.** Each cell rolls one of five relief styles in `RELIEF_STYLES` (`src/terrain-noise.js`): common branching **ranges**, higher and deeply cut **rugged** ranges, low rounded **hills**, **mesas** (broad ridges become level caprocks on cliffs, with a smaller second tier and a sloping apron), and **alpine** ranges with knife-edged crests, found only in high country. Basins favour hills and mesas; high country favours rugged and alpine ranges. Taller ranges stand on broader bases, so height never comes from ever narrower needles. `reliefStyleAt` holds a cell's style over its middle and blends the settings across its edges.
- **Big mountains.** A 2×2 massif rises to a horn peak with three arêtes, from about 700 m in moderate country to 1100 m in high country. A two-cell range without a road over it becomes one long ridge (`ridgeRelief` in `src/terrain.js`), with one to three horn summits and saddles between, up to about 700 m. The cell's own spurs and gullies carry on up both kinds of flank.
- **Detail.** The ridges are warped, multi-octave crests cut by rotated spur and gully layers, so they wander and fork. Rock beds follow folded strata whose thickness varies from bed to bed. They show mainly on bare rock in rugged and mesa country, in patches, so slopes do not show even stripes. Valley floors meet with a smooth minimum, leaving no diagonal creases.
- **Developer console.** **World → Mountains** (or `relief=flat|dramatic` in the URL) scales the uplift for the whole world and reloads it. Flat keeps the country low; Dramatic lifts the basins towards high country.

Some districts reserve four adjoining cells for a single 2×2 mountain massif. These are the region's big summits, rising to about 950 m. Its central ridge crosses the old cell seams to a pyramid peak, which steepens towards the top and has three arêtes running down from it. The cell's own spurs and gullies carry on up its flanks, and the highway runs around the perimeter. A reservoir can use one cell, two adjoining cells, or a 2×2 basin. All cells of a reservoir share one shoreline and water level. Highways stay outside the basin.

[The world definition](../src/world-definition.js) places five test states near the starting area: three with one city each and two larger ones with two cities, at least a cell apart. The seed determines their names, rectangular bounds, and city sites. The terrain and roads continue through state lines and across the procedurally generated country between states. Each state has one or two cities and a few towns, and more towns lie in the open country between states. Each has a profile and a street plan from [the city planner](../src/city-plan.js) (see [the city plan](city-plan.md)). Towns and hamlets are built along the highways, with the highway as the main street or around a crossing. Cities keep the middle of their cell, with two to four roads out to the highways. Most settlements keep the shape of the land; some cities level a shelf. The world map draws the streets. The first site still hosts the building gallery until generated lots replace it.

Open **Map** or press **M** in flight or while driving. The map shows the Mosaic grid, roads, reservoirs, state borders, and city sites. Drag to pan, use the wheel or plus and minus buttons to zoom, and use **All states** to return to the overview. Tap the map or choose a city or town to place a waypoint. The map shows discovered city names and roadside stops as you visit their cells. Discovery is saved separately for each seed in the browser.

A future creator format can supply this same world definition with a selected seed, state bounds, and rules for what each state contains. It can also pin specific landmarks when the story calls for it.

## Proposed generation architecture
1. Generate a reproducible regional terrain and biome field from a world seed.
2. Derive suitable settlement locations and a road network from terrain constraints.
3. Generate buildings, ruins and architectural variation using modular procedural rules.
4. Generate caves using a separate volumetric or mesh-based representation connected to surface entrances.
5. Place sparse vegetation, debris and farming plots using environmental and settlement context.
6. Generate reusable material textures (asphalt, soil, rock, concrete, metal, wood) with seeded algorithms.
7. Stream local detail by chunk while keeping regional features consistent across boundaries.

Rail tunnels use openings and a separate interior mesh. Bunkers, natural caves, simulated historical decay, and persistent player modifications remain longer-term proposals.

## First milestone acceptance
- Launch in a browser and fly around a generated landscape.
- Inspect mountains, roads, buildings and a settlement; demonstrate cave generation as the system matures.
- Show procedural materials, mostly barren vegetation and a visible day-night cycle.
- Provide tablet-friendly navigation and measure actual performance on target hardware.
- Proposed developer controls: world seed, regeneration, graphics quality and performance statistics.

## Ruined civilization
Damaged roads and wrecked cars are the first visible remains of civilization. Burned buildings and larger ruins will add recognizable places with varied damage and abandonment. Functional scavenging and persistent loot are later work. See [ruins and resources](ruins-and-resources.md).

## Configurable Mosaic layouts

A hand-authored state could use a two-dimensional array of area IDs, with a separate definition for each area's landform and settings:

```text
ridge  ridge  village
ridge  ridge  plains
lake   lake   plains
```

The four `ridge` cells form one 2×2 mountain area. Generate relief across the entire footprint, with room for broader slopes and higher peaks. The two `lake` cells share a basin and water level. A multi-cell city site can reserve one broad buildable footprint with roads entering at selected points. The seed can vary ridges, shorelines, and local terrain inside each footprint. Cells left unspecified can still use seeded Mosaic generation.

The default seed has a pilot river in the northeast. One continuous channel links the larger upstream lake to a lower reservoir. Its course follows a set of guide points through the valleys, and its surface matches the lakes at both ends. The terrain, water mesh, world map and minimap use the same course. An upstream road runs along the dry bank, a narrower valley gives up its highway, and two east–west roads cross on bridges. GPS uses the bridge roads and detours around the closed stretch. The generator can place up to two valley rivers around the starting area, counting the pilot river on the default seed. It connects nearby lakes when a valley connects them, the receiving lake is lower, and crossings have room for bridges. Courses can run along either valley axis. Pools widen and deepen the channel, gravel bars create shallow banks, and the water drops a little faster through the narrower runs. Each river uses its own pair of lakes. Some channels take over a highway segment when neighboring roads provide a detour. Other reaches run alongside the highway. Towns and cities leave room for the channels.

The default seed also has a 2×2 massif north of the central reservoir with a summit lake at 375 m. Its south outlet runs through a gorge, over a roughly 98 m waterfall and into a foaming plunge pool. A series of steep runs leads into the valley, where three road bridges and a railway bridge carry traffic over the river. The channel drops 332 m from the summit lake to the lower reservoir. The high lake and its outlet appear on both maps. This mountain course is a pilot for the default seed.

Use these views with the railway build to explore the [summit lake](../index.html?seed=20261201&x=2795.82&z=-685.851&y=570&yaw=0.729&pitch=-0.417&draw=7&time=13&weather=clear&paused=1), [waterfall gorge](../index.html?seed=20261201&x=2716.776&z=-208.854&y=328&yaw=-0.126&pitch=-0.142&draw=7&time=13&weather=clear&paused=1), and [road and railway bridges](../index.html?seed=20261201&x=2737.656&z=1398.59&y=127.123&yaw=1.107&pitch=-0.332&draw=7&time=13&weather=clear&paused=1). From [the track west of the river](../index.html?seed=20261201&x=2161.84&z=1250.141&y=62.889&yaw=-0.319&pitch=0.098&draw=17&time=13&weather=clear&paused=1), look north towards the high gorge. The falls are almost 2 km from that stretch, so the view uses a longer terrain distance.

A second cascade drops about 4.7 m upstream of the railway bridge. It faces the train about 100 m away. Drag the view or use the right stick while riding to look sideways. The camera returns to its usual view after you let go and centers in tunnels. The waterfall sound pans and fades with distance. Rapids carry swimmers downstream, the current eases toward the banks, and lake water stays calm.

On the default seed, open **Graphics → Benchmark railway cascade** to measure a 16-second exterior-camera pass. The report uses your terrain distance, resolution and graphics settings and includes frame times, draw calls and missing terrain tiles. A terrain distance of 512 m covers this route.

In the water, `terrainAt` returns `waterLevel` where a lake or river covers the ground, and `waterLevelAt` reads it alone. The survivor controller wades through water up to his waist, slower the deeper it gets, and swims once the bed is deeper than 1.35 m; he stands again where it is shallower than 1.15 m. The car's wheels feel the same level: water drag grows with depth and speed, and above 0.55 m at a wheel the engine begins to flood and loses its power. Feral dogs probe the ground ahead and stop where it is more than 0.45 m deep. Bridges are hidden beyond the draw distance so they never stand in the sky past the loaded terrain.

## Building gallery

The first city site in each seed holds the building gallery. Choose it on the world map and use **Teleport** to go there. The pilot block has a paved main street, side streets, sidewalks, and walks to a fuel stop with a pump canopy, a motel, apartments with an upper balcony, a diner with an awning, and a factory with a loading bay. All five buildings have walkable interiors. The apartment courtyard has planted beds and benches, an old bus shelter marks a planted corner, and a separate driving apron reaches the factory loading bay. Streetlights, entrance lamps, and ceiling fixtures fade on at dusk. Distant outdoor lights use glowing bulbs and soft pools on the pavement. In **Graphics → City lighting**, **Balanced** keeps up to eight nearby fixtures casting light within 66 metres and blends down the matching pavement glow. **All lights at night** keeps all fixtures lit together at dusk, **All lights always on** also enables them in daylight, and **Glow only** uses the low-cost outdoor glows. The full modes are intended for comparison and may cost more on a tablet. The local streets support driving and are currently separate from the regional road network.

## Roadside stops

Mosaic places occasional fuel stops, motels, diners, and small industrial buildings. A fuel stop can share a pull-in with a motel or diner. The generator tests several positions along existing roads and checks the plot, access slope, and building footprints. It skips wet or steep ground and uses low foundations on the accepted plots. Empty districts and the distance between candidates leave long stretches of open road.

The same seed recreates each stop's sites, combinations, sizes, finishes, and exterior details. Buildings have vehicle collision, and the access stays clear of roadside props. **Drive car** starts on the approach to the first stop when the starting district has a suitable site. Fuel stops now prototype enterable modular buildings. The shop uses a one-metre wall grid, a 1.15 m clear doorway with a door propped open, two storeys connected by stairs with handrails, and procedural brick or concrete textures. Seeded masonry tints reuse the same textures across buildings. Wall wear is cosmetic. Some shops also have a jagged upper-wall breach, exposed joists, and an opening in the flat roof. The shop and upper room have a few furnishings. Motels, diners, and industrial stops still use their exterior models.

To try the damaged brick shop locally, open [seed 20261201 at the entrance](../index.html?seed=20261201&draw=2&x=2073.07&y=43&z=2373.60&yaw=2.8411&pitch=-0.12&time=12&weather=clear&paused=1). Land and enter the open doorway. Turn left inside and follow the stairs to the upper floor. [Seed 229987](../index.html?seed=229987&draw=2&x=1080.22&y=36&z=1028.73&yaw=-0.0457&pitch=-0.12&time=12&weather=clear&paused=1) gives the intact concrete version.

## Railway

Mosaic lays a single track through the five states. Each state gets a station near its main settlement where there is space for a straight platform. The alignment searches for a low corridor between station approaches and then smooths its curves. The vertical profile limits grades to 2.5%, keeps the platforms level, and holds bridges above the channel. The current route is an end-to-end line with a stop in every state.

The railway gets its own narrow bed, embankments, short viaducts, river bridges, and cuts at tunnel entrances. The terrain keeps its surface over a tunnel. The track below has its own floor collider, and the terrain openings use the same triangles for rendering and collision. The world map and minimap mark the track and stations. Walk onto a station platform or up to the station building and choose **Travel by train**. Press **F** or use the controller’s usual interact button to open the same picker. Each destination shows rail distance, estimated real-time ride duration, and stops en route. Choose **Board train** to leave from that station. The World menu also offers a developer ride from the nearest station. The inspection car slows for tight curves and stops at stations along the way. At your destination, you and your dog step onto the platform. **Skip to destination** jumps straight to that platform during the ride. The World tab switches between the cab and an exterior view. Tunnels temporarily use the cab camera.

Road and railway bridges come in three forms. Girder bridges keep the span low, masonry arches suit viaducts, and steel through-trusses frame straighter spans. Road designs follow the seed and span length. Rail designs also consider the shape of the alignment, terrain clearance, water, and any road underneath.

The route is planned in a worker using the current seed and relief setting. Track geometry streams in sections and sleepers only appear nearby. Use `rail=0` in a development URL to compare the same view without the railway. Use `railride=<metres>` to start the preview at a particular distance along the line.


The first visual review used the [tunnel approach](../index.html?seed=20261201&x=-2072.41&z=-779.65&y=54.75&yaw=-2.691&pitch=-0.107&draw=3&time=14&weather=clear&paused=1) and [river bridge](../index.html?seed=10&x=-4449.68&z=-162.71&y=74.91&yaw=0.942&pitch=-0.490&draw=3&time=14&weather=clear&paused=1). The [cab approach](../index.html?seed=20261201&railride=3657&draw=3&time=14&weather=clear) starts the inspection car before the tunnel. These views use the railway build.

Bridge review views for the default seed include the [road girder](../index.html?seed=20261201&x=13889.629&z=-11573.897&y=48.389&yaw=-2.851&pitch=-0.199&draw=3&time=13&weather=clear&paused=1), [road arches](../index.html?seed=20261201&x=13459.23&z=-10408.065&y=43.779&yaw=-0.779&pitch=-0.199&draw=3&time=13&weather=clear&paused=1), [road truss](../index.html?seed=20261201&x=-7848.131&z=11548.979&y=51.926&yaw=-2.919&pitch=-0.199&draw=3&time=13&weather=clear&paused=1), and [railway arches](../index.html?seed=20261201&x=3471.529&z=497.537&y=49.264&yaw=0.089&pitch=-0.252&draw=3&time=13&weather=clear&paused=1).
