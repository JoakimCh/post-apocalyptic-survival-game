import assert from 'node:assert/strict';
import test from 'node:test';
import { buildingTexturePixels } from '../web-root/original-version/building-textures.js';
import { createModularBuilding, DOOR_HEIGHT, STOREY_HEIGHT, WALL } from '../web-root/original-version/modular-building.js';
import { createPhysicsWorld, loadRapier, PHYSICS_STEP } from '../web-root/original-version/physics-world.js';
import { roadsideColliders, roadsideStopAt, sitePoint } from '../web-root/original-version/roadside-sites.js';
import { createSurvivorController } from '../web-root/original-version/survivor-controller.js';
import { buildChunk, CHUNK_SIZE, meshHeight } from '../web-root/shared/terrain.js';
import { createWorldDefinition } from '../web-root/shared/world-definition.js';

test('the modular roof breach removes collision without changing the floor or stairs', () => {
  const options = { width: 11, length: 9, door: 5, approachY: -0.4, foundation: 0.4 };
  const intact = createModularBuilding({ ...options, damaged: false });
  const ruin = createModularBuilding({ ...options, damaged: true });
  const supportsRoofPoint = ({ x, z, y, width, length, height, solid }) =>
    solid && y + height / 2 >= STOREY_HEIGHT * 2 - 0.001
      && Math.abs(x - 9) < width / 2 && Math.abs(z - 8) < length / 2;
  assert.ok(intact.some(supportsRoofPoint));
  assert.ok(!ruin.some(supportsRoofPoint));
  assert.deepEqual(ruin.filter(part => part.finish === 'floor'), intact.filter(part => part.finish === 'floor'));
  assert.deepEqual(ruin, createModularBuilding({ ...options, damaged: true }));
});

test('wall caps meet the ceiling underside and the door leaf fits its frame', () => {
  const parts = createModularBuilding({ width: 12, length: 10, door: 4, approachY: -0.08, foundation: 0.32 });
  const ceiling = parts.find(part => part.finish === 'floor' && part.z < 1 && part.y > 2);
  const walls = parts.filter(part => (part.finish === 'wall' || part.finish === 'accent') && part.y < 2);
  assert.ok(walls.length > 0);
  const ceilingBottom = ceiling.y - ceiling.height / 2;
  const top = Math.max(...walls.map(part => part.y + part.height / 2));
  assert.ok(Math.abs(top - ceilingBottom) < 1e-8);
  assert.ok(Math.abs((ceiling.length - 1) * 2 - WALL) < 1e-8);
  const leaf = parts.find(part => part.finish === 'door');
  assert.ok(DOOR_HEIGHT - (leaf.y + leaf.height / 2) < 0.03);
});

test('clean and worn brick share the grid but have distinct opaque surfaces', () => {
  const clean = buildingTexturePixels('brick');
  const worn = buildingTexturePixels('brick', true);
  assert.deepEqual(clean, buildingTexturePixels('brick'));
  assert.notDeepEqual(clean, worn);
  assert.notDeepEqual(clean, buildingTexturePixels('concrete'));
  for (let i = 3; i < worn.length; i += 4) assert.equal(worn[i], 255);
});

for (const seed of [20261201, 20261202, 229987]) {
  test(`the survivor enters the seeded fuel stop, climbs its stairs and exits (${seed})`, async () => {
    await loadRapier();
    const region = createWorldDefinition(seed);
    const site = roadsideStopAt(0, 0, seed, region);
    const building = site.buildings[0];
    const { door } = building.modular;
    const point = (x, z) => sitePoint(site, building.along - building.width / 2 + x, building.depth - building.length / 2 + z);
    const start = point(door + 1, -3);
    const cx = Math.floor(site.x / CHUNK_SIZE);
    const cz = Math.floor(site.z / CHUNK_SIZE);
    const chunks = new Map();
    for (let z = cz - 2; z <= cz + 2; z++) {
      for (let x = cx - 2; x <= cx + 2; x++) {
        chunks.set(`${x},${z}`, {
          ...buildChunk(x, z, seed, false, region), x: x * CHUNK_SIZE, z: z * CHUNK_SIZE,
          roadsideObstacles: x === cx && z === cz ? roadsideColliders(site) : [],
        });
      }
    }
    const groundAt = (x, z) => {
      const chunk = chunks.get(`${Math.floor(x / CHUNK_SIZE)},${Math.floor(z / CHUNK_SIZE)}`);
      return meshHeight(chunk.positions, x - chunk.x, z - chunk.z);
    };
    const physics = createPhysicsWorld({ origin: start });
    const survivor = createSurvivorController({ ...start, y: groundAt(start.x, start.z) + 0.05, flying: false, groundAt });
    survivor.attachPhysics(physics);
    const state = survivor.state;
    const walkTo = (x, z) => {
      const target = point(x, z);
      for (let tick = 0; tick < 360; tick++) {
        const dx = target.x - state.x;
        const dz = target.z - state.z;
        if (Math.hypot(dx, dz) < 0.10) return;
        const magnitude = Math.max(1, Math.hypot(dx, dz));
        survivor.update(PHYSICS_STEP, { x: dx * 0.65 / magnitude, z: dz * 0.65 / magnitude, analog: true }, 0);
        physics.sync([state], chunks);
        physics.step(PHYSICS_STEP);
      }
      const from = point(0, 0);
      const dx = state.x - from.x;
      const dz = state.z - from.z;
      assert.fail(`could not reach (${x}, ${z}) from (${dx * site.rightX + dz * site.rightZ}, ${dx * site.backX + dz * site.backZ}) at floor offset ${state.y - building.y}`);
    };
    try {
      walkTo(door + 1, 0.53);
      assert.ok(Math.abs(state.y - building.y) < 0.10);
      walkTo(2, 0.53);
      walkTo(2, 6.8);
      assert.ok(Math.abs(state.y - building.y - STOREY_HEIGHT) < 0.10);
      walkTo(2, 0.53);
      walkTo(door + 1, 0.53);
      walkTo(door + 1, -3);

      const closedWall = point(building.width - 0.55, -0.5);
      const wall = physics.world.castRay(new physics.RAPIER.Ray(
        physics.toPhysics(closedWall.x, building.y + 1, closedWall.z), { x: site.backX, y: 0, z: site.backZ },
      ), 1, true);
      assert.ok(wall, 'solid facade still blocks motion');
      const eye = point(building.width - 0.55, 1);
      const clipped = physics.cameraClearance({ ...eye, y: building.y + 1.45 },
        { x: -site.backX, y: 0, z: -site.backZ }, 4);
      assert.ok(clipped > 0.5 && clipped < 1, 'walking camera stays inside the facade');
      const stairEdge = { ...point(2.32, 3.4), y: building.y + STOREY_HEIGHT - 0.33 };
      const across = { x: site.rightX, y: 0, z: site.rightZ };
      const centerRay = physics.world.castRay(new physics.RAPIER.Ray(
        physics.toPhysics(stairEdge.x, stairEdge.y, stairEdge.z), across,
      ), 1.3, true);
      assert.equal(centerRay, null, 'the center line clears the underside of the stairwell edge');
      const edgeClearance = physics.cameraClearance(stairEdge, across, 1.3);
      assert.ok(edgeClearance > 0.1 && edgeClearance < 0.65, 'the camera volume catches the edge');
    } finally {
      physics.dispose();
    }
  });
}
