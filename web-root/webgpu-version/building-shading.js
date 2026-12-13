import { buildingFinishes, DAMAGE_STRIPS, DOOR_HEIGHT, DOOR_WIDTH, SLAB, STOREY_HEIGHT, TOWN_TYPES, WALL } from '../shared/modular-building.js?v=roadside-28';
import { FACADE_TYPES, SIGN_WORDS, STYLE, SURFACE_BITS, TEXT_ALPHABET, paletteColor } from './prop-record.js?v=native-112-handling';

// WGSL for the box surfaces of buildings and signs. Tables come from the shared building
// plan, so a change to a window size or a palette reaches both builds.

const f = value => {
  const text = String(value);
  return text.includes('.') || text.includes('e') ? text : `${text}.0`;
};
const vec3 = hex => {
  const packed = paletteColor(hex);
  return `vec3f(${[0, 8, 16].map(shift => f(((packed >> shift) & 255) / 255)).join(', ')})`;
};

// Finishes by style index (STYLE order; index 0 borrows concrete's).
const FINISH_NAMES = ['trim', 'floor', 'roof', 'door', 'foundation', 'glass', 'board', 'metal', 'sill', 'damage'];
// Styles past the buildings' (the railway's sleepers) have no finishes.
const styleNames = Object.keys(STYLE).map(name => (name === 'none' ? 'concrete' : name)).filter(name => buildingFinishes[name]);
const finishTable = styleNames.flatMap(style => FINISH_NAMES.map(name => vec3(buildingFinishes[style][name])));

// The town types' openings: side window, ground-floor front window, bay and front bay.
const townTypes = FACADE_TYPES.filter(type => TOWN_TYPES[type]);
const firstTown = FACADE_TYPES.indexOf(townTypes[0]);
if (!townTypes.every((type, i) => FACADE_TYPES.indexOf(type) === firstTown + i)) throw new Error('Town facade types must be contiguous');
const opening = spec => `vec3f(${f(spec.width)}, ${f(spec.low)}, ${f(spec.high)})`;
const townWindows = townTypes.map(type => opening(TOWN_TYPES[type].window));
const townFronts = townTypes.map(type => opening(TOWN_TYPES[type].front ?? TOWN_TYPES[type].window));
const townBays = townTypes.map(type => `vec2f(${f(TOWN_TYPES[type].bay)}, ${f(TOWN_TYPES[type].frontBay ?? TOWN_TYPES[type].bay)})`);
const strips = DAMAGE_STRIPS.map(strip => `vec2f(${f(strip.width)}, ${f(strip.wall)})`);
const roofStrips = DAMAGE_STRIPS.map(strip => `vec2f(${f(strip.width)}, ${f(strip.setback)})`);
const type = name => `${FACADE_TYPES.indexOf(name)}u`;

// 5 x 7 capitals for the signs: one row per string, '#' lit.
const GLYPHS = {
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
};
// In TEXT_ALPHABET's order, so a text sign's letter codes index the table directly.
const letters = [...TEXT_ALPHABET];
for (const letter of letters) if (!GLYPHS[letter]) throw new Error(`No glyph for ${letter}`);
const MAX_WORD = Math.max(...SIGN_WORDS.map(word => word.length));
for (const word of SIGN_WORDS) {
  for (const letter of word) if (!GLYPHS[letter]) throw new Error(`No glyph for ${letter} in ${word}`);
}
// Rows 0-5 in the low 30 bits, row 6 in a second word; bit 4 of a row is its left column.
const glyphBits = letters.map(letter => {
  const rows = GLYPHS[letter].map(row => [...row].reduce((bits, cell) => bits << 1 | (cell === '#' ? 1 : 0), 0));
  const low = rows.slice(0, 6).reduce((bits, row, i) => bits | row << (i * 5), 0) >>> 0;
  return `vec2u(${low}u, ${rows[6]}u)`;
});
const wordLetters = SIGN_WORDS.flatMap(word => Array.from({ length: MAX_WORD }, (_, i) => `${i < word.length ? letters.indexOf(word[i]) : 0}u`));
const wordLengths = SIGN_WORDS.map(word => `${word.length}u`);

