import * as THREE from 'three';
import { RANGE_CANS, rangeCanSpots, sitePoint } from '../shared/roadside-sites.js?v=roadside-11';

// Tin cans on the plank at every fuel station's practice range (the plank, barrels and shack are
// part of the station: rangeParts in src/roadside-sites.js). Near a range the cans become light
// physics bodies that a shot knocks spinning off the plank. Walking up to the plank sets them
// up again. Away from every range there are no cans and no bodies.

const NEAR = 70;
const FAR = 110;
const RESET_REACH = 2.4;
const CAN = { radius: 0.042, height: 0.15, mass: 0.05 };
const LABELS = [0xa8372c, 0x3f6e4a, 0xc9a640, 0xd8d2c2, 0x2f4f7a];

export function createShootingRanges({ scene, prepare = () => {}, onKnock = () => {} }) {
  const geometry = new THREE.CylinderGeometry(CAN.radius, CAN.radius, CAN.height, 10);
  const materials = LABELS.map(color => {
    const material = new THREE.MeshLambertMaterial({ color });
    prepare(material);
    return material;
  });
  let active = null;
  let physics = null;
  let removeActor = null;

  // Cans standing on the plank, as meshes, and (once physics is ready) as bodies.
  function spawn(site) {
    active = { site, cans: [], down: new Set() };
    rangeCanSpots(site).forEach((spot, i) => {
      const mesh = new THREE.Mesh(geometry, materials[i % materials.length]);
      const { x, z } = sitePoint(site, spot.along, spot.depth);
      const home = { x, y: spot.y + CAN.height / 2 + 0.002, z };
      mesh.position.set(home.x, home.y, home.z);
      scene.add(mesh);
      active.cans.push({ mesh, home, body: null, collider: null });
    });
    if (physics) addBodies();
  }

  function addBodies() {
    const { RAPIER, world } = physics;
    for (const can of active.cans) {
      const p = physics.toPhysics(can.home.x, can.home.y, can.home.z);
      // Standing cans are held in place (kinematic) until a shot hits them, so they never drift
      // or drop while the plank's collider streams in.
      can.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z)
        .setCcdEnabled(true).setLinearDamping(0.05).setAngularDamping(0.4).setCanSleep(true));
      can.collider = world.createCollider(RAPIER.ColliderDesc.cylinder(CAN.height / 2, CAN.radius)
        .setMass(CAN.mass).setFriction(0.5).setRestitution(0.25), can.body);
      can.loose = false;
    }
    removeActor = physics.addActor({
      // The physics origin moved: move the cans with it.
      rebase(shiftX, shiftZ) {
        for (const can of active?.cans ?? []) {
          const t = can.body.translation();
          can.body.setTranslation({ x: t.x - shiftX, y: t.y, z: t.z - shiftZ }, false);
        }
      },
    });
  }

  function removeBodies() {
    if (!active) return;
    for (const can of active.cans) {
      if (can.body) physics.world.removeRigidBody(can.body);
      can.body = can.collider = null;
    }
    removeActor?.();
    removeActor = null;
  }

  function despawn() {
    if (!active) return;
    removeBodies();
    for (const can of active.cans) scene.remove(can.mesh);
    active = null;
  }

  // Back on the plank, standing still.
  function setUp() {
    for (const can of active.cans) {
      can.mesh.position.set(can.home.x, can.home.y, can.home.z);
      can.mesh.quaternion.identity();
      if (can.body) {
        can.body.setTranslation(physics.toPhysics(can.home.x, can.home.y, can.home.z), false);
        can.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, false);
        can.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
        can.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
        can.body.setBodyType(physics.RAPIER.RigidBodyType.KinematicPositionBased, false);
        can.loose = false;
      }
    }
    active.down.clear();
  }

  return {
    // The physics world, once Rapier has loaded.
    attachPhysics(world) {
      physics = world;
      if (active) addBodies();
    },
    // `sites`: roadside stops near the player; `player`: where he stands, and whether on foot.
    update(sites, player) {
      const near = sites.filter(site => site.range).map(site => {
        const { x, z } = sitePoint(site, site.range.along, site.range.depth);
        return { site, distance: Math.hypot(x - player.x, z - player.z) };
      }).sort((a, b) => a.distance - b.distance)[0];
      if (active && (!near || near.site !== active.site || near.distance > FAR)) despawn();
      if (!active && near && near.distance < NEAR) spawn(near.site);
      if (!active) return;
      for (const [i, can] of active.cans.entries()) {
        if (!can.body || !can.loose) continue;
        const t = physics.toWorld(can.body.translation());
        const r = can.body.rotation();
        can.mesh.position.set(t.x, t.y, t.z);
        can.mesh.quaternion.set(r.x, r.y, r.z, r.w);
        // Knocked over or off the plank.
        const upright = 1 - 2 * (r.x * r.x + r.z * r.z);
        if (!active.down.has(i) && (t.y < can.home.y - 0.05 || upright < 0.5)) {
          active.down.add(i);
          onKnock(active.down.size, RANGE_CANS);
        }
      }
      // Walking up to the plank sets the cans up again.
      if (player.onFoot && active.down.size) {
        const { x, z } = sitePoint(active.site, active.site.range.along, active.site.range.depth);
        if (Math.hypot(player.x - x, player.z - z) < RESET_REACH) setUp();
      }
    },
    // A shot hit `collider` at `hit` travelling along `direction`. True when it was a can.
    hit(collider, hit, direction, power) {
      const can = active?.cans.find(candidate => candidate.collider === collider);
      if (!can) return false;
      if (!can.loose) {
        can.body.setBodyType(physics.RAPIER.RigidBodyType.Dynamic, true);
        can.loose = true;
      }
      can.body.wakeUp();
      const impulse = 0.055 * power;
      can.body.applyImpulseAtPoint({ x: direction.x * impulse, y: direction.y * impulse + 0.02 * power, z: direction.z * impulse },
        physics.toPhysics(hit.x, hit.y, hit.z), true);
      return true;
    },
    // How many cans are down at the range he is at.
    get down() {
      return active?.down.size ?? 0;
    },
    // For tests and the debug view: the cans' world positions.
    get cans() {
      return active?.cans.map(can => [...can.mesh.position.toArray(), ...can.mesh.quaternion.toArray()].map(v => +v.toFixed(3))) ?? [];
    },
  };
}
