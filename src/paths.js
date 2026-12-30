// Pure helpers (no chrome.* APIs) so they can be unit-tested with `node --test`.

const LANGUAGE_EXT = [
  [/^cpp$|c\+\+/i, 'cpp'],
  [/^csharp$|c#|\.net/i, 'cs'],
  [/javascript|node/i, 'js'],
  [/typescript/i, 'ts'],
  [/python/i, 'py'],
  [/kotlin/i, 'kt'],
  [/java/i, 'java'],
  [/^go$|golang/i, 'go'],
  [/rust/i, 'rs'],
  [/sql/i, 'sql'],
  [/^c$/i, 'c'],
];

export function languageExt(language, type) {
  if (type === 'sql') return 'sql';
  for (const [re, ext] of LANGUAGE_EXT) if (re.test(String(language || '').trim())) return ext;
  return 'txt';
}

const LANGUAGE_NAME = { cpp: 'C++', csharp: 'C#', java: 'Java', python: 'Python', javascript: 'JavaScript', go: 'Go' };
export const languageName = language => LANGUAGE_NAME[String(language || '').toLowerCase()] || String(language || '');

export function slugify(text, max = 60) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

// dsa/0001-two-sum: the number keeps the folders in takeUforward's order.
export function problemDir(item) {
  const type = slugify(item.type) || 'dsa';
  const number = String(item.number ?? item.problemId).padStart(4, '0');
  return `${type}/${number}-${slugify(item.slug || item.title) || 'problem'}`;
}

export function normalizeCode(code) {
  const text = String(code || '').replace(/\r\n?/g, '\n');
  return text.endsWith('\n') ? text : `${text}\n`;
}

const cell = v => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const day = iso => (iso ? String(iso).slice(0, 10) : '');
const topicsText = item => (item.topics || []).join(', ');

export function formatTime(iso, timeZone) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone, timeZoneName: 'short',
  }).format(new Date(iso));
}

// With more than one accepted submission, each one is also kept under submissions/ (oldest = 01).
export function acceptedFiles(item) {
  const list = item.accepted || [];
  if (list.length < 2) return [];
  return list.map((s, i) => ({
    name: `submissions/${String(i + 1).padStart(2, '0')}-${day(s.acceptedAt) || 'unknown'}.${languageExt(s.language, item.type)}`,
    content: normalizeCode(s.code),
    submission: s,
  }));
}

function submissionsSection(item) {
  const files = acceptedFiles(item);
  if (!files.length) return [];
  const latest = files.length - 1;
  return [
    `## Accepted submissions (${files.length})`,
    '',
    '| # | Accepted | Language | Runtime | Memory | Code |',
    '|---|---|---|---|---|---|',
    ...files.map((f, i) => {
      const s = f.submission;
      const label = i === latest ? `${f.name.split('/')[1]} (latest = Solution)` : f.name.split('/')[1];
      return `| ${i + 1} | ${cell(String(s.acceptedAt || '').replace('T', ' ').slice(0, 16))} | ${cell(languageName(s.language))} | ${cell(s.runtime)} | ${cell(s.memory)} | [${cell(label)}](${encodeURI(f.name)}) |`;
    }),
    '',
  ];
}

export function problemReadme(item) {
  const rows = [
    ['Number', item.number != null ? `#${item.number}` : ''],
    ['Difficulty', item.difficulty],
    ['Topics', topicsText(item)],
    ['Language', languageName(item.language)],
    ['Runtime', [item.runtime, item.memory].filter(Boolean).join(' · ')],
    ['Accepted', day(item.acceptedAt)],
    ['Attempts', item.attempts ? `${item.attempts} (${item.acceptedCount ?? 1} accepted)` : ''],
  ].filter(([, v]) => v !== '' && v != null);
  return [
    `# ${item.title}`,
    '',
    `[Open on takeUforward](${item.url})`,
    '',
    '| | |',
    '|---|---|',
    ...rows.map(([k, v]) => `| ${k} | ${cell(v)} |`),
    '',
    ...submissionsSection(item),
    '## Problem',
    '',
    item.statement ? String(item.statement).replace(/\r\n?/g, '\n').trim() : '_Statement not available._',
    '',
  ].join('\n');
}

