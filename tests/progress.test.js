import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseList, summary } from '../tools/progress.mjs';

const phase = rows => parseList('01-example.md', '# Main\n' + rows);
const queues = rows => [
  parseList('miscellaneous.md', '# Priority\n' + rows),
  parseList('known-issues.md', '# Issues\n- [ ] ⚠️ **I001** Review'),
  parseList('backlog.md', '# Ideas\n- [ ] ⬜ **B001** Later')
];

test('priority interrupts and resumes the exact active main task without counting side work', () => {
  const phases = [phase('- [ ] ⬜ **1.1.1** Earlier\n- [ ] 🚧 **1.1.2** Resume')];
  const interrupted = summary(phases, queues('- [ ] ⛔ **M001** Waiting\n- [ ] ⬜ **M002** Urgent'));
  assert.match(interrupted, /Work next.*M002/);
  assert.match(interrupted, /Main resume point.*1\.1\.2/);
  const resumed = summary(phases, queues('- [x] ✅ **M002** Done'));
  assert.match(resumed, /Work next.*1\.1\.2/);
  assert.match(resumed, /0 of 2/);
});

test('unfinished verification stays visible and holds the phase boundary', () => {
  const result = summary([phase('- [ ] 🧪 **1.1.1** Test'), parseList('02-next.md', '# Later\n- [ ] ⬜ **2.1.1** Next')], queues(''));
  assert.match(result, /Review outstanding checks/);
  assert.match(result, /0\/1 \| 1 \| 🧪/);
  assert.match(summary([phase('- [x] ✅ **1.1.1** Done')], queues('')), /Main phase.*Complete/);
});

test('invalid checkboxes, misplaced IDs, duplicate IDs and ambiguous resumes fail', () => {
  assert.throws(() => phase('- [x] 🧪 **1.1.1** Testing'), /invalid/);
  assert.throws(() => phase('- [ ] ⬜ **2.1.1** Next'), /invalid/);
  assert.throws(() => summary([phase('- [ ] ⬜ **1.1.1** A\n- [ ] ⬜ **1.1.1** B')], queues('')), /Duplicate/);
  assert.throws(() => summary([phase('- [ ] 🚧 **1.1.1** A\n- [ ] 🚧 **1.1.2** B')], queues('')), /one active/);
});

test('checked-in dashboard matches all phase and queue files and their local links', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../tools/progress.mjs', import.meta.url)), '--check']);
});
