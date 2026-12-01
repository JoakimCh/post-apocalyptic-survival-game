# Technical direction

## Agreed constraints
- Three.js for 3D rendering.
- Prefer our own engines and solutions; avoid unnecessary third-party libraries. Three.js supporting libraries may be used when justified.
- Target browser-based desktop and tablet use; balance impressive visuals with performance.
- Procedural content, including textures, rather than reliance on premade asset libraries.

## Proposed architecture
Separate world generation, chunk management, rendering, materials, time and lighting, camera/input, and future simulation systems. Keep procedural generation independent from Three.js where practical. Use deterministic seeds and stable feature identifiers; make generation independent of chunk loading order. Keep global roads and settlement planning separate from local geometry.

Consider Web Workers for CPU-heavy generation, typed arrays for mesh data, instancing and batching, distance-based LOD, frustum culling, bounded caches, reusable textures and adjustable render resolution. Generate and dispose resources deliberately. Use modest shadow budgets and avoid expensive effects by default. These are proposed approaches to test, not guaranteed optimizations.

## Suggested development sequence
1. Minimal rendering shell, fly camera, desktop/touch input and diagnostics.
2. Seeded terrain and chunk boundaries; test reproducibility and streaming.
3. Procedural textures, atmospheric lighting and day-night cycle.
4. Roads, settlement planning, buildings and ruins.
5. Caves, sparse vegetation and farming plots.
6. Profile on tablets, refine visuals and performance; later prototype creatures and game mechanics.

A provisional target is stable 30 FPS on ordinary tablets and 60 FPS on stronger devices; actual device specifications and benchmarks are still needed. Test chunk seams, deterministic output, memory stability and generation latency. No gameplay architecture, build tooling, world scale or exact graphics settings have been finalized.
