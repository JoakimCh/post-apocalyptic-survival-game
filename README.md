# Post-apocalyptic survival game

An original browser-based 3D post-apocalyptic survival game inspired by the atmosphere of classic Fallout. The first milestone is a procedural world simulator and fly-through explorer.

## Run the terrain prototype

Open the [hosted explorer](https://joakimch.github.io/post-apocalyptic-survival-game/) in a browser with WebGL 2 and import map support. For local development, serve the repository root over HTTP with any static server. For example, run `python3 -m http.server 8000` and open `http://localhost:8000/`.

The browser loads native JavaScript modules and fetches the pinned Three.js release from jsDelivr. The pinned Rapier WebAssembly package loads when you first enter the car. GitHub Pages serves the root of `main` directly. No build step is needed.

Fly with WASD or the arrow keys, use Q/E to descend or ascend, hold Shift for faster flight, and drag to look around. Touch devices show flight buttons. Select **Menu** to collapse or reopen the settings while flying. The FPS counter stays visible. Add `?seed=42` to the URL to explore a different reproducible landscape.

A Web Worker generates the closest missing terrain chunk first. The renderer streams a window of detailed chunks centered on the camera and releases terrain meshes as they leave that window. The Terrain distance slider sets the streamed range from 256 to 3,072 metres (512 by default). Object distance sets how far rocks, scrub, dead trees, and cacti draw, from 64 to 1,024 metres (160 by default), within the visible terrain. Distant tiles carry a subset of larger objects without loading their fine terrain geometry. Smaller objects fade out sooner at longer settings. Nearby tiles use a 4-metre mesh grid with surface detail and ground cover. Further tiles use a 16-metre grid with matching tile edges. Streamed terrain blends into a matching horizon mesh at the draw limit. The HUD shows FPS, the current chunk, and how many nearby chunks are loaded. Fly from level settlement shelves through valleys to mountain ridges. Dry washes, gravel fans, layered rock, sand ripples, scrub, and angular debris are generated from the world seed. Dead trees favor gentler hillsides, cacti and scrub grow in patches, and larger boulders appear among loose rocks. Worn two-lane roads connect settlement shelves through the valleys. The paved width is about 8.4 metres, with narrow shoulders, a dashed yellow centerline, occasional sand-filled washouts, and roadside wrecks.

Select **Drive car** or press F to jump into the car parked near the starting shelf or wherever you last left it in the current session. Use WASD, the arrow keys, or the touch pad to accelerate, brake or reverse, and steer. Select **Exit car** or press F again to resume flying above the car. The car is about 1.8 metres wide and 4.2 metres long. Rapier simulates suspension, steering, braking, and wreck collisions. Loose ground outside the pavement gives the tires less grip. If Rapier cannot load, the car uses the basic driving controller.

A full day takes six real minutes. Use the Time slider to jump to dusk or midnight, and the Weather menu to preview clear skies, wispy clouds, scattered clouds, or overcast. Automatic weather blends between seeded conditions as the clock advances. Stars are strongest under a clear night sky. The address updates as you explore, so refreshing or sharing it restores your location, camera angle, time of day, weather, and both draw distances. Choose **Photo mode** to freeze the camera and time, then **Copy link** to share the frozen view. Shared photos preserve the original framing across screen sizes. Use **Hide controls** for a clear view, then tap the landscape or press Escape to bring them back.

Choose **Run benchmark** to fly a repeatable 12-second valley route at the selected terrain and object distances. The explorer warms up first and then reports average FPS, frame-time percentiles, terrain streaming backlog, and rendering workload. **Copy report** includes the world seed, settings, and render resolution so runs on the same device can be compared. Keep the tab in front and the viewport unchanged for the whole flight.

To run the terrain, streaming, and sky tests, use Node.js 22.12 or newer and run `npm ci` followed by `npm test`. The local npm dependencies are used by the tests. Keep the Three.js and Rapier versions aligned with the import map in `index.html`.

## Design documents

- [Vision and atmosphere](docs/vision.md)
- [Procedural world](docs/world-generation.md)
- [Terrain generation research](docs/terrain-generation-research.md)
- [Technical direction](docs/technical-direction.md)
- [Graphics self-improvement loop](docs/graphics-self-improvement.md)
- [Survivor simulation](docs/survivor-simulation.md)
- [Underground locations](docs/underground-locations.md)
- [World persistence and internal testing](docs/world-persistence.md)
- [Ruins, scavenging and weapons](docs/ruins-and-resources.md)
