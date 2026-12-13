import { railwaySupport } from '../shared/railway-layout.js?v=roadside-28';
import { bridgeDeckHeight, bridgeDecksForChunk, riverBridgesInRegion } from '../shared/river-bridge.js?v=roadside-28';
import { galleryPropColliders } from '../shared/city-gallery.js?v=roadside-28';
import { createCityStreet } from './city-street.js?v=roadside-28';
import * as THREE from 'three';
import { terrainDetailBounds, terrainNeedsDetail } from './terrain-detail.js?v=roadside-28';
import { roadsideColliders, sitePoint } from '../shared/roadside-sites.js?v=roadside-28';
import { createTownBatches } from './town-batches.js?v=roadside-28';
import { CHUNK_SIZE, COARSE_VERTEX_COUNT, REGION_SIZE, coarseIndices, heightAt, indices, meshHeight, regionAtWorld } from '../shared/terrain.js?v=roadside-28';
import { ChunkStream } from './stream.js?v=roadside-28';
import { RAIL_HEIGHT, RAIL_WIDTH, railSpan } from './road-vehicles.js?v=roadside-28';

const WORKER_URL = new URL('./terrain-worker.js?v=roadside-28', import.meta.url);

export function terrainWorkerCount(cores = navigator.hardwareConcurrency) {
  // Leave a core for the main thread and the GPU driver, and stop where returns diminish.
  return Math.max(1, Math.min(4, (cores || 2) - 1));
}

// One draw call for every coarse terrain tile. Tiles reuse fixed-size geometry slots as they stream.
function createCoarseBatch(material, foreground) {
  const indexCount = coarseIndices.length;
  let batch = null;
  const freeSlots = [];

  function create(capacity) {
    const next = new THREE.BatchedMesh(capacity, capacity * COARSE_VERTEX_COUNT, capacity * indexCount, material);
    next.frustumCulled = false;
    return next;
  }

  function ensureCapacity() {
    // Every slot holds one tile, so the batch is full when no slot is free and all instances are taken.
    if (freeSlots.length || batch.instanceCount < batch.maxInstanceCount) return;
    const capacity = Math.ceil(batch.maxInstanceCount * 1.5);
    batch.setInstanceCount(capacity);
    batch.setGeometrySize(capacity * COARSE_VERTEX_COUNT, capacity * indexCount);
  }

  return {
    add(geometry, x, z, capacityHint) {
      if (!batch) {
        batch = create(Math.max(64, capacityHint));
        foreground.add(batch);
      }
      ensureCapacity();
      let geometryId;
      if (freeSlots.length) {
        geometryId = freeSlots.pop();
        batch.setGeometryAt(geometryId, geometry);
      } else {
        geometryId = batch.addGeometry(geometry);
      }
      const instanceId = batch.addInstance(geometryId);
      batch.setMatrixAt(instanceId, new THREE.Matrix4().makeTranslation(x, 0, z));
      return { geometryId, instanceId };
    },
    remove({ geometryId, instanceId }) {
      batch.deleteInstance(instanceId);
      freeSlots.push(geometryId);
    },
  };
}

