// The first morning's decision records intent. Travel and the task itself are separate.
export function morningChoice(person, request) {
  if (request === 'urgent') return { choice: 'Give urgent care', reason: 'Urgent care comes first.' };
  if (person.funds < 10) return { choice: 'Go to work', reason: 'Low on funds and needs the shift.' };
  if (person.trait === 'Caring')
    return { choice: 'Visit before work', reason: 'Wants to check in and can afford a delay.' };
  return { choice: 'Go to work', reason: 'The visit can wait until after the shift.' };
}

export function foundingResidents(plan, at) {
  const people = {};
  for (const record of Object.values(plan.records)) {
    if (record.kind !== 'resident') continue;
    // Stable per-person stream independent of construction order and journey draws.
    let state = plan.seed ^ 0x712538ac;
    for (const c of record.id) state = Math.imul(state ^ c.charCodeAt(0), 16777619);
    const draw = (n) =>
      Math.floor(((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296) * n);
    people[record.id] = {
      age: 20 + draw(46),
      health: 75 + draw(26),
      hunger: 15 + draw(35),
      thirst: 10 + draw(40),
      fatigue: draw(30),
      morale: 45 + draw(56),
      trait: ['Caring', 'Practical', 'Cautious'][draw(3)],
      skills: { farming: record.occupation === 'Farmer' ? 4 : draw(4), cooking: 1 + draw(4) },
      funds: 5 + draw(36),
      possessions: ['Water flask', ['Notebook', 'Pocket knife', 'Sewing kit'][draw(3)]],
      siblings: [],
      memories: [],
    };
  }
  // Two adult siblings live in separate households in the founding town.
  for (const [worker, relative] of plan.pairs ?? [['resident:1', 'resident:2']]) {
    const person = people[worker],
      sibling = people[relative];
    person.siblings.push(relative);
    sibling.siblings.push(worker);
    if (!plan.area) person.workplace = Object.values(plan.records).find((r) => r.use === 'Meal counter').id;
    const request = sibling.health < 85 ? 'urgent' : 'routine';
    person.memories.push({
      at,
      place: plan.records[worker].home,
      from: relative,
      request,
      ...morningChoice(person, request),
    });
  }
  return people;
}
