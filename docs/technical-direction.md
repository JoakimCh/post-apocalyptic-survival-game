# Technical direction

The game has two builds. The **original** (`web-root/original-version/`, three.js and WebGL 2, Rapier physics) is the reference: everything below describes it unless it says otherwise. The **native WebGPU build** (`web-root/webgpu-version/`, [notes](../web-root/webgpu-version/README.md)) is where the next version is being built, feature by feature, with the same world from `web-root/shared/`. Its rendering is hand-written WebGPU with no three.js, tuned for the tablet.

## Agreed constraints
- Three.js for 3D rendering.
- Prefer our own engines and solutions; avoid unnecessary third-party libraries. Three.js supporting libraries may be used when justified.
- Target browser-based desktop and tablet use; balance impressive visuals with performance.
- Procedural content, including textures, rather than reliance on premade asset libraries.

## Proposed architecture
Separate world generation, chunk management, rendering, materials, time and lighting, camera/input, and future simulation systems. Keep procedural generation independent from Three.js where practical. Use deterministic seeds and stable feature identifiers; make generation independent of chunk loading order. Keep global roads and settlement planning separate from local geometry.

Consider Web Workers for CPU-heavy generation, typed arrays for mesh data, instancing and batching, distance-based LOD, frustum culling, bounded caches, reusable textures and adjustable render resolution. Generate and dispose resources deliberately. Use modest shadow budgets and avoid expensive effects by default. These are proposed approaches to test, not guaranteed optimizations.

## The survivor

The player is a low-poly wasteland survivor (`survivor-model.js`): one skinned mesh of under 1,000 triangles with a 17-bone skeleton, built in code with vertex colours. He wears dark wraparound sunglasses and a leather jacket with the right sleeve torn off at the shoulder (bare arm, leather bracer) and armour on the left shoulder. `survivor-animation.js` poses him from code for idle, walk and run (driven by distance travelled), jump, fall, heavy landing, climbing, hovering, and superhero flight, and eases between states.

`survivor-controller.js` moves him. Flight is free movement above the terrain; `flightSpeedAt` scales its speed with height above the ground, from about 14% at ground level to full speed from 120 m up. A fresh start places him on foot. On foot he is a Rapier kinematic capsule driven by the built-in character controller, which handles slopes, small steps, and sliding along walls. Jumping and gravity are added on top. Ray casts find ledges between 0.85 and 2.3 m high in front of him, and a timed pull-up carries him onto the top. `plant-colliders.js` gives boulders convex-hull colliders and the trunks of dead and living trees and cactus stems capsules. Shrubs, bushes, grass, succulents, dead wood and small pebbles stay walk-through.

His dog (`dog-model.js`, `dog-animation.js`, `dog-controller.js`) is built the same way: one skinned mesh with a 21-bone skeleton and poses from code for standing, walk, trot and gallop, sitting, lying, licking a paw, scratching, jumping, hovering and flying. On foot it is a small Rapier kinematic ball moved by its own character controller. Its collider stays disabled, so it collides with the world for its own movement but never blocks the survivor, the car, ray casts or the car-spot check. It follows when he moves more than 2.8 m away and runs faster the further behind it is. When he flies it holds a spot to his right, and it leaps in and out through the car's passenger door. When it is blocked close to him, for instance after he climbs onto a roof, it waits until he moves on. If it is more than 45 m away, or blocked for 4 seconds while more than 6 m away, it reappears behind him.

`physics-world.js` holds one Rapier world for the survivor and the car. It steps at a fixed 60 Hz, and rendering blends the last two steps. Colliders stream in for the detailed chunks around each focus point, and the origin moves with the player to keep coordinates small. The parked car is simulated only within 90 m of him. Farther away it is frozen until he comes back or calls it. `car-summon.js` picks where a called car appears. `follow-camera.js` is the shared third-person camera for walking, flight and driving.

## City lighting

The default city lighting, **Lit surfaces**, uses no three.js lights. Real point lights are evaluated for every lit pixel on screen, terrain and plants included, and changing their number recompiles every lit shader. On the Android tablet the real-light modes ran at 3.8–12.9 FPS, while the shader-based modes ran at about 39 FPS (city walk at night, 3 km terrain, 1 km objects).

