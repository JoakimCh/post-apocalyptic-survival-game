import { createWorld, replayWindow, start } from './world.js';

const format = 'mosaic-simulator';
const version = 2;
// Both versions carry one itinerary and the last 100 events. Bound untrusted input before parsing.
export const maxBytes = 128 * 1024;

export function checkpoint(world, revision) {
  const { plan, ...state } = world;
  return structuredClone({ format, version, generation: plan.generation, seed: plan.seed, revision, state });
}

// Compare plain JSON without trusting key order or copying imported fields into the live world.
function matches(expected, actual) {
  if (expected === actual) return true;
  if (!expected || !actual || typeof expected !== 'object' || typeof actual !== 'object') return false;
  if (Array.isArray(expected) !== Array.isArray(actual)) return false;
  const keys = Object.keys(expected);
  return keys.length === Object.keys(actual).length && keys.every((k) => matches(expected[k], actual[k]));
}

export function restore(archive) {
  if (archive?.format !== format) throw Error('Choose a Mosaic simulator save.');
  if (
    !(archive.version === 1 && [1, 2].includes(archive.generation)) &&
    !(archive.version === version && archive.generation === 2)
  )
    throw Error('Unsupported save or generator version.');
  const { seed, revision, state } = archive;
  if (!Number.isSafeInteger(revision) || revision < 1 || !Number.isSafeInteger(state?.time) || state.time < start)
    throw Error('Invalid revision or simulation time.');
  // A new world and its first departure have the same timestamp.
  const world = state.seq === 1 ? createWorld(seed) : replayWindow(seed, state.time);
  // Generation 2 adds static geography without changing any generation 1 journey.
  const expected = checkpoint(world, revision);
  if (archive.version === 1) {
    expected.version = 1;
    expected.generation = archive.generation;
    delete expected.state.people;
  }
  if (!matches(expected, archive)) throw Error('Save does not match its seeded journey.');
  return world;
}
