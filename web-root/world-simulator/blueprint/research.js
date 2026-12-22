import { defaults } from './region.js';

// Each recipe replaces the entire draft. Keep stable IDs and increment the
// revision when a research question or starting condition changes.
const classic = 20261201;
function recipe(id, title, question, seed, options = {}) {
  return {
    id,
    revision: 1,
    title,
    question,
    seed,
    config: {
      ...defaults,
      energy: 'Off',
      traction: 'Independent',
      service: 'Off',
      government: 'Legacy',
      roads: 'Connected',
      wilderness: 'Legacy',
      ...options,
    },
  };
}

export const studies = [
  recipe(
    'pact',
    'The price of passage',
    'At 07:00 compare Trade pact and Embargo in Supply → Camps. Inspect Copper Basin at 08:30, 09:00, 09:20 and 10:00.',
    classic,
    {
      ...defaults,
      size: 'Custom',
      states: 2,
      crime: 'Off',
      raiders: 'Many',
      raiderStyle: 'Motor band',
      relations: 'Trade pact',
    },
  ),
  recipe(
    'fieldwork',
    'The silent pump',
    'At 07:00 open Supply → Production and trigger Pump failure. Follow Ivy Cross to the field and back. Repeat on seed 17 for a predator encounter.',
    classic,
    { ...defaults, size: 'Custom', states: 2, crime: 'Off' },
  ),
  recipe(
    'hazard',
    'Who takes the job?',
    'At 08:00 stage a shooting in Wolf Valley. Inspect load #3 in Supply at 11:20 and 11:45. Repeat with seed 1 in Eagle Junction and check at 12:30.',
    classic,
    { ...defaults, size: 'Custom', states: 2, service: 'Prefer rail', crime: 'Off' },
  ),
  recipe(
    'pickup',
    'Five minutes at the door',
    'Follow Cole Ford and Leo Moss at 07:02. Compare 07:06 with and without interrupting Leo. Check his next connection at 08:06.',
    classic,
    { ...defaults, size: 'Custom', states: 2, crews: 'Staggered', crime: 'Off' },
  ),
  recipe(
    'diversion',
    'Leave the platform',
    'At 07:05 apply Shot damage to R1 in Supply. Follow Leo Moss and Jack Hall. Compare a hit at 07:15 when Leo is aboard.',
    classic,
    { ...defaults, size: 'Custom', states: 2, service: 'Prefer rail', crime: 'Off' },
  ),
  recipe(
    'depot',
    'The last departure',
    'Return Dry Hill’s load at 07:00. Save at 08:00. Compare 10:00 with and without sending a road tanker to Dry Hill from Supply.',
    classic,
    {
      ...defaults,
      size: 'Custom',
      states: 2,
      energy: 'Low reserves',
      motoring: 'No vehicles',
      crime: 'Off',
    },
  ),
  recipe(
    'trailhead',
    'Park and hike',
    'Follow Bea Moon at 17:52. Watch her leave the car at the junction, pick prickly pears and bring them back.',
    classic,
    { ...defaults, traction: 'Independent' },
  ),
  recipe(
    'carpool',
    'One car, two shifts',
    'Check the two dispatchers in Wolf Valley’s last household at 07:05. Compare the seat and tank records with Solo staffing.',
    classic,
    {
      roads: 'Mosaic',
      wilderness: 'Living',
      government: 'Mixed',
      crime: 'Off',
      service: 'Fallback',
      energy: 'Regional',
      crews: 'Paired',
    },
  ),

  recipe(
    'crossing',
    'Wait at the crossing',
    'Follow Sam Cole at 07:10:20. Inspect R2 at the East from -2, 0 crossing. Compare with R2 blocked before departure.',
    3,
    {
      roads: 'Mosaic',
      wilderness: 'Living',
      government: 'Mixed',
      crime: 'Off',
      service: 'Fallback',
      energy: 'Regional',
    },
  ),

  ...[
    [
      'blackout',
      'The late fuel train',
      'At 07:05 block R1 in Supply. Check Dry Hill at 10:00, then reopen and watch the delivery.',
      { energy: 'Low reserves' },
    ],
    [
      'repair',
      'Stranded on R1',
      'At 07:15 trigger Breakdown on R1. Follow the mechanic, Leo Moss and the tanker. Repeat with East from 4, 0 closed.',
      { motoring: 'No vehicles' },
    ],
    [
      'courier',
      'The last mile',
      'At 07:20 inspect Dry Hill’s depot. Follow the worker who collects the fuel and compare with cancelling the load before departure.',
      {},
    ],
  ].map(([id, title, question, options]) =>
    recipe(id, title, question, classic, {
      roads: 'Mosaic',
      wilderness: 'Living',
      government: 'Mixed',
      crime: 'Off',
      service: 'Fallback',
      energy: 'Regional',
      size: 'Custom',
      states: 2,
      ...options,
    }),
  ),

  recipe(
    'transfer',
    'Two changes before work',
    'Follow Tess Hart. Inspect her three trains and save at 08:00 between the first and second rides.',
    classic,
    {
      size: 'Custom',
      states: 9,
      roads: 'Mosaic',
      wilderness: 'Living',
      government: 'Mixed',
      crime: 'Off',
      service: 'Fallback',
      motoring: 'No vehicles',
    },
  ),
  recipe(
    'railway',
    'The morning train',
    'Follow Leo Moss from home at 07:01. Watch the platform at 07:10, then check his arrival at work. Compare with passenger service Off.',
    classic,
    {
      roads: 'Mosaic',
      wilderness: 'Living',
      government: 'Mixed',
      crime: 'Off',
      service: 'Fallback',
      motoring: 'No vehicles',
    },
  ),

  ...[
    [
      'revolver',
      'The last revolver',
      'Stage a shooting. Who reaches the counter first? Compare with Plentiful.',
      { arms: 'Last revolver', ownership: 'None' },
    ],
    [
      'midnight',
      'Shots at midnight',
      'Advance to midnight and stage a shooting. Compare sleeping listeners with daytime witnesses.',
      { ownership: 'High' },
    ],
    [
      'sheriff',
      'The missing sheriff',
      'Stage theft with enforcement absent. Compare with Strong.',
      { enforcement: 'Absent' },
    ],
    [
      'thief',
      'A thief among friends',
      'Stage theft and follow restitution and family reactions.',
      { government: 'Council' },
    ],
    [
      'stranger',
      'The innocent stranger',
      'Stage mistaken identity. Check the accusation at three hours and correction after six.',
      {},
    ],
    [
      'hanging',
      'The hanging',
      'Stage murder in a crowd. Inspect corroboration and the public sentence.',
      { severity: 'Harsh', enforcement: 'Strong' },
    ],
    [
      'race',
      'The arms race',
      'Run a week. Compare fear, injuries and purchases with no supply.',
      { crime: 'Frequent', arms: 'Plentiful' },
    ],
    [
      'valley',
      'The peaceful valley',
      'Compare a week of the same seed without local crime.',
      { arms: 'Plentiful' },
    ],
  ].map(([id, title, q, options]) =>
    recipe(
      id,
      title,
      (id === 'midnight' || id === 'valley' || id === 'race' ? '' : 'First city at 08:00. ') + q,
      classic,
      {
        roads: 'Mosaic',
        wilderness: 'Living',
        size: 'Custom',
        states: 3,
        government: 'Sheriff',
        corruption: 'None',
        crime: 'Off',
        ...options,
      },
    ),
  ),

  ...[
    [
      'migration',
      'On the move',
      'Follow the vulture flock and compare territories at dawn tomorrow.',
      { pressure: 'Migration' },
    ],
    ['drivers', 'Keys to the city', 'Follow Leo Moss. Compare fuel use with No fuel at 07:01.', {}],
    [
      'farms',
      'Isolated farms',
      'Find a field farm and inspect its nearest market and water trip.',
      { frontier: 'Settled', spacing: 'Wide' },
    ],
    [
      'predators',
      'Predator pressure',
      'Check grazing herds, carcasses and circling vultures over three days.',
      { pressure: 'Predators', wildlife: 'Many' },
    ],
    [
      'drought',
      'Last fruit',
      'Watch foragers compete for slow-growing fruit over seven days.',
      { pressure: 'Drought', resources: 'Scarce' },
    ],
  ].map(([id, title, question, options]) =>
    recipe(id, title, question, classic, { wilderness: 'Living', roads: 'Mosaic', ...options }),
  ),
  recipe(
    'supply',
    'The food run',
    'Inspect Dry Hill. Follow the Moss Gap shipment at 10:00. Compare seven days with East from 10, 0 closed before departure.',
    classic,
    { size: 'Custom', states: 2, roads: 'Mosaic', resources: 'Abundant' },
  ),
  recipe(
    'decisions',
    'Chores or work?',
    'Save at 07:00. Inspect Bea Vega at 07:01. Replay with Chores before work set to 0% and compare her plan.',
    classic,
  ),
  recipe(
    'frontier',
    'Frontier survey',
    'Which societies and habitats coexist? Compare Vault 103, Vault 107 and Iron Springs mine.',
    1,
    { size: 'Custom', states: 12, underground: 'Many', raiders: 'Many' },
  ),
  recipe(
    'contact',
    'Vault contact',
    'Can Vault 501 reach its trading partner? Trace the route, close the road and inspect it again.',
    classic,
    { vaultLife: 'Traders', roads: 'Sparse' },
  ),
  recipe(
    'depth',
    'Mine ecology',
    'How does a colony vary by level? Open Dry Hill mine, then compare the same world with Mine inhabitants set to Empty.',
    classic,
    { mineSize: 'Deep complex', mineLife: 'Amphibians' },
  ),
  recipe(
    'territory',
    'Raider territory',
    'How far can a motor band range? Compare the Salt Mesa camp with Raider group set to Nomads.',
    classic,
    { raiderStyle: 'Motor band' },
  ),
  recipe(
    'commute',
    'A missed shift',
    'How much does a detour cost Leo Moss? Save at 07:00. Compare earnings at 17:00 with the Wolf Valley – Dry Hill road open and closed.',
    classic,
  ),
];