- `lantern.js` uses the same approach for the lantern he carries. One shared uniform holds the flame position and strength. `applyLantern` adds a warm pool of light, about 11 m across, to the terrain, plant, skeleton, survivor and dog materials. By day the strength is zero and one uniform check skips it.
- `city-lamps.js` keeps one shared list of the 8 lamps nearest the player, faded in and out as the list changes. `applyCityLamps` adds a small loop over that list to the city building, sign and street-furniture materials. Light falls off within each fitting's range and only reaches faces turned towards it, which keeps it inside rooms. By day one uniform check skips it.
- The street lights its own pavement from lamp strengths stored on its vertices (`city-street.js`), multiplied by the pavement colour so markings stay visible.
- Distant lamps show as glow sprites. The real-light modes remain in the Graphics tab for comparison only.

## City buildings and streets

The city site is a fixed gallery of five lots (`city-gallery.js`) around a main street and two side streets. Buildings come from `modular-building.js`: box parts with seeded window dressing (sills, lintels, frames, and a mix of glass, broken glass, boards and empty openings), a plinth, a cornice and parapet, and rooftop clutter. `roadside-models.js` draws all parts of one material as an instanced batch. `building-textures.js` builds small tileable grey textures (brick, cast concrete, timber, roof, flooring) from smooth value noise, with rain streaks on weathered walls. The shader projects them per face and darkens the foot of each wall and the band under the roof, using each part's base and roof height from a per-instance `buildingSpan` attribute.

`city-outdoors.js` places the courtyard, loading apron, bus stop, street lamps, two empty lots with slabs and wall stubs, fences, rubble, utility poles with sagging wires, and three wrecks. `city-street.js` turns streets and outdoor surfaces into one vertex-coloured pavement mesh with patched and cracked asphalt, plus a second, small mesh for sand drifts whose ragged edges come from discarded pixels. Keeping the drifts separate leaves early depth testing on for the large pavement. Props are drawn as one instanced batch per shape.

## Road surface

Roads outside the city are drawn in the terrain shader (`surface.js`) from each vertex's road coordinates. The asphalt is sun-bleached grey with fine aggregate that fades with distance, lighter wheel paths and a dark oil streak in each lane, seeded repair patches, thermal cracks across the road (some sealed with tar) and an occasional crack along the centre joint. Thin lines fade rather than widen once they are narrower than a pixel. The dashed centre line and white edge lines are scuffed, sand blows over the ragged edges, and seeded washouts break the road in places. The road shading only runs within a few metres of a road. The Graphics tab's **Road surface: Simple** compiles the shader with `SIMPLE_ROADS`, which keeps only the flat asphalt, centre dashes and washouts for slower GPUs.

## Vehicle physics

