import * as THREE from 'three';

// What a shot looks like: a muzzle flash (a glow and a star of flame along the barrel, shown for
// at least two frames so it is never missed), a wisp of smoke, a brass case flicked out to the
// right, and where the bullet lands a puff of dust (on the ground or a wall) or a few sparks (on
// metal, a red spray on a dog). Small pools of sprites and meshes, reused.

function softDot() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.4, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

// A tongue of flame: bright at the base, tapering out along the barrel (the texture's +Y).
function flameTexture() {
  const width = 32, height = 64;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    const along = 1 - y / height;
    for (let x = 0; x < width; x++) {
      const across = Math.abs(x + 0.5 - width / 2) / (width / 2);
      const edge = 0.95 * (1 - along) ** 0.7 + 0.05;
      const alpha = Math.max(0, 1 - across / edge) ** 1.5 * Math.min(1, along * 6);
      const i = (y * width + x) * 4;
      image.data.set([255, 255, 255, Math.round(255 * alpha)], i);
    }
  }
  context.putImageData(image, 0, 0);
  return new THREE.CanvasTexture(canvas);
}

const GRAVITY = 9.8;

export function createShotEffects(scene) {
  const texture = softDot();
  // The flame: two crossed quads along the barrel, plus a short side burst.
  const flameMaterial = new THREE.MeshBasicMaterial({ map: flameTexture(), color: 0xffb860, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const flameQuad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const flame = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const quad = new THREE.Mesh(flameQuad, flameMaterial);
    quad.rotation.y = i * Math.PI / 2;
    flame.add(quad);
  }
  const burst = new THREE.Mesh(flameQuad, flameMaterial);
  burst.rotation.z = Math.PI / 2;
  burst.position.y = 0.15;
  flame.add(burst);
  flame.visible = false;
  flame.renderOrder = 3;
  scene.add(flame);
  const flash = { age: 0, frames: 0 };
  const upY = new THREE.Vector3(0, 1, 0);
  // Spent brass cases.
  const caseMaterial = new THREE.MeshLambertMaterial({ color: 0xc49a4a });
  const caseGeometry = new THREE.CylinderGeometry(0.0055, 0.0055, 1, 6);
  const cases = Array.from({ length: 8 }, () => {
    const mesh = new THREE.Mesh(caseGeometry, caseMaterial);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, velocity: new THREE.Vector3(), spin: new THREE.Vector3(), age: 0, ground: 0, bounced: false };
  });
  let nextCase = 0;
  // Dropped magazines: copies that fall, bounce once and lie in the dust for a while.
  const magazines = [];
  const pool = [];
  for (let i = 0; i < 12; i++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
    sprite.visible = false;
    sprite.renderOrder = 2;
    scene.add(sprite);
    pool.push({ sprite, age: 0, life: 0, grow: 0, size: 0, rise: 0, fade: 1 });
  }
  let next = 0;
  function emit(position, { color, additive = false, size, grow, life, rise = 0, opacity = 1 }) {
    const effect = pool[next];
    next = (next + 1) % pool.length;
    const { sprite } = effect;
    sprite.material.color.setHex(color);
    sprite.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    sprite.material.opacity = opacity;
    sprite.position.copy(position);
    sprite.scale.setScalar(size);
    sprite.visible = true;
    Object.assign(effect, { age: 0, life, grow, size, rise, fade: opacity });
  }

  return {
    // `direction`: the way the barrel points (unit vector).
    muzzle(position, rifle, direction = null) {
      emit(position, { color: 0xffc070, additive: true, size: rifle ? 0.42 : 0.3, grow: 0.4, life: 0.07 });
      emit(position, { color: 0xbdb3a0, size: 0.14, grow: 1.4, life: 0.8, rise: 0.35, opacity: 0.3 });
      if (direction) {
        flame.position.copy(position);
        flame.quaternion.setFromUnitVectors(upY, direction);
        flame.rotateY(Math.random() * Math.PI);
        const length = (rifle ? 0.34 : 0.2) * (0.8 + Math.random() * 0.4);
        flame.scale.set(length * 0.55, length, length * 0.55);
        flame.visible = true;
        Object.assign(flash, { age: 0, frames: 0 });
      }
    },
    // An empty magazine let fall from the gun: `magazine` is the gun's own, posed in the world.
    dropMagazine(magazine, ground) {
      if (magazines.length >= 4) scene.remove(magazines.shift().mesh);
      // A copy turning about its own middle: an outer group at the magazine's centre, holding
      // the copy where the gun's magazine is.
      magazine.updateWorldMatrix(true, true);
      const centre = new THREE.Box3().setFromObject(magazine).getCenter(new THREE.Vector3());
      const mesh = new THREE.Group();
      const inner = magazine.clone();
      inner.visible = true;
      magazine.matrixWorld.decompose(inner.position, mesh.quaternion, inner.scale);
      mesh.position.copy(centre);
      inner.position.sub(centre).applyQuaternion(mesh.quaternion.clone().invert());
      mesh.add(inner);
      scene.add(mesh);
      const drop = { mesh, velocity: new THREE.Vector3((Math.random() - 0.5) * 0.3, -0.4, (Math.random() - 0.5) * 0.3),
        spin: new THREE.Vector3(Math.random() * 6 - 3, 0, Math.random() * 6 - 3), age: 0, ground: ground + 0.014, bounced: false };
      magazines.push(drop);
    },
    // A spent case from `port`, flicked out along `right` and a little up and back.
    eject(port, right, back, ground, rifle) {
      const shell = cases[nextCase];
      nextCase = (nextCase + 1) % cases.length;
      shell.mesh.position.copy(port);
      shell.mesh.scale.set(1, rifle ? 0.05 : 0.02, 1);
      shell.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      shell.velocity.copy(right).multiplyScalar(1.6 + Math.random() * 0.8)
        .addScaledVector(back, 0.3 + Math.random() * 0.5);
      shell.velocity.y += 1.2 + Math.random() * 0.8;
      shell.spin.set(Math.random() * 30 - 15, Math.random() * 30 - 15, Math.random() * 30 - 15);
      Object.assign(shell, { age: 0, ground, bounced: false });
      shell.mesh.visible = true;
    },
    // `surface`: 'dirt' (ground and walls) or 'metal'.
    impact(position, surface) {
      if (surface === 'blood') {
        emit(position, { color: 0x5a1610, size: 0.12, grow: 0.7, life: 0.35, rise: -0.3, opacity: 0.85 });
        emit(position, { color: 0x7a2a1c, size: 0.08, grow: 1.2, life: 0.5, rise: 0.1, opacity: 0.5 });
      } else if (surface === 'metal') {
        emit(position, { color: 0xffd9a0, additive: true, size: 0.12, grow: 0.3, life: 0.08 });
        emit(position, { color: 0x9a9384, size: 0.1, grow: 0.6, life: 0.35, rise: 0.2, opacity: 0.5 });
      } else {
        emit(position, { color: 0xa48d6c, size: 0.25, grow: 1.6, life: 0.9, rise: 0.35, opacity: 0.8 });
        emit(position, { color: 0x8c785c, size: 0.12, grow: 0.8, life: 0.5, rise: 0.8, opacity: 0.7 });
      }
    },
    update(delta) {
      if (flame.visible) {
        flash.age += delta;
        flash.frames++;
        if (flash.frames > 2 && flash.age > 0.04) flame.visible = false;
        else flameMaterial.opacity = flash.frames > 1 ? 0.55 : 1;
      }
      for (let i = magazines.length - 1; i >= 0; i--) {
        const drop = magazines[i];
        drop.age += delta;
        if (drop.age > 40) {
          scene.remove(drop.mesh);
          magazines.splice(i, 1);
          continue;
        }
        const { mesh, velocity, spin } = drop;
        if (velocity.lengthSq() === 0) continue;
        velocity.y -= GRAVITY * delta;
        mesh.position.addScaledVector(velocity, delta);
        mesh.rotation.x += spin.x * delta;
        mesh.rotation.z += spin.z * delta;
        if (mesh.position.y < drop.ground) {
          mesh.position.y = drop.ground;
          if (drop.bounced) {
            // Flat on its side in the dust.
            velocity.set(0, 0, 0);
            mesh.rotation.set(0, mesh.rotation.y, Math.PI / 2);
          } else {
            velocity.set(velocity.x * 0.4, -velocity.y * 0.25, velocity.z * 0.4);
            drop.bounced = true;
          }
        }
      }
      for (const shell of cases) {
        if (!shell.mesh.visible) continue;
        shell.age += delta;
        if (shell.age > 2.5) {
          shell.mesh.visible = false;
          continue;
        }
        const { mesh, velocity, spin } = shell;
        if (velocity.lengthSq() === 0) continue;
        velocity.y -= GRAVITY * delta;
        mesh.position.addScaledVector(velocity, delta);
        mesh.rotation.x += spin.x * delta;
        mesh.rotation.y += spin.y * delta;
        mesh.rotation.z += spin.z * delta;
        if (mesh.position.y < shell.ground + 0.006) {
          mesh.position.y = shell.ground + 0.006;
          if (shell.bounced || velocity.y > -0.6) {
            // At rest on its side.
            velocity.set(0, 0, 0);
            mesh.rotation.set(Math.PI / 2, 0, mesh.rotation.z);
          } else {
            velocity.set(velocity.x * 0.35, -velocity.y * 0.3, velocity.z * 0.35);
            spin.multiplyScalar(0.4);
            shell.bounced = true;
          }
        }
      }
      for (const effect of pool) {
        if (!effect.sprite.visible) continue;
        effect.age += delta;
        const t = effect.age / effect.life;
        if (t >= 1) {
          effect.sprite.visible = false;
          continue;
        }
        effect.sprite.scale.setScalar(effect.size * (1 + effect.grow * t));
        effect.sprite.position.y += effect.rise * delta;
        effect.sprite.material.opacity = effect.fade * (1 - t) * (1 - t);
      }
    },
  };
}
