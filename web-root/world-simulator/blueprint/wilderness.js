import { cell } from './mosaic.js';
// Relative crossing time on foot, in a buggy and in a road car. Zero excludes a mode.
export const costs = {
  plain: [1, 1, 2],
  nature: [1.1, 1.2, 2],
  hills: [1.6, 2, 0],
  pass: [2, 2.5, 0],
  switchback: [3, 4, 0],
  ridge: [4, 0, 0],
  massif: [6, 0, 0],
  lake: [0, 0, 0],
};
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function nearest(list, p) {
  return list.reduce((a, b) => (!a || distance(p, b) < distance(p, a) ? b : a), null);
}
export function roll(seed, key) {
  let n = seed;
  for (const ch of key) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return (n ^ (n >>> 16)) >>> 0;
}
export function landscape(grid, states, towns, config) {
  const fields = grid.tiles.filter((t) => costs[t.terrain][2]);
  for (const t of grid.tiles) {
    const owner = states.find((s) => Math.abs(s.x - t.x) < s.width / 2 && Math.abs(s.y - t.y) < s.height / 2);
    t.parent = owner?.id ?? 'world';
  }
  for (const town of towns) {
    const here = grid.tiles.find(
      (t) => t.u === Math.floor(town.x / cell) && t.v === Math.floor(town.y / cell),
    );
    if (here?.terrain !== 'lake') continue;
    const land = nearest(
      grid.tiles.filter(
        (t) =>
          t.parent === town.parent &&
          t.terrain !== 'lake' &&
          towns.every((other) => other === town || distance(t, other) > 475),
      ),
      town,
    );
    if (land) Object.assign(town, { x: land.x, y: land.y, gate: nearest(grid.crossings, land).id });
  }
  for (const farm of towns.filter((t) => t.kind === 'farm')) {
    const field = nearest(
      fields.filter(
        (t) => t.parent === farm.parent && towns.every((other) => other === farm || distance(t, other) > 520),
      ),
      farm,
    );
    if (field)
      Object.assign(farm, {
        x: field.x,
        y: field.y,
        gate: nearest(grid.crossings, field).id,
        field: field.id,
      });
  }
}

export const species = [
  'Wolves',
  'Feral dogs',
  'Wild boars',
  'Mutant stalkers',
  'Burrowers',
  'Pronghorn',
  'Vultures',
];
export function backcountry(area) {
  const { tiles, seed, config, crossings, features, towns } = area;
  const wild = (area.wild = []);
  const candidates = tiles.filter((t) => t.terrain !== 'lake' && towns.every((p) => distance(p, t) > 475));
  const keys = new Map(candidates.map((t) => [t, roll(seed, t.id)]));
  candidates.sort((a, b) => keys.get(a) - keys.get(b));
  const used = new Set();
  function pick(test) {
    const t = candidates.find((p) => !used.has(p) && test(p));
    if (t) used.add(t);
    return t;
  }
  function point(t, kind, name, n) {
    return {
      kind,
      id: 'wild:' + kind + ':' + n,
      name: name + ' ' + (n + 1),
      parent: t.parent,
      x: t.x,
      y: t.y,
      cell: t.id,
    };
  }
  const outside = (t) => t.parent === 'world';
  const rocky = (t) => ['ridge', 'massif', 'pass', 'switchback', 'hills'].includes(t.terrain);
  const open = (t) => costs[t.terrain][2] > 0;
  const units = Math.max(1, Math.ceil(tiles.length / 380));
  for (const [kind, label, layer] of [
    ['mine', 'Ridge mine', 'underground'],
    ['vault', 'Vault W', 'underground'],
    ['cave', 'Sinkhole', 'underground'],
    ['raider', 'Dust runner camp', 'raiders'],
    ['habitat', 'Wild den', 'wildlife'],
  ]) {
    for (let i = 0; i < units * 2; i++) {
      const t = pick((t) => outside(t) && (!['mine', 'cave'].includes(kind) || rocky(t)));
      if (!t || config[layer] === 'Off' || (i >= units && config[layer] !== 'Many')) continue;
      const s = point(t, kind, label, i);
      s.anchor = nearest(crossings, t).id;
      s.reason = 'Independent site beyond state borders';
      s.terrain = t.terrain;
      if (['raider', 'habitat'].includes(kind)) s.radius = 850;

      features.push(s);
    }
  }
  for (const s of features.filter((s) => s.parent !== 'world')) {
    const t = tiles.find((t) => t.u === Math.floor(s.x / cell) && t.v === Math.floor(s.y / cell));
    if (t?.terrain === 'lake') {
      const dry = nearest(
        candidates.filter((p) => p.parent === s.parent && !used.has(p)),
        s,
      );
      if (dry) {
        s.x = dry.x;
        s.y = dry.y;
        used.add(dry);
      }
    }
  }
  const plants = [
    'Prickly pear',
    'Berry bush',
    'Desert fig',
    'Edible agave',
    'Medicinal aloe',
    'Toxic nightshade',
  ];
  for (const [kind, count, list] of [
    ['homestead', config.frontier === 'Empty' ? 0 : units, ['Freehold farm']],
    ['plant', units * 16, plants],
    ['hulk', units * 6, ['Wrecked van', 'Wrecked buggy']],
    ['shelter', units * 4, ['Ruined motel', 'Abandoned depot']],
    ['pack', units * species.length, species],
  ]) {
    for (let i = 0; i < count; i++) {
      const t = pick((p) =>
        kind === 'homestead'
          ? outside(p) && open(p)
          : kind === 'pack' || !['massif', 'ridge'].includes(p.terrain),
      );
      if (!t) break;
      if (kind === 'pack' && config.wildlife === 'Off') continue;
      const type = list[i % list.length];
      wild.push({ ...point(t, kind, type, i), type, gate: nearest(crossings, t).id });
    }
  }
}
