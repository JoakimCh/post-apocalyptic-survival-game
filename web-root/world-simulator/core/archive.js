import { preferences } from './decisions.js';
import { createWorld, replayWindow } from './walk.js';
import { start } from './geography.js';
import { validateState } from './validate.js';

const format = 'mosaic-simulator';

// Allow growing communities while bounding file reads before JSON parsing.
export const maxBytes = 4 * 1024 * 1024;

function hasScene(w) {
  return (
    !!w?.conditions ||
    !!(Array.isArray(w?.traveler?.journal) && w.traveler.journal.some((e) => e?.kind === 'attack'))
  );
}
export function checkpoint(world, revision) {
  const { plan, ...state } = world;
  return structuredClone({
    format,
    ...(plan.area ? { config: plan.area.config } : {}),
    version:
      plan.generation === 11
        ? 16
        : plan.generation === 10
          ? 15
          : plan.generation === 9
            ? 14
            : plan.generation === 8
              ? 13
              : plan.generation === 7
                ? 12
                : hasScene(world)
                  ? 11
                  : world.traveler
                    ? 10
                    : plan.generation === 6
                      ? 9
                      : plan.generation === 5
                        ? 8
                        : plan.area
                          ? plan.generation + 2
                          : 'cursor' in world
                            ? 4
                            : 2,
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
    !([2, 3, 4].includes(archive.version) && archive.generation === 2) &&
    !(
      ((archive.version === 16 && archive.generation === 11) ||
        (archive.version === 15 && archive.generation === 10) ||
        (archive.version === 14 && archive.generation === 9) ||
        (archive.version === 13 && archive.generation === 8) ||
        (archive.version === 12 && archive.generation === 7) ||
        (archive.version === 5 && archive.generation === 3) ||
        (archive.version === 6 && archive.generation === 4) ||
        ([7, 8].includes(archive.version) && archive.generation === 5) ||
        ([9, 10, 11].includes(archive.version) && archive.generation === 6)) &&
      archive.config &&
      typeof archive.config === 'object'
    )
  )
    throw Error('Unsupported save or generator version.');
  const { seed, revision, state } = archive;
  if (
    archive.version < 12 &&
    ((archive.version === 11) !== hasScene(state) || archive.version >= 10 !== !!state?.traveler)
  )
    throw Error('Invalid traveler version');
  if (
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !Number.isSafeInteger(state?.time) ||
    state.time < start
  )
    throw Error('Invalid revision or simulation time.');
  if (archive.version >= 3) {
    const copy = structuredClone(state);
    if (archive.version === 3) {
      if (Object.hasOwn(copy, 'requests')) throw Error('Unexpected family data in an older save.');
      if (
        Object.values(copy.people).some(
          (p) =>
            p.food > 12 || ['Meet', 'Walk', 'Share meal', 'Nurse', 'Check in'].includes(p.activity?.kind),
        )
      )
        throw Error('Unexpected activity or supplies in an older save.');
      copy.requests = [];
    }
    if (archive.version < 8) {
      for (const p of Object.values(copy.people)) {
        if (!Object.hasOwn(p, 'preferences') && !Object.hasOwn(p, 'decision')) {
          p.preferences = preferences(false);
          p.decision = null;
        }
      }
    }
    return validateState(
      seed,
      copy,
      matches,
      archive.version >= 5 ? archive.config : undefined,
      archive.generation,
    );
  }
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
