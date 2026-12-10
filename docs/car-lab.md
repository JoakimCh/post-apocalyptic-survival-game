# Car lab

[`web-root/car-lab/`](../web-root/car-lab/) is a small test ground for car physics that loads in a second, without the game world. It has an asphalt pad with a long straight, a slalom lane, a jump ramp, a lane of bumps, curbs, a wall and crates, with sand dunes around it. It runs the same car in two physics modes, switched with the **Physics** button or `?mode=rapier`:

- **own**: our own car physics, [`shared/car-physics.js`](../web-root/shared/car-physics.js). This is one rigid chassis on four raycast wheels: springs and dampers, tyres with a cornering stiffness and a friction circle, handbrake slides, and the body pushed out of the ground and boxes. It needs only `ground(x, z)` and `boxesNear(x, z, r)` from the world, so it plugs into the native build's terrain tiles and building blockers. It has no library and nothing to download.
- **Rapier**: the original game's tuned car (`original-version/rapier-driving.js`) in a Rapier world of its own, with the lab's ground as a heightfield. The download is 4.3 MB (1.65 MB compressed).

Both share the drivetrain (`shared/drivetrain.js`). Drive with WASD or the arrows and Space for the handbrake, the on-screen pads on touch screens, or a gamepad. **R** resets.

## Comparison

**Compare modes** (or `?compare=1`) runs scripted drives in both modes and shows a table. The same scenarios run in Node (`tests/car-physics.test.js`). Results in Node on a desktop CPU, 2026-12-10:

| Scenario | own | Rapier |
| --- | --- | --- |
| 0–100 km/h | 6.8 s | 6.4 s |
| 100–0 km/h braking on asphalt | 37.6 m | 39.9 m |
| Slalom at 50 km/h, 7 posts | 14.2 s, none touched, 0.83 g | 14.0 s, none touched, 1.13 g |
| Ramp at 60 km/h | 0.62 s airborne, 11.2 m, upright | 0.62 s, 11.2 m, upright |
| Wall at 30 km/h | stops at the face, 2.8 km/h rebound | stops at the face, 0.4 km/h rebound |
| Bumps at 40 km/h | 9° worst tilt, 0.16 m off the lane | 8.9°, 0.15 m |
| Physics per frame | 0.02–0.08 ms | 0.03–0.35 ms |

On the tablet (Chrome, 2026-12-10) the same table came out identical, with our own physics at 0.06–0.18 ms a step and Rapier at 0.19–1.38 ms: 1.6 to 7.6 times faster.

The two drive alike, so our own physics is good enough for the car. The next step is to bring it into the native build, on the terrain tiles and building blockers, and then try driving on the tablet. The person and the dog can use the native walker (`movement.js`) with the same world queries.

Tuning: the tyres' cornering stiffness is set high (150 kN/rad) to match the quick response of the original's Rapier car. With a realistic value the car lags its steering, and the scripted driver weaves through the slalom.
