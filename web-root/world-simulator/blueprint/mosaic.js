// Standalone projection of shared/mosaic-layout.js. Only footprint ownership
// affects the base highway graph. Keep render geometry out of the lab.
export const cell = 1152;
export const districtSize = 3;

function random(x, y, seed) {
  let v = Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x27d4eb2d) ^ seed;
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
}
function salted(x, y, seed, salt) {
  let h = Math.imul(salt ^ (salt >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return random(x, y, seed ^ h ^ (h >>> 16));
}

function district(dx, dy, seed) {
  const grid = Array(9);
  const roll = (s) => random(dx, dy, seed ^ s);
  const pick = (a, s) => a[Math.floor(roll(s) * a.length)];
  function fill(rect, kind) {
    const { x, y, w, h } = rect;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) grid[i + j * 3] = rect;
    rect.kind = kind;
  }
  function available(w, h) {
    const choices = [];
    for (let y = 0; y <= 3 - h; y++)
      for (let x = 0; x <= 3 - w; x++) {
        let free = true;
        for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (grid[i + j * 3]) free = false;
        if (free) choices.push({ x, y, w, h });
      }
    return choices;
  }
  const lake = (i, j) => salted(dx + i, dy + j, seed, 0x12e5a) < 0.5;
  if (lake(0, 0)) {
    const r = (s) => salted(dx, dy, seed, s);
    const size = r(0x1ca72);
    const [w, h] = size < 0.4 ? [2, 2] : size >= 0.8 ? [1, 1] : r(0x3b1d2) < 0.5 ? [2, 1] : [1, 2];
    const width = [-1, 0, 1].some((j) => lake(1, j)) ? 2 : 3;
    const height = [-1, 0, 1].some((i) => lake(i, 1)) ? 2 : 3;
    fill(
      { x: Math.floor(r(0x5d0a7) * (width - w + 1)), y: Math.floor(r(0x6e3f1) * (height - h + 1)), w, h },
      'lake',
    );
  }
  const horizontal = roll(0x5b092) < 0.5;
  const main = horizontal ? available(2, 1) : available(1, 2);
  fill(
    pick(main.length ? main : horizontal ? available(1, 2) : available(2, 1), 0x7561a),
    roll(0x5a32b) < 0.3 ? 'pass' : salted(dx, dy, seed, 0xb6408) < 0.14 ? 'switchback' : 'ridge',
  );
  const squares = available(2, 2);
  if (squares.length && salted(dx, dy, seed, 0xd6371) < 0.3) fill(pick(squares, 0x67109), 'massif');
  const pairs = () => [...available(2, 1), ...available(1, 2)];
  for (const [chance, salt] of [
    [0.85, 0x1d3a7],
    [0.55, 0x2e4b8],
  ]) {
    const options = pairs();
    if (options.length && roll(salt) < chance) fill(pick(options, salt ^ 0x5f), 'ridge');
  }
  const flats = pairs();
  if (flats.length && roll(0x4c8d1) < 0.5) fill(pick(flats, 0x6a0e3), 'nature');
  const free = available(1, 1);
  if (free.length) fill(free.splice(Math.floor(roll(0x17bc2) * free.length), 1)[0], 'plain');
  if (free.length && roll(0x5a70d) < 0.4) fill(pick(free, 0x921a2), 'plain');
  return grid;
}

export function mosaic(seed, bounds, towns) {
  const cache = new Map(),
    junctions = new Map(),
    roads = [];
  function footprint(u, v) {
    const x = Math.floor(u / 3),
      y = Math.floor(v / 3),
      key = x + ',' + y;
    if (!cache.has(key)) cache.set(key, district(x, y, seed));
    return cache.get(key)[u - 3 * x + (v - 3 * y) * 3];
  }
  function point(u, v) {
    const id = 'cross:' + u + ',' + v;
    if (!junctions.has(id))
      junctions.set(id, {
        id,
        name: 'Junction ' + u + ', ' + v,
        x: u * cell,
        y: v * cell,
        u,
        v,
        kind: 'crossing',
        parent: 'world',
      });
    return junctions.get(id);
  }
  const { x, y, width, height } = bounds;
  const round = (n) => 3 * Math.ceil(n / (3 * cell));
  const left = -round(width / 2 - x),
    right = round(x + width / 2),
    top = -round(height / 2 - y),
    bottom = round(y + height / 2);
  function edge(u, v, east) {
    const here = footprint(u, v);
    const shared = here && here === footprint(u - Number(!east), v - Number(east));
    if (shared && here.kind !== 'pass') return;
    const a = point(u, v),
      b = point(u + Number(east), v + Number(!east));
    const kind = shared ? 'pass' : 'highway';
    roads.push({
      id: 'road:grid:' + u + ',' + v + ':' + (east ? 'E' : 'S'),
      name: (east ? 'East' : 'South') + ' from ' + u + ', ' + v,
      parent: 'world',
      kind,
      ends: [a.id, b.id],
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      metres: cell,
    });
  }
  for (let v = top; v <= bottom; v++)
    for (let u = left; u <= right; u++) {
      if (u < right) edge(u, v, true);
      if (v < bottom) edge(u, v, false);
    }
  const tiles = [];
  for (let v = top; v < bottom; v++)
    for (let u = left; u < right; u++) {
      const terrain = footprint(u, v)?.kind ?? 'hills';
      tiles.push({
        id: 'cell:' + u + ',' + v,
        u,
        v,
        x: (u + 0.5) * cell,
        y: (v + 0.5) * cell,
        terrain,
        kind: 'cell',
        name: terrain + ' · ' + u + ', ' + v,
        parent: 'world',
      });
    }
  const crossings = [...junctions.values()];
  for (const town of towns) {
    const distance = (p) => (town.x - p.x) ** 2 + (town.y - p.y) ** 2;
    const gate = crossings.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
    town.gate = gate.id;
  }
  return {
    tiles,
    crossings,
    roads,
    bounds: {
      x: ((left + right) * cell) / 2,
      y: ((top + bottom) * cell) / 2,
      width: (right - left) * cell,
      height: (bottom - top) * cell,
    },
  };
}
