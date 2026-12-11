import { ANGLE_STRIDE, PROP } from './prop-meshes.js?v=native-93-weathering';

// One prop record, as the worker writes it. The renderer appends four words of tile
// data (see prop-storage.js), so the GPU reads four vec4s per prop:
//   root   x, base y, z, height
//   shape  half width, half length, kind * ANGLE_STRIDE + yaw, packed colour
//   detail surface code, then three words whose meaning depends on the surface
//   ground tile x, tile z, tile size, atlas layer
// Every number is an exact float: colours and codes stay below 2^24.
export const RECORD_WORDS = 12;
// A tile also lists the buildings whose centre it holds, for choosing which ones to open:
// centre x and z (rounded as the records round them), footprint radius, and roof top.
export const FOOTPRINT_WORDS = 4;
export const GPU_RECORD_WORDS = 16;

// Plants, rocks and ruins are NONE: the vertex shader shapes them from their kind.
// Every other surface is an oriented box.
export const SURFACE = Object.freeze({
  NONE: 0,
  // A plain box. detail: pitch about the box's x axis; indoor face mask; and, for plain or vehicle boxes, roll
  // about its z axis (applied first: three.js 'YXZ' order with the native yaw's sign flipped).
  BOX: 1,
  // A modular building's walls, windows and doors, and a flat roof with its parapet.
  // detail: foundation depth, building seed, accent colour.
  FACADE: 2,
  // A gable roof's triangular prism: end walls in the box colour, slopes in the roof colour.
  // detail: roof colour.
  GABLE: 3,
  // A sign board with a painted word. The code carries the word and the painted faces.
  SIGN: 4,
});
export const SURFACE_BITS = 3;

// Wall patterns, in the order the shader's pattern switch uses.
// `sleepers` is the railway's ballast: sleepers painted across a box's top (rail-models.js).
export const STYLE = Object.freeze({ none: 0, brick: 1, concrete: 2, timber: 3, adobe: 4, sleepers: 5, guardrail: 6, vehicle: 7 });
const STYLE_SHIFT = SURFACE_BITS;

// Words painted on signs, in the order of the shader's word table.
export const SIGN_WORDS = Object.freeze(['FUEL', 'MOTEL', 'DINER', 'FACTORY', 'APARTMENTS', 'WAREHOUSE', 'SCHOOL', 'STORE']);
// Which faces carry the word: the box's -z face, or both x faces.
export const SIGN_FACES = Object.freeze({ front: 0, sides: 1 });

// Facade building types, in the order of the shader's opening rules.
export const FACADE_TYPES = Object.freeze(['fuel', 'apartments', 'motel', 'works', 'diner',
  'house', 'shop', 'warehouse', 'church', 'school']);

// Colours authored for the native renderer use packSurfaceColor (surface-data.js), with linear
// channels. The renderer shows a stored colour c as sqrt(c * light). Squaring an sRGB palette
// colour here makes an unlit surface show the colour the palette asked for.
export function paletteColor(hex) {
  const channel = shift => Math.round(((hex >> shift & 255) / 255) ** 2 * 255);
  return channel(16) | channel(8) << 8 | channel(0) << 16;
}

export function surfaceCode(surface, style = 'none', fields = 0) {
  return surface | (STYLE[style] ?? 0) << STYLE_SHIFT | fields << (STYLE_SHIFT + 3);
}

// Only the wreck chassis casts a contact shadow. The moving car has its own.
export const VEHICLE = Object.freeze({
  chassis: surfaceCode(SURFACE.BOX, 'vehicle', 1),
  tyre: surfaceCode(SURFACE.BOX, 'vehicle', 2),
  cabin: surfaceCode(SURFACE.BOX, 'vehicle', 3),
  playerCabin: surfaceCode(SURFACE.BOX, 'vehicle', 4),
  playerBody: surfaceCode(SURFACE.BOX, 'vehicle', 5),
});

// Fields above the surface and style bits, for a facade body.
export function facadeFields({ type, storeys, damaged, door }) {
  const index = FACADE_TYPES.indexOf(type);
  if (index < 0) throw new Error(`No facade rules for ${type}`);
  return index | (Math.max(1, Math.min(7, storeys)) << 4) | (damaged ? 1 << 7 : 0) | (Math.max(0, Math.min(63, door)) << 8);
}

// Free text on a sign: up to SIGN_TEXT_MAX letters from TEXT_ALPHABET, 5 bits each, two in the
// code's fields and four each in the detail words b and c. A text sign with no letters is a
// blank board with its border; one with letters has no border, so several can stand side by
// side on a board as one line (see rail-models.js's station name board).
export const TEXT_ALPHABET = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const SIGN_TEXT_MAX = 10;
const TEXT_FLAG = 1 << 5;
export function textSign(text, faces) {
  const codes = [...text.toUpperCase()].map(letter => Math.max(0, TEXT_ALPHABET.indexOf(letter)));
  if (codes.length > SIGN_TEXT_MAX) throw new Error(`Sign text over ${SIGN_TEXT_MAX} letters: ${text}`);
  const pack = (from, count) => codes.slice(from, from + count).reduce((bits, code, i) => bits | code << (5 * i), 0);
  return { fields: codes.length | SIGN_FACES[faces] << 4 | TEXT_FLAG | pack(0, 2) << 7, b: pack(2, 4), c: pack(6, 4) };
}

export function signFields(word, faces) {
  const index = SIGN_WORDS.indexOf(word);
  if (index < 0) throw new Error(`No sign word ${word}`);
  return index | SIGN_FACES[faces] << 4;
}

// A plant, rock or ruin: the shader shapes it from `kind`.
// `variant` picks one of the kind's mesh forms (detail y).
export function pushPlant(out, x, y, z, height, radiusX, radiusZ, kind, yaw, color, variant = 0) {
  out.push(x, y, z, height, radiusX, radiusZ, kind * ANGLE_STRIDE + yaw, color, 0, variant, 0, 0);
}

// A grass patch over one plant cell centred on (x, z): the shares of its tufts that are green
// grass and dry stubble go in the detail words (the shader drapes the tufts on the ground).
export function pushGrass(out, x, y, z, green, dry) {
  out.push(x, y, z, 1, 4, 4, PROP.GRASS * ANGLE_STRIDE, 0, 0, green, dry, 0);
}

// An oriented box standing on (x, y, z), yawed in the native prop convention.
export function pushBox(out, { x, y, z, width, height, length, yaw = 0, color,
  code = SURFACE.BOX, a = 0, b = 0, c = 0 }) {
  out.push(x, y, z, height, width / 2, length / 2, wrapYaw(yaw), color, code, a, b, c);
}

export function wrapYaw(yaw) {
  const turn = 2 * Math.PI;
  return ((yaw % turn) + turn) % turn;
}

export const recordCount = props => props.length / RECORD_WORDS;
export const recordKind = (props, index) => Math.floor(props[index * RECORD_WORDS + 6] / ANGLE_STRIDE);
export const recordSurface = (props, index) => props[index * RECORD_WORDS + 8] & ((1 << SURFACE_BITS) - 1);
