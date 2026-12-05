import { Color, MeshBasicNodeMaterial, MeshLambertNodeMaterial, PointsNodeMaterial } from 'three/webgpu';
import {
  Fn, If, attribute, cameraPosition, cameraWorldMatrix, normalView, positionLocal,
  positionWorld, output, modelWorldMatrix, modelViewMatrix, modelViewProjection, screenCoordinate, uniform, uv,
  texture, float, vec2, vec3, vec4, mix, smoothstep, step, sin, asin, atan, mod,
} from 'three/tsl';
import { sharedModule } from './shared.js?v=gpu-driven-1';

const { REGION_SIZE, ROAD_HALF_WIDTH, ROAD_SHOULDER } = await sharedModule('terrain.js');

function live(source) {
  return uniform(source.value).onRenderUpdate(() => source.value);
}

const distanceXZ = () => positionWorld.xz.distance(cameraPosition.xz);
const pixelNoise = () => screenCoordinate.xy.dot(vec2(0.06711056, 0.00583715)).fract().mul(52.9829189).fract();
const haze = distance => distance.sub(250).max(0).div(-7000).exp().oneMinus();
const rawColor = (r, g, b) => vec3(r, g, b);

export function createTerrainMaterials(seed, drawDistance, horizonColor, region, roads = 'detailed') {
  const limit = live(drawDistance);
  const horizon = uniform(horizonColor);
  const detailedRoads = uniform(roads === 'detailed' ? 1 : 0);
  function create(coarse) {
    const material = new MeshLambertNodeMaterial();
    material.userData.experimentalCoarse = coarse;
    const road = attribute('roadCoordinates', 'vec4');
    const city = attribute('cityRoad', 'vec4');
    const horizonHeight = attribute('horizon', 'vec4').x;
    material.positionNode = Fn(() => {
      const world = modelWorldMatrix.mul(vec4(positionLocal, 1)).xz;
      const distance = world.distance(cameraPosition.xz);
      const width = limit.mul(0.07).max(96);
      const morph = smoothstep(limit.sub(width), limit.sub(width.mul(0.3)), distance);
      return vec3(positionLocal.x, mix(positionLocal.y, horizonHeight, morph), positionLocal.z);
    })();
    material.maskNode = distanceXZ().lessThanEqual(limit);
    material.colorNode = Fn(() => {
      const offset = road.xy.div(REGION_SIZE).round().mul(REGION_SIZE).sub(road.xy).negate();
      const axes = offset.abs();
      const edges = mix(vec2(10000), axes, step(0.5, road.zw));
      const northSouth = edges.x.lessThan(edges.y);
      const useCity = city.y.lessThan(1000)
        .and(city.y.abs().sub(city.z.sub(ROAD_HALF_WIDTH)).lessThan(edges.x.min(edges.y)));
      const across = useCity.select(city.y, northSouth.select(offset.x, offset.y));
      const along = useCity.select(city.x, northSouth.select(road.y, road.x));
      const half = useCity.select(city.z, float(ROAD_HALF_WIDTH));
      const edge = across.abs();
      const ground = attribute('color', 'vec3');
      const color = ground.toVar();
      // Most terrain fragments are nowhere near a road.
      If(useCity.or(edges.x.min(edges.y).lessThan(9999)).and(edge.lessThan(half.add(ROAD_SHOULDER))), () => {
        const shoulder = smoothstep(half, half.add(ROAD_SHOULDER), edge).oneMinus();
        const asphalt = smoothstep(half.sub(0.28), half.add(0.32), edge).oneMinus();
        const fade = smoothstep(95, 450, distanceXZ()).oneMinus();
        const curb = smoothstep(0.045, 0.19, edge.sub(half.sub(0.58)).abs()).oneMinus()
          .mul(fade).mul(detailedRoads);
        const dash = mod(along, 9);
        const stripe = smoothstep(0.055, 0.19, edge).oneMinus()
          .mul(smoothstep(2.6, 2.85, dash)).mul(smoothstep(6.55, 6.8, dash).oneMinus())
          .mul(fade).mul(useCity.select(step(0, city.w), float(1)));
        const sand = ground.mul(shoulder.mul(-0.07).add(1));
        const paint = mix(mix(rawColor(0.142, 0.136, 0.126), rawColor(0.50, 0.48, 0.43), curb),
          rawColor(0.56, 0.41, 0.085), stripe);
        color.assign(mix(sand, paint, asphalt));
      });
      return color;
    })();
    // Apply aerial perspective after the normal Lambert lighting.
    material.outputNode = vec4(mix(output.rgb, horizon, haze(distanceXZ())), output.a);
    return material;
  }
  return {
    detailed: create(false), coarse: create(true),
    setRoads(next) { detailedRoads.value = Number(next === 'detailed'); },
  };
}

