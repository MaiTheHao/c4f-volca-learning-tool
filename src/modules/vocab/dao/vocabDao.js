import { createJsonStore } from '../../../shared/storage/atomicJsonStore.js';
import { createEmptyDeck, normalizeDeck } from '../dto/vocabDto.js';

// DAO từ vựng dùng chung cho mọi ngôn ngữ: bọc kho JSON atomic và gắn meta khi ghi.
export function createVocabDao({ store, dataFile, dataLabel = 'data/vocab.json' } = {}) {
  if (!store && !dataFile) throw new Error('Thiếu store hoặc dataFile cho DAO từ vựng.');
  const jsonStore = store ?? createJsonStore({
    filePath: dataFile,
    empty: createEmptyDeck,
    normalize: normalizeDeck
  });

  // Đọc deck; dịch lỗi JSON hỏng sang thông báo tiếng Việt.
  async function read() {
    try {
      return await jsonStore.read();
    } catch (err) {
      if (err instanceof SyntaxError) {
        throw new Error(`${dataLabel} không phải JSON hợp lệ: ${err.message}`);
      }
      throw err;
    }
  }

  // Ghi deck kèm meta version/updatedAt (store trung lập không tự bịa meta).
  function write(db) {
    const payload = {
      ...db,
      meta: {
        version: 1,
        ...(db.meta ?? {}),
        updatedAt: new Date().toISOString()
      }
    };
    return jsonStore.write(payload);
  }

  function backup() {
    return jsonStore.backup();
  }

  return { filePath: jsonStore.filePath, read, write, backup };
}
