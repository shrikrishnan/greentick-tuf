import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  acceptedFiles, commitMessage, indexEntry, languageExt, languageName, problemDir, problemReadme, rootReadme, solutionFiles,
} from '../src/paths.js';

const item = {
  key: '37',
  problemId: 37,
  slug: 'two-sum',
  title: 'Two Sum',
  number: 1,
  type: 'dsa',
  difficulty: 'Basic',
  topics: ['Arrays', 'Hashing'],
  statement: 'Given an array of integers **nums** and an integer **target**.',
  language: 'cpp',
  code: 'class Solution {};',
  acceptedAt: '2027-01-05T10:15:00Z',
  runtime: '12 ms',
  memory: '9 MB',
  submissionId: 'abc123',
  attempts: 3,
  acceptedCount: 1,
  accepted: [],
  url: 'https://takeuforward.org/practice/dsa/two-sum',
};

test('language extensions use takeUforward language ids', () => {
  assert.equal(languageExt('cpp'), 'cpp');
  assert.equal(languageExt('java'), 'java');
  assert.equal(languageExt('python'), 'py');
  assert.equal(languageExt('javascript'), 'js');
  assert.equal(languageExt('csharp'), 'cs');
  assert.equal(languageExt('go'), 'go');
  assert.equal(languageExt('mysql', 'sql'), 'sql');
  assert.equal(languageExt('brainfuck'), 'txt');
});

test('language names are readable', () => {
  assert.equal(languageName('cpp'), 'C++');
  assert.equal(languageName('csharp'), 'C#');
  assert.equal(languageName('Rust'), 'Rust');
});

test('problem folders keep takeUforward order', () => {
  assert.equal(problemDir(item), 'dsa/0001-two-sum');
  assert.equal(problemDir({ ...item, number: null }), 'dsa/0037-two-sum');
  assert.equal(problemDir({ ...item, type: '', slug: '' }), 'dsa/0001-two-sum');
});

test('solution files: code plus README', () => {
  const files = solutionFiles(item);
  assert.deepEqual(files.map(f => f.path), ['dsa/0001-two-sum/Solution.cpp', 'dsa/0001-two-sum/README.md']);
  assert.equal(files[0].content, 'class Solution {};\n');
});

test('several accepted submissions are all kept, oldest first', () => {
  const many = {
    ...item,
    acceptedCount: 2,
    accepted: [
      { id: 'a', language: 'java', code: 'old', acceptedAt: '2027-01-01T00:00:00Z' },
      { id: 'b', language: 'cpp', code: 'new', acceptedAt: '2027-01-05T00:00:00Z' },
    ],
  };
  assert.deepEqual(acceptedFiles(many).map(f => f.name), ['submissions/01-2027-01-01.java', 'submissions/02-2027-01-05.cpp']);
  assert.match(problemReadme(many), /## Accepted submissions \(2\)/);
});

test('problem README lists the facts and the statement', () => {
  const md = problemReadme(item);
  assert.match(md, /^# Two Sum/);
  assert.match(md, /\[Open on takeUforward\]\(https:\/\/takeuforward\.org\/practice\/dsa\/two-sum\)/);
  assert.match(md, /\| Difficulty \| Basic \|/);
  assert.match(md, /\| Topics \| Arrays, Hashing \|/);
  assert.match(md, /\| Language \| C\+\+ \|/);
  assert.match(md, /Given an array of integers/);
});

test('root README groups by type, sorts by number and escapes pipes', () => {
  const index = {
    37: indexEntry(item),
    561: indexEntry({ ...item, key: '561', problemId: 561, slug: 'a-b', title: 'A | B', number: 265, difficulty: 'Core' }),
  };
  const md = rootReadme(index, 'https://github.com/shrikrishnan/greentick-tuf');
  assert.match(md, /\*\*2 problems\.\*\*/);
  assert.match(md, /Difficulty: Basic 1 · Core 1/);
  assert.match(md, /## DSA/);
  assert.ok(md.indexOf('Two Sum') < md.indexOf('A \\| B'));
});

test('commit message for one problem names both times', () => {
  const msg = commitMessage([item], { now: '2027-01-06T08:00:00Z', timeZone: 'UTC' });
  const [subject, , ...body] = msg.split('\n');
  assert.equal(subject, 'Add Two Sum (Arrays, Hashing, Basic)');
  assert.ok(body.includes('Accepted on takeUforward: 5 Jan 2027, 10:15 UTC'));
  assert.ok(body.includes('Synced: 6 Jan 2027, 08:00 UTC'));
  assert.equal(commitMessage([item], { updated: new Set(['37']) }).split('\n')[0], 'Update Two Sum (Arrays, Hashing, Basic)');
});

test('commit message for a batch lists every problem', () => {
  const msg = commitMessage([item, { ...item, key: '2', title: 'Three Sum' }], { now: '2027-01-06T08:00:00Z', timeZone: 'UTC' });
  assert.match(msg, /^Sync 2 accepted solutions/);
  assert.match(msg, /- Three Sum · Arrays, Hashing, Basic · accepted 5 Jan 2027, 10:15 UTC/);
});
