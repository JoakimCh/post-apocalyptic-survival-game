# Graphics self-improvement loop

When Joakim says **“try the self-improvement loop”**, run a visual review of the current game build. Find something concrete worth improving, explain what you saw, and discuss what to change with him. The loop also starts when he shares a screenshot or an explorer link for graphics feedback.

## Start from the game or a shared view

| Starting point | First action |
| --- | --- |
| “Try the self-improvement loop” | Open the current explorer, pick relevant viewpoints, and capture the screenshots yourself. Look at more than one angle or distance before drawing a conclusion. |
| Explorer link | Reproduce the linked view first. Use it as the reference while checking nearby angles or settings to isolate what causes the visible issue. |
| Screenshot | Review the image as supplied. Call out observations you can make from the image and which possible causes you still need to verify in-game. Recreate the view when the scene and settings can be identified. |

Use the current GitHub Pages build when reviewing what Joakim sees on his phone. Use a local browser session for a branch or a before-and-after comparison. The explorer already restores the seed, camera position and angle, time, weather, and both draw distances from its URL. On a clean review run, wait for the terrain around the view to load and check for rendering errors before capturing. When investigating a loading artifact, capture the transition as well as the settled view.

## Capture a small, varied set

Keep a few repeatable reference views and add a fresh viewpoint or seed as needed. Start with views like these.

| View | Look for |
| --- | --- |
| Valley wash from low altitude | Distinct sand and gravel, sensible scrub placement, visible texture repetition |
| Rocky hillside from the front and at a glancing angle | Overly regular ledges, unnatural silhouettes, stretched textures |
| Ridge and horizon at short and long terrain distances | White gaps, coarse mesh transitions, sudden changes in colour or silhouette |
| Fast flight across a chunk boundary | Visible seams, objects appearing suddenly, brief holes or frame-time spikes |

Record the build or commit, view URL, viewport, and browser for a finding worth sharing. For comparisons, match the seed, camera, time, weather, terrain and object distances, viewport, and pixel ratio. Light motion or streaming artifacts may need a short sequence of frames. Use desktop or headless results to verify rendering behaviour. Record phone performance separately when measurements are available.

Two starting viewpoints are the [valley wash](https://joakimch.github.io/post-apocalyptic-survival-game/?x=358.79&z=64.14&y=85&pitch=-0.18&yaw=-1.72&time=12&weather=clear) and the [layered hillside](https://joakimch.github.io/post-apocalyptic-survival-game/?x=430&z=248&y=240&pitch=-0.17&yaw=-2.75&time=12&weather=clear).

## Inspect, discuss, and recheck

1. **Describe what is visible.** Name the feature and where it appears in the image. Separate the observation from your explanation. If nothing stands out, say so.
2. **Check the likely cause.** Change one factor at a time, such as angle, time of day, object distance, or terrain distance. Check the relevant code or an available diagnostic view. For example, repeated stair-step ledges across a hillside can be baked into the terrain geometry. A glancing view or a wireframe can help distinguish them from fine bump shading.
3. **Make the change, or ask first when it costs something.** Improvements that cost little can go straight in. Ask Joakim first only when a change would make the graphics worse somewhere or cost performance through heavy or unnecessary work. Then bring the strongest finding or two, a screenshot or replayable view, the likely cause, and what it could cost on a phone.
4. **Verify the change.** Capture the same view again, compare it side by side, then check a second angle or seed for regressions. For streaming or FPS changes, also repeat a short flight. Report what improved and what still stands out. Keep useful views for the next pass.

## Photo mode and repeatable captures

Open **Photo mode** to freeze the camera and time and hide the flight HUD. **Copy link** shares the frozen view with its original framing. **Hide controls** clears the rest of the screen. Tap the landscape or press Escape to restore the controls.

Use frozen links as repeatable references for agent-driven captures and before-and-after reviews. A future browser capture script could open saved views, wait for terrain readiness, and record a screenshot with the build and view URL.
