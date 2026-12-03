import { createCityOutdoors } from './city-outdoors.js?v=distant-trees-1';
import { CHUNK_SIZE, randomAt, terrainAt, worldAtRegion } from './terrain.js?v=distant-trees-1';

const byWorld = new WeakMap();
const lots = [
  { type: 'fuel', x: -44, side: 1, width: 12, length: 10, setback: 20 },
  { type: 'diner', x: -18, side: 1, width: 16, length: 11, setback: 12 },
  { type: 'apartments', x: 23, side: 1, width: 24, length: 15, setback: 13 },
  { type: 'motel', x: -30, side: -1, width: 23, length: 11, setback: 13 },
  { type: 'works', x: 19, side: -1, width: 29, length: 17, setback: 15 },
];

// Rectangles are in metres relative to the city centre, with separate arms at each junction.
const streets = [
  { left: -75, right: 75, front: -5, back: 5, eastWest: true },
  { left: -66, right: -56, front: -39, back: -5 },
  { left: -66, right: -56, front: 5, back: 39 },
  { left: 49, right: 59, front: -39, back: -5 },
  { left: 49, right: 59, front: 5, back: 39 },
];

export function cityGallerySite(world) {
  return world?.states?.find(state => state.city)?.city;
}

export function cityGallery(world) {
  if (!world) return null;
  if (byWorld.has(world)) return byWorld.get(world);
  const city = cityGallerySite(world);
  if (!city) return null;
  const { seed } = world;
  const { x, z } = worldAtRegion(city.u, city.v, seed);
  const y = terrainAt(x, z, seed, world).height;
  const buildings = lots.map((lot, index) => {
    const { type, side, width, length, setback } = lot;
    const variant = Math.floor(randomAt(index, 18, seed) * 4);
    const style = type === 'works' || index % 2 === 0 ? 'concrete' : 'brick';
    const frontX = x + lot.x;
    const frontZ = z + side * setback;
    const floor = terrainAt(frontX, frontZ, seed, world).height + 0.08;
    return {
      gallery: true, x: frontX, z: frontZ, yaw: side > 0 ? 0 : Math.PI,
      backX: 0, backZ: side, rightX: side, rightZ: 0,
      buildings: [{
        type, width, length, variant, detail: randomAt(index, 22, seed),
        along: 0, depth: length / 2, y: floor, foundation: 0.32,
        ...(type === 'fuel' && { forecourt: { depth: -6, y: floor - 0.08 } }),
        modular: {
          door: Math.floor(width / 2) - 1, style, damaged: index === 1 || index === 4,
          approachY: -0.08,
        },
      }],
    };
  });
  const outdoors = createCityOutdoors(seed);
  const pavement = [...streets, ...outdoors.surfaces.filter(patch => patch.drivable)];
  const gallery = { id: city.id, x, y, z, buildings, streets, outdoors, pavement };
  byWorld.set(world, gallery);
  return gallery;
}

export function galleryBuildingsForChunk(gallery, cx, cz) {
  return gallery?.buildings.filter(site => Math.floor(site.x / CHUNK_SIZE) === cx &&
    Math.floor(site.z / CHUNK_SIZE) === cz) ?? [];
}

export function galleryClearing(gallery, x, z) {
  return gallery && Math.abs(x - gallery.x) < 78 && Math.abs(z - gallery.z) < 43;
}

export function galleryPavement(gallery, x, z) {
  if (!galleryClearing(gallery, x, z)) return false;
  const u = x - gallery.x;
  const v = z - gallery.z;
  return gallery.pavement.some(({ left, right, front, back }) => u >= left && u <= right && v >= front && v <= back);
}

export function galleryPropColliders(gallery) {
  return gallery.outdoors.props.filter(prop => prop.solid).map(prop => ({
    x: gallery.x + prop.x, y: gallery.y + prop.y, z: gallery.z + prop.z,
    width: prop.width, height: prop.height, length: prop.length, yaw: prop.yaw ?? 0,
  }));
}

// Wrecked cars on the gallery streets, in world space, resting on the pavement.
export function galleryWrecks(gallery) {
  return gallery?.outdoors.wrecks.map(wreck => ({
    ...wreck, x: gallery.x + wreck.x, y: gallery.y + 0.035, z: gallery.z + wreck.z,
  })) ?? [];
}

export function galleryLink(gallery, seed) {
  if (!gallery) return '';
  return `?seed=${seed}&draw=4&x=${(gallery.x - 48).toFixed(2)}&y=${(gallery.y + 4).toFixed(2)}&z=${gallery.z.toFixed(2)}&yaw=-1.5708&pitch=-0.23&time=12&weather=clear&paused=1`;
}
