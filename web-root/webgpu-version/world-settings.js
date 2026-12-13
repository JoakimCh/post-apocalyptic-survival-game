// Value keys go into saves. Labels, grouping and order can change independently.
export const statusLabels = { live: 'Implemented', trial: 'Experimental', planned: 'Planned' };
const settings = [];
function group(section, rows) {
  for (const [key, label, choices, description, status = 'planned', editable = false] of rows) {
    const values = choices.split('|');
    settings.push({ section, key, label, values, defaultValue: values[0], description, status, editable });
  }
}
const amount = 'Normal|None|Rare|Abundant';
const toggle = 'On|Off';
group('Landscape', [
  ['relief', 'Mountain height', 'normal|flat|dramatic', 'Changes ridge heights and the shape of the skyline.', 'live'],
  ['states', 'Number of states', '5|1|2|3|4|6|7|8|9|10|11|12', 'The settled region. Current maps always generate five states.'],
  ['spacing', 'State spacing', 'Normal|Close|Far apart', 'Distance between populated regions.'],
  ['scale', 'State size', 'Mixed|Small|Large', 'Land reserved for each state and its towns.'],
  ['density', 'Settlement density', 'Normal|Sparse|Dense', 'Frequency of towns and hamlets.'],
  ['frontier', 'Frontier activity', 'Sparse|Desolate|Lively', 'How far occupied sites extend into the wilderness.'],
  ['plants', 'Vegetation', 'Sparse|Barren|Recovering|Lush', 'Surviving plant life across the landscape.'],
  ['water', 'Water availability', 'Normal|Scarce|Abundant', 'Distribution of natural water sources.'],
  ['underground', 'Mines and caves', amount, 'Frequency of underground entrances.'],
  ['vaults', 'Inhabited vaults', 'Extremely rare|None|Rare|Common', 'Chance that a shelter still houses a community.'],
  ['boundary', 'Radiation boundary', toggle, 'Radiation warnings and the Angel rescue at the frontier.'],
]);
group('Civilization', [
  ['population', 'Population', 'Normal|Very low|Low|High|Very high', 'Residents per inhabited settlement.'],
  ['recovery', 'Civilization recovery', 'Struggling|Collapsed|Rebuilding|Thriving', 'Condition of towns and their services at the start.'],
  ['vehicles', 'Working vehicles', 'Rare|Extremely rare|Normal|Common', 'How many residents have running vehicles.'],
  ['resources', 'Supplies', 'Scarce|Desperate|Normal|Abundant', 'Availability of useful goods in the world.'],
  ['fuel', 'Fuel availability', 'Scarce|Very scarce|Normal|Abundant', 'Fuel reserves at staffed stations.'],
  ['economy', 'Economy difficulty', 'Normal|Forgiving|Harsh', 'Trading conditions and cost of services.', 'planned', true],
  ['raiders', 'Raider activity', 'Normal|None|Low|High|Extreme', 'Frequency of raider encounters.', 'planned', true],
  ['monsters', 'Monster population', 'Normal|None|Low|High|Extreme', 'Presence of mutated creatures.', 'planned', true],
  ['events', 'World events', 'Normal|Off|Rare|Frequent', 'Frequency of incidents and calls for assistance.', 'planned', true],
]);
group('Starting conditions', [
  ['hour', 'Starting hour', '12|0|3|6|9|15|18|21', 'Local time on the first day.', 'live'],
  ['weather', 'Starting weather', 'auto|clear|wispy|scattered|overcast', 'Use changing weather or start with a chosen sky.', 'live'],
  ['gear', 'Starting supplies', 'Standard|Minimal|Well supplied', 'Equipment and provisions for the first trip.'],
  ['vehicle', 'Starting vehicle', 'Traveler choice|None|Sedan|Pickup|Buggy', 'The first vehicle available to the traveler.'],
  ['condition', 'Vehicle condition', 'Used|Damaged|Restored', 'Mechanical wear at the start.'],
  ['money', 'Starting money', 'Modest|None|Generous', 'Initial trading funds.'],
  ['permadeath', 'Permanent death', 'Off|On', 'Whether death ends a character’s journey.'],
]);
group('Survival', [
  ['difficulty', 'Survival difficulty', 'Normal|Relaxed|Hard', 'Overall severity of survival needs.', 'planned', true],
  ['hunger', 'Hunger', toggle, 'Food requirements during travel.', 'planned', true],
  ['thirst', 'Thirst', toggle, 'Drinking water requirements.', 'planned', true],
  ['fatigue', 'Fatigue', toggle, 'Need for sleep and rest.', 'planned', true],
  ['consumption', 'Fuel consumption', 'Realistic|Off|Reduced|High', 'Fuel used by driving.', 'planned', true],
  ['duration', 'Day and night cycle', '20|10|40|60|120', 'Real minutes per full day. Affects the world clock and farm routines. Test timing before relying on it.', 'trial', true],
  ['friendlyFire', 'Friendly fire', 'Off|On', 'Whether companions can injure each other.', 'planned', true],
  ['offline', 'Offline progression', 'Off|On', 'Advance the simulation while the world is closed.', 'planned', true],
]);
export const catalog = settings;
export const presets = {
  'Classic Wasteland': {},
  'The Last Survivors': { population: 'Very low', recovery: 'Collapsed', frontier: 'Desolate', resources: 'Desperate', gear: 'Minimal', hour: '6' },
  'Rebuilding Civilization': { population: 'High', recovery: 'Rebuilding', density: 'Dense', plants: 'Recovering', economy: 'Forgiving', weather: 'clear' },
  'Hostile Territory': { raiders: 'Extreme', monsters: 'High', difficulty: 'Hard', condition: 'Damaged', relief: 'dramatic', hour: '18' },
};
export function presetValues(name) {
  if (!Object.hasOwn(presets, name)) throw Error('Unknown preset.');
  return Object.fromEntries(catalog.map(s => [s.key, presets[name][s.key] ?? s.defaultValue]));
}
export function displayValue(key, value) {
  if (key === 'hour') return value.padStart(2, '0') + ':00';
  if (key === 'duration') return value + ' min';
  return value === 'auto' ? 'Changing' : value[0].toUpperCase() + value.slice(1);
}
export const randomSeed = () => crypto.getRandomValues(new Int32Array(1))[0];
export function parseSeed(text) {
  const seed = Number(text);
  if (!/^-?\d+$/.test(String(text).trim()) || (seed | 0) !== seed)
    throw Error('Enter a whole seed between −2147483648 and 2147483647.');
  return seed;
}

