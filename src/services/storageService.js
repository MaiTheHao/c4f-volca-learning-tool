import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA_DIR = path.join(ROOT, 'data');
export const DATA_FILE = path.join(DATA_DIR, 'vocab.json');

/** Shape mặc định khi file dữ liệu chưa tồn tại. */
const emptyDatabase = () => ({
  meta: { version: 1, updatedAt: null },
  words: [],
  extraNotes: []
});

function normalize(db) {
  if (Array.isArray(db)) return { ...emptyDatabase(), words: db }; // tương thích mảng thuần
  if (!db || typeof db !== 'object') return emptyDatabase();
  return {
    meta: db.meta && typeof db.meta === 'object' ? db.meta : { version: 1, updatedAt: null },
    words: Array.isArray(db.words) ? db.words : [],
    extraNotes: Array.isArray(db.extraNotes) ? db.extraNotes : []
  };
}

/**
 * Đọc toàn bộ database. Trả về object rỗng nếu file chưa tồn tại.
 * @returns {Promise<{meta: object, words: object[], extraNotes: object[]}>}
 */
export async function readVocab() {
  try {
    const raw = await readFile(DATA_FILE, 'utf8');
    return normalize(JSON.parse(raw));
  } catch (err) {
    if (err.code === 'ENOENT') return emptyDatabase();
    if (err instanceof SyntaxError) {
      throw new Error(`data/vocab.json không phải JSON hợp lệ: ${err.message}`);
    }
    throw err;
  }
}

// Ghi tuần tự để tránh hai request ghi đè lên nhau.
let writeChain = Promise.resolve();

/**
 * Sao lưu data/vocab.json trước một lần cập nhật hàng loạt.
 * Trả về đường dẫn file backup, hoặc null nếu chưa có dữ liệu.
 * @returns {Promise<string | null>}
 */
export async function backupVocab() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(DATA_DIR, `vocab.backup-${stamp}.json`);
  try {
    await mkdir(DATA_DIR, { recursive: true });
    await copyFile(DATA_FILE, target);
    return target;
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Ghi database xuống đĩa theo kiểu atomic (ghi file tạm rồi rename).
 * Không bao giờ để lại file JSON bị cắt cụt nếu tiến trình chết giữa chừng.
 * @param {{meta?: object, words: object[], extraNotes?: object[]}} db
 */
export function writeVocab(db) {
  const payload = {
    ...db,
    meta: {
      version: 1,
      ...(db.meta ?? {}),
      updatedAt: new Date().toISOString()
    }
  };

  const run = async () => {
    await mkdir(DATA_DIR, { recursive: true });
    const tmp = path.join(DATA_DIR, `.vocab.${process.pid}.${Date.now()}.tmp`);
    await writeFile(tmp, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    await rename(tmp, DATA_FILE);
    return payload;
  };

  writeChain = writeChain.then(run, run);
  return writeChain;
}