export function solutionFiles(item) {
  const dir = problemDir(item);
  return [
    { path: `${dir}/Solution.${languageExt(item.language, item.type)}`, content: normalizeCode(item.code) },
    ...acceptedFiles(item).map(f => ({ path: `${dir}/${f.name}`, content: f.content })),
    { path: `${dir}/README.md`, content: problemReadme(item) },
  ];
}

export function indexEntry(item) {
  return {
    key: item.key,
    dir: problemDir(item),
    title: item.title,
    number: item.number ?? null,
    type: item.type || 'dsa',
    topics: item.topics || [],
    difficulty: item.difficulty || '',
    language: languageName(item.language),
    acceptedAt: item.acceptedAt,
    acceptedCount: item.acceptedCount ?? 1,
  };
}

function countBy(values) {
  const out = {};
  for (const v of values) out[v || 'unknown'] = (out[v || 'unknown'] || 0) + 1;
  return Object.entries(out).sort((a, b) => b[1] - a[1]);
}

const DIFFICULTY_ORDER = ['Basic', 'Core', 'Pro'];

export function rootReadme(index, projectUrl) {
  const entries = Object.values(index).sort((a, b) =>
    String(a.type).localeCompare(String(b.type)) || (a.number ?? 1e9) - (b.number ?? 1e9) || String(a.title).localeCompare(String(b.title)));
  const difficulties = countBy(entries.map(e => e.difficulty))
    .sort((a, b) => (DIFFICULTY_ORDER.indexOf(a[0]) + 1 || 99) - (DIFFICULTY_ORDER.indexOf(b[0]) + 1 || 99));
  const lines = [
    '# takeUforward solutions',
    '',
    `Accepted solutions synced by ${projectUrl ? `[GreenTick for takeUforward](${projectUrl})` : 'GreenTick for takeUforward'}. **${entries.length} problems.**`,
    '',
    `Difficulty: ${difficulties.map(([k, n]) => `${k} ${n}`).join(' · ')}  `,
    `Topics: ${countBy(entries.flatMap(e => e.topics || [])).map(([k, n]) => `${k} ${n}`).join(' · ')}  `,
    `Languages: ${countBy(entries.map(e => e.language)).map(([k, n]) => `${k} ${n}`).join(' · ')}`,
    '',
  ];
  entries.forEach((e, i) => {
    if (i === 0 || entries[i - 1].type !== e.type) {
      lines.push(`## ${String(e.type || 'dsa').toUpperCase()}`, '', '| # | Problem | Topics | Difficulty | Language | Accepted |', '|---|---|---|---|---|---|');
    }
    lines.push(`| ${cell(e.number)} | [${cell(e.title)}](${encodeURI(e.dir)}/)${e.acceptedCount > 1 ? ` (${e.acceptedCount}×)` : ''} | ${cell((e.topics || []).join(', '))} | ${cell(e.difficulty)} | ${cell(e.language)} | ${cell(day(e.acceptedAt))} |`);
    if (i === entries.length - 1 || entries[i + 1].type !== e.type) lines.push('');
  });
  return lines.join('\n');
}

// Subject line + body with topics, difficulty, when it was accepted on takeUforward and when it was synced.
export function commitMessage(items, { updated = new Set(), now = new Date().toISOString(), timeZone } = {}) {
  const at = iso => formatTime(iso, timeZone);
  const tags = i => [topicsText(i), i.difficulty].filter(Boolean).join(', ');
  if (items.length === 1) {
    const i = items[0];
    const verb = updated.has(i.key) ? 'Update' : 'Add';
    return [
      `${verb} ${i.title}${tags(i) ? ` (${tags(i)})` : ''}`,
      '',
      ...[
        ['Number', i.number != null ? `#${i.number}` : ''],
        ['Topics', topicsText(i)],
        ['Difficulty', i.difficulty],
        ['Language', [languageName(i.language), i.runtime, i.memory].filter(Boolean).join(' · ')],
        ['Accepted on takeUforward', at(i.acceptedAt)],
        ['Synced', at(now)],
        ['Problem', i.url],
      ].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
    ].join('\n');
  }
  return [
    `Sync ${items.length} accepted solutions`,
    '',
    ...items.map(i => `- ${i.title}${tags(i) ? ` · ${tags(i)}` : ''}${i.acceptedAt ? ` · accepted ${at(i.acceptedAt)}` : ''}`),
    '',
    `Synced: ${at(now)}`,
  ].join('\n');
}