export function createTerrainScene({ seed, region, foreground, materials, vehicleModel, roadsideModel, radius, pavementLight, cityLamps, horizonColor, drawDistance, onFailure }) {
  // The bridges within a few hundred metres of a world point; their rivers are planned on demand.
  // Kept per quarter cell, as the ground is asked for many times a frame.
  const nearBridges = new Map();
  const bridgesNear = (x, z) => {
    const i = Math.floor(4 * x / REGION_SIZE), j = Math.floor(4 * z / REGION_SIZE);
    const key = (i + 32768) * 65536 + j + 32768;
    let list = nearBridges.get(key);
    if (!list) {
      const u = (i + 0.5) / 4, v = (j + 0.5) / 4, reach = 0.55;
      list = riverBridgesInRegion(u - reach, v - reach, u + reach, v + reach, seed);
      if (nearBridges.size > 256) nearBridges.clear();
      nearBridges.set(key, list);
    }
    return list;
  };
  const objectChunks = new Set();
  const detailedChunks = new Set();
  const roadsideChunks = new Set();
  const stopChunks = new Set();
  const arrivals = [];
  const railBox = new THREE.BoxGeometry();
  const sceneryMaterial = new THREE.MeshLambertMaterial();
  const railMaterial = new THREE.MeshLambertMaterial({ color: 0x8b8370 });
  const railTransform = new THREE.Object3D();
  railTransform.rotation.order = 'YXZ';
  const coarseBatch = createCoarseBatch(materials.coarse, foreground);
  const townBatches = createTownBatches(foreground, { horizonColor, drawDistance });
  let horizonListener = () => {};
  let cityListener = () => {};

  function buildRails(guardrails, originX, originZ) {
    const rails = new THREE.InstancedMesh(railBox, railMaterial, guardrails.length * 2);
    for (const [i, rail] of guardrails.entries()) {
      const span = railSpan(rail);
      railTransform.position.set(span.x - originX, span.y, span.z - originZ);
      railTransform.rotation.set(span.pitch, span.yaw, 0);
      railTransform.scale.set(RAIL_WIDTH, RAIL_HEIGHT, span.length + 0.055);
      railTransform.updateMatrix();
      rails.setMatrixAt(i * 2, railTransform.matrix);
      railTransform.position.set(rail.a.x - originX, rail.a.y + 0.33, rail.a.z - originZ);
      railTransform.rotation.set(0, span.yaw, 0);
      railTransform.scale.set(0.15, 1.04, 0.18);
      railTransform.updateMatrix();
      rails.setMatrixAt(i * 2 + 1, railTransform.matrix);
    }
    rails.computeBoundingSphere();
    return rails;
  }

  function terrainGeometry({ positions, normals, colors, weights, horizon, roadCoordinates, cityRoads, terrainIndices, coarse }) {
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(new THREE.BufferAttribute(terrainIndices ?? (coarse ? coarseIndices : indices), 1));
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('horizon', new THREE.BufferAttribute(horizon, 4));
    geometry.setAttribute('roadCoordinates', new THREE.BufferAttribute(roadCoordinates, 4));
    if (cityRoads) geometry.setAttribute('cityRoad', new THREE.BufferAttribute(cityRoads, 4));
    if (!coarse) geometry.setAttribute('surfaceWeights', new THREE.BufferAttribute(weights, 3));
    // The shader can pull vertices toward the horizon heights, so cull against both surfaces.
    const bounds = terrainDetailBounds(0, 0, positions, horizon);
    geometry.boundingBox = new THREE.Box3(new THREE.Vector3(0, bounds.bottom, 0),
      new THREE.Vector3(CHUNK_SIZE, bounds.top, CHUNK_SIZE));
    geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
    return geometry;
  }

  function add(data) {
    const { x: cx, z: cz, positions, horizon, coarse, coarseProps, coarseTrees, plants, wrecks, guardrails, stops, cityStreet, scenery } = data;
    const x = cx * CHUNK_SIZE;
    const z = cz * CHUNK_SIZE;
    const geometry = terrainGeometry(data);
    const chunk = { x, z, coarse, coarseProps, coarseTrees, plants, positions, terrainIndices: data.terrainIndices, wrecks, guardrails };
    if (!coarse && region.railway) chunk.railwaySupport = railwaySupport(region.railway, x, z);
    if (!coarse) {
      const bridges = bridgesNear(x + CHUNK_SIZE / 2, z + CHUNK_SIZE / 2);
      if (bridges.length) chunk.bridgeDecks = bridgeDecksForChunk(bridges, x, z, CHUNK_SIZE);
    }
    // Children such as buildings and wrecks hang off an anchor at the chunk origin.
    let anchor;
    if (coarse) {
      chunk.batchSlot = coarseBatch.add(geometry, x, z, stream.queue.size);
      geometry.dispose();
      if (stops.length || wrecks.length || guardrails.length || cityStreet || scenery.length) {
        anchor = new THREE.Group();
        anchor.position.set(x, 0, z);
      }
    } else {
      anchor = chunk.mesh = new THREE.Mesh(geometry, materials.detailed);
      anchor.position.set(x, 0, z);
      chunk.detailBounds = terrainDetailBounds(x, z, positions, horizon);
      detailedChunks.add(chunk);
    }
    chunk.anchor = anchor;
    if (cityStreet) {
      chunk.cityStreet = createCityStreet(cityStreet, x, z, pavementLight, cityLamps);
      anchor.add(chunk.cityStreet.mesh);
      chunk.roadsideObstacles = galleryPropColliders(cityStreet);
    }
    if (scenery.length) {
      const mesh = new THREE.InstancedMesh(railBox, sceneryMaterial, scenery.length);
      const transform = new THREE.Object3D();
      const tint = new THREE.Color();
      scenery.forEach((part, i) => {
        transform.position.set(part.x - x, part.y, part.z - z);
        transform.scale.set(part.width, part.height, part.length);
        transform.rotation.set(0, part.yaw, part.roll, 'YXZ');
        transform.updateMatrix();
        mesh.setMatrixAt(i, transform.matrix);
        mesh.setColorAt(i, tint.setHex(part.color));
      });
      chunk.scenery = mesh;
      anchor.add(mesh);
      chunk.roadsideObstacles = [...(chunk.roadsideObstacles ?? []), ...scenery.filter(part => part.solid)];
    }
    if (stops.length) {
      stopChunks.add(chunk);
      // Town chunks hold many buildings: build their colliders only once physics or the car asks.
      const props = chunk.roadsideObstacles ?? [];
      let obstacles = null;
      Object.defineProperty(chunk, 'roadsideObstacles', {
        get: () => (obstacles ??= [...props, ...stops.flatMap(roadsideColliders)]),
        configurable: true, enumerable: true,
      });
      chunk.stopModels = stops.map(site => {
        const model = roadsideModel(site, x, z, (along, depth) => {
          const point = sitePoint(site, along, depth);
          const px = point.x - x;
          const pz = point.z - z;
          if (px >= 0 && px <= CHUNK_SIZE && pz >= 0 && pz <= CHUNK_SIZE) return meshHeight(positions, px, pz, coarse);
          // Outside this chunk, follow the neighbour's 4 m triangles rather than the exact ground,
          // so the gravel yard does not dip under that chunk's mesh.
          const step = CHUNK_SIZE / 32;
          const gx = point.x / step, gz = point.z / step;
          const col = Math.floor(gx), row = Math.floor(gz), u = gx - col, v = gz - row;
          const h = (c, r) => heightAt(c * step, r * step, seed, region);
          return u + v <= 1
            ? h(col, row) * (1 - u - v) + h(col + 1, row) * u + h(col, row + 1) * v
            : h(col + 1, row + 1) * (u + v - 1) + h(col, row + 1) * (1 - u) + h(col + 1, row) * (1 - v);
        });
        anchor.add(model.group);
        return model;
      });
      chunk.townHandles = stops.filter(site => site.city).map(site => townBatches.add(site));
    }
    if (wrecks.length || guardrails.length) {
      const group = new THREE.Group();
      group.visible = false;
      for (const wreck of wrecks) {
        const model = vehicleModel.wreck(wreck.style);
        // City wrecks arrive with their height; the gallery reaches beyond this chunk's mesh.
        wreck.y ??= meshHeight(positions, wreck.x - x, wreck.z - z, coarse);
        model.position.set(wreck.x - x, wreck.y, wreck.z - z);
        model.rotation.y = wreck.yaw;
        group.add(model);
      }
      if (guardrails.length) {
        chunk.railMesh = buildRails(guardrails, x, z);
        group.add(chunk.railMesh);
      }
      anchor.add(group);
      chunk.roadsideGroup = group;
      roadsideChunks.add(chunk);
    }
    if (!coarse || coarseProps || coarseTrees) objectChunks.add(chunk);
    if (anchor) foreground.add(anchor);
    return chunk;
  }

  function remove(chunk) {
    objectChunks.delete(chunk);
    roadsideChunks.delete(chunk);
    stopChunks.delete(chunk);
    detailedChunks.delete(chunk);
    chunk.scenery?.dispose();
    chunk.railMesh?.dispose();
    chunk.cityStreet?.dispose();
    chunk.stopModels?.forEach(model => model.dispose());
    chunk.townHandles?.forEach(handle => townBatches.remove(handle));
    if (chunk.anchor) foreground.remove(chunk.anchor);
    if (chunk.batchSlot) coarseBatch.remove(chunk.batchSlot);
    else chunk.mesh.geometry.dispose();
  }

  const workers = [];
  let nextWorker = 0;
  function startWorker(onData) {
    const worker = new Worker(WORKER_URL, { type: 'module' });
    worker.postMessage({ region });
    worker.onmessage = ({ data }) => onData(data);
    worker.onerror = event => {
      event.preventDefault();
      onFailure('The terrain worker failed to load or run. Reload to restart the explorer.');
    };
    worker.onmessageerror = () => onFailure('The browser could not read the terrain data. Reload to restart the explorer.');
    return worker;
  }
  const count = terrainWorkerCount();
  // Two jobs per worker keep each one busy while the main thread handles the previous result.
  const stream = new ChunkStream({
    radius,
    detailRadius: 3,
    maxPending: count * 2,
    prefetch: 1,
    request: ({ x, z, coarse, coarseProps, coarseTrees }) => {
      workers[nextWorker].postMessage({ x, z, seed, coarse, coarseProps, coarseTrees });
      nextWorker = (nextWorker + 1) % workers.length;
    },
    add,
    remove,
  });
  for (let i = 0; i < count; i++) workers.push(startWorker(data => arrivals.push(data)));
  // A separate worker keeps the horizon grid cache and never waits behind chunk jobs.
  const horizonWorker = startWorker(data => (data.type === 'city-boxes' ? cityListener : horizonListener)(data));

  return {
    stream,
    objectChunks,
    get queued() { return arrivals.length; },
    requestHorizon(left, top, stride, step, layer) {
      horizonWorker.postMessage({ type: 'horizon', seed, left, top, stride, step, layer });
    },
    onHorizon(listener) { horizonListener = listener; },
    // A settlement's buildings as boxes, for its distant stand-in; the horizon worker builds them.
    requestCityBoxes(id) {
      horizonWorker.postMessage({ type: 'city-boxes', id });
    },
    onCityBoxes(listener) { cityListener = listener; },
    // Whether a chunk (by "cx,cz") is loaded, with its real buildings.
    hasChunk(key) { return stream.active.has(key); },

    // Turn worker results into scene objects within a per-frame time budget.
    processArrivals(budgetMs) {
      const start = performance.now();
      let handled = 0;
      while (arrivals.length && (handled === 0 || performance.now() - start < budgetMs)) {
        stream.receive(arrivals.shift());
        handled++;
      }
      stream.pump();
      return handled;
    },

    groundAt(x, z) {
      {
        const near = bridgesNear(x, z).some(({ center }) => Math.abs(x - center.x) < 100 && Math.abs(z - center.z) < 100);
        if (near) {
          const { u, v } = regionAtWorld(x, z, seed);
          const deck = bridgeDeckHeight(u, v, seed);
          if (deck !== undefined) return deck;
        }
      }
      const chunk = stream.active.get(`${Math.floor(x / CHUNK_SIZE)},${Math.floor(z / CHUNK_SIZE)}`);
      return chunk ? meshHeight(chunk.positions, x - chunk.x, z - chunk.z, chunk.coarse) : heightAt(x, z, seed, region);
    },

    // `detailShader` false keeps every chunk on the middle-distance shader (a benchmark comparison).
    update(camera, wreckDistance, detailShader = true) {
      const { x, z } = camera.position;
      for (const chunk of stopChunks) for (const model of chunk.stopModels) model.update(camera.position);
      townBatches.update(camera.position);
      for (const chunk of roadsideChunks) {
        const dx = Math.max(0, chunk.x - x, x - chunk.x - CHUNK_SIZE);
        const dz = Math.max(0, chunk.z - z, z - chunk.z - CHUNK_SIZE);
        chunk.roadsideGroup.visible = dx * dx + dz * dz < wreckDistance * wreckDistance;
      }
      for (const chunk of detailedChunks) {
        const material = detailShader && terrainNeedsDetail(chunk.detailBounds, camera.position) ? materials.detailed : materials.coarse;
        if (chunk.mesh.material !== material) chunk.mesh.material = material;
      }
    },
  };
}
