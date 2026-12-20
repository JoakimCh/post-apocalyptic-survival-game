import { createWorld, replayWindow } from './walk.js';
import { start } from './geography.js';
import { validateState } from './validate.js';

const format = 'mosaic-simulator';

// Allow growing communities while bounding file reads before JSON parsing.
export const maxBytes = 4 * 1024 * 1024;

export function checkpoint(world, revision) {
  const { plan, ...state } = world;
  return structuredClone({
    format,
    version: 'cursor' in world ? 3 : 2,
    generation: plan.generation,
    seed: plan.seed,
    revision,
    state,
  });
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
    !([2, 3].includes(archive.version) && archive.generation === 2)
  )
    throw Error('Unsupported save or generator version.');
  const { seed, revision, state } = archive;
  if (
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !Number.isSafeInteger(state?.time) ||
    state.time < start
  )
    throw Error('Invalid revision or simulation time.');
  if (archive.version === 3) return validateState(seed, structuredClone(state), matches);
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