export function createWaterMaterial(drawDistance, river) {
  const material = new MeshLambertNodeMaterial();
  const base = uniform(new Color(0x4e766a));
  const limit = live(drawDistance);
  material.maskNode = pixelNoise().greaterThanEqual(smoothstep(limit.mul(0.73), limit, distanceXZ()));
  material.colorNode = Fn(() => {
    const xz = positionWorld.xz;
    const ripple = sin(xz.y.mul(1.3).add(sin(xz.x.mul(0.51)))).mul(sin(xz.x.mul(0.42).sub(xz.y.mul(0.27))));
    const reservoir = base.mul(ripple.mul(0.055).add(1));
    if (!river) return reservoir;
    const path = attribute('riverProfile', 'vec4');
    const profile = attribute('riverSurface', 'vec4');
    const clock = live(river.flowClock);
    const deep = smoothstep(0.08, 2.8, path.z.mul(smoothstep(0.25, 1, path.y.abs()).oneMinus()));
    const downstream = path.x.sub(clock.mul(1.65));
    const waves = sin(downstream.mul(0.62).add(path.y.mul(14)))
      .mul(sin(downstream.mul(0.23).sub(path.y.mul(23))));
    const reach = smoothstep(110, 460, distanceXZ()).oneMinus();
    const riffle = smoothstep(0.45, 0.92, waves).mul(path.w).mul(reach);
    const channel = mix(rawColor(0.13, 0.14, 0.10), rawColor(0.026, 0.105, 0.095), deep)
      .add(rawColor(0.064, 0.078, 0.073).mul(riffle));
    const curtain = sin(path.x.mul(2.6).sub(clock.mul(5.5)).add(sin(path.y.mul(52))));
    const foam = profile.z.mul(0.55).add(profile.w.mul(curtain.mul(0.22).add(0.46)))
      .mul(smoothstep(0.70, 1.12, path.y.abs()).oneMinus()).clamp(0, 1);
    return mix(mix(reservoir, channel, profile.x), rawColor(0.60, 0.73, 0.72), foam);
  })();
  return material;
}

const hash = p => sin(p.dot(vec2(127.1, 311.7))).mul(43758.5453).fract();

function sky(material, values, deferred) {
  const direction = positionLocal.normalize();
  const altitude = direction.y.max(0);
  const night = live(values.night);
  const cover = live(values.cloudCover);
  const drift = live(values.drift);
  const toSun = direction.dot(live(values.sunDirection));
  const cloudPattern = texture(values.cloudPattern.value);
  material.colorNode = Fn(() => {
    const color = mix(live(values.horizon), live(values.zenith), altitude.pow(0.52)).toVar();
    color.addAssign(rawColor(1, 0.48, 0.17).mul(toSun.max(0).pow(12)).mul(0.16).mul(night.oneMinus()));
    color.addAssign(rawColor(1.4, 1.03, 0.66).mul(smoothstep(0.99954, 0.99977, toSun)));
    color.addAssign(rawColor(0.65, 0.74, 1).mul(smoothstep(0.99972, 0.99986, toSun.negate())).mul(night));
    If(night.greaterThan(0), () => {
      const grid = vec2(atan(direction.z, direction.x).div(Math.PI * 2), asin(direction.y.clamp(-1, 1)).div(Math.PI))
        .mul(vec2(425, 225));
      const cell = grid.floor();
      const center = vec2(hash(cell.add(13.2)), hash(cell.add(27.3))).mul(0.52).add(0.24);
      const stars = step(0.965, hash(cell)).mul(smoothstep(0.055, 0.24, grid.fract().distance(center)).oneMinus())
        .mul(hash(cell.add(4.6))).mul(night).mul(cover.z.mul(0.98).oneMinus()).mul(smoothstep(0.02, 0.22, altitude));
      color.addAssign(rawColor(0.58, 0.71, 1).mul(stars));
    });
    If(cover.x.add(cover.y).add(cover.z).greaterThan(0), () => {
      const p = direction.xz.div(altitude.add(0.14));
      const low = cloudPattern.sample(p.mul(0.55).add(drift)).rgb;
      const wisps = cloudPattern.sample(p.mul(vec2(0.35, 1.28)).add(drift.mul(0.72))).g;
      const cumulus = smoothstep(0.57, 0.70, low.r).mul(cover.x);
      const cirrus = smoothstep(0.47, 0.80, wisps).mul(cover.y);
      const sheet = mix(0.89, 1, low.b).mul(cover.z);
      const coverage = cumulus.oneMinus().mul(cirrus.oneMinus()).mul(sheet.oneMinus()).oneMinus();
      const light = mix(0.64, 1.06, low.b).add(toSun.max(0).pow(9).mul(0.18));
      color.assign(mix(color, live(values.cloudLight).mul(light), coverage.mul(smoothstep(0.005, 0.13, altitude))));
    });
    return color;
  })();
  if (deferred) {
    const clip = modelViewProjection;
    material.vertexNode = vec4(clip.xy, clip.w, clip.w);
  }
}

