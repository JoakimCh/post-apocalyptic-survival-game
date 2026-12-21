// The priority winner may yield only to its named, feasible alternative.
// Needs, visits, active commitments and access checks always come first.
export const rules = {
  chores: { title: 'Chores before work', primary: 'Shift', alternative: 'Clean', chance: 20 },
  break: { title: 'Rest before chores', primary: 'Clean', alternative: 'Rest', chance: 15 },
};

export function preferences(randomize) {
  return Object.fromEntries(
    Object.entries(rules).map(([key, r]) => [
      key,
      {
        chance: randomize ? r.chance : 0,
        force: null,
        draws: 0,
      },
    ]),
  );
}

export function validSetting(key, chance, force) {
  return (
    typeof key === 'string' &&
    Object.hasOwn(rules, key) &&
    Number.isInteger(chance) &&
    chance >= 0 &&
    chance <= 100 &&
    [null, rules[key].primary, rules[key].alternative].includes(force)
  );
}

export function sample(seed, id, key, index) {
  let h = seed;
  for (const c of id + '/' + key + '/' + (index + 1)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  return ((h ^ (h >>> 15)) >>> 0) % 10000;
}

export function resolve(seed, id, at, rows, settings) {
  const winner = rows.findIndex((r) => !r.blocked);
  if (winner < 0) throw Error('No reachable waiting point');
  const odds = rows.map((_, i) => (i === winner ? 100 : 0));
  const result = { at, rows, odds, selected: winner, rule: null };
  for (const [key, rule] of Object.entries(rules)) {
    if (rows[winner].kind !== rule.primary) continue;
    const other = rows.findIndex((r) => r.kind === rule.alternative && !r.blocked);
    if (other < 0) continue;
    const { chance, force, draws } = settings[key];
    const percent = force === null ? chance : force === rule.alternative ? 100 : 0;
    const draw = percent > 0 && percent < 100 ? sample(seed, id, key, draws) : null;
    odds[winner] = 100 - percent;
    odds[other] = percent;
    if (percent === 100 || (draw !== null && draw < percent * 100)) result.selected = other;
    result.rule = { key, chance, force, index: draws, draw };
    break;
  }
  return result;
}

export function decide(w, id, rows) {
  const p = w.people[id];
  const result = resolve(w.plan.seed, id, w.time, rows, p.preferences);
  const rule = result.rule;
  if (rule) {
    const setting = p.preferences[rule.key];
    if (rule.draw !== null) setting.draws++;
    setting.force = null;
  }
  p.decision = result;
  return result.selected;
}
