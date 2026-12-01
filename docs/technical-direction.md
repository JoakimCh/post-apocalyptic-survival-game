# Technical direction

## Agreed constraints
- Three.js for 3D rendering.
- Prefer our own engines and solutions; avoid unnecessary third-party libraries. Three.js supporting libraries may be used when justified.
- Target browser-based desktop and tablet use; balance impressive visuals with performance.
- Procedural content, including textures, rather than reliance on premade asset libraries.

## Proposed architecture
Separate world generation, chunk management, rendering, materials, time and lighting, camera/input, and future simulation systems. Keep procedural generation independent from Three.js where practical. Use deterministic seeds and stable feature identifiers; make generation independent of chunk loading order. Keep global roads and settlement planning separate from local geometry.

Consider Web Workers for CPU-heavy generation, typed arrays for mesh data, instancing and batching, distance-based LOD, frustum culling, bounded caches, reusable textures and adjustable render resolution. Generate and dispose resources deliberately. Use modest shadow budgets and avoid expensive effects by default. These are proposed approaches to test, not guaranteed optimizations.

## Vehicle physics

The Explorer now has an initial Rapier 3D driving prototype. Its raycast vehicle controller applies suspension and tire forces to one rigid chassis and exposes wheel state for rendering. The [JavaScript controller](https://rapier.rs/docs/user_guides/javascript/character_controller/#vehicle-controller) and [compatibility package](https://rapier.rs/docs/user_guides/javascript/getting_started_js/#using-rapier-without-a-bundler) fit the current static browser deployment. It loads on first entry to the car. Fly mode runs independently of the physics step.

| Option | Fit |
| --- | --- |
| [Rapier 3D](https://rapier.rs/docs/user_guides/javascript/character_controller/#vehicle-controller) | Built-in raycast suspension and an available no-bundler WebAssembly package. First prototype. |
| [cannon-es](https://pmndrs.github.io/cannon-es/docs/classes/RaycastVehicle.html) | JavaScript raycast vehicle. A fallback if WebAssembly startup or packaging becomes a problem. |
| [JoltPhysics.js](https://jrouwe.github.io/JoltPhysics.js/) | Browser demos for cars, motorcycles and tracked vehicles. Revisit if the game needs those broader vehicle types. |

The prototype steps at 60 Hz and uses the rendered terrain triangles from nearby detailed chunks. Tests cover braking, reversing, steering, wreck contacts, and seam crossings. Tire grip currently uses distance to the road center. Sand-filled cuts in the asphalt are visual only. The automatic transmission uses gear ratios and wheel speed to model engine RPM. Throttle response, shift torque cuts, and speed-sensitive steering feed into the Rapier controller. The gamepad handbrake applies rear braking, cuts drive torque, and reduces rear grip to approximate a locked-wheel slide. The rendered rear wheels stop spinning until release. Native Web Audio synthesizes exhaust pulses and tire noise from the driving state. A user gesture unlocks sound, and the on-screen dashboard has a mute control. Measure startup and frame times on the target Android device and tune steering, grip, and audio there.

## Suggested development sequence
1. Minimal rendering shell, fly camera, desktop/touch input and diagnostics.
2. Seeded terrain and chunk boundaries; test reproducibility and streaming.
3. Procedural textures, atmospheric lighting and day-night cycle.
4. Roads, settlement planning, buildings and ruins.
5. Caves, sparse vegetation and farming plots.
6. Profile on tablets, refine visuals and performance; later prototype creatures and game mechanics.

A provisional target is stable 30 FPS on ordinary tablets and 60 FPS on stronger devices; actual device specifications and benchmarks are still needed. Test chunk seams, deterministic output, memory stability and generation latency. No gameplay architecture, build tooling, world scale or exact graphics settings have been finalized.
