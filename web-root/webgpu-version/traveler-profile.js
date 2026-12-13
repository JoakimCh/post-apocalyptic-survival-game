export const MAX_PLAYERS = 4;

// Profile indices are stored in browsers and sent across the network.
// Keep existing indices stable when extending the lists.
export function appearance(raw) {
  return {
    character: variant(raw?.character),
    build: variant(raw?.build),
    skin: variant(raw?.skin, 4),
    hair: variant(raw?.hair, 4),
    hat: variant(raw?.hat, 4),
    paint: variant(raw?.paint),
    coat: variant(raw?.coat),
  };
}

function variant(value, max = 2) {
  return Number.isInteger(value) && value > 0 && value <= max ? value : 0;
}
