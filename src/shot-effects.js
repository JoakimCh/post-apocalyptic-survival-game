import * as THREE from 'three';

// What a shot looks like: a brief muzzle flash, and where it lands a puff of dust (on the ground or
// a wall) or a few sparks (on metal). A small pool of sprites, reused.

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

export function createShotEffects(scene) {
  const texture = softDot();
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
    muzzle(position, rifle) {
      emit(position, { color: 0xffc070, additive: true, size: rifle ? 0.5 : 0.35, grow: 0.5, life: 0.06 });
      emit(position, { color: 0xbdb3a0, size: 0.18, grow: 0.9, life: 0.5, rise: 0.4, opacity: 0.35 });
    },
    // `surface`: 'dirt' (ground and walls) or 'metal'.
    impact(position, surface) {
      if (surface === 'metal') {
        emit(position, { color: 0xffd9a0, additive: true, size: 0.12, grow: 0.3, life: 0.08 });
        emit(position, { color: 0x9a9384, size: 0.1, grow: 0.6, life: 0.35, rise: 0.2, opacity: 0.5 });
      } else {
        emit(position, { color: 0xa48d6c, size: 0.25, grow: 1.6, life: 0.9, rise: 0.35, opacity: 0.8 });
        emit(position, { color: 0x8c785c, size: 0.12, grow: 0.8, life: 0.5, rise: 0.8, opacity: 0.7 });
      }
    },
    update(delta) {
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
