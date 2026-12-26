#!/usr/bin/env node
// Migration tách deck: data/vocab.json -> data/en/vocab.json + tạo data/zh rỗng.
// Idempotent, destination-wins; giữ nguyên data/vocab.json làm nguồn.
// Cách dùng: node scripts/migrate-split.js [--root <dir>]
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

// Root mặc định là repo root (suy từ vị trí script).
function parseRoot(argv) {
  const idx = argv.indexOf('--root');
  if (idx !== -1 && argv[idx + 1]) return path.resolve(argv[idx + 1]);
  return path.resolve(SCRIPT_DIR, '..');
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// Deck rỗng = words và extraNotes đều rỗng (thiếu key coi như rỗng).
function isEmptyDeck(db) {
  const words = Array.isArray(db?.words) ? db.words : [];
  const notes = Array.isArray(db?.extraNotes) ? db.extraNotes : [];
  return words.length === 0 && notes.length === 0;
}

// Backup nguồn trước mọi thao tác ghi; không ghi đè backup đã có.
async function backupSource(dataDir, srcFile, srcBytes) {
  const stamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
  let dest = path.join(dataDir, `vocab.backup-${stamp}.json`);
  for (let i = 1; ; i += 1) {
    try {
      await readFile(dest);
      dest = path.join(dataDir, `vocab.backup-${stamp}-${i}.json`);
    } catch (err) {
      if (err.code === 'ENOENT') break;
      throw err;
    }
  }
  await writeFile(dest, srcBytes);
  return dest;
}

async function main() {
  const root = parseRoot(process.argv.slice(2));
  const dataDir = path.join(root, 'data');
  const srcFile = path.join(dataDir, 'vocab.json');
  const enFile = path.join(dataDir, 'en', 'vocab.json');
  const zhFile = path.join(dataDir, 'zh', 'vocab.json');

  let srcBytes;
  try {
    srcBytes = await readFile(srcFile);
  } catch (err) {
    if (err.code === 'ENOENT') throw new Error(`Không tìm thấy nguồn migration: ${srcFile}`);
    throw err;
  }
  try {
    JSON.parse(srcBytes.toString('utf8'));
  } catch {
    throw new Error('Nguồn data/vocab.json không phải JSON hợp lệ, dừng migration');
  }
  const srcHash = sha256(srcBytes);

  // Phân loại destination EN trước mọi thao tác ghi (RF1: hỏng -> abort).
  let enAction = 'populate'; // populate | noop | keep
  let enBytes = null;
  try {
    enBytes = await readFile(enFile);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  if (enBytes !== null) {
    let enDb;
    try {
      enDb = JSON.parse(enBytes.toString('utf8'));
    } catch {
      console.error('✗ data/en/vocab.json hỏng (JSON không hợp lệ), dừng migration, không ghi đè');
      process.exitCode = 1;
      return;
    }
    if (sha256(enBytes) === srcHash) enAction = 'noop';
    else if (!isEmptyDeck(enDb)) enAction = 'keep';
  }

  let zhMissing = false;
  try {
    await readFile(zhFile);
  } catch (err) {
    if (err.code === 'ENOENT') zhMissing = true;
    else throw err;
  }

  const needEnWrite = enAction === 'populate';
  if (!needEnWrite && !zhMissing) {
    console.log('✓ migrate-split: EN đã đồng bộ, ZH đã có — không làm gì');
    return;
  }

  const backupPath = await backupSource(dataDir, srcFile, srcBytes);
  console.log(`✓ Backup nguồn -> ${path.relative(root, backupPath)}`);

  if (needEnWrite) {
    // Byte-copy qua tmp cùng thư mục + rename, verify sha256 bằng nguồn.
    await mkdir(path.dirname(enFile), { recursive: true });
    const tmp = `${enFile}.tmp`;
    await writeFile(tmp, srcBytes);
    await rename(tmp, enFile);
    const writtenHash = sha256(await readFile(enFile));
    if (writtenHash !== srcHash) throw new Error('Verify sha256 data/en/vocab.json thất bại');
    console.log('✓ Byte-copy data/vocab.json -> data/en/vocab.json (sha256 khớp)');
  } else {
    console.log('✓ data/en/vocab.json khác nguồn (destination-wins) — giữ nguyên');
  }

  if (zhMissing) {
    await mkdir(path.dirname(zhFile), { recursive: true });
    const empty = { meta: { version: 1, updatedAt: null }, words: [], extraNotes: [] };
    const tmp = `${zhFile}.tmp`;
    await writeFile(tmp, `${JSON.stringify(empty, null, 2)}\n`, 'utf8');
    await rename(tmp, zhFile);
    console.log('✓ Tạo data/zh/vocab.json rỗng');
  }
}

main().catch((err) => {
  console.error('✗ migrate-split thất bại:', err.message);
  process.exitCode = 1;
});
