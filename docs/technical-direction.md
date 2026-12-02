# Technical direction

## Agreed constraints
- Three.js for 3D rendering.
- Prefer our own engines and solutions; avoid unnecessary third-party libraries. Three.js supporting libraries may be used when justified.
- Target browser-based desktop and tablet use; balance impressive visuals with performance.
- Procedural content, including textures, rather than reliance on premade asset libraries.

## Proposed architecture
Separate world generation, chunk management, rendering, materials, time and lighting, camera/input, and future simulation systems. Keep procedural generation independent from Three.js where practical. Use deterministic seeds and stable feature identifiers; make generation independent of chunk loading order. Keep global roads and settlement planning separate from local geometry.

Consider Web Workers for CPU-heavy generation, typed arrays for mesh data, instancing and batching, distance-based LOD, frustum culling, bounded caches, reusable textures and adjustable render resolution. Generate and dispose resources deliberately. Use modest shadow budgets and avoid expensive effects by default. These are proposed approaches to test, not guaranteed optimizations.

## The survivor

The player is a low-poly wasteland survivor (`survivor-model.js`): one skinned mesh of about 850 triangles with a 17-bone skeleton, built in code with vertex colours. `survivor-animation.js` poses him from code for idle, walk and run (driven by distance travelled), jump, fall, heavy landing, climbing, hovering, and superhero flight, and eases between states.

`survivor-controller.js` moves him. Flight is free movement above the terrain. On foot he is a Rapier kinematic capsule driven by the built-in character controller, which handles slopes, small steps, and sliding along walls. Jumping and gravity are added on top. Ray casts find ledges between 0.85 and 2.3 m high in front of him, and a timed pull-up carries him onto the top. `plant-colliders.js` gives boulders convex-hull colliders and tree trunks and cactus stems capsules. Shrubs and small pebbles stay walk-through.

`physics-world.js` holds one Rapier world for the survivor and the car. It steps at a fixed 60 Hz, and rendering blends the last two steps. Colliders stream in for the detailed chunks around each focus point, and the origin moves with the player to keep coordinates small. The parked car is simulated only within 90 m of him. Farther away it is frozen until he comes back or calls it. `car-summon.js` picks where a called car appears. `follow-camera.js` is the shared third-person camera for walking, flight and driving.

## City lighting

The default city lighting, **Lit surfaces**, uses no three.js lights. Real point lights are evaluated for every lit pixel on screen, terrain and plants included, and changing their number recompiles every lit shader. On the Android tablet the real-light modes ran at 3.8–12.9 FPS, while the shader-based modes ran at about 39 FPS (city walk at night, 3 km terrain, 1 km objects).

- `city-lamps.js` keeps one shared list of the 8 lamps nearest the player, faded in and out as the list changes. `applyCityLamps` adds a small loop over that list to the city building, sign and street-furniture materials. Light falls off within each fitting's range and only reaches faces turned towards it, which keeps it inside rooms. By day one uniform check skips it.
- The street lights its own pavement from lamp strengths stored on its vertices (`city-street.js`), multiplied by the pavement colour so markings stay visible.
- Distant lamps show as glow sprites. The real-light modes remain in the Graphics tab for comparison only.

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
- **Horizon grid.** A separate worker samples the distant-terrain heights and normals and keeps the previous window, so a 512 m shift only evaluates the newly exposed rows. The main thread copies the result into the mesh.
- **Plants.** Workers build each chunk's instance matrices and colours, sorted largest first. When the plant batches change, the main thread copies these blocks. Plants already past their fade range from the camera's tile are left out, since the shader would discard all their pixels after transforming every triangle. `plant-mesh.js` builds each branch as a continuous tube with pointed or domed tips, sides scaled to thickness, and smooth normals. Plants switch to mid shapes from 120 m and far shapes from 300 m. See the [performance report](performance-report.md) for triangle counts.
- **Draw calls.** All coarse terrain tiles share one `BatchedMesh`, so the middle distance draws in a single call where `WEBGL_multi_draw` is available. Detailed chunks stay separate meshes because they switch between the close and middle shaders. Each wreck is one baked mesh rather than a body and four wheels.
- **Lights.** The headlight spotlights stay registered for the whole drive and fade by intensity. Changing the number of visible lights would recompile every lit shader.
- **Adaptive resolution.** When frames average under 50 FPS for 1.5 s, the render scale drops in 0.1 steps, never below one render pixel per CSS pixel. It returns after 6 s above 58 FPS. Photo mode and the benchmark always use the full scale.

### WebGPU

Keep `WebGLRenderer` for now. The current costs are CPU work and draw-call count, which the steps above address in WebGL 2. Terrain heights are also needed on the CPU for physics, plants, roads and the minimap, so moving generation to GPU compute would need readbacks or a second implementation. A hand-written WebGPU renderer would also need a WebGL fallback. If WebGPU becomes worthwhile, use three.js `WebGPURenderer`, which falls back to WebGL 2 itself. Port the `onBeforeCompile` GLSL in terrain, plants, water, horizon and sky to TSL first, then compare both renderers with the in-game benchmark.

## Suggested development sequence
1. Minimal rendering shell, fly camera, desktop/touch input and diagnostics.
2. Seeded terrain and chunk boundaries; test reproducibility and streaming.
3. Procedural textures, atmospheric lighting and day-night cycle.
4. Roads, settlement planning, buildings and ruins.
5. Caves, sparse vegetation and farming plots.
6. Profile on tablets, refine visuals and performance; later prototype creatures and game mechanics.

A provisional target is stable 30 FPS on ordinary tablets and 60 FPS on stronger devices; actual device specifications and benchmarks are still needed. Test chunk seams, deterministic output, memory stability and generation latency. No gameplay architecture, build tooling, world scale or exact graphics settings have been finalized.
