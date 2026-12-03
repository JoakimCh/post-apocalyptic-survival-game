# Post-apocalyptic survival game

An original 3D post-apocalyptic world explorer for desktop and touch browsers. Play a wasteland survivor who can fly over Mosaic's seeded mountain ranges and reservoirs, walk and climb on foot, and drive his car through the valleys past roadside fuel stops, motels, diners, and small industrial sites. One city site holds a street of ruined modular buildings with lamp-lit nights. A world map shows state borders and reserved city sites. Full cities, other survivors, caves, and scavenging are planned.

## Play

Open the [hosted explorer](https://joakimch.github.io/post-apocalyptic-survival-game/) in a browser with WebGL 2 and import map support.

- **Fly** as the survivor with WASD or the arrow keys. A new game starts on foot; a shared link with a height starts in flight. Flight is slow near the ground and speeds up with height, reaching full speed about 120 m up. Use Q/E to descend or ascend, hold Shift to fly faster, and drag to turn the camera around him. The camera swings in behind him as he moves, so turning him turns the view, which also lets a D-pad look around. Walking towards the camera keeps the view where it is. On touch screens, drag the bottom-left thumbstick farther to fly faster, and push it to the edge for top speed. Use +/− to change altitude. Choose **Land** or press G to drop to the ground under gravity, and **Fly** or G to take off again.
- **Walk** with WASD, the arrows, or the thumbstick, and hold Shift (or push the stick to its edge) to run. Press Space or **Jump** to jump. Jump into a ledge between about 1 and 2.3 m high, such as a boulder or the car, and he grabs the edge and pulls himself up. Tree trunks, cacti, boulders, wrecks, and buildings are solid.
- **Drive** the one car. Choose **Call car** or press C to bring it to a clear spot next to you, on the road if one is close. Walk up to it and choose **Get in car** or press F. Use WASD or the arrows to drive and Space for the handbrake. On touch screens, push the thumbstick up to accelerate, down to brake or reverse, and sideways to steer. Use **Handbrake** to lock the rear wheels. The headlights turn on automatically at dusk. The dashboard shows speed in km/h, automatic gear, and engine RPM. Use **Mute** to silence the synthesized engine and tire audio. Choose **Exit car** or press F to step out by the driver's door. The car stays where you leave it.
- **Your dog** follows you on foot, trotting or galloping to keep up. It flies beside you when you fly, jumps into the car when you get in, and hops out after you. While you stand still it sits, licks a paw, scratches behind an ear, and lies down after a while. If it falls far behind, it catches up out of sight.
- **Map** with the **Map** button or M. Pan and zoom to see state borders, city sites, lakes, and roads. Tap the map or choose a city site to mark a waypoint. The round minimap shows the road route and the next turn while you explore. It recalculates after a missed turn. Tap the minimap to reopen the world map. Discovered places are saved per seed.
- **Gamepad:** Pair your Bluetooth controller with the device, then press a button in the open Explorer. On foot or in flight, use the left stick to move and the right stick to look. **A** jumps or climbs, **Y** takes off or lands, **B** calls the car, and **Start** gets in or out. In flight, A/B or the shoulder buttons climb and descend. While driving, **A** accelerates, **B** brakes and reverses, **Y** pulls the handbrake, and the **D-pad** steers. Hold **X** to look with the D-pad on a controller with no right stick. **Select/Back** opens or closes the map. On the map, use the stick or D-pad to pan, the shoulder buttons to zoom, A to center, and B to close. If gamepad-only entry leaves sound silent, tap **Get in car** on the page once to enable browser audio.
- **Explore and share** with **Menu**, folded away at the top left when the game starts. The menu title shows the loaded build, such as `build docs-1`, so you can tell when the site has updated. Adjust time, weather, and draw distances. **Pause** stops the clock until you resume it, and the time slider still sets the hour while it is paused. Tap outside the menu to fold it away. The FPS counter stays visible when the menu is collapsed. Add `?seed=42` for a different reproducible landscape. The URL preserves your view and settings. **Photo mode** freezes the camera and time for a shareable shot. Tap the landscape or press Escape to restore hidden photo controls.
- **Benchmark** with **Run benchmark**. The explorer warms up, flies a repeatable 12-second valley route, and reports frame times, terrain streaming backlog, and rendering workload. Use **Copy report** to capture settings and render resolution alongside the results. Keep the tab in front and the viewport stable during the run. The benchmark and photo mode always render at full resolution. During normal play the explorer lowers the render resolution while frames stay below 50 FPS and restores it when they recover. The menu status shows the current percentage while it is reduced. **Compare GPU settings** runs the same flight four times: with full settings, at lower resolution, without the close-terrain detail shader, and without antialiasing. The page reloads once to switch antialiasing, then shows one combined report. Closing the panel restores the normal view.

- **Graphics** sets terrain and object distance, resolution, and city lighting. **Contact shadows**, **Plant sway**, **Close terrain detail**, and **Antialiasing** can each be turned off for speed; antialiasing reloads the page. Settings are saved in the browser.
- **City lighting:** **Lit surfaces** is the default and the fast mode. The nearest street, entrance and ceiling lamps light the pavement, buildings, signs and street furniture inside their own shaders, with no real lights. **Lamps per surface** limits it to the 4 nearest lamps for a little more speed. The three **Real lights** modes use three.js point lights. They look richer but run far slower on tablets and are kept for comparison.
- **Compare city lighting** appears in **Graphics** when the world has a city site. The camera repeats a nighttime walk from the gallery street into the diner for each mode, including Lit surfaces with 4 lamps. It runs every mode forward and then in reverse and averages the two passes, which cancels out run order and device heat. Render resolution and other settings stay fixed. Choose **Copy report** to share average FPS, frame-time percentiles, and rendering workload for each mode.

Terrain distance ranges from 256 to 3,072 metres, with a 2,048 metre default for new views. Object distance ranges from 64 to 1,024 metres, with a default of 160, and is limited by visible terrain. Rapier handles the car's suspension, lower grip off the pavement, and collisions with buildings, wrecks, and guardrails. Sand-filled breaks in the asphalt are visual. If Rapier cannot load, the basic driving controller is available.

## Develop locally

Serve the repository root over HTTP, for example with `python3 -m http.server 8000`, then open <http://localhost:8000/>. GitHub Pages serves the root of `main` without a build step. The browser fetches pinned modules from jsDelivr and loads Rapier on first entry to the car.

Use Node.js 22.12 or newer. Run `npm ci` followed by `npm test` for the terrain, streaming, rendering support, city, survivor, and driving tests. Keep the Three.js and Rapier versions in npm aligned with the import map in `index.html`.

All relative module imports, `main.js`, and `style.css` share one `?v=` cache tag. Bump it everywhere whenever a module changes; [AGENTS.md](AGENTS.md) has the command, and `test/module-urls.test.js` fails if the tags drift apart.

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
