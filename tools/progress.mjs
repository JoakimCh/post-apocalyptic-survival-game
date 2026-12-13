// Markdown is the source of truth. Only the marked dashboard section is replaced.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const docs = fileURLToPath(new URL('../docs/', import.meta.url));
const queue = 'miscellaneous.md';
const extras = [queue, 'known-issues.md', 'backlog.md'];
const statuses = ['⬜', '🚧', '🧪', '✅', '⚠️', '⛔', '⏸️'];
const read = file => readFileSync(file, 'utf8');

export function parseList(file, source) {
  const title = source.match(/^# (.+)/)?.[1];
  if (!title) throw Error(file + ' needs a heading');
  const phase = file.match(/^(\d\d)-/)?.[1];
  const prefix = phase ? Number(phase) + '.' : ['M', 'I', 'B'][extras.indexOf(file)];
  const rows = [];
  for (const line of source.split('\n')) {
    if (!/^\s*[-*+] \[.\]/.test(line)) continue;
    const match = line.match(/^- \[([ x])\] (\S+) \*\*([\d.A-Z]+)\*\* (.+)$/);
    const [, tick, status, id, text] = match ?? [];
    const valid = phase ? /^\d+\.\d+\.\d+$/.test(id) : /^[MIB]\d{3,}$/.test(id);
    if (!valid || !id.startsWith(prefix) || !statuses.includes(status) || (tick === 'x') !== (status === '✅'))
      throw Error(file + ' has an invalid ID, status or checkbox in ' + line);
    rows.push({ file, status, id, text });
  }
  if (phase && !rows.length) throw Error(file + ' needs checkpoints');
  return { file, title, rows };
}

const eligible = row => ['⬜', '🚧', '⚠️'].includes(row.status);
const done = row => row.status === '✅';
const link = list => '[' + list.title + '](checklists/' + list.file + ')';
const describe = row => row ? row.status + ' [**' + row.id + '**](checklists/' + row.file + ') ' +
  row.text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') : 'No actionable item';

export function summary(phases, [misc, issues, ideas]) {
  const lists = [...phases, misc, issues, ideas];
  const ids = new Set();
  for (const row of lists.flatMap(list => list.rows)) {
    if (ids.has(row.id)) throw Error('Duplicate checkpoint ' + row.id);
    ids.add(row.id);
  }
  const rows = phases.flatMap(list => list.rows);
  const active = rows.filter(row => row.status === '🚧');
  if (active.length > 1) throw Error('Keep one active main checkpoint');
  const firstOpen = phases.find(list => list.rows.some(row => !done(row)));
  const resume = active[0] ?? firstOpen?.rows.find(eligible);
  const priority = misc.rows.find(eligible);
  const phase = phases.find(list => list.file === resume?.file) ?? firstOpen;
  const count = list => list.rows.filter(row => !done(row)).length;
  const result = [
    '**Work next** — ' + describe(priority ?? resume),
    '**Main phase** — ' + (phase ? link(phase) : 'Complete'),
    ...(priority && resume ? ['**Main resume point** — ' + describe(resume)] : []),
    ...(!resume && firstOpen ? ['Review outstanding checks before advancing.'] : []),
    '**Queues** — ' + [misc, issues, ideas].map(list => link(list) + ' (' + count(list) + ' open)').join(' · '),
    '## Roadmap',
    '**' + rows.filter(done).length + ' of ' + rows.length + '** main checkpoints verified. Each checkpoint counts once regardless of effort.',
    '| Phase | Verified | Awaiting checks | First unfinished |\n| --- | ---: | ---: | --- |\n' +
    phases.map(list => {
      const next = list.rows.find(row => !done(row));
      return '| ' + link(list) + ' | ' + list.rows.filter(done).length + '/' + list.rows.length + ' | ' +
        list.rows.filter(row => row.status === '🧪').length + ' | ' + (next ? next.status + ' ' + next.id : '✅ Complete') + ' |';
    }).join('\n')
  ];
  return result.join('\n\n');
}

function refresh(check) {
  const dir = resolve(docs, 'checklists');
  const load = file => {
    const path = resolve(dir, file);
    const source = read(path);
    for (const [, url] of source.matchAll(/\]\(([^)]+)\)/g)) {
      if (/^https?:/.test(url)) continue;
      const [dest, anchor] = url.split('#');
      const target = read(resolve(dirname(path), dest));
      if (anchor && !target.split('\n').some(line => /^#+ /.test(line) &&
          line.replace(/^#+ /, '').toLowerCase().replace(/[^\w -]/g, '').replaceAll(' ', '-') === anchor))
        throw Error(file + ' links to missing heading ' + url);
    }
    return parseList(file, source);
  };
  const phases = readdirSync(dir).filter(file => /^\d\d-.*\.md$/.test(file)).sort().map(load);
  if (phases.length < 10 || phases.some(({file}, index) => Number(file.slice(0, 2)) !== index))
    throw Error('Missing or duplicate phase file');
  const path = resolve(docs, 'progress.md');
  const source = read(path);
  const start = '<!-- progress:start -->', end = '<!-- progress:end -->';
  const parts = source.split(start);
  const tail = source.split(end);
  if (parts.length !== 2 || tail.length !== 2 || !parts[1].includes(end)) throw Error('Invalid dashboard markers');
  const next = parts[0] + start + '\n\n' + summary(phases, extras.map(load)) + '\n\n' + end + tail[1];
  if (check && source !== next) throw Error('Stale dashboard. Run npm run progress');
  if (!check && source !== next) writeFileSync(path, next);
  console.log('Checked ' + phases.length + ' phases and ' + extras.length + ' queues.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  refresh(process.argv.includes('--check'));
