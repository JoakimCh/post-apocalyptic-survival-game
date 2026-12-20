# Post-apocalyptic survival game

This repository is dedicated to the development of a new post-apocalyptic survival game that will run in the browser. Explore Mosaic, a seeded world of mountain roads, reservoirs, and ruined settlements.

The original game is a development preview built with Three.js and WebGL 2. [Play the original on GitHub Pages](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/original-version/) · [Controls, graphics settings, and benchmarks](docs/original-game-guide.md)

I'm also building an experimental version from the ground up using WebGPU directly. It shares the world generator with the original and gives us room to try smarter ways of rendering the same world, especially on older devices like my Lenovo Tab M9 (TB310FU) tablet. [Try the WebGPU explorer](https://joakimch.github.io/post-apocalyptic-survival-game/web-root/webgpu-version/) · [WebGPU build notes](web-root/webgpu-version/README.md)

Everything here is a work in progress and subject to change!

## AI-assisted development

Most of the code and documentation is written by AI with the loose guidance of humans. Some of the docs can sound like strict rules or settled decisions, even while we're still trying things out. The tests help us catch regressions, and we'll update them as new changes and features are made. If you're an AI agent working here, use your common sense and good judgement when reading older notes. See [AGENTS.md](AGENTS.md) for project guidance.

## About our code

It's modern JavaScript coupled with HTML and CSS, ready to run straight in the browser without a build step. That makes rapid prototyping easy, and we try to avoid unnecessary third-party libraries. Our main target is modern Chromium-based browsers.

## Run locally

From the repository root, start the static server and open the [local launcher](http://127.0.0.1:8000/). The original loads its pinned browser dependencies from jsDelivr.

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
| `tools/` | Screenshot and benchmark tool (`capture.mjs`) |
| `docs/` | Design notes, research, and work log |

## Documentation

[**Development progress**](docs/progress.md) lists the next task, miscellaneous priorities, known issues and phase checklists. Refresh counts with `npm run progress`.

**Current priority** — [Simulator vision](web-root/world-simulator/VISION.md) · [Standalone world simulator plan](web-root/world-simulator/README.md) · [Implementation checklist](web-root/world-simulator/CHECKLIST.md). Build and verify the simulation in 2D before integrating it into WebGPU.

Start with **[The Living Wasteland](docs/living-wasteland.md)** for the WebGPU game design, linked system guides and development milestones. For playable features see the [WebGPU build notes](web-root/webgpu-version/README.md). Older technical notes also cover the original game.

- [Vision and atmosphere](docs/vision.md) and [technical direction](docs/technical-direction.md)
- [World generation](docs/world-generation.md), [terrain research](docs/terrain-generation-research.md), and [vegetation](docs/vegetation-plan.md)
- [Survivor simulation](docs/survivor-simulation.md), [inventory](docs/inventory.md), and [enemies](docs/enemies.md)
- [Ruins and resources](docs/ruins-and-resources.md), [underground locations](docs/underground-locations.md), and [world persistence](docs/world-persistence.md)
- [Graphics review workflow](docs/graphics-self-improvement.md), [screenshots and benchmarks](docs/capture-and-benchmark.md), [car lab](docs/car-lab.md), and [work log](docs/work-log/)
