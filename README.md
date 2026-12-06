# Post-apocalyptic survival game

Explore Mosaic, a seeded world of mountain roads, reservoirs, and ruined settlements. Both versions are development previews.

- [Original game](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/original-version/) uses Three.js and WebGL 2. See the [original game guide](docs/original-game-guide.md) for controls, graphics settings, and benchmarks.
- [Native WebGPU explorer](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/webgpu-version/) shares the world generator and experiments with a renderer built directly on WebGPU, with the Lenovo Tab M9 as a performance target. See the [WebGPU build notes](web-root/webgpu-version/README.md).

## Run locally

From the repository root, start the static server and open the [local launcher](http://127.0.0.1:8000/). Both builds run in a browser without a build step. The original loads its pinned browser dependencies from jsDelivr.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory web-root
```

Install dependencies and run the tests from the repository root with Node.js 22.12 or newer.

```sh
npm ci
npm test
```

## Project layout

| Path | Contents |
| --- | --- |
| `web-root/` | Launcher, original game, native WebGPU build, and shared modules |
| `tests/` | Node tests for both builds |
| `docs/` | Design notes, research, and work log |

## Design and development notes

- [Vision and atmosphere](docs/vision.md) and [technical direction](docs/technical-direction.md)
- [World generation](docs/world-generation.md), [terrain research](docs/terrain-generation-research.md), and [vegetation](docs/vegetation-plan.md)
- [Survivor simulation](docs/survivor-simulation.md), [inventory](docs/inventory.md), and [enemies](docs/enemies.md)
- [Ruins and resources](docs/ruins-and-resources.md), [underground locations](docs/underground-locations.md), and [world persistence](docs/world-persistence.md)
- [Graphics review workflow](docs/graphics-self-improvement.md) and [work log](docs/work-log/)

Development is AI-assisted. The design notes include proposals and research alongside descriptions of current behavior. See [AGENTS.md](AGENTS.md) for contributor guidance.
