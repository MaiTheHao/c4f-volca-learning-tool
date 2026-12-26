/**
 * ============================================================================
 *  vocabUpdate.js — Lập kế hoạch + áp dụng cập nhật từ vựng đã có
 *  ES Module thuần, dùng chung cho preview ở browser và apply ở server.
 * ============================================================================
 *
 *  Nguyên tắc:
 *  - `id` là khóa duy nhất; không bao giờ đổi id.
 *  - Mỗi dòng cập nhật thay toàn bộ 6 trường nội dung:
 *    word, pos, ipa, meaning, example, sub.
 *  - Không đọc/ghi srs, history hay bất kỳ field nào khác.
 * ============================================================================
 */

import { validateWordEntry } from './vocabImport.js';

export const UPDATE_CONTENT_FIELDS = Object.freeze([
  'word',
  'pos',
  'ipa',
  'meaning',
  'example',
  'sub'
]);

const normalizeId = (value) => {
  const text = String(value ?? '').trim();
  return /^\d+$/.test(text) ? text : '';
};

/**
 * So sánh các dòng CSV cập nhật với dữ liệu hiện tại và trả về kế hoạch.
 *
 * @param {object[]} existingWords
 * @param {Array<{id?: string|number, entry?: object, errors?: string[], rowNumber?: number}>} rows
 * @returns {{
 *   items: Array<{
 *     rowNumber: number,
 *     id: string,
 *     word: string,
 *     entry: object,
 *     status: 'changed'|'unchanged'|'invalid'|'not-found'|'duplicate-id'|'word-conflict',
 *     errors: string[],
 *     changes: Record<string, {before: string, after: string}>
 *   }>,
 *   summary: {
 *     total: number, changed: number, unchanged: number, invalid: number,
 *     notFound: number, duplicateId: number, wordConflict: number
 *   },
 *   changedEntries: object[]
 * }}
 */
export function buildUpdatePlan(existingWords, rows) {
  const words = Array.isArray(existingWords) ? existingWords : [];
  const byId = new Map(words.map((word) => [String(word.id), word]));
  const wordOwner = new Map();
  for (const word of words) {
    const key = String(word.word ?? '').trim().toLowerCase();
    if (key && !wordOwner.has(key)) wordOwner.set(key, String(word.id));
  }

  const rowList = Array.isArray(rows) ? rows : [];
  const idCounts = new Map();
  for (const row of rowList) {
    const id = normalizeId(row?.id);
    if (id) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  }

  const prepared = rowList.map((row, index) => {
    const source = row && typeof row === 'object' ? row : {};
    const id = normalizeId(source.id);
    const { errors, entry } = validateWordEntry(source.entry ?? source);
    const sourceErrors = Array.isArray(source.errors) ? source.errors.map(String) : [];
    const rowErrors = [...new Set([...sourceErrors, ...errors])];
    if (!id) rowErrors.push('id phải là số nguyên dương');

    return {
      rowNumber: Number.isFinite(Number(source.rowNumber)) ? Number(source.rowNumber) : index + 1,
      id,
      entry,
      target: id ? byId.get(id) ?? null : null,
      errors: rowErrors,
      duplicateId: Boolean(id) && (idCounts.get(id) ?? 0) > 1
    };
  });

  // Chỉ đếm word cuối cùng của các dòng có thể áp dụng, để phát hiện
  // hai dòng cùng đổi về một từ hoặc đổi sang từ đã thuộc id khác.
  const finalWordCounts = new Map();
  for (const item of prepared) {
    if (item.errors.length > 0 || !item.target || item.duplicateId) continue;
    const key = item.entry.word.toLowerCase();
    if (key) finalWordCounts.set(key, (finalWordCounts.get(key) ?? 0) + 1);
  }

  const items = prepared.map((item) => {
    const changes = {};
    if (item.target) {
      for (const field of UPDATE_CONTENT_FIELDS) {
        const before = String(item.target[field] ?? '');
        const after = String(item.entry[field] ?? '');
        if (before !== after) changes[field] = { before, after };
      }
    }

    const wordKey = item.entry.word.toLowerCase();
    const currentWord = String(item.target?.word ?? '').trim().toLowerCase();
    const wordChanged = Boolean(item.target) && wordKey !== currentWord;
    const owner = wordOwner.get(wordKey);
    const wordConflict = wordChanged && (
      (Boolean(owner) && owner !== item.id) ||
      (finalWordCounts.get(wordKey) ?? 0) > 1
    );

    let status = 'changed';
    if (item.errors.length > 0) status = 'invalid';
    else if (!item.target) status = 'not-found';
    else if (item.duplicateId) status = 'duplicate-id';
    else if (wordConflict) status = 'word-conflict';
    else if (Object.keys(changes).length === 0) status = 'unchanged';

    return {
      rowNumber: item.rowNumber,
      id: item.id,
      word: item.entry.word,
      entry: item.entry,
      status,
      errors: item.errors,
      changes
    };
  });

  const summary = {
    total: items.length,
    changed: 0,
    unchanged: 0,
    invalid: 0,
    notFound: 0,
    duplicateId: 0,
    wordConflict: 0
  };

  for (const item of items) {
    switch (item.status) {
      case 'changed': summary.changed += 1; break;
      case 'unchanged': summary.unchanged += 1; break;
      case 'not-found': summary.notFound += 1; break;
      case 'duplicate-id': summary.duplicateId += 1; break;
      case 'word-conflict': summary.wordConflict += 1; break;
      default: summary.invalid += 1;
    }
  }

  const changedEntries = items
    .filter((item) => item.status === 'changed')
    .map((item) => ({ id: Number(item.id), ...item.entry }));

  return { items, summary, changedEntries };
}

/**
 * Áp dụng các dòng `changed` vào bản sao của danh sách từ.
 * Không mutate đầu vào; srs/history được giữ nguyên tham chiếu.
 *
 * @param {object[]} words
 * @param {Array<{id: string, status: string, entry: object}>} items
 * @returns {{ words: object[], updated: object[] }}
 */
export function applyUpdatePlan(words, items) {
  const next = (Array.isArray(words) ? words : []).map((word) => ({ ...word }));
  const byId = new Map(next.map((word) => [String(word.id), word]));
  const updated = [];

  for (const item of Array.isArray(items) ? items : []) {
    if (!item || item.status !== 'changed') continue;
    const target = byId.get(String(item.id));
    if (!target) continue;

    for (const field of UPDATE_CONTENT_FIELDS) {
      target[field] = String(item.entry[field] ?? '');
    }
    updated.push(target);
  }

  return { words: next, updated };
}
