import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Factory tạo kho JSON theo từng tập tin, không dùng biến toàn cục.
export function createJsonStore({ filePath, empty, normalize }) {
  if (!filePath) throw new Error('Thiếu filePath cho kho JSON.');
  if (typeof empty !== 'function') throw new Error('Thiếu hàm empty() cho kho JSON.');
  const normalizeData = typeof normalize === 'function' ? normalize : (data) => data;

  // Chuỗi ghi riêng từng kho, xếp hàng tuần tự.
  let writeChain = Promise.resolve();

  // Đọc toàn bộ dữ liệu; tập tin chưa có thì trả bản rỗng.
  async function read() {
    let raw;
    try {
      raw = await readFile(filePath, 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT') return empty();
      throw err;
    }
    return normalizeData(JSON.parse(raw));
  }

  // Ghi atomic: ghi tập tin tạm cùng thư mục rồi đổi tên.
  function write(db) {
    const run = async () => {
      const dir = path.dirname(filePath);
      await mkdir(dir, { recursive: true });
      const tmp = path.join(
        dir,
        `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`
      );
      await writeFile(tmp, `${JSON.stringify(db, null, 2)}\n`, 'utf8');
      await rename(tmp, filePath);
      return db;
    };
    writeChain = writeChain.then(run, run);
    return writeChain;
  }

  // Chép bản sao lưu cùng thư mục; chưa có nguồn thì trả null.
  function backup() {
    const run = async () => {
      const dir = path.dirname(filePath);
      const base = path.basename(filePath);
      const stem = base.endsWith('.json') ? base.slice(0, -'.json'.length) : base;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const target = path.join(dir, `${stem}.backup-${stamp}.json`);
      try {
        await mkdir(dir, { recursive: true });
        await copyFile(filePath, target);
        return target;
      } catch (err) {
        if (err && err.code === 'ENOENT') return null;
        throw err;
      }
    };
    writeChain = writeChain.then(run, run);
    return writeChain;
  }

  return { filePath, read, write, backup };
}
