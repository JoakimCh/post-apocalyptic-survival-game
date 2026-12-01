# Post-apocalyptic survival game

An original browser-based 3D post-apocalyptic survival game inspired by the atmosphere of classic Fallout. The first milestone is a procedural world simulator and fly-through explorer.

## Run the terrain prototype

Use Node.js 22.12 or newer and a browser with WebGL 2.

```sh
npm ci
npm run dev
```

Open the address printed by Vite. Fly with WASD or the arrow keys, use Q/E to descend or ascend, hold Shift for faster flight, and drag to look around. Touch devices show flight buttons. Add `?seed=42` to the URL to explore a different reproducible landscape.

A Web Worker generates the closest missing terrain chunk first. The renderer holds a window of up to 81 chunks centered on the camera and releases terrain meshes as they leave that window. The on-screen counter shows the current chunk and how many nearby chunks are loaded. The prototype covers surface terrain and flight. Roads, ruins, and caves are part of later stages.

Run `npm test` for deterministic terrain, seam, and streaming checks. `npm run build` writes a static site to `dist/`.

## Design documents

- [Vision and atmosphere](docs/vision.md)
- [Procedural world](docs/world-generation.md)
- [Technical direction](docs/technical-direction.md)
- [Survivor simulation](docs/survivor-simulation.md)
- [Underground locations](docs/underground-locations.md)
- [World persistence and internal testing](docs/world-persistence.md)
- [Ruins, scavenging and weapons](docs/ruins-and-resources.md)
