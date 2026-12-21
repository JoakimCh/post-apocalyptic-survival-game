import { defaults } from './region.js';

// Each recipe replaces the entire draft. Keep stable IDs and increment the
// revision when a research question or starting condition changes.
const classic = 20261201;
function recipe(id, title, question, seed, options = {}) {
  return { id, revision: 1, title, question, seed, config: { ...defaults, roads: 'Connected', ...options } };
}

export const studies = [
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
