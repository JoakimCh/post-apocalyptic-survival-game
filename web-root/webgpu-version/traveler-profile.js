// Profile indices are stored in browsers and sent across the network.
// Keep existing indices stable when extending the lists.
export function appearance(raw) {
  return {
    character: variant(raw?.character),
    paint: variant(raw?.paint),
    coat: variant(raw?.coat),
  };
}

function variant(value) {
  return value === 1 || value === 2 ? value : 0;
}
