#!/usr/bin/env node
/**
 * Merge vocab-improvement proposals into data/vocab.json.
 *
 * - Validates every proposal before touching data.
 * - Updates only pos/ipa/meaning/example/sub; preserves id, word, srs, history.
 * - Dry-run by default; pass --write to apply atomically with a backup.
 *
 * Run from repo root:
 *   node local/agents/work/vocab-improvements/merge.mjs
 *   node local/agents/work/vocab-improvements/merge.mjs --write
 */
import { copyFile, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CANONICAL_POS, normalizePos } from '../../../../shared/vocabImport.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');
const DATA_FILE = path.join(ROOT, 'data', 'vocab.json');
const PROPOSAL_DIR = path.join(HERE, 'proposals');
const REPORT_FILE = path.join(HERE, 'merge-report.json');
const WRITE = process.argv.includes('--write');

const CONTENT_FIELDS = ['pos', 'ipa', 'meaning', 'example', 'sub'];
const EXPECTED_IDS = Array.from({ length: 99 }, (_, index) => index + 1);
const POS_SET = new Set(CANONICAL_POS);

function fail(message) {
  console.error(`✗ ${message}`);
  process.exitCode = 1;
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

async function main() {
  const db = await readJson(DATA_FILE);
  const words = Array.isArray(db.words) ? db.words : [];
  const byId = new Map(words.map((word) => [String(word.id), word]));

  const proposals = [];
  for (let batch = 1; batch <= 5; batch += 1) {
    const name = `batch-${String(batch).padStart(2, '0')}.json`;
    const file = path.join(PROPOSAL_DIR, name);
    try {
      proposals.push({ name, data: await readJson(file) });
    } catch (err) {
      fail(`${name}: không đọc được (${err.message})`);
    }
  }

  const seen = new Map();
  for (const { name, data } of proposals) {
    if (!Array.isArray(data.entries)) {
      fail(`${name}: thiếu mảng entries`);
      continue;
    }
    for (const entry of data.entries) {
      const id = String(entry?.id);
      if (!byId.has(id)) {
        fail(`${name}: id=${id} không có trong data/vocab.json`);
        continue;
      }
      if (seen.has(id)) {
        fail(`${name}: id=${id} bị lặp (đã có ở ${seen.get(id).source})`);
        continue;
      }
      seen.set(id, { source: name, entry });
    }
  }

  for (const id of EXPECTED_IDS) {
    if (!seen.has(String(id))) fail(`thiếu id=${id} trong proposals`);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    mode: WRITE ? 'write' : 'dry-run',
    counts: {
      entries: 0,
      changedEntries: 0,
      changedFields: { pos: 0, ipa: 0, meaning: 0, example: 0, sub: 0 },
      multiPos: 0
    },
    changes: [],
    warnings: []
  };

  for (const [id, { source, entry }] of seen) {
    const original = byId.get(id);
    if (entry.word !== original.word) {
      fail(`${source}: id=${id} word không khớp ("${entry.word}" !== "${original.word}")`);
      continue;
    }

    const posTokens = String(entry.pos ?? '').split(',').map((token) => token.trim()).filter(Boolean);
    if (posTokens.length === 0 || posTokens.some((token) => !POS_SET.has(token))) {
      fail(`${source}: id=${id} pos không hợp lệ: ${entry.pos}`);
      continue;
    }
    if (normalizePos(entry.pos) !== posTokens.join(',')) {
      fail(`${source}: id=${id} pos chưa canonical: ${entry.pos}`);
      continue;
    }
    if (!/^\/.+\/$/.test(String(entry.ipa ?? ''))) {
      fail(`${source}: id=${id} ipa thiếu dấu /.../: ${entry.ipa}`);
      continue;
    }
    for (const field of CONTENT_FIELDS) {
      if (!String(entry[field] ?? '').trim()) fail(`${source}: id=${id} thiếu ${field}`);
    }

    const changes = {};
    for (const field of CONTENT_FIELDS) {
      const before = String(original[field] ?? '');
      const after = String(entry[field] ?? '');
      if (before !== after) changes[field] = { before, after };
    }

    report.counts.entries += 1;
    if (posTokens.length > 1) report.counts.multiPos += 1;
    if (Object.keys(changes).length > 0) {
      report.counts.changedEntries += 1;
      for (const field of Object.keys(changes)) report.counts.changedFields[field] += 1;
      report.changes.push({ id: original.id, word: original.word, source, changes });
    }
  }

  if (report.counts.entries !== EXPECTED_IDS.length) {
    fail(`chỉ có ${report.counts.entries}/${EXPECTED_IDS.length} entry hợp lệ`);
  }

  await writeFile(REPORT_FILE, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(`Report: ${path.relative(ROOT, REPORT_FILE)}`);
  console.log(JSON.stringify(report.counts, null, 2));

  if (!WRITE || process.exitCode) {
    if (!WRITE) console.log('Dry-run: chưa ghi data/vocab.json (thêm --write để áp dụng).');
    return;
  }

  // Re-read immediately before writing to minimise the window for a concurrent review write.
  const fresh = await readJson(DATA_FILE);
  if (!Array.isArray(fresh.words)) throw new Error('data/vocab.json không có mảng words');
  const freshById = new Map(fresh.words.map((word) => [String(word.id), word]));

  for (const [id, { source, entry }] of seen) {
    const target = freshById.get(id);
    if (!target) throw new Error(`${source}: id=${id} biến mất khỏi data/vocab.json`);
    if (target.word !== entry.word) throw new Error(`${source}: id=${id} word đã đổi trong lúc merge`);
    for (const field of CONTENT_FIELDS) target[field] = String(entry[field]);
  }

  const backup = path.join(ROOT, 'data', `vocab.backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  await copyFile(DATA_FILE, backup);
  const tmp = path.join(ROOT, 'data', `.vocab.merge.${process.pid}.${Date.now()}.tmp`);
  await writeFile(tmp, `${JSON.stringify(fresh, null, 2)}\n`, 'utf8');
  await rename(tmp, DATA_FILE);

  console.log(`Backup: ${path.relative(ROOT, backup)}`);
  console.log(`Đã ghi ${report.counts.changedEntries} entry thay đổi vào data/vocab.json.`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
