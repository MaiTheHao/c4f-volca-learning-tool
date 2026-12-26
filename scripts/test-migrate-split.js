#!/usr/bin/env node
// Kiểm thử migration split: data/vocab.json -> data/en/vocab.json + data/zh rỗng.
// Chạy: node scripts/test-migrate-split.js — chỉ dùng thư mục tạm, không chạm data/ thật.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPLIT_SCRIPT = path.join(ROOT, 'scripts', 'migrate-split.js');
const MIGRATE_SCRIPT = path.join(ROOT, 'scripts', 'migrate.js');

const checks = [];
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => checks.push(`  ✓ ${name}`))
    .catch((err) => {
      checks.push(`  ✗ ${name}\n    ${err.message}`);
      process.exitCode = 1;
    });
}

// Deck mẫu nhỏ cho temp root (không cần đủ 99 từ).
function sampleDeck() {
  return {
    meta: { version: 1, count: 2 },
    words: [
      { id: 1, word: 'obtain', pos: 'verb', meaning: 'đạt được', srs: { state: 'new', reps: 3 } },
      { id: 2, word: 'ample', pos: 'adj', meaning: 'dồi dào', srs: { state: 'new', reps: 0 } }
    ],
    extraNotes: [{ title: 'ghi chú', content: 'nội dung' }]
  };
}
const EMPTY_ZH = { meta: { version: 1, updatedAt: null }, words: [], extraNotes: [] };

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

async function makeRoot() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'split-'));
  await mkdir(path.join(dir, 'data'), { recursive: true });
  return dir;
}
async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}
function runSplit(rootDir) {
  return spawnSync(process.execPath, [SPLIT_SCRIPT, '--root', rootDir], { encoding: 'utf8' });
}
function runMigrate(args) {
  return spawnSync(process.execPath, [MIGRATE_SCRIPT, ...args], { encoding: 'utf8' });
}

await check('splitCopiesByteIdentical: EN byte-identical, ZH rỗng hợp lệ', async () => {
  const dir = await makeRoot();
  const srcBytes = Buffer.from(`${JSON.stringify(sampleDeck(), null, 2)}\n`, 'utf8');
  await writeFile(path.join(dir, 'data', 'vocab.json'), srcBytes);
  const res = runSplit(dir);
  assert.equal(res.status, 0, `exit 0, stderr: ${res.stderr}`);
  const enBytes = await readFile(path.join(dir, 'data', 'en', 'vocab.json'));
  assert.ok(enBytes.equals(srcBytes), 'EN phải byte-identical với nguồn');
  const zh = JSON.parse(await readFile(path.join(dir, 'data', 'zh', 'vocab.json'), 'utf8'));
  assert.deepEqual(zh, EMPTY_ZH);
});

await check('splitIdempotent: chạy 2 lần, hash EN không đổi', async () => {
  const dir = await makeRoot();
  await writeJson(path.join(dir, 'data', 'vocab.json'), sampleDeck());
  assert.equal(runSplit(dir).status, 0);
  const before = sha256(await readFile(path.join(dir, 'data', 'en', 'vocab.json')));
  const second = runSplit(dir);
  assert.equal(second.status, 0, `lần 2 exit 0, stderr: ${second.stderr}`);
  const after = sha256(await readFile(path.join(dir, 'data', 'en', 'vocab.json')));
  assert.equal(after, before);
});

await check('splitDestinationWins: EN khác nội dung -> giữ nguyên, exit 0', async () => {
  const dir = await makeRoot();
  await writeJson(path.join(dir, 'data', 'vocab.json'), sampleDeck());
  const other = sampleDeck();
  other.words[0] = { ...other.words[0], meaning: 'nghĩa khác do người dùng sửa' };
  await writeJson(path.join(dir, 'data', 'en', 'vocab.json'), other);
  const before = await readFile(path.join(dir, 'data', 'en', 'vocab.json'), 'utf8');
  const res = runSplit(dir);
  assert.equal(res.status, 0, `exit 0, stderr: ${res.stderr}`);
  const after = await readFile(path.join(dir, 'data', 'en', 'vocab.json'), 'utf8');
  assert.equal(after, before, 'EN destination phải giữ nguyên');
});

await check('splitCorruptDestinationAborts: EN hỏng -> exit khác 0, không ghi đè', async () => {
  const dir = await makeRoot();
  await writeJson(path.join(dir, 'data', 'vocab.json'), sampleDeck());
  await mkdir(path.join(dir, 'data', 'en'), { recursive: true });
  await writeFile(path.join(dir, 'data', 'en', 'vocab.json'), '{json-hong', 'utf8');
  const res = runSplit(dir);
  assert.notEqual(res.status, 0, 'EN hỏng phải exit non-zero');
  assert.equal(await readFile(path.join(dir, 'data', 'en', 'vocab.json'), 'utf8'), '{json-hong');
});

await check('legacyMigrateTargetsEn: ghi EN giữ srs, không chạm ZH/vocab gốc', async () => {
  const dir = await makeRoot();
  // Fixture legacy tối giản có vocabData + extraNotes.
  const legacyHtml = `<html><body><script>
const vocabData = [
  { id: 1, word: 'obtain', pos: 'verb', meaning: 'đạt được' },
  { id: 2, word: 'newword', pos: 'noun', meaning: 'từ mới' }
];
const extraNotes = [{ title: 'note', content: 'nd' }];
</script></body></html>`;
  const legacyFile = path.join(dir, 'legacy.html');
  await writeFile(legacyFile, legacyHtml, 'utf8');
  // Deck EN cũ có srs riêng cho id 1 cần giữ lại.
  const oldSrs = { state: 'review', reps: 7, interval: 5 };
  await writeJson(path.join(dir, 'data', 'en', 'vocab.json'), {
    meta: { version: 1 }, words: [{ id: 1, word: 'obtain', srs: oldSrs }], extraNotes: []
  });
  const zhMarker = Buffer.from('{"zh":"giữ-nguyên"}', 'utf8');
  await mkdir(path.join(dir, 'data', 'zh'), { recursive: true });
  await writeFile(path.join(dir, 'data', 'zh', 'vocab.json'), zhMarker);
  const srcMarker = Buffer.from('{"src":"giữ-nguyên"}', 'utf8');
  await writeFile(path.join(dir, 'data', 'vocab.json'), srcMarker);

  const res = runMigrate([legacyFile, '--root', dir]);
  assert.equal(res.status, 0, `exit 0, stderr: ${res.stderr}`);
  const en = JSON.parse(await readFile(path.join(dir, 'data', 'en', 'vocab.json'), 'utf8'));
  assert.equal(en.words.length, 2);
  const kept = en.words.find((w) => w.id === 1);
  assert.equal(kept.srs.reps, 7, 'giữ srs cũ theo String(id)');
  assert.equal(kept.srs.state, 'review');
  assert.ok(en.words.find((w) => w.id === 2).srs, 'từ mới có srs init');
  assert.deepEqual(en.extraNotes, [{ title: 'note', content: 'nd' }]);
  assert.ok((await readFile(path.join(dir, 'data', 'zh', 'vocab.json'))).equals(zhMarker), 'không chạm data/zh');
  assert.ok((await readFile(path.join(dir, 'data', 'vocab.json'))).equals(srcMarker), 'không đổi data/vocab.json');
});

console.log(`migrate-split: ${checks.filter((c) => c.includes('✓')).length}/${checks.length} check pass`);
for (const c of checks) console.log(c);