// Each slot records which effects were active when its owner last reviewed it.
// A new implementation of a previously planned setting requires review.
export const activeKeys = () => catalog.filter(s => s.status !== 'planned').map(s => s.key);
export function reviewKeys(world) {
  return activeKeys().filter(key => !world.approved.includes(key));
}
export function worldRecord({ name, seed, settings, approved = activeKeys() }) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 60) throw Error('Enter a world name of up to 60 characters.');
  if (!Array.isArray(approved) || !settings || typeof settings !== 'object' || Array.isArray(settings)) throw Error('Incomplete world settings.');
  const values = {};
  for (const s of catalog) {
    const value = Object.hasOwn(settings, s.key) ? settings[s.key] : s.defaultValue;
    if (!s.values.includes(value)) throw Error('Invalid setting for ' + s.label + '.');
    values[s.key] = value;
  }
  return { version: 1, name: name.trim(), seed: parseSeed(seed), settings: values,
    approved: activeKeys().filter(key => approved.includes(key)) };
}
export function updateWorld(world, input) {
  if (parseSeed(input.seed) !== world.seed) throw Error('Create a new world to change the seed.');
  const next = worldRecord(input);
  for (const field of catalog) {
    if (!field.editable && world.approved.includes(field.key) && world.settings[field.key] !== next.settings[field.key])
      throw Error(field.label + ' is fixed for this world.');
  }
  return { ...world, ...next };
}
