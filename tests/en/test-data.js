#!/usr/bin/env node
// Kiểm tra invariant dữ liệu EN sau migration split (99 từ, 9 notes, srs đủ key).
// Chạy: node tests/en/test-data.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const EN_FILE = path.join(ROOT, 'data', 'en', 'vocab.json');
const SRC_FILE = path.join(ROOT, 'data', 'vocab.json');

// Contract srs đầy đủ của engine (shared/algorithm.js initVocabCard).
const SRS_KEYS = [
  'due',
  'easeFactor',
  'history',
  'interval',
  'introducedAt',
  'isLeech',
  'lapses',
  'lastReviewed',
  'reps',
  'state',
  'stepIndex',
  'streak',
  'weight'
];

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push(`  ✓ ${name}`);
  } catch (err) {
    checks.push(`  ✗ ${name}\n    ${err.message}`);
    process.exitCode = 1;
  }
}

const en = JSON.parse(await readFile(EN_FILE, 'utf8'));
const src = JSON.parse(await readFile(SRC_FILE, 'utf8'));

check('meta.count=99, đúng 99 từ', () => {
  assert.equal(en.meta.count, 99);
  assert.equal(en.words.length, 99);
});

check('max id 99, id duy nhất', () => {
  const ids = en.words.map((w) => w.id);
  assert.equal(Math.max(...ids), 99);
  assert.equal(new Set(ids).size, ids.length);
});

check('đúng 9 extraNotes', () => {
  assert.equal(en.extraNotes.length, 9);
});

check('mọi từ có srs đủ key contract', () => {
  for (const word of en.words) {
    assert.ok(word.srs && typeof word.srs === 'object', `từ id=${word.id} thiếu srs`);
    assert.deepEqual(Object.keys(word.srs).sort(), [...SRS_KEYS].sort(), `từ id=${word.id} thiếu key srs`);
  }
});

check('deep-equal data/vocab.json', () => {
  assert.deepEqual(en, src);
});

console.log(`test-data: ${checks.filter((c) => c.includes('✓')).length}/${checks.length} check pass`);
for (const c of checks) console.log(c);
