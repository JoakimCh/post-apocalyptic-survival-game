// The one Interact action (F on the keyboard, the pad's Start or a tap of X, the action button on
// a touch screen): of everything within reach, the nearest thing to do. Each candidate is
// { id, label, distance, run }, with distance null when it is out of reach. A candidate marked
// `fallback` (calling the car) is chosen only when nothing else is in reach. Plain logic, tested
// in Node (test/interactions.test.js).

export function chooseInteraction(candidates) {
  let best = null;
  let fallback = null;
  for (const candidate of candidates) {
    if (!candidate || candidate.distance === null || candidate.distance === undefined) continue;
    if (candidate.fallback) {
      fallback ??= candidate;
      continue;
    }
    if (!best || candidate.distance < best.distance) best = candidate;
  }
  return best ?? fallback;
}
