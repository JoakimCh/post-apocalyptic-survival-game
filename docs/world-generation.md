# Procedural world

## Agreed scope
Generate an explorable open landscape, mountains, roads, buildings, settlements or cities, caves and textures procedurally. The first milestone is a freely navigable 3D world with a flying camera and prototype driving. Sparse vegetation, survivor farms and eventual creatures belong to the world vision.

## The Mosaic world

Mosaic is the explorer's landscape generator. It uses a seeded grid of mountain ranges, open flats, reservoirs, and valleys with worn two-lane roads. Some adjoining cells form one range. Roads stay open along its outer edges. Roughly a third of these ranges also have a two-lane pass through the middle. The generator softens the pass ridge, chooses bends against the local relief on the climb, high traverse, and descent, and grades the roadbed between the valley junctions. The high stretch has small rises and dips. Some stretches cut into uphill rock while the ground falls away below the opposite shoulder. These roads stay on the surface. Other ranges have a ridge road that enters halfway along one short edge and exits halfway along the opposite short edge. These cells use a separate mountain profile. Each side climbs as real switchback roads take a steep face: a ladder of hairpins joined by legs that run across the slope and are stacked up the face (`src/ridge-road.js`). Each mountain has one of three climbing styles (`CLIMB_STYLES`): a **steep** wall with 12 to 17 tight turns per side on short legs and grades up to about 14.5%, more common in high country; the **standard** climb with 6 to 10 turns at 10 to 12.5%; and a **long gentle** climb with 4 to 6 wide turns at about 8 to 9%, more common in the basins. The mountain is 240 to 560 m high depending on the cell's uplift, unless the road is too short to climb that far within its style's grade. Each side ramps up to the middle of the crest over its own length. Ladders differ in their number of turns, leg lengths and position across the mountain, and some break once for a long traverse. What waits at the top depends on the summit type (`SUMMIT_TYPES`):
  - an **open saddle**: two to four broad swings across the top, with the peaks set back so both valleys show;
  - a **ridge-top run**: short weaves between rock towers on a narrow crest that falls away steeply on both sides;
  - a **lookout**: the road rounds a knoll or two on the sheltered side, then one bend swings out towards a steep drop on the other, with the peaks behind;
  - a **notch**: the road passes knolls on the approaches, then threads a straight rock cut between two buttresses and the view opens all at once beyond it.

  The crest road never runs straight across a plateau. Every crest bend wraps round a knoll or rock tower on its inside, 20 to 55 m above the road, with a lobed outline, steep sides and a broken top, so the road has to go round high ground. The bends alternate sides, starting away from the last hairpin below and ending away from the first hairpin of the descent, so the road never doubles back. Across the top the road also rolls over rises and dips of about 6 m every 270 m.

  Around every summit except the notch, the spurs and gullies settle and the ground falls away from the road, so the top looks down into the valleys instead of across a level plateau. The peaks keep their full height. The face between two legs rises evenly from the lower leg to the upper one, and each leg sits on a narrow shelf with a cut bank above and a fill slope below rather than on a broad terrace. Outside that band the flanks fall to the valleys along a wandering edge, cut into spurs and gullies by the cell's own relief style. Higher rocky peaks rise beside the crest road on spurs of their own, clear of the narrow bench that grades the roadbed into the slope. The navigator can route onto it at either junction. Geometry, road surfaces, vehicle grip, navigation, and roadside objects use the same generated roads.

Mountain cells differ in character, and the country varies from flat basins to high ranges.

- **Uplift.** Each region cell has an uplift from 0 (open basins, low hills) to 1 (high country), from smooth noise over a few districts (`cellUplift` in `src/region-warp.js`). The country round the starting point is always high. Pass cells keep a moderate uplift so their roads cross a modest saddle. Every relief algorithm reads it: a cell's mountain height (0.5× to 1.4×), its style odds, the massif and two-cell summits, and the switchback mountain's peaks. In high country the slopes also start a little sooner from the valley floor, so taller mountains rise without walls.
- **Styles.** Each cell rolls one of five relief styles in `RELIEF_STYLES` (`src/terrain-noise.js`): common branching **ranges**, higher and deeply cut **rugged** ranges, low rounded **hills**, **mesas** (broad ridges become level caprocks on cliffs, with a smaller second tier and a sloping apron), and **alpine** ranges with knife-edged crests, found only in high country. Basins favour hills and mesas; high country favours rugged and alpine ranges. Taller ranges stand on broader bases, so height never comes from ever narrower needles. `reliefStyleAt` holds a cell's style over its middle and blends the settings across its edges.
- **Big mountains.** A 2×2 massif rises to a horn peak with three arêtes, from about 700 m in moderate country to 1100 m in high country. A two-cell range without a road over it becomes one long ridge (`ridgeRelief` in `src/terrain.js`), with one to three horn summits and saddles between, up to about 700 m. The cell's own spurs and gullies carry on up both kinds of flank.
- **Detail.** The ridges are warped, multi-octave crests cut by rotated spur and gully layers, so they wander and fork. Rock beds follow folded strata whose thickness varies from bed to bed. They show mainly on bare rock in rugged and mesa country, in patches, so slopes do not show even stripes. Valley floors meet with a smooth minimum, leaving no diagonal creases.
- **Guardrails.** Any road gets a guardrail where the ground beyond its shoulder falls at least 3 m within 12 m, and round the outside of every sharp bend (a radius under about 80 m), including each hairpin (`guardrailsForChunk` in `src/road-vehicles.js`). Rails come in runs: single gaps are filled and lone pieces dropped.
- **Mountain surfaces.** Rock and scree follow the slope rather than height alone (`surfaceAt` in `src/terrain.js`). Rock outcrops start on gentler slopes in places, and loose stone gathers on slopes and in high country. Rock colour varies across the country, from reddish to grey beds. Dark varnish runs in streaks down the fall line of steep faces. Up to 380 m, the terrain shader (`src/surface.js`) adds the same stone patterns at eight times the scale on rock and gravel, so a cliff beside a mountain road shows beds and blocks a few metres across. Wind ripples appear only on level sand. The small surface relief fades where a pixel covers many texels, which otherwise flickers as a checker pattern on slopes seen edge-on.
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

