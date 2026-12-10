# Graphics self-improvement loop

A visual review of the current build: look at the game, find something concrete that looks wrong or could look better, fix it or bring it to Joakim, and check the result. It starts when Joakim asks for a self-improvement pass, or shares a screenshot or explorer link for graphics feedback.

Visual improvements that cost little can go straight in, with a report afterwards. Ask first only when a change would make the graphics worse somewhere, or cost performance through heavy or unnecessary work.

## Start from what Joakim sees

| Starting point | First action |
| --- | --- |
| A request for a pass | Capture your own views: several places, angles and distances, at ground level as well as from the air. |
| Explorer link | Open the link exactly, with its draw distance, before trying other angles. |
| Screenshot | Read the place line in the photo controls (below), or the map's cell label, and recreate the view. Say what you can see in the image and what you still need to check in the game. |

Joakim plays on a Lenovo Tab M9 tablet in Chrome (1072 × 456 at scale 1). In the original game a link with a position but no `draw` uses 4 chunks (512 m), and the first visit with no link uses 16 (2 km). Review at the short distances too: much of what a tablet shows comes from the distant layers beyond the streamed terrain.

## Check the camera before judging a frame

A photo-mode camera can sit inside a hill, and the inside of the terrain looks broken: long beams of ground across the sky, floating sheets, sheer walls. Before calling anything a bug, check that the camera is above the ground. The place line gives the height over the ground. In scripts, compare the camera's `y` with `terrainAt(x, z, seed, region).height`.

The opposite mistake is worse. If Joakim says something looks broken, believe it and find the cause rather than explaining it away. Something can be "by design" and still look wrong: a flat brown distant layer was the design until sharper mountains made it stand out.

## Photo mode

**Photo mode** (in the menu) freezes the camera and time and hides the flight HUD. Its controls show a place line: position, height over the ground, heading, map cell, terrain distance, seed and build. A screenshot that includes the controls can be replayed from that line. **Copy link** copies a link to the frozen view. **Hide controls** clears the screen for a clean picture; tap the landscape or press Escape to bring the controls back.

## Captures

Use `tools/capture.mjs` ([guide](capture-and-benchmark.md)). It serves each build itself, waits for the terrain to settle, shoots many views across builds in one run and puts them side by side in a grid. Shots leave out the menus and the original's survivor and dog unless `--ui` or `--cast` asks for them. Save a view worth keeping in `tools/capture-views.json`. Useful views:

| View | Look for |
| --- | --- |
| Ground level beside a road or river | Ground colours and textures, scrub and rocks, how the water meets its banks |
| A mountain face, front-on and at a glancing angle | Regular ledges, stretched textures, unnatural silhouettes |
| A range across the draw distance, at 512 m and 2 km | Seams where streamed terrain meets the distant layers, colour or shape that changes at a line |
| Fast flight across chunk boundaries | Holes, popping objects, frame-time spikes |

Record the build, view link, viewport and draw distance for anything worth sharing. For a before-and-after, run the same views with `--builds working,main`, which matches all of them.

## Inspect, change, verify

1. **Describe what is visible**: the feature and where it is in the image, kept apart from your guess at the cause.
2. **Find the cause**: change one thing at a time (angle, time, draw distance, object distance). To find which object draws a pixel, hide the scene's children one at a time and watch the pixel; raycasts miss geometry the shader moves.
3. **Make the change**, or ask first if it costs something.
4. **Verify**: the same view again, side by side, then another place or seed for regressions. Measure the cost of anything that adds work (chunk build time, worker time, frame time).
