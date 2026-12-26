#!/usr/bin/env node
/**
 * Migration: legacy/index.html  ->  data/en/vocab.json
 *
 * - Trích xuất `vocabData` (37 từ) và `extraNotes` từ file HTML cũ.
 * - Chạy initVocabCard() cho từng từ để bổ sung object `srs`.
 * - Nếu data/en/vocab.json đã tồn tại, giữ nguyên tiến độ học (srs) theo id,
 *   nhờ vậy chạy lại script không xóa mất lịch ôn.
 * - Không chạm data/zh và không đổi data/vocab.json.
 *
 * Cách dùng: node scripts/migrate.js [đường/dẫn/index.html] [--root <dir>]
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initVocabCard } from '../src/shared/algorithm.js';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

// Root mặc định là repo root (suy từ vị trí script).
function parseArgs(argv) {
  let root = path.resolve(SCRIPT_DIR, '..');
  let legacyArg = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--root' && argv[i + 1]) {
      root = path.resolve(argv[i + 1]);
      i += 1;
    } else if (legacyArg === null) {
      legacyArg = argv[i];
    }
  }
  return { root, legacyArg };
}

const { root: ROOT, legacyArg } = parseArgs(process.argv.slice(2));
const DATA_FILE = path.join(ROOT, 'data', 'en', 'vocab.json');
const LEGACY_FILE = legacyArg ? path.resolve(legacyArg) : path.join(ROOT, 'legacy', 'index.html');

/** Cắt đúng literal mảng `[...]` bắt đầu từ vị trí khai báo biến. */
function extractArrayLiteral(source, variableName) {
  const declaration = new RegExp(`(?:const|let|var)\\s+${variableName}\\s*=\\s*\\[`);
  const match = declaration.exec(source);
  if (!match) throw new Error(`Không tìm thấy mảng "${variableName}" trong ${LEGACY_FILE}`);

  const open = source.indexOf('[', match.index);
  let depth = 0;
  let quote = null;
  let escaped = false;

  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) return source.slice(open, i + 1);
    }
  }
  throw new Error(`Mảng "${variableName}" không được đóng ngoặc đúng cách`);
}

function evaluateArray(literal, label) {
  // File HTML là nguồn tin cậy nội bộ, và literal chỉ gồm dữ liệu thuần.
  const value = Function(`"use strict"; return (${literal});`)();
  if (!Array.isArray(value)) throw new Error(`"${label}" không phải mảng`);
  return value;
}

async function loadExisting() {
  try {
    const raw = await readFile(DATA_FILE, 'utf8');
    const db = JSON.parse(raw);
    const words = Array.isArray(db) ? db : db.words;
    return new Map((words ?? []).map((word) => [String(word.id), word]));
  } catch (err) {
    if (err.code === 'ENOENT') return new Map();
    throw err;
  }
}

async function main() {
  const html = await readFile(LEGACY_FILE, 'utf8');
  const vocabData = evaluateArray(extractArrayLiteral(html, 'vocabData'), 'vocabData');
  const extraNotes = evaluateArray(extractArrayLiteral(html, 'extraNotes'), 'extraNotes');

  if (vocabData.length === 0) throw new Error('vocabData rỗng, không có gì để migrate');

  const existing = await loadExisting();
  const seen = new Set();
  const now = Date.now();

  const words = vocabData.map((word) => {
    const id = String(word.id);
    if (seen.has(id)) throw new Error(`Trùng id từ vựng: ${id}`);
    seen.add(id);

    const previous = existing.get(id);
    // Giữ tiến độ cũ nếu có, nếu không thì init từ đầu (state mới = new).
    const seed = previous?.srs ? { ...word, srs: previous.srs } : word;
    return initVocabCard(seed, undefined, now);
  });

  const payload = {
    meta: {
      version: 1,
      source: path.relative(ROOT, LEGACY_FILE),
      migratedAt: new Date(now).toISOString(),
      count: words.length
    },
    words,
    extraNotes
  };

  const tmp = `${DATA_FILE}.tmp`;
  await mkdir(path.dirname(DATA_FILE), { recursive: true });
  await writeFile(tmp, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  await rename(tmp, DATA_FILE);

  const kept = words.filter((word) => existing.get(String(word.id))?.srs).length;
  console.log(`✓ Migrated ${words.length} từ + ${extraNotes.length} ghi chú -> data/en/vocab.json`);
  if (kept > 0) console.log(`  Giữ tiến độ SRS cũ cho ${kept} từ.`);
}

main().catch((err) => {
  console.error('✗ Migration thất bại:', err.message);
  process.exitCode = 1;
});
