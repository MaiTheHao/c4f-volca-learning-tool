/**
 * ============================================================================
 *  importQueue.js — Staging queue dùng chung cho 3 kênh nhập từ vựng
 *  Form / CSV file / CSV paste đều đẩy vào MỘT queue object duy nhất, lưu
 *  localStorage. Chỉ khi bấm SUBMIT mới gọi POST /api/en/vocab/batch.
 * ============================================================================
 */
import { normalizeWordEntry, validateWordEntry } from './dto/vocabImport.js';

const DEFAULT_STORAGE_KEY = 'vocab_import_queue_v1';
const SOURCES = new Set(['form', 'csv-file', 'csv-paste']);

let queueSeq = 0;
function createQueueId() {
  queueSeq += 1;
  return `q_${Date.now().toString(36)}_${queueSeq.toString(36)}`;
}

function normalizeExistingWords(existingWords) {
  const list = Array.isArray(existingWords) ? existingWords : [];
  return new Set(
    list
      .map((item) => String(item && typeof item === 'object' ? item.word ?? '' : item ?? '').trim().toLowerCase())
      .filter(Boolean)
  );
}

function sanitizeStoredItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const entry = normalizeWordEntry(raw);
  return {
    queueId: typeof raw.queueId === 'string' && raw.queueId ? raw.queueId : createQueueId(),
    ...entry,
    source: SOURCES.has(raw.source) ? raw.source : 'form',
    addedAt: Number.isFinite(Number(raw.addedAt)) ? Number(raw.addedAt) : Date.now(),
    errors: Array.isArray(raw.errors) ? raw.errors.map(String) : [],
    duplicateOf: raw.duplicateOf === 'existing' || raw.duplicateOf === 'queue' ? raw.duplicateOf : null
  };
}

/**
 * Tạo một import queue độc lập, tự khôi phục trạng thái từ localStorage.
 * @param {{ storageKey?: string }} options
 */
export function createImportQueue({ storageKey = DEFAULT_STORAGE_KEY } = {}) {
  const items = loadItems(storageKey);

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ items }));
    } catch {
      // localStorage đầy hoặc bị chặn: queue vẫn chạy trong bộ nhớ phiên này.
    }
  }

  function loadItems(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : parsed?.items;
      if (!Array.isArray(list)) return [];
      return list.map(sanitizeStoredItem).filter(Boolean);
    } catch {
      return [];
    }
  }

  /**
   * Tính lại lỗi + trạng thái trùng cho toàn bộ queue rồi persist.
   * Trùng với data/vocab.json -> 'existing'; trùng với item phía trước -> 'queue'.
   */
  function reconcile(existingWords = []) {
    const existing = normalizeExistingWords(existingWords);
    const seen = new Set();

    for (const item of items) {
      const { errors, entry } = validateWordEntry(item);
      Object.assign(item, entry);
      item.errors = errors;

      const key = item.word.toLowerCase();
      if (existing.has(key)) {
        item.duplicateOf = 'existing';
      } else if (seen.has(key)) {
        item.duplicateOf = 'queue';
      } else {
        item.duplicateOf = null;
      }
      if (key) seen.add(key);
    }

    persist();
    return getSummary();
  }

  /**
   * Đẩy entry thô vào queue.
   * @param {object|object[]} rawEntries
   * @param {'form'|'csv-file'|'csv-paste'} source
   * @param {object[]} existingWords
   */
  function enqueue(rawEntries, source = 'form', existingWords = []) {
    const list = Array.isArray(rawEntries) ? rawEntries : [rawEntries];
    const created = [];

    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const entry = normalizeWordEntry(raw);
      const item = {
        queueId: createQueueId(),
        ...entry,
        source: SOURCES.has(source) ? source : 'form',
        addedAt: Date.now(),
        errors: [],
        duplicateOf: null
      };
      items.push(item);
      created.push(item);
    }

    reconcile(existingWords);

    return {
      addedCount: created.length,
      validCount: created.filter((item) => item.errors.length === 0 && item.duplicateOf === null).length,
      invalidCount: created.filter((item) => item.errors.length > 0).length,
      duplicateCount: created.filter((item) => item.errors.length === 0 && item.duplicateOf !== null).length
    };
  }

  /** Sửa inline một item; chỉ nhận các trường của schema (+ source). */
  function updateItem(queueId, patch = {}, existingWords = []) {
    const item = items.find((candidate) => candidate.queueId === queueId);
    if (!item) return null;

    if (patch && typeof patch === 'object') {
      if (SOURCES.has(patch.source)) item.source = patch.source;
      Object.assign(item, normalizeWordEntry({ ...item, ...patch }));
    }

    reconcile(existingWords);
    return getItems().find((candidate) => candidate.queueId === queueId) ?? null;
  }

  function removeItem(queueId, existingWords = []) {
    const index = items.findIndex((item) => item.queueId === queueId);
    if (index === -1) return false;
    items.splice(index, 1);
    reconcile(existingWords);
    return true;
  }

  function removeSubmitted(queueIds, existingWords = []) {
    const ids = new Set(Array.isArray(queueIds) ? queueIds : [queueIds]);
    let removed = 0;
    for (let i = items.length - 1; i >= 0; i -= 1) {
      if (ids.has(items[i].queueId)) {
        items.splice(i, 1);
        removed += 1;
      }
    }
    reconcile(existingWords);
    return removed;
  }

  function clear() {
    items.length = 0;
    persist();
  }

  function getItems() {
    return items.map((item) => ({ ...item, errors: [...item.errors] }));
  }

  /** Chỉ item hợp lệ và không trùng mới được gửi lên server. */
  function getSubmittableItems() {
    return items
      .filter((item) => item.errors.length === 0 && item.duplicateOf === null)
      .map(({ word, pos, ipa, meaning, example, sub }) => ({ word, pos, ipa, meaning, example, sub }));
  }

  function getSummary() {
    let valid = 0;
    let invalid = 0;
    let duplicates = 0;
    for (const item of items) {
      if (item.errors.length > 0) invalid += 1;
      else if (item.duplicateOf !== null) duplicates += 1;
      else valid += 1;
    }
    return { total: items.length, valid, invalid, duplicates };
  }

  return {
    reconcile,
    enqueue,
    updateItem,
    removeItem,
    removeSubmitted,
    clear,
    getItems,
    getSubmittableItems,
    getSummary
  };
}