// Each signature identifies a ShaderMaterial in the shared src modules. The original modules
// continue to own geometry, simulation and uniforms. Both new backends use these same nodes.
export function createShaderMaterial({ uniforms, vertexShader, ...settings }) {
  delete settings.fragmentShader;
  let material = new MeshBasicNodeMaterial(settings);
  if ('zenith' in uniforms) {
    sky(material, uniforms, vertexShader.includes('gl_Position.z ='));
  } else if ('power' in uniforms && vertexShader.includes('attribute float live')) {
    const halo = smoothstep(0, 0.5, uv().sub(0.5).length()).oneMinus();
    material.colorNode = rawColor(1, 0.74, 0.41);
    material.opacityNode = halo.pow(2).mul(live(uniforms.power)).mul(0.53).mul(attribute('live', 'float').oneMinus());
  } else if ('power' in uniforms) {
    material = new PointsNodeMaterial(settings);
    material.colorNode = rawColor(1, 0.73, 0.36);
    material.opacityNode = live(uniforms.power);
  } else if ('clock' in uniforms) {
    material = new PointsNodeMaterial(settings);
    const phase = attribute('phase', 'float');
    const skew = phase.mul(31.618).fract();
    const age = phase.add(live(uniforms.clock).div(skew.mul(2.1).add(2.8))).fract();
    const heading = live(uniforms.heading);
    const scale = live(uniforms.scale);
    const cross = skew.sub(0.5).mul(live(uniforms.width).add(age.mul(scale).mul(18)));
    const drift = heading.mul(age.mul(scale).mul(25)).add(vec2(heading.y.negate(), heading.x).mul(cross));
    material.positionNode = vec3(drift.x, skew.mul(13).add(8).mul(age).add(1).mul(scale), drift.y);
    material.colorNode = rawColor(0.59, 0.70, 0.71);
    material.opacityNode = smoothstep(0, 0.14, age).mul(smoothstep(0.3, 1, age).oneMinus()).mul(0.36);
  } else if ('strength' in uniforms) {
    const view = modelViewMatrix.mul(vec4(positionLocal, 1)).xyz;
    const edge = normalView.dot(view.negate().normalize()).abs();
    material.colorNode = rawColor(0.85, 0.90, 1).mul(uv().y.pow(2.2)).mul(edge.pow(2)).mul(live(uniforms.strength));
  } else if ('daylight' in uniforms) {
    const place = attribute('place', 'vec4');
    const tint = attribute('tint', 'vec4');
    const right = cameraWorldMatrix.element(0).xyz;
    const up = cameraWorldMatrix.element(1).xyz;
    material.positionNode = place.xyz.add(right.mul(positionLocal.x).add(up.mul(positionLocal.y)).mul(place.w));
    material.colorNode = tint.rgb.mul(live(uniforms.daylight)).mul(positionLocal.y.mul(0.18).add(0.82));
    material.opacityNode = tint.a.mul(smoothstep(0.15, 1, positionLocal.xy.length()).oneMinus());
  } else if ('roadLife' in uniforms) {
    const mark = attribute('mark', 'vec4');
    const tread = attribute('tread', 'vec2');
    const loose = mark.z.greaterThan(0.5);
    const life = loose.select(live(uniforms.looseLife), live(uniforms.roadLife));
    const age = live(uniforms.time).sub(mark.x);
    const strength = mark.y.mul(smoothstep(life.mul(0.45), life, age).oneMinus()).mul(step(0, age));
    const edge = smoothstep(0.62, 1, tread.x.abs()).oneMinus();
    const streaks = sin(tread.x.mul(19)).mul(0.25).add(0.75);
    const blocks = step(0.5, tread.y.mul(4.5).add(step(0, tread.x).mul(0.5)).fract()).mul(0.38).add(0.62);
    material.colorNode = mix(vec3(1), loose.select(rawColor(0.6, 0.53, 0.45), rawColor(0.16, 0.16, 0.17)),
      strength.mul(edge).mul(loose.select(blocks, streaks)).clamp(0, 1));
  } else {
    material.visible = false;
    console.warn('Experimental renderer skipped a custom shader without a node material', Object.keys(uniforms));
  }
  material.uniforms = uniforms;
  return material;
}
