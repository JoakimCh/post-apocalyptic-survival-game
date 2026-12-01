# Post-apocalyptic survival game

An original browser-based 3D post-apocalyptic survival game inspired by the atmosphere of classic Fallout. The first milestone is a procedural world simulator and fly-through explorer.

## Run the terrain prototype

Use Node.js 22.12 or newer and a browser with WebGL 2.

```sh
npm ci
npm run dev
```

Open the address printed by Vite. Fly with WASD or the arrow keys, use Q/E to descend or ascend, hold Shift for faster flight, and drag to look around. Touch devices show flight buttons. Add `?seed=42` to the URL to explore a different reproducible landscape.

A Web Worker generates the closest missing terrain chunk first. The renderer holds a window of up to 81 chunks centered on the camera and releases terrain meshes as they leave that window. The on-screen counter shows the current chunk and how many nearby chunks are loaded. Fly from level settlement shelves through valleys to mountain ridges. Dust and gravel textures, dry scrub, and occasional dead trees are generated from the world seed. Roads and buildings can use the valleys and shelves in later stages.

A full day takes six real minutes. Use the Time slider to jump to dusk or midnight, and the Weather menu to preview clear skies, wispy clouds, scattered clouds, or overcast. Automatic weather blends between seeded conditions as the clock advances. Stars are strongest under a clear night sky.

Run `npm test` for terrain, streaming, and sky checks. `npm run build` writes a static site to `dist/`.

## Design documents

- [Vision and atmosphere](docs/vision.md)
- [Procedural world](docs/world-generation.md)
- [Terrain generation research](docs/terrain-generation-research.md)
- [Technical direction](docs/technical-direction.md)
- [Survivor simulation](docs/survivor-simulation.md)
- [Underground locations](docs/underground-locations.md)
- [World persistence and internal testing](docs/world-persistence.md)
- [Ruins, scavenging and weapons](docs/ruins-and-resources.md)
