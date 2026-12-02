import * as THREE from 'three';
import { WALL } from './modular-building.js?v=city-lighting-lab-4';
import { roadsideBuildingHeight } from './roadside-sites.js?v=city-lighting-lab-4';

const CEILING_LAMP_SLOTS = 2;

export function configureDinerLighting(lighting, gallery, fixtures) {
  const site = gallery.buildings.find(site => site.buildings[0].type === 'diner');
  if (!site) return;

  const building = site.buildings[0];
  const x = site.x - gallery.x;
  const z = site.z - gallery.z;
  const y = building.y - gallery.y;
  const street = fixtures.filter(lamp => lamp.kind === 'street').reduce((nearest, lamp) => {
    const distance = Math.hypot(lamp.x - x, lamp.z - z);
    return !nearest || distance < nearest.distance ? { lamp, distance } : nearest;
  }, null);
  // A missing lamp gets zero range, which the shader treats as no light.
  const local = lamp => {
    if (!lamp) return new THREE.Vector4(0, 0, 0, 0);
    return new THREE.Vector4(
      (lamp.x - x) * site.rightX, lamp.y - y - 0.11, (lamp.z - z) * site.backZ, lamp.range,
    );
  };
  const lamps = fixtures.filter(lamp => lamp.site === site);
  const ceiling = lamps.filter(lamp => lamp.kind === 'ceiling');
  // The shader reads exactly CEILING_LAMP_SLOTS lamps, so pad or trim and say so if the count changes.
  if (ceiling.length !== CEILING_LAMP_SLOTS) {
    console.warn(`Diner has ${ceiling.length} ceiling lamps; the shader reads ${CEILING_LAMP_SLOTS}.`);
  }
  const ceilingLamps = Array.from({ length: CEILING_LAMP_SLOTS }, (_, i) => local(ceiling[i]));
  lighting.uniforms = {
    dinerLightPower: lighting.power,
    dinerCeilingLamps: { value: ceilingLamps },
    dinerEntryLamp: { value: local(lamps.find(lamp => lamp.kind === 'entrance')) },
    dinerStreetLamp: { value: local(street?.lamp) },
    dinerFloorY: { value: building.y },
    dinerRoom: { value: new THREE.Vector3(building.width / 2, roadsideBuildingHeight(building), building.length) },
    dinerWallInset: { value: WALL / 2 - 0.003 },
  };
}

export function applyDinerLighting(material, uniforms) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      uniform float dinerFloorY;
      varying vec3 dinerPoint;
      varying vec3 dinerNormal;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      mat3 boxAxes = mat3(instanceMatrix);
      vec3 scaleSquared = vec3(dot(boxAxes[0], boxAxes[0]), dot(boxAxes[1], boxAxes[1]), dot(boxAxes[2], boxAxes[2]));
      dinerNormal = normalize(boxAxes * (normal / scaleSquared));
      dinerPoint = (instanceMatrix * vec4(position, 1.0)).xyz - vec3(0.0, dinerFloorY, 0.0);
    `);
    shader.fragmentShader = `
      uniform float dinerLightPower;
      uniform vec4 dinerCeilingLamps[${CEILING_LAMP_SLOTS}];
      uniform vec4 dinerEntryLamp;
      uniform vec4 dinerStreetLamp;
      uniform vec3 dinerRoom;
      uniform float dinerWallInset;
      varying vec3 dinerPoint;
      varying vec3 dinerNormal;
      float dinerLamp(vec4 lamp, vec3 faceNormal) {
        vec3 offset = lamp.xyz - dinerPoint;
        float distanceSquared = dot(offset, offset);
        float fade = lamp.w > 0.0 ? max(0.0, 1.0 - distanceSquared / (lamp.w * lamp.w)) : 0.0;
        float facing = max(0.0, dot(faceNormal, offset) * inversesqrt(max(distanceSquared, 0.01)));
        return facing * fade * fade / (1.0 + 0.055 * distanceSquared);
      }
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      if (dinerLightPower > 0.0) {
        vec3 faceNormal = normalize(dinerNormal);
        float strength = 0.0;
        // Restrict ceiling light to the room, including the inside faces of the walls.
        if (abs(dinerPoint.x) <= dinerRoom.x - dinerWallInset &&
            dinerPoint.z >= dinerWallInset && dinerPoint.z <= dinerRoom.z - dinerWallInset &&
            dinerPoint.y >= -0.003 && dinerPoint.y < dinerRoom.y) {
          strength = 1.45 * (dinerLamp(dinerCeilingLamps[0], faceNormal) + dinerLamp(dinerCeilingLamps[1], faceNormal));
        } else if (dinerPoint.z < dinerWallInset) {
          strength = 0.9 * dinerLamp(dinerEntryLamp, faceNormal) + 1.25 * dinerLamp(dinerStreetLamp, faceNormal);
        }
        outgoingLight += diffuseColor.rgb * vec3(1.0, 0.75, 0.43) * strength * dinerLightPower;
      }
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey = () => 'diner-surface-lighting';
  return material;
}
