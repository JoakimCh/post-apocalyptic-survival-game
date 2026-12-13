# Native WebGPU explorer

[Open the native experiment](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/webgpu-version/).

## My worlds

Open **Explore → World → My worlds** or [open the library directly](worlds.html).
Choose a preset, customize it and give the world a name. Implemented choices affect play immediately.
The experimental day length changes clock speed. Planned choices are saved until you review their activation.
The preview shows the layout the current generator will create.

Worlds are local to this browser. Duplicate copies progress. Export settings shares a recipe for a fresh world.
Use **Export world** to download a compressed `.wasteland` file containing the current saved progress.
**Import world** and **Recovery copies** both create independent worlds. Send a new invite after transferring a world.
Keep an exported copy outside this browser because clearing site data removes local recovery copies too.
Copy an earlier save leaves its source intact. Solo and each multiplayer mode still have separate checkpoints.
[Persistence and remaining work](../../docs/world-persistence.md#world-library)

## Traveler

Open **Explore → Traveler**. Choose an outfit, build, skin tone, hair,
headwear, car and dog coat. Touch a label
to preview its model and drag across the model to rotate it. Choices apply
in solo and are saved in this browser for the next expedition. Choose before
hosting or joining. The three cars share handling and collision dimensions.

**Graphics → Car models** switches between Low poly and Higher poly (default).
The choice is saved on this device and applies to the Traveler preview, your
car, other players’ cars and nearby wreck trim. Low poly keeps the fastback
silhouette and simplifies wheels, arches, lights and engine parts.

Cars collide with substantial rocks, trunks, tall cacti and large shrubs.
Low brush and small stones remain passable. Fullscreen follows the device's
orientation settings.

## Working farms

Look for small plots next to occupied city houses and larger fields beside
isolated adobe or timber farmhouses. Maize, climbing beans and squash have
distinct planting details. Each plot belongs to one resident.
To see a rural example, use seed `20261201`, near X −1706, Z 71 at 08:00.

Residents start from their assigned bed, walk through the house to the field,
work along the rows, pause for lunch and return home. The base schedule has
a 06:15 departure, lunch from 12:00 to 12:33, a 17:27 return and sleep by
21:00. Each household starts up to 51 minutes later. Open the house to see
its resident indoors. Pausing the world clock also pauses residents.

`farm-plan.js` chooses plots, beds, approaches and crops from the world seed.
`field-workers.js` reconstructs each pose from game time, using the host clock
in multiplayer. Returning to a streamed area needs no saved NPC position.
These are ambient workers. Crops have no harvest or inventory state.

## Multiplayer preview

The [multiplayer plan](../../docs/multiplayer-plan.md) covers the two travel modes and remaining hardware checks.

Choose **Explore → Multiplayer**, set a nickname, choose a travel mode and press **Host**.
Share the code or use Copy invite or Show QR. A phone camera opens the join
screen. Guests select their own profile and press Join. The host sees
requests in the Multiplayer tab if automatic approval is off.

Walk together, jump, sprint, crouch or drive. Every player gets a dog.
Stop before getting out of the car. Gear moves supplies between the pack
and the car trunk within 5 m. The preview supports the host plus three
guests. Multiplayer has its own saves. Combat, survival and wreck searches
remain solo activities. Players’ cars do not collide with one another.

- **Nearby** is the default. A warning appears at 140 m. Beyond 180 m the
  guest returns on foot to clear ground near the host. Call the car again with C.
- **Free Roam** is experimental. You can split up and resume far from the host.
  Check Multiplayer for distances and bearings. A loading message means the
  host is preparing the ground around you. Others can continue exploring.
  C brings your first car. After parking, return to within 9 m to get in.
  **Return to host on foot** brings you and your dog back and leaves your car
  where you parked it. Each mode has its own checkpoint for the same seed.
  Performance with players driving apart on tablets still needs testing.

In either mode the host can choose **Explore → Multiplayer → Meet here**
to mark their current position. Everyone sees a distance, compass bearing
and an arrow relative to their camera. Within 5 m the hint says **At meeting
point**. Walking away leaves the marker in place. Choose **Meet here** again
to move it or **Clear meeting point** to remove it. It survives reloads
and leaves your personal map waypoint unchanged.

The host tab must stay active. Choose Reload & resume to pick up a new
build. The host checkpoints the current expedition per seed locally every
three seconds, on inventory changes, and when the page hides. Refreshes
recreate connections. Browser storage holds the host identity and each
guest's identity per host code. Renewing a code starts new guest identities.
Clearing site storage loses local identities and saves. Keep the same browser
profile. One hosting tab per profile is recommended.

**Networking.** Host and guest use Web Crypto challenge signatures. The
12-character code is a shortened hash of the host public key. Do not treat
it as a private password. Use manual approval for games with friends and
avoid posting the code publicly. Direct connections can expose peer network
addresses. PeerServer handles signaling and Google STUN assists discovery.
No TURN relay is configured, so some networks cannot connect. Use the same
Wi-Fi for the first trial. See the [session notes](../../docs/work-log/2026-12-12-13-14.md).

## Where to change the native build

- `main.js` wires the scene together. The frame scheduler owns the GPU wait. The update runs input, movement, streaming, scene updates, rendering and diagnostics in that order.
- `driving.js` reconciles changing ground heights, steps the shared car solver and follows the car. Use `car-world.js` for native surface queries. Height-only probes skip tyre normal and material work.
- `stream-focus.js` chooses refinement priority and distance bands. `stream.js` owns tile requests, residency and uploads.
- `player-hud.js` handles player status. `frame-hud.js` tracks frame statistics and the capture timeline. Touch controls and gauges live in `touch.js`.
- `benchmarks.js` owns benchmark sessions, the result dialog and reports. Capture the active session at frame start so a new suite case starts sampling on the following frame.
- `camera.js` supplies projection math. `renderer.js` owns pipelines and render passes. `landscape-buffers.js` manages landscape textures and streamed water and horizon resources.
- `shaders.js` is the public entry point for WGSL. Terrain, props, sky and water have individual `*-shaders.js` modules. `shader-common.js` contains the shared uniform layout and packed attribute helpers.

## Buildings

[Compare the starter fuel stop](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/webgpu-version/?seed=20261201&x=2077&y=42.6&z=2361&yaw=2.8411&pitch=-0.06&distance=1024&objects=256&hour=12) at the first roadside stop. Roadside stops and city lots come from the same shared plans as the original game (`shared/roadside-sites.js`, `shared/city-lots.js`, `shared/modular-building.js`), with the same palette and sign labels.

Each building is a handful of instances in the existing prop batch instead of hundreds of parts:

- One **facade shell** box. Its fragment shader (`building-shading.js`) draws the windows, doors, plinth, floor bands, parapet, roof and damage procedurally. The layout rules and the seeded random numbers are ports of `createModularBuilding`, so the openings land where the original puts them.
- One **gable** prism for pitched roofs.
- **Signs** painted from a small 5×7 font on the original faces (`FUEL`, `MOTEL`, …).
- Within 256 m tiles, the parts that stand outside the walls: the fuel canopy, pumps and posts, roof pieces, aerials and the roadside marker.

**Furniture.** Graphics → Buildings → Furniture detail switches between Normal and Simple. Simple hides fine pieces such as drawer handles, taps and shelf contents. Both modes keep the same layout, wear and collision. The Basic and Simple presets start with Simple furniture. See the [catalog and renderer notes](../../docs/webgpu-furniture.md).

**Going inside.** Nearby buildings open according to the distance and count in Graphics → Buildings. A worker builds the walls, frames, panes, stairs and floors from the shared plan, then adds the WebGPU furnishing layout. The renderer swaps a building in only once its parts have arrived, and the cull drops its facade shell and gable in the same frame. Faces that look into a room get no direct sun and plain plaster. Open buildings collide with their real walls, so the flying camera fits through doors and windows. The walker (`movement.js`) stands on floors, steps and stair ramps, climbs to the upper storeys and falls from ledges. Inside an open building the terrain no longer lifts the camera, because a hillside can rise above a floor cut into it.

**Looking around.** Drag or use the right stick to orbit. On foot, looking
around while stopped leaves your dog in place. Your first step restores the
previous chase angle. In the car, the view holds through steering, coasting,
braking and reversing. Press the gas again to restore chase view. You can
orbit while holding the pedal.

**Survivor and dog.** Press G to alternate between flight and walking, or open a link with `mode=walk`. Shift runs and Space jumps. The camera follows the survivor and pulls in near walls. His dog trots alongside, sits when waiting and rides at the passenger window. The survivor, dogs and car share a single instanced draw using the profiles in `actor-meshes.js`. Distant feral dogs use a simpler silhouette.

**Lights.** While driving, the headlights and rear running lights fade on at dusk and off at dawn. Leaving the car switches them off. On foot, the equipped light follows dusk until you use **L**, press the right stick, or tap **Light**. You can switch it on in a dark building during the day. The touch button shows the remaining percentage while lit.

In solo play, open **Gear** with **I** at the trunk. Select the flashlight and then the **Light** slot to swap it with the starting lantern. The lantern casts warm light all around you. The flashlight follows your view and moves under the weapon during the aim animation. Only the equipped light uses fuel. A full lantern lasts 15 minutes and a flashlight lasts 10 minutes. When empty, the light takes one lamp oil or one battery supply from the backpack, nearby saddlebags or accessible trunk. If you run out, search wrecks with **F**, move the supplies into your pack and switch the light on again.

In multiplayer, open **Gear** near your car and use **Equip** to swap lights. The host tracks charge and the supplies in each player's pack and trunk. Wreck searches remain a solo activity.

**Touch.** Drag the movement stick past its rim to sprint. Drag outside the controls to turn the camera. Crouch lowers the pose and camera and slows the walker. Collision clearance stays at standing height. Tap Car, then steer with the same stick. Reach farther up for smaller corrections. Gas, Brake (hold to reverse) and Handbrake are independent of the stick. Hard braking bites more at speed and lets the rear slide on loose ground. Explore → World → Touch controls offers steering arrows, a mirrored layout, size, HUD background opacity (55% by default), bottom inset and diagnostics. The game remembers these choices.

**Touch shortcuts.** Gear and Car sit below the minimap. On foot, tap the next-action button to cycle through carried weapons and then holster. Hold for a quarter second or slide up to reveal choices. Release on the highlighted label, or slide back to cancel. The active weapon is replaced by Holster in this row. Touch selection automatically aims and brings up the contextual Fire or Reload button. The selector supports three equipped weapon types. The current inventory has two.

**Handling.** Quick steering reversals above roughly 47 km/h can swing the rear out. The effect builds through 97 km/h and fades as steering settles. Braking in a bend also encourages a slide, especially on sand. The handbrake still locks the rear wheels. Press forward while rolling backward to brake and rev in neutral before first gear takes up gradually.

**Car.** F interacts with a nearby wreck on foot or gets in and out of the car. C calls the car. W/S drive and brake, A/D steer and Space applies the handbrake. On the default controller use X to interact, A/B for gas and brake and Y for the handbrake. The physics is our own (`shared/car-physics.js`, see the car lab); `car-world.js` gives it the native ground, bridge decks and blockers, with paving from `car-surface-worker.js`; `car-model.js` animates the doors, wheel travel and lights. Sudden deceleration can dent the front trim cosmetically. A car left on its side or roof for two seconds is set back on its wheels square on the slope (facing downhill on a steep one). `drive=0.6` in a link gets in and holds that throttle (capture views `drive`, `drive-sand`); `flip=1` drops the car on its side when it first appears, for checking crashes. As in the original, the tyres leave rubber marks where they slide on the road and ruts on loose ground, kick up dust (thinner on grassy ground) and smoke when they slide on asphalt (`car-effects.js` over `shared/car-effects.js`; Graphics → Car effects), the engine and tyres sound (`shared/car-audio.js`), and loose ground drags at the wheels by what it is: most on open sand, less on gravel and scrub, little on rock (`car-surface-worker.js`).

**Quality.** **Explore → Graphics → Quality** picks Basic, Simple, Normal (default), Better or Best (`quality-presets.js`); changing a control by hand shows Custom, and `quality=` works in the link. Normal is tuned on the reference tablet: 100% render scale, 3 km terrain, 512 m objects, 32 km horizon, 10 open buildings at 26 m, as measured in the December 10 quality sweep. Frame costs vary with the build and view. Better (125%) and Best (150%) are for stronger devices. A browser with saved settings from before starts at Custom.

**Settings.** **Explore → Graphics → Open buildings** sets how many may be open at once (off, 2, 4, 6, 10 or 16; 6 by default) and **Open building distance** how close their walls must be (10–50 m, 18 m by default; they close 12 m farther out). A faster device can open more buildings from farther away. The open buildings get their own share of the prop budget (1,024 records each), on top of the tiles' 8,192.

Building records share one layout (`prop-record.js`): 12 words from the worker, 16 on the GPU. Palette colours are squared there because the renderer stores linear colour. The flying camera and the walker stop at oriented, pitched blocker boxes (`collision.js`): the building body, the solid outer parts and the forecourt. Add `buildings=0` to the query for a baseline without buildings (`shop=0` still works), and `rail=0` for one without the railway (`rail-models.js`).

It uses the same Mosaic seed and terrain generator as the main game, with its own
terrain stream, controls, render pipelines, and qualitative art choices.

- **Explore → World** has time of day, seed, a city jump, and links to shared
  views. The clock slider moves in five-minute steps. Blue bands mark night.
  Use **Pause clock** to hold a time, including in a copied view link.
  **Mountains** reloads the world with flat, normal or dramatic relief. The
  choice travels with view links and expedition invites. Leave a multiplayer
  session before changing terrain.
- **Photo mode** freezes a solo view. **Save PNG** saves the scene without
  the controls at the current render size. **Hide controls** clears the screen.
  Tap the image to bring them back. **Resume** or Escape returns to play.
  **Copy view link** shares the camera, settings and paused time. Moving
  actors and vehicles are only captured in the PNG.
- **Explore → Graphics** has distance sliders, render settings, and
  benchmarks. The browser saves changes to graphics settings. Settings
  specified in a shared view take precedence when you open that link.
  Fly or walk with keyboard, touch, or gamepad. Flying speed follows the
  height above the terrain, roof or floor below: 2.5 m/s at the floor, the
  old 62 m/s from about 48 m, and up to 250 m/s from about 800 m. Fast
  multiplies it by 3.4. The walker stands on terrain and building floors.
- **Benchmark flight** defaults to **River valley flight v1**, a 12-second,
  2.56 km run heading west over the river valley at a fixed altitude on seed
  20261201. On that seed, **Roadside shop approach v1** passes the fuel stop
  at a fixed altitude of 52 m. Use `?suite=roadside-shop` to run it directly.
  The report's `buildingsShown` flag covers all buildings, including the shop.
  **Mosaic flight v1** is available from the route selector for
  comparison with earlier reports. **City street v1** drives down the city's two
  main streets at 2.2 m above the road, round the corner where they cross: it
  tests the open buildings and the near tile refinements. The report gives the
  peak number of open buildings and how often the open set changed. **City orbit v2** circles the generated city
  once at 260 m, looking at its centre and holding 32 m over the ground, then
  flies into the centre. That run does not use camera collision. **Benchmark this view** holds the current
  camera still. Both wait for coarse coverage at the starting view. The flight
  gives refinements five seconds after coverage arrives and reports their
  status at the start of timing. The stationary run waits for all refinements,
  pauses speculative loading and times 6 seconds. `?suite=still,city-street`
  (or `suite=1`) runs several cases in one page load; `tools/capture.mjs`
  drives it ([guide](../../docs/capture-and-benchmark.md)).
- On your tablet, [1,792 m / 512 m at 82.5%](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/webgpu-version/?distance=1792&objects=512&scale=0.825)
  matches the recent output size if the viewport stays at 1,280 × 605. The
  native renderer uses a simpler scene and one sample per pixel. Compare the
  architectures as overall paths and use the stationary run to remove streaming
  from the comparison.

## Mountain horizon

**Mountain horizon** reaches 32 km on the Normal preset. The normal grid
has 145 × 145 samples. At 32 km the middle 24.576 km across each axis uses
256 m spacing, with 1,024 m spacing at the outer edges. The Fine grid has
193 × 193 samples at 192 m and 768 m respectively. Shorter view ranges
keep a uniform grid (256 m at 16 km on Normal).

A worker reuses heights and colours where world coordinates overlap after
a scroll. The fourth word of each texel packs the two horizontal offsets.
The first three carry height, colour and normal. One indexed draw renders
the horizon behind streamed terrain. The vertex shader clips the central
patch so coarse triangles cannot fill the sky from inside a valley.
At 32 km the worker takes one height per vertex. Shorter ranges bias
uplands towards nearby peaks. `horizonLowland=0` forces peak bias everywhere
for comparisons. The benchmark waits for a resident window.

The worker chooses the diagonal joining the closer elevations in each
horizon cell, so the mesh can follow a ridge in either direction. A window
refresh transfers its index buffer along with the sample texture. The
renderer reuses the allocation until the grid changes size. The far rock
pattern fades between 2.4 and 6.2 km. Distant haze varies with the weather,
sun direction and height of the valley floor.

## Clouds and terrain light

The sky filters a 256 × 256 single-channel noise lattice generated once at
startup. Low clouds use a sunward sample to distinguish lit edges from their
darker centres. The terrain and horizon sample the broadest octave toward
the sun at each vertex in cloudy daylight. The moving shade is an approximation
on the land, with no shadow map. Clear skies and night skip the shadow sample.

## Ground and roads

The **Ground and roads** setting switches between **Textured** and the earlier
**Sketch** surface. Textured reconstructs the nearby road ribbon from signed
world road coordinates, independently of the height-grid triangle edges.
Shoulders, edge lines, center dashes, faded paint, and exposed sand share the
terrain shader. A mipmapped pattern provides sand, gravel, fractured rock and scrub.
Steep faces project grain on the dominant vertical plane. Broad channels and
smaller tributaries reuse the existing weathering and rock fields. Their
stains extend into stony deposits near the foot of slopes. These generation
changes also affect the original game and can alter the shape of old hills
at a saved location. Larger stone markings
fade separately, leaving baked geological colours at distance.
**Road surface** (Textured only) picks **Detailed** (default) or **Simple**. Detailed
adds, within about 170 m: sun-bleached asphalt, crazing in worn stretches, tar-sealed
cracks and repair patches along highways, rare potholes, and sand drifted in from the
shoulders (`agedRoad` in `terrain-shaders.js`). Simple keeps the plain asphalt and markings.
Both settings have paired wear tracks in each lane and use the same terrain draw.
Sand tapers from the shoulders before reaching the crown. The detailed shader
uses the existing filtered noise lattice for wear and wind streaks, leaving
individual hashes for potholes, repair placement and crack cells. **Road detail distance** defaults to
**1,800 m** and reaches **3,200 m**. Coarse coverage tiles carry road
coordinates so the distant shader can draw pavement and simplified,
antialiased markings before terrain refinement. Asphalt grain and small damage
stay close to the camera. **Ground texture distance** defaults
to **200 m** and sets where fine sand, gravel, and rock texture fades out, up to
**800 m**.
**Off** keeps the baked terrain color, distance haze, and detailed road material.

[Open the matched road-level view](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/webgpu-version/?x=1092.52&z=2185.62&y=34.67&yaw=0.1386&pitch=-0.12&distance=1792&objects=512&detail=0.82&scale=0.825&surface=textured).

Terrain uses the original game's seeded ground palette with normals from the
streamed grid. In Textured mode, rocky slopes also use a world-space rock
pattern that fades with distance. Ground texture distance controls this effect,
which extends up to 2.4 km at the higher settings. It reuses the existing
mipmapped texture and adds one lookup on exposed slopes.

## Vegetation, ruins, and shadows

Plants, rocks, grass and bones grow where the original game puts them: the world worker runs
the original's rules from `shared/vegetation-scatter.js` per 128 m chunk, with the chunk's
roadside stops, town lots, streets and the railway cleared. Green ground (the terrain's scrub
colour, river banks, lake shores and meadows) gets leafy trees, bushes and grass; the open
desert gets dead trees, dry scrub, cacti, agaves, fallen logs and stubble; boulders gather at
the foot of slopes and on rocky ground. Bleached skeletons (cattle, horses, coyotes, horned
skulls) lie out in the open on the original's 56 m grid. Coarse tiles keep a sparse set of the
same placements (trees and big rocks), so a refinement only adds plants.

The shapes come from the original too (`shared/plant-shapes.js`): its branch paths for scrub,
dead trees and cacti, its rocks, and its leafy trees and bushes, whose clumps carry **big
leaves** close up (the original's "Large leaves" look, as geometry) and become solid leafy
crowns in the middle distance. Beyond **Detailed object distance** leafy trees and bushes are
flat cards turned to the camera with a leafy crown cut out in the shader, dead trees and cacti
keep crossed strips, and dead wood and bones drop out. Grass is one record per 8 m cell of the
finest tiles holding the cell's share of green grass and dry stubble; its tufts follow the
terrain in the vertex shader and shrink away towards **Grass distance**.

Every plant kind has the original's four forms (saguaro cacti with their arm layouts, agave,
yucca, ocotillo and prickly pear, logs, branch piles and stumps, cattle, horse and coyote
skeletons); the form is the record's `detail.y`. Distant tall trees and dead trees come from
the coarse tiles out to the terrain edge (**Distant trees**). Vultures circle the original's
thermals over carcasses and tumbleweeds roll downwind on open sand (`shared/wildlife.js`, run in
`wildlife.js` with a small worker for placement); they share one instanced draw (**Wildlife**).

Graphics settings: **Tree leaves** (big leaves, big leaves close up, solid crowns), **Distant
trees** (terrain edge, 3 km, 1.5 km, off), **Grass** (dense, sparse, off), **Grass distance**
(30–120 m) and **Wildlife** (on, off), all in the Quality presets (Basic has no grass, wildlife
or distant trees, and solid crowns). **Vegetation and ruins → Sketch** draws everything as simple shapes.
**Detailed object distance** defaults to **140 m**, with large ruins eligible up to **245 m** at
that default; the slider reaches **640 m**. Object distances above **1,024 m** also show the
sparse trees and boulders of coarse terrain.

**Prop storage → GPU resident** keeps prop records in reusable GPU pages
while their terrain tiles are cached. Camera changes upload a small list of
active pages. **CPU packed** keeps the previous upload path for comparisons.
Both modes use the same candidate limit, culling and mesh selection. Benchmark
reports include CPU prop and terrain preparation times and separate byte
counts for prop records and active page lists during the timed run.

**Contact shadows** is independent of the mesh setting. It adds one blended
indirect draw for nearby props. The shadow vertices sample the same tile
heights as the terrain, so the shadows follow slopes. For a matched
benchmark, switch vegetation while keeping shadows fixed, then switch shadows
while keeping vegetation fixed. The report records both choices.

[Open the roadside view](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/webgpu-version/?x=1092.52&z=2185.62&y=34.67&yaw=0.1386&pitch=-0.12&distance=1792&objects=512&detail=0.82&scale=0.825&surface=textured&props=detailed&shadows=on).

## Rendering and streaming

Workers reuse the existing seeded world and generate height and surface samples
in hierarchical tiles. The texture atlas starts with 480 slots and grows when
longer LOD ranges need more room. Increasing **Full detail within** (up to
1,536 m) and **Coarse terrain beyond** (up to 4,096 m) can significantly
increase the number of tiles to load and draw. Each height and color sample uses eight bytes. The renderer
draws a shared indexed grid with a tile instance per visible patch and uploads
only changed slots. Coverage starts in 1,024 m squares with 128 m sample
spacing. On slopes and by waterways the worker adds exact 64 m samples where
the two coarse anchors indicate relief or wet ground, without changing the
tile grid or draw count. A parent stays visible until its four children are ready. Each split
halves the tile width, down to 64 m tiles with 4 m sample spacing.
**Terrain LOD** sets the full-detail and coarse distances and the number of
intermediate levels. Distinct cutoffs are spaced geometrically. Fewer levels
combine cutoffs, with intermediate parent patches still providing coverage
as the renderer loads finer tiles. With zero intermediate levels, all tiers
start refining within the full-detail distance. Distances are horizontal to
the parent tile's footprint. **Smooth LOD transitions**, off by default,
blends newly refined terrain from its previous shape and color over 250 ms.
With that setting enabled, each vertex also blends toward its parent at the
outside of the refinement band. The band moves with the camera, including
when riding away from finer terrain.
Fine edges use the neighboring coarse height and color, feathered over the
first few vertices on the finer mesh. Skirts still provide coverage at the
streaming boundary. The stream fills the entire coarse ring before refinements or prefetches.
Terrain workers take another coverage or detail request as soon as they finish,
within a bounded queue. Refinement prioritizes completing nearby and forward
groups of four children so partially loaded groups become visible sooner.
During flight, the streamer batches camera position updates into 16 m cells.
When the camera stops it checks the exact position once so tiles that crossed
a detail threshold within the last cell still refine.

The GPU culls simplified vegetation, rocks and ruins by distance, frustum and
projected size. It writes a visible-index buffer and the instance count of an
indirect draw for each mesh bucket. The CPU keeps the candidate list and does
not read GPU culling results back during play. Terrain, props, contact shadows,
the mountain horizon, and depth-tested sky share one render pass. With the
horizon off, sketch mode with shadows off uses at most three draw commands and
detailed mode with shadows on uses at most eleven, because textured terrain
beyond the road and ground-texture range is a second draw. Lighting is per-vertex, with
distance haze and water shading in the same pass.

Each height sample stores its slope normal next to the height and color, using
the same finite difference the vertex shader used to take from four neighbors.
Settled vertices read that normal from the one texel they already load. Parent
blends and coarse edges still sample the tiles they mix with. Tiles wholly
outside the road, shoulder, and rock-macro range skip the textured fragment
shader and use the per-vertex color instead. Resident prop pages start at
room for twice the prop limit and double with one GPU copy when the cache needs
more, up to the storage-buffer cap.

Benchmarks count missing **1,024 m coverage tiles** and frames waiting for
**detail refinement** separately. These tile counts describe a different
partition than the original game's 128 m chunks. CPU submission time measures
the renderer's JavaScript work and browser/driver calls. With **Wait for GPU**
off, frame times are the animation cadence: a steady 16.7 ms is the display
clock, not the pass. Turn **Wait for GPU** on and the next frame waits until
the queue finishes, so the frame time includes the pass. If this browser
rejects that wait, the report says `gpuWait.available` is false and gives the
reason, instead of presenting the animation interval as render time. Timestamp
queries (`profileGpu=1`) are a separate, non-blocking sample of the render
pass; a run with no samples also keeps the readback error.

This pass covers aerial and on-foot exploration. Shorelines and
ruins use simplified shapes. Train travel, vehicles, enterable buildings,
inventory, and the other survival systems still live in the existing game.
The native page offers a link to the existing WebGL 2 experiment if WebGPU
is unavailable.

The flight report includes the peak refinement queue, the number of refinement
tiles uploaded during the run, and frames still waiting on a split near the
camera. A pending refinement elsewhere can coexist with fully refined ground
under the camera.

Terrain preparation is timed separately for edge stitching, frustum culling,
and preparing and uploading instance data. The edge lookup is reused when
the drawn terrain topology stays the same. Instance data is reused when the
visible tiles only change order. Benchmark reports include instance bytes
uploaded and edge cache rebuilds during the timed run.

**Less detail at speed** (default **Some**) shrinks the detail bands with
ground speed above 120 m/s (about 430 km/h), down to 60% (**More**: 35%), in
5% steps. It only limits which finer tiles are requested: tiles already loaded
keep drawing out to the full bands (`makePlan`'s `keepDistances`), so speeding
up never turns detail back to coarse. Walking and driving never reach it. In
the terrain lab's jet flight it cut tiles waiting to refine from about 30 to 5.

Planning is cheap on purpose: tile keys are small integers (size level plus
column and row, `tileKey`), distances use `Math.sqrt` (V8's `Math.hypot` is
several times slower), the drawn list is sorted as a typed array, and each
stream update plans once, after accepting finished tiles. On the tablet the
stream update p95 fell from about 10 ms to 6 ms, and City orbit's p95 frame
from 34 ms to 17.4 ms (2026-12-11).

**Refinement priority** offers the existing **Nearby** order and an optional
**View ahead** order. View ahead favors tiles in the camera corridor and
near a point about 220 m ahead. **Auto** switches to View ahead after roughly
0.35 seconds of steady travel above 105 m/s and uses the direction of motion
for that point. It returns to Nearby below 75 m/s or after a sharp change in
direction. All modes fill coarse coverage before refinement and share the
same LOD cutoffs. Reports count timed frames in each active mode and switches.

`visibleTerrainCoarsePct` estimates the share of visible streamed terrain
still below its requested LOD. The benchmark captures 35-ray views at roughly
half-second intervals and traces the CPU terrain height grid after timing has
ended. Rays that miss streamed terrain are excluded. The estimate ignores
props, horizon terrain, and the visual morph between LODs.

## Development

The [native 103 review](../../docs/work-log/2026-12-12-16-25.md) maps frame,
menu and actor responsibilities. To rotate the WebGPU cache tag, run
`node tools/cache-tag.mjs webgpu-version native-104-example` from the repo
root with the chosen release name, then `node --test tests/module-urls.test.js`.
The helper also accepts `car-lab` and `original-version`. The original tag
covers shared imports in all three builds. Rotate the importing builds too
when publishing changes to shared code.