The Explorer now has an initial Rapier 3D driving prototype. Its raycast vehicle controller applies suspension and tire forces to one rigid chassis and exposes wheel state for rendering. The [JavaScript controller](https://rapier.rs/docs/user_guides/javascript/character_controller/#vehicle-controller) and [compatibility package](https://rapier.rs/docs/user_guides/javascript/getting_started_js/#using-rapier-without-a-bundler) fit the current static browser deployment. Rapier loads in the background at startup and shares one world with the survivor.

| Option | Fit |
| --- | --- |
| [Rapier 3D](https://rapier.rs/docs/user_guides/javascript/character_controller/#vehicle-controller) | Built-in raycast suspension and an available no-bundler WebAssembly package. First prototype. |
| [cannon-es](https://pmndrs.github.io/cannon-es/docs/classes/RaycastVehicle.html) | JavaScript raycast vehicle. A fallback if WebAssembly startup or packaging becomes a problem. |
| [JoltPhysics.js](https://jrouwe.github.io/JoltPhysics.js/) | Browser demos for cars, motorcycles and tracked vehicles. Revisit if the game needs those broader vehicle types. |

The prototype steps at 60 Hz and uses the rendered terrain triangles from nearby detailed chunks. Tests cover braking, reversing, steering, wreck contacts, and seam crossings. Tire grip currently uses distance to the road center. Sand-filled cuts in the asphalt are visual only. The automatic transmission uses gear ratios and wheel speed to model engine RPM. Throttle response, shift torque cuts, and speed-sensitive steering feed into the Rapier controller. The gamepad handbrake applies rear braking, cuts drive torque, and reduces rear grip to approximate a locked-wheel slide. The rendered rear wheels stop spinning until release. Native Web Audio synthesizes exhaust pulses and tire noise from the driving state. A user gesture unlocks sound, and the on-screen dashboard has a mute control. Measure startup and frame times on the target Android device and tune steering, grip, and audio there.

## Rendering and streaming performance

- **Prefetch.** The stream also loads one ring of tiles beyond the draw range, after every wanted tile. Crossing into a new tile then reveals terrain that is already loaded. The terrain shader discards fragments past the draw distance, so the extra ring stays invisible.
- **Terrain workers.** Chunk generation runs on a pool of up to four module workers (one fewer than the CPU cores). The stream keeps two requests per worker in flight, and the main thread turns results into scene objects within a per-frame time budget: 12 ms while the view is still filling, 4 ms afterwards.
- **Horizon grid.** A separate worker samples the distant-terrain heights and normals and keeps the previous window, so a 512 m shift only evaluates the newly exposed rows. It also works out each new vertex's ground colour with `groundColor`, the same as the streamed terrain and the world map, so past the draw distance a mountain keeps its rock, scree, sand and scrub instead of turning into one flat tint. The main thread copies the result into the mesh. From about 2.9 km the near layer's colours give way to the tinted rock of the far layer, which a shared GLSL port of the terrain's geology noise (`HORIZON_GEOLOGY_GLSL`) colours as grey limestone, red sandstone or dark volcanic stone, matching the near terrain's ranges. A second, far layer on a 256 m grid carries the ranges' skyline out to about 15 km. Its window shifts every 2 km, and each vertex takes the higher of nearby heights so the summits are not lost between samples. That lift and the coarse grid can stand 100 m or more above a narrow valley floor, so the far layer stays 300 m down until the near layer ends; otherwise it shows as a slab across the valley with sky beneath it. Haze is aerial perspective (`aerialHaze` in `terrain-transition.js`): ranges pale with distance rather than vanishing in a wall at 3.4 km.
- **Plants.** Workers build each chunk's instance matrices and colours, sorted largest first. When the plant batches change, the main thread copies these blocks. Plants already past their fade range from the camera's tile are left out, since the shader would discard all their pixels after transforming every triangle. `plant-mesh.js` builds each branch as a continuous tube with pointed or domed tips, sides scaled to thickness, and smooth normals. Plants switch to mid shapes from 120 m and far shapes from 300 m. See the [performance report](performance-report.md) for triangle counts. Grass is drawn only in the tiles around the camera. The optional distant-tree stand-ins (`tree-impostors.js`) are camera-facing cards from an atlas rendered once at startup. Their fade exactly complements the real trees' dithered fade, so the two never overlap or leave a gap. See the [plant life plan](vegetation-plan.md).
- **Draw calls.** All coarse terrain tiles share one `BatchedMesh`, so the middle distance draws in a single call where `WEBGL_multi_draw` is available. Detailed chunks stay separate meshes because they switch between the close and middle shaders. Each wreck is one baked mesh rather than a body and four wheels.
- **Lights.** The headlight spotlights stay registered for the whole drive and fade by intensity. Changing the number of visible lights would recompile every lit shader.
- **Adaptive resolution.** When frames average under 50 FPS for 1.5 s, the render scale drops in 0.1 steps, never below one render pixel per CSS pixel. It returns after 6 s above 58 FPS. Photo mode and the benchmark always use the full scale.

### WebGPU

The original keeps `WebGLRenderer`. Its costs were CPU work and draw-call count, which the steps above addressed in WebGL 2. The next version is instead a hand-written WebGPU build without three.js (`web-root/webgpu-version/`). It keeps generation on the CPU, in workers, because terrain heights are needed there for collision, roads and the map, and it draws whole buildings as procedural shells. On the tablet it holds about 58 FPS (60 Hz cap) on the City street and City orbit routes.

## Suggested development sequence
1. Minimal rendering shell, fly camera, desktop/touch input and diagnostics.
2. Seeded terrain and chunk boundaries; test reproducibility and streaming.
3. Procedural textures, atmospheric lighting and day-night cycle.
4. Roads, settlement planning, buildings and ruins.
5. Caves, sparse vegetation and farming plots.
6. Profile on tablets, refine visuals and performance; later prototype creatures and game mechanics.

A provisional target is stable 30 FPS on ordinary tablets and 60 FPS on stronger devices; actual device specifications and benchmarks are still needed. Test chunk seams, deterministic output, memory stability and generation latency. No gameplay architecture, build tooling, world scale or exact graphics settings have been finalized.
