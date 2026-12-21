// All rolls are keyed by site and purpose. Adding a bedroom or changing a
// population override must not reroll the neighboring mine.
export const variants = {
  vaultLife: ['Mixed', 'Abandoned', 'Isolationists', 'Self-sufficient', 'Scouts', 'Traders'],
  mineSize: ['Mixed', 'Prospect', 'Production mine', 'Deep complex'],
  mineLife: ['Mixed', 'Empty', 'Giant rats', 'Cliff scavengers', 'Amphibians', 'Territorial beast'],
  raiderStyle: ['Mixed', 'Nomads', 'Toll gang', 'Salvage crew', 'Motor band'],
};

function roll(seed, key, n) {
  let h = seed;
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  return ((h ^ (h >>> 15)) >>> 0) % n;
}

const vaults = {
  Abandoned: [
    'No contact',
    'Offline',
    'Stripped storeroom',
    'The last residents left after the pumps failed.',
  ],
  Isolationists: [
    'Sealed',
    'Rationed',
    'Guard post',
    'The council distrusts surface reports and forbids expeditions.',
  ],
  'Self-sufficient': [
    'Sealed',
    'Surplus',
    'Hydroponic garden',
    'Closed water and food cycles let families stay below by choice.',
  ],
  Scouts: [
    'Expeditions',
    'Intermittent',
    'Survey office',
    'Survey teams search for replacement parts and chart safe approaches.',
  ],
  Traders: [
    'Trade',
    'Stable',
    'Exchange depot',
    'Caravans exchange purified water for grain and machine parts.',
  ],
};
const camps = {
  Nomads: [3, 6, 'Tent circle', 'Barter for food before moving on', 0.65],
  'Toll gang': [6, 9, 'Road barricade', 'Demand tribute from passing traffic', 1],
  'Salvage crew': [5, 8, 'Dismantling yard', 'Strip wrecks and bargain for tools', 0.8],
  'Motor band': [8, 11, 'Vehicle shed', 'Range beyond camp in search of fuel', 1.6],
};
const creatures = {
  Empty: ['Abandoned gallery', 0, 0],
  'Giant rats': ['Spoiled food store', 5, 14],
  'Cliff scavengers': ['Dry shaft ledge', 2, 7],
  Amphibians: ['Flooded sump', 2, 5],
  'Territorial beast': ['Isolated cavern', 1, 1],
};

export function varySites(area) {
  for (const s of area.features) {
    if (!['vault', 'mine', 'raider'].includes(s.kind)) continue;
    const draw = (key, n) => roll(area.seed, s.id + '/' + key, n);
    // Weights follow the menu order after Mixed. Overrides bypass only this draw.
    function choose(key, weights, tag = '') {
      if (area.config[key] !== 'Mixed') return area.config[key];
      let ticket = draw(
        key + tag,
        weights.reduce((a, b) => a + b),
      );
      return variants[key][1 + weights.findIndex((w) => (ticket -= w) < 0)];
    }
    const state = area.states.find((t) => t.id === s.parent);
    if (s.kind === 'vault') {
      const type = choose('vaultLife', [50, 17, 8, 15, 10]);
      const [contact, power, room, reason] = vaults[type];
      const residents = type === 'Abandoned' ? 0 : 18 + draw('population', 83);
      const teams = contact === 'Expeditions' || contact === 'Trade' ? 1 + draw('teams', 3) : 0;
      s.profile = { type, contact, power, room, residents, teams };
      if (teams)
        s.profile.partner = (
          state ??
          area.states.reduce((a, b) =>
            Math.hypot(a.x - s.x, a.y - s.y) < Math.hypot(b.x - s.x, b.y - s.y) ? a : b,
          )
        ).hub;
      s.reason = reason;
    } else if (s.kind === 'raider') {
      const type = choose('raiderStyle', [25, 30, 30, 15]);
      const [min, spread, room, goal, reach] = camps[type];
      const members = min + draw('members', spread);
      const vehicles =
        type === 'Motor band' ? 2 + draw('fleet', 3) : type === 'Nomads' ? draw('wagon', 2) : 0;
      s.profile = { type, members, vehicles, room };
      if (type === 'Toll gang')
        s.profile.road = area.roads.find((r) =>
          r.ends.includes(area.towns.find((t) => t.id === s.anchor)?.gate ?? s.anchor),
        ).id;
      s.radius = Math.round(s.radius * reach);
      s.reason = goal;
    } else {
      const type = choose('mineSize', [30, 50, 20]);
      const count =
        type === 'Prospect' ? 1 : type === 'Production mine' ? 2 + draw('levels', 2) : 4 + draw('levels', 3);
      let depth = 0;
      const levels = Array.from({ length: count }, (_, i) => {
        depth += 10 + draw('depth' + i, 19);
        const species = choose('mineLife', [35, 23, 23, 16, 3], i);
        const [habitat, min, spread] = creatures[species];
        const monsters = min + (spread ? draw('colony' + i, spread) : 0);
        return { depth, species, habitat, monsters, length: 18 + draw('drift' + i, 25) };
      });
      s.profile = { type, levels, monsters: levels.reduce((n, l) => n + l.monsters, 0) };
    }
  }
}

export function workings(site, node) {
  let above = node(site.id, 'head', 'Headframe', 'shaft', 12, 0);
  for (const [i, l] of site.profile.levels.entries()) {
    const suffix = i ? '-' + (i + 1) : '';
    const label = 'Level ' + (i + 1) + ' · ';
    const y = i * 18;
    above = node(above, 'shaft' + suffix, label + 'Shaft landing', 'shaft', 12, y, -l.depth);
    node(above, 'face' + suffix, label + 'Ore face', 'workings', 12 + l.length, y, -l.depth);
    node(above, 'gallery' + suffix, label + l.habitat, 'chamber', -l.length, y, -l.depth, {
      species: l.species,
      monsters: l.monsters,
    });
    if (!i) node(above, 'tools', 'Machinery bay', 'chamber', 12, -20, -l.depth);
  }
}
