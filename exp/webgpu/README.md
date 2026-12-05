# WebGPU experiment

Open [the experiment](https://joakimch.github.io/post-apocalyptic-survival-game/exp/webgpu/).
Choose a renderer in **Menu → Graphics**. The selection reloads the same view and
the menu shows which renderer actually started. WebGPU startup failures and
device loss fall back to the original WebGL 2 renderer.

| URL option | Renderer |
| --- | --- |
| `?renderer=webgpu` | WebGPU with the experimental node materials |
| `?renderer=node-webgl2` | WebGL 2 with the same experimental node materials |
| `?renderer=classic` | The original game renderer and materials |

For a backend comparison, use **Run benchmark** in the two node-material
modes. Keep the viewport, seed, terrain and object distances, resolution, and
antialiasing consistent. Record at least a few runs per mode, then compare
median and p95 frame time. The report includes the active renderer, requested
renderer, and shader profile. The original renderer is a visual and gameplay
reference because its materials do more work.

The node modes have simplified roads and water. The original terrain detail,
vegetation sway, distant tree cards, and shader-based wall and lantern lighting
are pending. Use a real-light mode for night scenes if you want nearby lamps
to illuminate buildings. The terrain detail sweep is meaningful on the
original renderer. On the node renderers the report omits the detail-shader
and shader compilation counts.

The entry point loads the main game's HTML, CSS, content, and scripts. The
experiment's import map supplies the renderer and its small set of overrides.
The browser keeps settings, inventory, map progress and benchmark sweeps in
a separate namespace for this page.
