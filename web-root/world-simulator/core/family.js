import { confined } from './society.js';
import { day, route } from './geography.js';
import { needs } from './activities.js';

export const windowSeconds = 3 * 3600;
export const sharedTasks = ['Check in', 'Nurse', 'Share meal'];
export const participating = (kind) => kind === 'Meet' || sharedTasks.includes(kind);
export const active = (r) => r?.status === 'Agreed' || r?.status === 'Together';
export const members = (r) => [r.host, r.guest];

export function latest(w, id) {
  return w.requests?.find((r) => r.host === id || r.guest === id);
}

// The first exchange belongs to the founding scenario. Subsequent requests can go either way.
export function available(w, id) {
  const p = w.people[id];
  return !confined(w, id) && !!p?.visitAt && !active(latest(w, id));
}

function need(p, at) {
  const { hunger, fatigue } = needs(p, at);
  if (!p.food && hunger >= 48) return ['Share meal', 'No rations left'];
  if (p.health < 85) return ['Nurse', 'Poor health'];
  if (p.morale < 60) return ['Check in', 'Low morale'];
  if (fatigue >= 40) return ['Check in', 'Worn out after work'];
}

export function reasonToAsk(w, id, shiftBoundary) {
  const p = w.people[id];
  if (!available(w, id)) return false;
  const previous = latest(w, id)?.at ?? p.visitAt;
  const hour = (w.time % day) / 3600;
  if (hour < 7 || hour >= 18 || w.time - previous < 12 * 3600) return false;
  return !!need(p, w.time) && (shiftBoundary || (!p.food && p.hunger >= 48));
}

// Decisions use each participant's own needs and commitments. No task is displaced on agreement.
export function refusal(w, id, r) {
  if (confined(w, id)) return 'Unavailable';
  const p = w.people[id],
    stats = needs(p, w.time);
  const guest = id === r.guest;
  const hour = (w.time % day) / 3600;
  if (hour < 6 || hour >= 21 || p.activity?.kind === 'Sleep') return 'Needs sleep';
  if (p.activity?.kind === 'Interrupted') return 'Already interrupted';
  if (stats.thirst >= 85 || stats.fatigue >= 90) return 'Must drink or rest first';
  if (stats.hunger >= 80 && (guest || r.kind !== 'Share meal')) return 'Must eat first';
  if (guest && r.kind === 'Share meal') {
    if (!p.food) return 'No spare ration';
    if (p.food === 1 && p.trait !== 'Caring' && stats.hunger >= 35) return 'Keeping the last ration';
  }
  if (guest && r.kind === 'Check in' && p.trait !== 'Caring' && p.funds < 10)
    return 'Cannot miss another shift';
  if (!route(w.plan, p.location ?? p.trip.to, r.place, w.closed)) return 'Cannot reach the kitchen';
}

export function meetingPlace(plan, host, kind) {
  return plan.records[host].home + '/door/front' + (kind === 'Share meal' ? '/stove' : '');
}

export function propose(w, host, experiment) {
  if (!available(w, host)) throw Error('Finish the current family commitment first');
  const p = w.people[host],
    guest = p.siblings[0];
  const [kind, reason] = need(p, w.time) ?? ['Check in', 'Wants company'];
  const r = {
    host,
    guest,
    at: w.time,
    place: meetingPlace(w.plan, host, kind),
    kind,
    reason,
    experiment,
    status: 'Agreed',
    decisions: [],
    started: null,
    ended: null,
    outcome: '',
  };
  for (const id of members(r)) {
    const no = refusal(w, id, r);
    const task = w.people[id].activity?.kind;
    r.decisions.push(no ? 'Declined · ' + no : task ? 'Agreed after ' + task : 'Agreed now');
    if (no) {
      r.status = 'Declined';
      r.ended = w.time;
      r.outcome = no;
    }
  }
  // Keep the latest commitment per pair after the rolling event log turns over.
  w.requests = w.requests.filter((old) => !members(old).includes(host));
  w.requests.push(r);
  return r;
}

export function result(w, r) {
  const host = w.people[r.host],
    guest = w.people[r.guest];
  let outcome = 'Spent time together';
  if (r.kind === 'Share meal') {
    if (!guest.food) throw Error('Missing committed ration');
    guest.food--;
    host.hunger = Math.max(0, host.hunger - 45);
    outcome = 'Shared one ration';
  }
  if (r.kind === 'Nurse') {
    host.health = Math.min(100, host.health + 10);
    outcome = 'Provided care';
  }
  host.morale = Math.min(100, host.morale + 8);
  guest.morale = Math.min(100, guest.morale + 5);
  return outcome;
}
