import {
  BufferGeometry, Frustum, IndirectStorageBufferAttribute, Matrix4, Mesh, MeshLambertNodeMaterial,
  StorageBufferAttribute, Vector2, Vector4,
} from 'three/webgpu';
import {
  Fn, If, Loop, atomicAdd, atomicStore, attribute, instanceIndex, normalLocal, positionLocal,
  smoothstep, storage, transformNormalToView, uint, uniform, uniformArray, varying, vec3,
} from 'three/tsl';
import { activeRenderer, framePasses, performanceStats } from './renderer.js?v=gpu-driven-1';
import { PlantPool, VECTORS_PER_PLANT } from './gpu-plant-pool.js?v=gpu-driven-1';
import { sharedModule } from './shared.js?v=gpu-driven-1';

const [
  { BUSH, CACTUS, DEADWOOD, GRASS, LEAFY_TREE, PLANT_GROUPS, PLANT_VARIANTS, ROCK, SHADOW,
    SNAG, SUCCULENT, plantGroup, plantGroupInfo },
  { rockShape, createVegetation: createCpuVegetation },
  { CHUNK_SIZE }, { cactusShape, plantShape }, { tubeGeometry }, { leafyGeometry },
  { deadwoodGeometry, succulentGeometry }, { DEFAULT_OBJECT_DISTANCE },
] = await Promise.all(['vegetation-data.js', 'vegetation.js', 'terrain.js', 'vegetation-shapes.js',
  'plant-mesh.js', 'leafy-plants.js', 'desert-plants.js', 'explorer-url.js']
  .map(name => sharedModule(name, name === 'vegetation.js')));

const BATCHES = PLANT_GROUPS * PLANT_VARIANTS;
const COMMAND_WORDS = 5; // An indexed indirect command. Non-indexed draws use its first four words.
const batchId = (kind, lod, variant) => plantGroup(kind, lod) * PLANT_VARIANTS + variant;
const leafy = kind => kind === BUSH || kind === LEAFY_TREE;

function plantGeometry(seed, kind, variant, lod) {
  if (kind === ROCK) return rockShape(seed, variant, lod === 0 ? 1 : 0);
  if (leafy(kind)) return leafyGeometry(seed, variant, kind === LEAFY_TREE, lod);
  if (kind === SUCCULENT) return succulentGeometry(seed, variant, lod);
  if (kind === DEADWOOD) return deadwoodGeometry(seed, variant, lod);
  return tubeGeometry(kind === CACTUS ? cactusShape(variant) : plantShape(seed, variant, kind === SNAG), lod);
}

function plantMaterial(batch, source, visible, offset, windTime, windStrength) {
  const material = new MeshLambertNodeMaterial();
  const index = visible.element(offset.add(instanceIndex)).mul(VECTORS_PER_PLANT);
  const root = source.element(index).xyz;
  const axisX = source.element(index.add(1)).xyz;
  const axisY = source.element(index.add(2)).xyz;
  const axisZ = source.element(index.add(3)).xyz;
  const tint = varying(source.element(index.add(4)).rgb);
  const painted = leafy(batch.kind) || batch.kind === SUCCULENT || batch.kind === DEADWOOD;
  const base = painted ? attribute('color', 'vec3').mul(tint) : tint;
  material.colorNode = base.mul(smoothstep(-0.2, batch.kind === ROCK ? 0.3 : 0.7,
    varying(attribute('position', 'vec3').y)).mul(0.42).add(0.58));
  material.positionNode = Fn(() => {
    const position = positionLocal.toVar();
    if (leafy(batch.kind) || batch.kind === 0) {
      const height = position.y.clamp(0, 1.6);
      const gust = root.x.mul(0.11).add(root.z.mul(0.05)).sub(windTime.mul(1.6)).sin();
      const bend = height.pow(2).mul(gust.mul(0.045).add(0.018)).mul(windStrength);
      position.x.addAssign(bend);
      position.z.addAssign(bend.mul(0.55));
    }
    return root.add(axisX.mul(position.x)).add(axisY.mul(position.y)).add(axisZ.mul(position.z));
  })();
  const transformed = axisX.mul(normalLocal.x.div(axisX.dot(axisX)))
    .add(axisY.mul(normalLocal.y.div(axisY.dot(axisY))))
    .add(axisZ.mul(normalLocal.z.div(axisZ.dot(axisZ))));
  material.normalNode = varying(transformNormalToView(transformed)).normalize();
  return material;
}