export const buildingShading = /* wgsl */ `
const STYLE_SHIFT = ${SURFACE_BITS}u;
const FIELD_SHIFT = ${SURFACE_BITS + 3}u;
const STYLE_ADOBE = ${STYLE.adobe}u;
const STOREY = ${f(STOREY_HEIGHT)};
const WALL = ${f(WALL)};
const SLAB = ${f(SLAB)};
const DOOR_WIDTH = ${f(DOOR_WIDTH)};
const DOOR_HEIGHT = ${f(DOOR_HEIGHT)};
const PARAPET_CORNICE = 0.18;
const PLINTH = 0.44;
const INTERIOR = vec3f(0.018, 0.016, 0.014);
const FIRST_TOWN = ${firstTown}u;
const TYPE_APARTMENTS = ${type('apartments')};
const TYPE_MOTEL = ${type('motel')};
const TYPE_WORKS = ${type('works')};
const TYPE_WAREHOUSE = ${type('warehouse')};
const TYPE_CHURCH = ${type('church')};
const FINISH_COUNT = ${FINISH_NAMES.length}u;
const FINISHES = array<vec3f, ${finishTable.length}>(${finishTable.join(', ')});
const TOWN_WINDOWS = array<vec3f, ${townTypes.length}>(${townWindows.join(', ')});
const TOWN_FRONTS = array<vec3f, ${townTypes.length}>(${townFronts.join(', ')});
const TOWN_BAYS = array<vec2f, ${townTypes.length}>(${townBays.join(', ')});
const WALL_STRIPS = array<vec2f, ${strips.length}>(${strips.join(', ')});
const ROOF_STRIPS = array<vec2f, ${roofStrips.length}>(${roofStrips.join(', ')});
const GLYPHS = array<vec2u, ${glyphBits.length}>(${glyphBits.join(', ')});
const WORD_LETTERS = array<u32, ${wordLetters.length}>(${wordLetters.join(', ')});
const WORD_LENGTHS = array<u32, ${wordLengths.length}>(${wordLengths.join(', ')});
const MAX_WORD = ${MAX_WORD}u;

fn finish(style: u32, index: u32) -> vec3f {
  return FINISHES[style * FINISH_COUNT + index];
}
const TRIM = 0u; const FLOOR = 1u; const ROOF = 2u; const DOOR = 3u; const FOUNDATION = 4u;
const GLASS = 5u; const BOARD = 6u; const METAL = 7u; const SILL = 8u; const DAMAGE = 9u;

// The shared randomAt (terrain-noise.js), bit for bit.
fn hashAt(x: i32, z: i32, seed: u32) -> f32 {
  var value = (bitcast<u32>(x) * 0x45d9f3bu) ^ (bitcast<u32>(z) * 0x27d4eb2du) ^ seed;
  value = (value ^ (value >> 16u)) * 0x45d9f3bu;
  return f32(value ^ (value >> 16u)) / 4294967296.0;
}
// createModularBuilding's roll(a, b). Math.round rounds halves up, unlike WGSL round().
fn roll(a: f32, b: f32, seed: u32) -> f32 {
  return hashAt(i32(floor(a * 7.0 + 0.5)), i32(floor(b * 13.0 + 0.5)), seed ^ 0x51c3u);
}

// A tiling tone for a wall material, faded out once its features are smaller than a pixel.
fn wallTone(style: u32, along: f32, up: f32, footprint: f32) -> f32 {
  switch style {
    case 1u: {
      // Running bond, recessed bed joints and the sunlit lip below each joint.
      let course = up * 12.5;
      let row = floor(course);
      let column = along * 4.0 + fract(row * 0.5);
      let brick = hashAt(i32(floor(column)), i32(row), 1971u);
      let joint = min(fract(course), fract(column) * 3.0);
      let tone = select(0.8 + 0.32 * brick, 0.57, joint < 0.115);
      return mix(tone + select(0.0, 0.18, joint >= 0.115 && joint < 0.19), 0.91, smoothstep(0.018, 0.084, footprint));
    }
    case 2u: {
      // Cast panels with recessed form ties and vertical runoff.
      let panel = vec2f(along / 2.4, up / 1.4);
      let seam = min(fract(panel.x) * 1.7, fract(panel.y));
      let tie = abs(fract(panel * vec2f(2.0, 1.0)) - 0.5) * vec2f(1.2, 1.4);
      let hole = 1.0 - smoothstep(0.018, 0.032 + footprint, length(tie));
      let streak = hashAt(i32(floor(along * 10.0)), 0, 391u);
      let panelTone = 0.89 + 0.13 * hashAt(i32(floor(panel.x)), i32(floor(panel.y)), 4201u);
      let tone = panelTone + 0.065 * streak - 0.45 * hole - select(0.0, 0.25, seam < 0.012);
      return mix(tone, 0.97, smoothstep(0.028, 0.16, footprint));
    }
    case 3u: {
      // Overlapping clapboards cast a narrow shadow on the next board.
      let course = up * 5.6;
      let row = i32(floor(course));
      let x = along / 3.7 + hashAt(row, 1, 437u);
      let board = 0.8 + 0.21 * hashAt(row, i32(floor(x)), 811u);
      let light = 0.75 + 0.33 * fract(course);
      let tone = select(board * light, 0.48, fract(course) < 0.075 || fract(x) < 0.005);
      return mix(tone, 0.83, smoothstep(0.028, 0.11, footprint));
    }
    case 4u: {
      // Smooth irregular patches in hand-applied earthen plaster.
      let p = vec2f(along * 0.78, up * 1.12);
      let cell = vec2i(floor(p));
      let f = smoothstep(vec2f(0.0), vec2f(1.0), fract(p));
      let a = mix(hashAt(cell.x, cell.y, 4701u), hashAt(cell.x+1, cell.y, 4701u), f.x);
      let b = mix(hashAt(cell.x, cell.y+1, 4701u), hashAt(cell.x+1, cell.y+1, 4701u), f.x);
      return 0.8 + 0.32 * mix(a, b, f.y);
    }
    default: { return 1.0; }
  }
}

// The railway's ballast, seen from above: old sleepers every 0.72 m, weathered to different
// greys and browns, a few askew or gone; oil-dark between the rails and dusty on the shoulders.
// s is the distance along the line, across the offset from its centre.
fn sleeperAlbedo(s: f32, across: f32, ballast: vec3f, footprint: f32) -> vec3f {
  let n = floor(s / 0.72);
  let id = i32(n);
  let askew = (hashAt(id, 3, 5303u) - 0.5) * select(0.05, 0.22, hashAt(id, 4, 6007u) < 0.12);
  let f = s - n * 0.72 - 0.36 + across * askew + (hashAt(id, 5, 7121u) - 0.5) * 0.04;
  let shift = (hashAt(id, 6, 8329u) - 0.5) * 0.08;
  let gone = hashAt(id, 1, 977u) < 0.035;
  let sleeper = !gone && abs(f) < 0.1175 && abs(across - shift) < 1.28;
  let wear = hashAt(id, 2, 1013u);
  let wood = mix(vec3f(0.094, 0.053, 0.033), vec3f(0.186, 0.154, 0.119), wear * wear * 0.8);
  let sand = clamp((abs(across) - 1.3) / 0.9, 0.0, 1.0) * (0.55 + 0.45 * hashAt(i32(floor(s * 0.21)), 7, 911u));
  let stone = ballast * select(1.0, 0.86, abs(across) < 1.0) * (1.0 + vec3f(0.42, 0.32, 0.12) * sand)
    * (0.9 + 0.18 * hashAt(i32(floor(s * 6.0)), i32(floor(across * 6.0)), 4441u));
  let seat = 1.0 - 0.42 * (1.0 - smoothstep(0.055, 0.19, abs(abs(across) - 0.72)));
  let near = select(stone, wood, sleeper) * seat;
  let far = mix(stone, wood, select(0.0, 0.3, abs(across) < 1.28));
  return mix(near, far, smoothstep(0.04, 0.16, footprint));
}

struct Opening {
  // The wall panel around the opening, along the wall.
  start: f32,
  end: f32,
  // 0: no opening, 1: window, 2: entrance, 3: loading door.
  kind: u32,
  center: f32,
  size: vec3f,
}

fn plainPanel(start: f32, end: f32) -> Opening {
  return Opening(start, end, 0u, 0.0, vec3f(0.0));
}

fn openingKind(size: vec3f) -> u32 {
  return select(1u, 3u, size.y <= 0.0);
}

// adobeOpening in modular-building.js.
fn adobeSize(size: vec3f, buildingType: u32, adobe: bool) -> vec3f {
  if (!adobe || size.y <= 0.0) { return size; }
  if (buildingType == TYPE_CHURCH) { return vec3f(0.55, 2.9, 4.1); }
  if (buildingType == TYPE_WAREHOUSE) { return vec3f(0.9, 3.9, 4.6); }
  return vec3f(min(size.x, 0.8), 1.05, 1.85);
}

// One of townFacade's bays: windows evenly spaced between start and end.
fn bayAt(u: f32, start: f32, end: f32, pitch: f32, size: vec3f, fixed: f32, adobe: bool, seed: u32) -> Opening {
  let count = floor((end - start) / pitch);
  if (count < 1.0 || size.x <= 0.0) { return plainPanel(start, end); }
  let step = (end - start) / count;
  let k = clamp(floor((u - start) / step), 0.0, count - 1.0);
  let first = start + k * step;
  if (size.x >= step - 0.3) { return plainPanel(first, first + step); }
  var placed = size;
  var offset = 0.0;
  if (adobe && size.y > 0.0) {
    let slack = max(0.0, (step - size.x) / 2.0 - 0.45);
    offset = (roll(start + k * 3.7, fixed + 1.3, seed) - 0.5) * 2.0 * slack;
    placed.y = size.y + (roll(k, fixed + start, seed) - 0.5) * 0.24;
  }
  return Opening(first, first + step, openingKind(placed), first + step * 0.5 + offset, placed);
}

fn panelWith(start: f32, end: f32, size: vec3f, kind: u32) -> Opening {
  return Opening(start, end, kind, (start + end) * 0.5, size);
}

// The opening, if any, in the wall panel at u on one face and storey. Mirrors the town
// facade and the roadside layout in createModularBuilding.
fn openingAt(face: u32, u: f32, buildingType: u32, width: f32, length: f32, door: f32,
  ground: bool, top: bool, damaged: bool, adobe: bool, seed: u32) -> Opening {
  let wide = vec3f(1.62, 0.95, 2.08);
  let small = vec3f(0.66, 1.0, 2.02);
  let entry = vec3f(DOOR_WIDTH, 0.0, DOOR_HEIGHT);
  let fixed = select(select(0.0, width, face == 1u), length, face == 2u);
  let breachStart = width - 3.0;
  let breachEnd = width - 1.0;
  if (buildingType >= FIRST_TOWN) {
    let town = buildingType - FIRST_TOWN;
    let side = adobeSize(TOWN_WINDOWS[town], buildingType, adobe);
    let bay = select(TOWN_BAYS[town].x, max(3.4, TOWN_BAYS[town].x * 1.45), adobe);
    if (face == 0u) {
      let front = adobeSize(select(TOWN_WINDOWS[town], TOWN_FRONTS[town], ground), buildingType, adobe);
      if (u < 0.6) { return plainPanel(WALL * 0.5, 0.6); }
      if (u < door) { return bayAt(u, 0.6, door, select(TOWN_BAYS[town].y, bay, adobe), front, fixed, adobe, seed); }
      if (u < door + 2.0) {
        return panelWith(door, door + 2.0, select(side, entry, ground), select(1u, 2u, ground));
      }
      if (u < width - 0.6) {
        return bayAt(u, door + 2.0, width - 0.6, bay, select(front, side, buildingType == TYPE_WAREHOUSE), fixed, adobe, seed);
      }
      return plainPanel(width - 0.6, width - WALL * 0.5);
    }
    if (face == 2u) {
      if (u < breachStart) { return bayAt(u, WALL * 0.5, breachStart, bay, side, fixed, adobe, seed); }
      if (u < breachEnd) { return plainPanel(breachStart, breachEnd); }
      return plainPanel(breachEnd, width - WALL * 0.5);
    }
    return bayAt(u, WALL * 0.5, length - WALL * 0.5, bay, side, fixed, adobe, seed);
  }
  if (face == 0u) {
    if (u < 1.0) { return plainPanel(WALL * 0.5, 1.0); }
    if (u < 3.0) { return panelWith(1.0, 3.0, wide, 1u); }
    if (u < door) {
      if (buildingType == TYPE_APARTMENTS || buildingType == TYPE_MOTEL) {
        let metre = floor(u);
        if (fract(metre * 0.5) > 0.25) { return panelWith(metre, metre + 1.0, small, 1u); }
        return plainPanel(metre, metre + 1.0);
      }
      return plainPanel(3.0, door);
    }
    if (u < door + 2.0) {
      let doorway = ground || buildingType == TYPE_APARTMENTS;
      return panelWith(door, door + 2.0, select(wide, entry, doorway), select(1u, 2u, doorway));
    }
    if (u < width - 3.0) { return plainPanel(door + 2.0, width - 3.0); }
    if (u < width - 1.0) { return panelWith(width - 3.0, width - 1.0, wide, 1u); }
    return plainPanel(width - 1.0, width - WALL * 0.5);
  }
  if (face == 2u) {
    if (u < breachStart) { return plainPanel(WALL * 0.5, breachStart); }
    if (u < breachEnd) {
      if (damaged && top) { return plainPanel(breachStart, breachEnd); }
      return panelWith(breachStart, breachEnd, wide, 1u);
    }
    return plainPanel(breachEnd, width - WALL * 0.5);
  }
  if (u < 3.0) { return plainPanel(WALL * 0.5, 3.0); }
  if (u < 4.0) { return panelWith(3.0, 4.0, small, 1u); }
  if (buildingType == TYPE_WORKS && face == 1u) {
    if (u < 7.0) { return plainPanel(4.0, 7.0); }
    if (u < 12.0) { return panelWith(7.0, 12.0, vec3f(4.4, 0.0, 3.4), 3u); }
    return plainPanel(12.0, length - WALL * 0.5);
  }
  return plainPanel(4.0, length - WALL * 0.5);
}

struct Paint {
  color: vec3f,
  // 1 where the wall material's tone applies.
  patterned: f32,
}

// What a window, doorway or loading door shows at (du, y) from its centre and storey floor.
fn openingPaint(o: Opening, du: f32, y: f32, bottom: f32, fixed: f32, style: u32, adobe: bool, seed: u32) -> Paint {
  let span = o.size.x;
  let low = o.size.y;
  let high = o.size.z;
  let half = span * 0.5;
  let inside = abs(du) < half && y > low && y < high;
  if (o.kind == 2u) {
    // The entrance: the door leaf stands propped open beside it, so this is the dark room.
    if (inside) { return Paint(INTERIOR, 0.0); }
    if (adobe && y > high && y < high + 0.22 && abs(du) < half + 0.3) { return Paint(finish(style, BOARD), 0.0); }
    return Paint(vec3f(-1.0), 1.0);
  }
  if (o.kind == 3u) {
    if (adobe) {
      if (y > high && y < high + 0.28 && abs(du) < half + 0.35) { return Paint(finish(style, BOARD), 0.0); }
      if (inside) { return Paint(select(INTERIOR, finish(style, DOOR), du < -0.03), 0.0); }
      return Paint(vec3f(-1.0), 1.0);
    }
    // A roller door stuck part way down.
    if (y > high && y < high + 0.24 && abs(du) < half + 0.15) { return Paint(finish(style, TRIM), 0.0); }
    let down = high * (0.25 + 0.5 * roll(o.center, 5.0, seed));
    if (inside) {
      let slat = select(1.0, 0.82, fract((high - y) * 8.0) < 0.12);
      return Paint(select(INTERIOR, finish(style, METAL) * slat, y > high - down), 0.0);
    }
    return Paint(vec3f(-1.0), 1.0);
  }
  let fill = roll(o.center + fixed * 3.1, bottom + low, seed);
  let height = high - low;
  if (adobe) {
    if (y > high && y < high + 0.18 && abs(du) < half + 0.25) { return Paint(finish(style, BOARD), 0.0); }
    if (!inside) { return Paint(vec3f(-1.0), 1.0); }
    if (fill < 0.4) { return Paint(finish(style, DOOR), 0.0); }
    if (fill >= 0.6 && fill < 0.75) {
      let board = abs(y - (low + height * 0.3)) < 0.08 || abs(y - (low + height * 0.7)) < 0.08;
      if (board) { return Paint(finish(style, BOARD), 0.0); }
    }
    return Paint(INTERIOR, 0.0);
  }
  if (y > low - 0.07 && y <= low && abs(du) < half + 0.11) { return Paint(finish(style, SILL), 0.0); }
  if (y >= high && y < high + 0.14 && abs(du) < half + 0.08) { return Paint(finish(style, SILL), 0.0); }
  var boards = false;
  if (fill >= 0.56 && fill < 0.86 && y > low && y < high && abs(du) < half + 0.09) {
    // Boards nailed across, a few of them missing.
    let count = max(2.0, floor(height / 0.32 + 0.5));
    let index = floor((y - low) / height * count);
    let centre = low + (index + 0.5) * height / count;
    boards = abs(y - centre) < 0.085 && roll(o.center + index, fill * 9.0, seed) >= 0.18;
    if (boards) { return Paint(finish(style, BOARD) * (0.9 + 0.1 * fract(index * 0.37)), 0.0); }
  }
  if (!inside) { return Paint(vec3f(-1.0), 1.0); }
  if (abs(du) > half - 0.06 || y > high - 0.06) { return Paint(finish(style, TRIM), 0.0); }
  // Deep jambs, divided lights and a dusty sky reflection on the surviving panes.
  let pane = (y - low) / height;
  let reveal = min(half - abs(du), high - y);
  let shade = 0.46 + 0.54 * smoothstep(0.055, 0.19, reveal);
  let bar = (span > 1.4 && abs(du) < 0.024) || (height > 1.25 && abs(pane - 0.73) * height < 0.025);
  if (bar && fill < 0.56) { return Paint(finish(style, TRIM) * shade, 0.0); }
  let glass = (finish(style, GLASS) * (0.55 + pane * 0.6) + view.horizon.rgb * (0.025 + pane * 0.12)) * shade;
  if (fill < 0.38) { return Paint(glass, 0.0); }
  if (fill < 0.56) {
    // Broken: a jagged lower pane and a shard hanging from the top.
    let chip = hashAt(i32(floor(du * 14.0)), 2, seed);
    let lower = abs(du + span * 0.12) < span * 0.37 && pane < 0.22 + chip * 0.23;
    let shard = abs(du - span * 0.22) < span * 0.2 && y > high - height * 0.25;
    return Paint(select(INTERIOR, glass, lower || shard), 0.0);
  }
  return Paint(INTERIOR, 0.0);
}

// A facade box: walls, windows, doors, slab edges, plinth, parapet and roof, in building
// coordinates (x from the front-left corner along the front, z from the front towards the back).
fn facadeAlbedo(face: u32, local: vec3f, half: vec2f, code: u32, wall: vec3f, accent: vec3f,
  foundation: f32, seed: u32, footprint: f32) -> vec3f {
  let style = (code >> STYLE_SHIFT) & 7u;
  let fields = code >> FIELD_SHIFT;
  let buildingType = fields & 15u;
  let storeys = (fields >> 4u) & 7u;
  let damaged = ((fields >> 7u) & 1u) != 0u;
  let door = f32((fields >> 8u) & 63u);
  let adobe = style == STYLE_ADOBE;
  let width = half.x * 2.0 - WALL;
  let length = half.y * 2.0 - WALL;
  let x = local.x + width * 0.5;
  let z = local.z + length * 0.5;
  let y = local.y - foundation - SLAB;
  let tall = buildingType == TYPE_WORKS || buildingType == TYPE_WAREHOUSE || buildingType == TYPE_CHURCH;
  let levelHeight = select(STOREY, select(select(5.6, 4.6, buildingType == TYPE_WORKS), 6.4, buildingType == TYPE_CHURCH), tall);
  let roof = select(f32(storeys) * STOREY, levelHeight, tall);
  if (face == 4u) {
    // The roof deck inside a parapet rim, open over a collapsed corner.
    let rim = min(min(x + WALL * 0.5, width + WALL * 0.5 - x), min(z + WALL * 0.5, length + WALL * 0.5 - z));
    if (damaged && x > width - 3.0 && x < width - 1.0) {
      var edge = width - 3.0;
      for (var i = 0u; i < ${DAMAGE_STRIPS.length}u; i++) {
        let strip = ROOF_STRIPS[i];
        if (x < edge + strip.x) {
          let setback = length - strip.y;
          if (z > setback) { return INTERIOR; }
          if (z > setback - 0.14) { return finish(style, DAMAGE); }
          break;
        }
        edge += strip.x;
      }
    }
    if (rim < WALL) { return select(accent, wall, adobe) * wallTone(style, x + z, 0.0, footprint); }
    return finish(style, ROOF) * (0.92 + 0.08 * hashAt(i32(floor(x * 0.5)), i32(floor(z * 0.5)), 77u));
  }
  let alongX = face == 0u || face == 2u;
  let u = select(z, x, alongX);
  let wallLength = select(length, width, alongX);
  // Pattern coordinates run the same way round the building, so courses meet at the corners.
  let along = select(select(z, length - z, face == 1u), select(width - x, x, face == 0u), alongX);
  // Dust and shade accumulate at street level and below the projecting cornice.
  let baseLight = 0.62 + 0.38 * smoothstep(0.0, 1.65, y);
  let eaves = 0.68 + 0.32 * smoothstep(0.0, 0.45, roof - y);
  let streak = hashAt(i32(floor(along * 5.5)), 7, seed);
  let run = (1.0 - smoothstep(0.0, 0.45 + streak * 1.8, roof - y)) * streak;
  let tone = wallTone(style, along, y, footprint) * baseLight * select(eaves - run * 0.17, 1.0, y >= roof);
  if (y < 0.0) { return finish(style, FOUNDATION); }
  if (y >= roof) {
    if (adobe) { return wall * tone; }
    if (y < roof + PARAPET_CORNICE) { return finish(style, SILL); }
    return accent * tone;
  }
  let storey = min(floor(y / STOREY), f32(storeys) - 1.0);
  let bottom = storey * STOREY;
  let level = y - bottom;
  let top = storey == f32(storeys) - 1.0;
  let ceiling = select(STOREY, levelHeight, tall);
  // The slab edge between storeys, and the roof slab; adobe plaster covers both.
  if (level > ceiling - SLAB) {
    if (adobe) { return wall * tone; }
    return finish(style, select(FLOOR, ROOF, top));
  }
  // Corner posts.
  if (u < WALL * 0.5 || u > wallLength - WALL * 0.5) { return accent * tone; }
  let ground = storey == 0.0;
  let fixed = select(select(0.0, width, face == 1u), length, face == 2u);
  let o = openingAt(face, u, buildingType, width, length, door, ground, top, damaged, adobe, seed);
  // A darker plinth along the base, broken at the entrance.
  let atEntrance = face == 0u && abs(u - (door + 1.0)) < DOOR_WIDTH * 0.5 + 0.1;
  if (y < PLINTH && !atEntrance) { return finish(style, FOUNDATION); }
  // The upper wall of a collapsed back corner: broken strips and open sky into the room.
  if (damaged && top && face == 2u && u > width - 3.0 && u < width - 1.0) {
    var edge = width - 3.0;
    for (var i = 0u; i < ${DAMAGE_STRIPS.length}u; i++) {
      let strip = WALL_STRIPS[i];
      if (u < edge + strip.x) {
        if (level > strip.y) { return INTERIOR; }
        if (level > strip.y - 0.16) { return finish(style, DAMAGE); }
        return wall * tone;
      }
      edge += strip.x;
    }
  }
  if (o.kind == 0u) { return wall * tone; }
  let paint = openingPaint(o, u - o.center, level, bottom, fixed, style, adobe, seed);
  if (paint.color.x >= 0.0) { return paint.color; }
  let below = o.size.y - level;
  let drip = (1.0 - smoothstep(0.0, 0.15 + streak * 0.65, below)) *
    (1.0 - smoothstep(0.0, 0.14, abs(u - o.center) - o.size.x * 0.5));
  return accent * tone * select(1.0, 1.0 - 0.27 * drip, below > 0.0);
}

// A sign board's painted face: border and word in cream on the board colour. A text sign
// (bit 5 of its fields) carries its own letters in fields, b and c (prop-record.js textSign).
// uv runs left to right and bottom to top as seen from the front; size is the face in metres.
fn signLetter(fields: u32, b: u32, c: u32, slot: u32) -> u32 {
  if (slot < 2u) { return (fields >> (7u + 5u * slot)) & 31u; }
  if (slot < 6u) { return (b >> (5u * (slot - 2u))) & 31u; }
  return (c >> (5u * (slot - 6u))) & 31u;
}
fn signAlbedo(uv: vec2f, size: vec2f, fields: u32, b: u32, c: u32, board: vec3f) -> vec3f {
  let cream = ${vec3(0xe2d5b3)};
  let line = ${vec3(0xd4c5a4)};
  let text = ((fields >> 5u) & 1u) != 0u;
  let word = fields & 15u;
  var count = word;
  if (!text) { count = WORD_LENGTHS[word]; }
  let inset = min(size.x, size.y) * 0.07;
  let fromEdge = min(min(uv.x, 1.0 - uv.x) * size.x, min(uv.y, 1.0 - uv.y) * size.y);
  let border = !text || count == 0u;
  if (border && fromEdge > inset && fromEdge < inset + max(0.025, size.y * 0.04)) { return line; }
  if (count == 0u) { return board; }
  let columns = f32(count * 6u - 1u);
  // Text signs keep the cell to their height, so boxes side by side space their letters alike.
  let cell = select(min(size.y * 0.62 / 7.0, size.x * 0.84 / columns), size.y * 0.62 / 7.0, text);
  let textWidth = columns * cell;
  let px = (uv.x * size.x - (size.x - textWidth) * 0.5) / cell;
  let py = (uv.y * size.y - (size.y - 7.0 * cell) * 0.5) / cell;
  if (px < 0.0 || py < 0.0 || px >= columns || py >= 7.0) { return board; }
  let slot = u32(px) / 6u;
  let column = u32(px) % 6u;
  if (column == 5u) { return board; }
  let row = 6u - u32(py);
  var letter = signLetter(fields, b, c, slot);
  if (!text) { letter = WORD_LETTERS[word * MAX_WORD + slot]; }
  let glyph = GLYPHS[letter];
  let bits = select(glyph.x >> (row * 5u), glyph.y, row == 6u);
  return select(board, cream, ((bits >> (4u - column)) & 1u) != 0u);
}
`;
