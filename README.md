# Post-apocalyptic survival game

An original 3D post-apocalyptic world explorer for desktop and touch browsers. Fly over Mosaic's seeded mountain ranges and reservoirs or drive through its valleys past roadside fuel stops, motels, diners, and small industrial sites. A world map shows state borders and reserved city sites. Cities, survivors, caves, and scavenging are planned.

## Play

Open the [hosted explorer](https://joakimch.github.io/post-apocalyptic-survival-game/) in a browser with WebGL 2 and import map support.

- **Fly** with WASD or the arrow keys. Use Q/E to descend or ascend, hold Shift to fly faster, and drag to look around. On touch screens, drag the bottom-left thumbstick farther to fly faster, and push it to the edge for top speed. Use +/− to change altitude and drag the view to look around.
- **Drive** with the **Drive car** button or F. The car starts on the approach to a roadside stop and stays where you leave it during the session. Use WASD or the arrows to drive and Space for the handbrake. On touch screens, push the thumbstick up to accelerate, down to brake or reverse, and sideways to steer. Use **Handbrake** to lock the rear wheels. The headlights turn on automatically at dusk. The dashboard shows speed in km/h, automatic gear, and engine RPM. Use **Mute** to silence the synthesized engine and tire audio. Choose **Exit car** or press F to return to flight.
- **Map** with the **Map** button or M. Pan and zoom to see state borders, city sites, lakes, and roads. Tap the map or choose a city site to mark a waypoint. The round minimap shows the road route and the next turn while you explore. It recalculates after a missed turn. Tap the minimap to reopen the world map. Discovered places are saved per seed.
- **Gamepad:** Pair your Bluetooth controller with the device, then press a button in the open Explorer. **A** accelerates, **B** brakes and reverses, **Y** pulls the handbrake, and the **D-pad** steers. **Start** switches between driving and flight. In flight, use the D-pad or left stick to move, the right stick to look, and A/B or the shoulder buttons to climb and descend. Hold **X** to look with the D-pad on a controller with no right stick. **Select/Back** opens or closes the map. On the map, use the stick or D-pad to pan, the shoulder buttons to zoom, A to center, and B to close. If gamepad-only entry leaves sound silent, tap **Drive car** on the page once to enable browser audio.
- **Explore and share** with **Menu**. The menu title shows the loaded build, such as `build perf-7`, so you can tell when the site has updated. Adjust time, weather, and draw distances. **Pause** stops the clock until you resume it, and the time slider still sets the hour while it is paused. Tap outside the menu to fold it away. The FPS counter stays visible when the menu is collapsed. Add `?seed=42` for a different reproducible landscape. The URL preserves your view and settings. **Photo mode** freezes the camera and time for a shareable shot. Tap the landscape or press Escape to restore hidden photo controls.
- **Benchmark** with **Run benchmark**. The explorer warms up, flies a repeatable 12-second valley route, and reports frame times, terrain streaming backlog, and rendering workload. Use **Copy report** to capture settings and render resolution alongside the results. Keep the tab in front and the viewport stable during the run. The benchmark and photo mode always render at full resolution. During normal play the explorer lowers the render resolution while frames stay below 50 FPS and restores it when they recover. The menu status shows the current percentage while it is reduced. **Compare GPU settings** runs the same flight four times: with full settings, at lower resolution, without the close-terrain detail shader, and without antialiasing. The page reloads once to switch antialiasing, then shows one combined report. Closing the panel restores the normal view.

Terrain distance ranges from 256 to 3,072 metres, with a 2,048 metre default for new views. Object distance ranges from 64 to 1,024 metres, with a default of 160, and is limited by visible terrain. Rapier handles the car's suspension, lower grip off the pavement, and collisions with buildings, wrecks, and guardrails. Sand-filled breaks in the asphalt are visual. If Rapier cannot load, the basic driving controller is available.

## Develop locally

Serve the repository root over HTTP, for example with `python3 -m http.server 8000`, then open <http://localhost:8000/>. GitHub Pages serves the root of `main` without a build step. The browser fetches pinned modules from jsDelivr and loads Rapier on first entry to the car.

Use Node.js 22.12 or newer. Run `npm ci` followed by `npm test` for the terrain, streaming, rendering support, and driving tests. Keep the Three.js and Rapier versions in npm aligned with the import map in `index.html`.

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