export function createGpuVegetation(seed, scene, options) {
  const pool = new PlantPool();
  const cpu = createCpuVegetation(seed, scene, options);
  const cpuChunks = new WeakMap();
  const candidates = new Set();
  const familyCounts = new Uint32Array(10 * PLANT_VARIANTS);
  const familyCapacity = new Uint32Array(familyCounts.length);
  const familyRadii = new Float32Array(familyCounts.length);
  const offsets = new Uint32Array(BATCHES);
  const sourceCount = uniform(0, 'uint');
  const reach = uniform(0);
  const eye = uniform('vec3');
  const pixelsPerRadian = uniform(1);
  const outputSize = new Vector2();
  let previousPixelScale = 0;
  const planes = Array.from({ length: 6 }, () => new Vector4());
  const frustumPlanes = uniformArray(planes, 'vec4');
  const frustum = new Frustum();
  const projection = new Matrix4();
  const previousProjection = new Matrix4();
  const windTime = uniform(0);
  const windStrength = uniform(1);
  let kernels;
  let input;
  let commands;
  let indices;
  let currentOffsets;
  let requiredIndices = 0;
  let dirty = true;
  let foliage = 'simple';

  const batches = Array.from({ length: BATCHES }, (_, id) => {
    const { kind, lod } = plantGroupInfo(Math.floor(id / PLANT_VARIANTS));
    if (kind === SHADOW || kind === GRASS) return null;
    const variant = id % PLANT_VARIANTS;
    const family = kind * PLANT_VARIANTS + variant;
    const shape = plantGeometry(seed, kind, variant, lod);
    shape.computeBoundingSphere();
    const { center, radius } = shape.boundingSphere;
    familyRadii[family] = Math.max(familyRadii[family], (center.length() + radius) * 1.22);
    return { id, kind, family, shape, offset: uniform(0, 'uint'), mesh: null };
  }).filter(Boolean);

  function describe(entry) {
    const { kind, lod, variant } = entry;
    const family = kind * PLANT_VARIANTS + variant;
    return {
      family, radius: familyRadii[family],
      batches: [0, 1, 2].map(level => batchId(kind, Math.max(lod, level), variant)),
    };
  }

  function rebuild() {
    for (const kernel of kernels ?? []) kernel.dispose();
    input?.dispose();
    commands?.dispose();
    indices?.dispose();
    currentOffsets?.dispose();

    input = new StorageBufferAttribute(pool.data, 4);
    // Allow three LOD lists per family and headroom for rounded family capacities.
    const plantCapacity = pool.data.length / (VECTORS_PER_PLANT * 4);
    const listCapacity = Math.max(requiredIndices * 2, 6 * plantCapacity + BATCHES * 32);
    indices = new StorageBufferAttribute(new Uint32Array(listCapacity), 1);
    currentOffsets = new StorageBufferAttribute(offsets.slice(), 1);
    const draw = new Uint32Array(BATCHES * COMMAND_WORDS);
    for (const batch of batches) draw[batch.id * COMMAND_WORDS] = batch.shape.index?.count
      ?? batch.shape.attributes.position.count;
    commands = new IndirectStorageBufferAttribute(draw, 1);

    const source = storage(input, 'vec4', input.count).toReadOnly();
    const visible = storage(indices, 'uint', indices.count);
    const base = storage(currentOffsets, 'uint', BATCHES).toReadOnly();
    const counts = storage(commands, 'uint', commands.count).toAtomic();
    const reset = Fn(() => {
      atomicStore(counts.element(instanceIndex.mul(COMMAND_WORDS).add(1)), uint(0));
    })().compute(BATCHES).setName('Reset plant draw counts');

    const classify = Fn(() => {
      const row = instanceIndex.mul(VECTORS_PER_PLANT);
      const root = source.element(row);
      const radius = source.element(row.add(1)).w;
      const distance = root.xz.distance(eye.xz).toVar();
      const small = reach.min(reach.mul(0.6).min(370).max(DEFAULT_OBJECT_DISTANCE));
      const limit = small.add(reach.sub(small).mul(smoothstep(0.8, 1.45, root.w)));
      const projectedRadius = radius.mul(pixelsPerRadian).div(root.xyz.distance(eye).max(1)).toVar();
      const keep = root.w.greaterThan(0).and(distance.lessThan(limit))
        .and(projectedRadius.greaterThanEqual(0.6)).toVar();
      If(keep, () => {
        Loop(6, ({ i }) => {
          const plane = frustumPlanes.element(i);
          keep.assign(keep.and(plane.xyz.dot(root.xyz).add(plane.w).greaterThanEqual(radius.negate())));
        });
        If(keep, () => {
          const near = source.element(row.add(2)).w;
          const middle = source.element(row.add(3)).w;
          const far = source.element(row.add(4)).w;
          const midOrFar = distance.lessThan(300).and(projectedRadius.greaterThanEqual(3)).select(middle, far);
          const batch = uint(distance.lessThan(120).and(projectedRadius.greaterThanEqual(8))
            .select(near, midOrFar)).sub(1);
          const slot = atomicAdd(counts.element(batch.mul(COMMAND_WORDS).add(1)), uint(1)).toVar();
          visible.element(base.element(batch).add(slot)).assign(instanceIndex);
        });
      });
    })().computeKernel([64]).setName('Cull and sort vegetation');
    kernels = [reset, classify];

    for (const batch of batches) {
      if (batch.mesh) {
        scene.remove(batch.mesh);
        batch.mesh.geometry.dispose();
        batch.mesh.material.dispose();
      }
      batch.mesh = null;
      const geometry = new BufferGeometry().copy(batch.shape);
      geometry.clearGroups();
      geometry.setIndirect(commands, batch.id * COMMAND_WORDS * 4);
      const material = plantMaterial(batch, source, storage(indices, 'uint', indices.count).toReadOnly(),
        batch.offset, windTime, windStrength);
      batch.mesh = new Mesh(geometry, material);
      batch.mesh.frustumCulled = false;
      scene.add(batch.mesh);
    }
  }

  function update(x, z, activeChunks, distance) {
    if (reach.value !== distance) {
      reach.value = distance;
      dirty = true;
    }
    candidates.clear();
    const helpers = [];
    for (const chunk of activeChunks) {
      const dx = Math.max(0, chunk.x - x, x - chunk.x - CHUNK_SIZE);
      const dz = Math.max(0, chunk.z - z, z - chunk.z - CHUNK_SIZE);
      if (dx * dx + dz * dz >= (distance + CHUNK_SIZE) ** 2) continue;
      candidates.add(chunk);
      const helperRange = foliage === 'simple' ? 340 : distance;
      if (dx * dx + dz * dz < helperRange ** 2) {
        let helper = cpuChunks.get(chunk);
        if (!helper || helper.foliage !== foliage) {
          helper = { ...chunk, foliage, plants: (chunk.plants ?? []).filter(entry =>
            entry.kind === SHADOW || entry.kind === GRASS || (foliage !== 'simple' && leafy(entry.kind))) };
          cpuChunks.set(chunk, helper);
        }
        helpers.push(helper);
      }
    }
    cpu(x, z, helpers, distance);

    for (const chunk of pool.chunks.keys()) {
      if (candidates.has(chunk)) continue;
      for (const [family, count] of pool.remove(chunk)) familyCounts[family] -= count;
      dirty = true;
    }
    for (const chunk of candidates) {
      if (pool.chunks.has(chunk)) continue;
      const plants = (chunk.plants ?? []).filter(entry => entry.kind !== GRASS && entry.kind !== SHADOW);
      for (const [family, count] of pool.add(chunk, plants, describe)) familyCounts[family] += count;
      dirty = true;
    }
    if (!dirty) return;
    const resized = input?.array !== pool.data;
    let layoutChanged = false;
    for (let i = 0; i < familyCapacity.length; i++) {
      if (familyCounts[i] <= familyCapacity[i]) continue;
      familyCapacity[i] = Math.max(32, 2 ** Math.ceil(Math.log2(familyCounts[i])));
      layoutChanged = true;
    }
    if (layoutChanged) {
      let capacity = 0;
      for (const batch of batches) {
        batch.offset.value = capacity;
        offsets[batch.id] = capacity;
        capacity += familyCapacity[batch.family];
      }
      requiredIndices = capacity;
    }
    if (resized || requiredIndices > indices.count) rebuild();
    else if (layoutChanged) {
      currentOffsets.array.set(offsets);
      currentOffsets.needsUpdate = true;
    }
    sourceCount.value = pool.count;
    pool.upload(input);
    for (const batch of batches) {
      if (batch.mesh) batch.mesh.visible = familyCounts[batch.family] > 0
        && (foliage === 'simple' || !leafy(batch.kind));
    }
    performanceStats.plantSlots = pool.count;
    performanceStats.plantDraws = batches.filter(batch => batch.mesh?.visible).length;
  }

  framePasses.add(camera => {
    if (!kernels || !sourceCount.value || !camera.isPerspectiveCamera) return;
    camera.updateMatrixWorld();
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const target = activeRenderer.getOutputRenderTarget();
    const pixels = target?.height ?? activeRenderer.getDrawingBufferSize(outputSize).y;
    const pixelScale = pixels * camera.projectionMatrix.elements[5] * 0.5;
    if (!dirty && pixelScale === previousPixelScale && previousProjection.equals(projection)) return;
    previousPixelScale = pixelScale;
    pixelsPerRadian.value = pixelScale;
    dirty = false;
    previousProjection.copy(projection);
    eye.value.setFromMatrixPosition(camera.matrixWorld);
    frustum.setFromProjectionMatrix(projection, camera.coordinateSystem, camera.reversedDepth);
    frustum.planes.forEach(({ normal, constant }, i) => {
      planes[i].set(normal.x, normal.y, normal.z, constant);
    });
    kernels[1].dispatchSize = [Math.ceil(sourceCount.value / 64), 1, 1];
    activeRenderer.compute(kernels);
  });
  update.setWind = (time, strength) => {
    windTime.value = time;
    windStrength.value = strength;
    cpu.setWind(time, strength);
  };
  update.setShadows = cpu.setShadows;
  update.setGroundCover = cpu.setGroundCover;
  update.setFoliage = mode => {
    if (mode === foliage) return;
    foliage = mode;
    dirty = true;
    cpu.setFoliage(mode);
  };
  return update;
}