Tunnels, bunkers, interiors, simulated historical decay, and persistent player modifications are longer-term proposals. Cave representation and generation parameters remain open.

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

The default seed has a pilot river in the northeast. One continuous channel links the larger upstream lake to a lower reservoir. Its course follows a set of guide points through the valleys, and its surface matches the lakes at both ends. The terrain, water mesh, world map and minimap use the same course. An upstream road runs along the dry bank, a narrower valley gives up its highway, and two east–west roads cross on bridges. GPS uses the bridge roads and detours around the closed stretch. The generator can place up to two rivers around the starting area, counting the pilot river on the default seed. It connects nearby lakes when a valley connects them, the receiving lake is lower, and crossings have room for bridges. Courses can run along either valley axis. Pools widen and deepen the channel, gravel bars create shallow banks, and the water drops a little faster through the narrower runs. Each river uses its own pair of lakes. Some channels take over a highway segment when neighboring roads provide a detour. Other reaches run alongside the highway. Towns and cities leave room for the channels.

In the water, `terrainAt` returns `waterLevel` where a lake or river covers the ground, and `waterLevelAt` reads it alone. The survivor controller wades through water up to his waist, slower the deeper it gets, and swims once the bed is deeper than 1.35 m; he stands again where it is shallower than 1.15 m. The car's wheels feel the same level: water drag grows with depth and speed, and above 0.55 m at a wheel the engine begins to flood and loses its power. Feral dogs probe the ground ahead and stop where it is more than 0.45 m deep. Bridges are hidden beyond the draw distance so they never stand in the sky past the loaded terrain.

## Building gallery

The first city site in each seed holds the building gallery. Choose it on the world map and use **Teleport** to go there. The pilot block has a paved main street, side streets, sidewalks, and walks to a fuel stop with a pump canopy, a motel, apartments with an upper balcony, a diner with an awning, and a factory with a loading bay. All five buildings have walkable interiors. The apartment courtyard has planted beds and benches, an old bus shelter marks a planted corner, and a separate driving apron reaches the factory loading bay. Streetlights, entrance lamps, and ceiling fixtures fade on at dusk. Distant outdoor lights use glowing bulbs and soft pools on the pavement. In **Graphics → City lighting**, **Balanced** keeps up to eight nearby fixtures casting light within 66 metres and blends down the matching pavement glow. **All lights at night** keeps all fixtures lit together at dusk, **All lights always on** also enables them in daylight, and **Glow only** uses the low-cost outdoor glows. The full modes are intended for comparison and may cost more on a tablet. The local streets support driving and are currently separate from the regional road network.

## Roadside stops

Mosaic places occasional fuel stops, motels, diners, and small industrial buildings. A fuel stop can share a pull-in with a motel or diner. The generator tests several positions along existing roads and checks the plot, access slope, and building footprints. It skips wet or steep ground and uses low foundations on the accepted plots. Empty districts and the distance between candidates leave long stretches of open road.

The same seed recreates each stop's sites, combinations, sizes, finishes, and exterior details. Buildings have vehicle collision, and the access stays clear of roadside props. **Drive car** starts on the approach to the first stop when the starting district has a suitable site. Fuel stops now prototype enterable modular buildings. The shop uses a one-metre wall grid, a 1.15 m clear doorway with a door propped open, two storeys connected by stairs with handrails, and procedural brick or concrete textures. Seeded masonry tints reuse the same textures across buildings. Wall wear is cosmetic. Some shops also have a jagged upper-wall breach, exposed joists, and an opening in the flat roof. The shop and upper room have a few furnishings. Motels, diners, and industrial stops still use their exterior models.

To try the damaged brick shop locally, open [seed 20261201 at the entrance](../index.html?seed=20261201&draw=2&x=2073.07&y=43&z=2373.60&yaw=2.8411&pitch=-0.12&time=12&weather=clear&paused=1). Land and enter the open doorway. Turn left inside and follow the stairs to the upper floor. [Seed 229987](../index.html?seed=229987&draw=2&x=1080.22&y=36&z=1028.73&yaw=-0.0457&pitch=-0.12&time=12&weather=clear&paused=1) gives the intact concrete version.
