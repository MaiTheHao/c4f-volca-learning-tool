/**
 * ============================================================================
 *  importQueue.js (ZH) — Staging queue riêng cho tiếng Trung.
 *  Khóa localStorage riêng ZH, tách biệt hoàn toàn khỏi queue của EN.
 *  Form / CSV file / CSV paste đẩy vào một queue; chỉ SUBMIT mới POST batch.
 * ============================================================================
 */
import { validateZhEntry, zhDuplicateKey } from './dto/schema.js';

const DEFAULT_STORAGE_KEY = 'zh_vocab_import_queue_v1';
const SOURCES = new Set(['form', 'csv-file', 'csv-paste']);
const CONTENT_FIELDS = ['word', 'pinyin', 'pos', 'meaning', 'example', 'examplePinyin', 'sub'];

let queueSeq = 0;
function createQueueId() {
  queueSeq += 1;
  return `zh_${Date.now().toString(36)}_${queueSeq.toString(36)}`;
}

// Tập khóa trùng của deck hiện có (chỉ xét word đã chuẩn hóa ZH).
function existingKeySet(existingWords) {
  const list = Array.isArray(existingWords) ? existingWords : [];
  return new Set(
    list
      .map((item) => zhDuplicateKey(item))
      .filter(Boolean)
  );
}

function pickContent(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const picked = {};
  for (const field of CONTENT_FIELDS) picked[field] = source[field] ?? '';
  return picked;
}

function normalizeEntry(raw) {
  const { entry } = validateZhEntry(pickContent(raw));
  return entry;
}

function sanitizeStoredItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const entry = normalizeEntry(raw);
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
 * Tạo import queue ZH độc lập, tự khôi phục từ localStorage.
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
   * Trùng với deck hiện có -> 'existing'; trùng với item phía trước -> 'queue'.
   */
  function reconcile(existingWords = []) {
    const existing = existingKeySet(existingWords);
    const seen = new Set();

    for (const item of items) {
      const { errors, entry } = validateZhEntry(item);
      Object.assign(item, entry);
      item.errors = errors;

      const key = zhDuplicateKey(entry);
      if (key && existing.has(key)) {
        item.duplicateOf = 'existing';
      } else if (key && seen.has(key)) {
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
      const entry = normalizeEntry(raw);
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

  /** Sửa inline một item; chỉ nhận các trường nội dung ZH (+ source). */
  function updateItem(queueId, patch = {}, existingWords = []) {
    const item = items.find((candidate) => candidate.queueId === queueId);
    if (!item) return null;

    if (patch && typeof patch === 'object') {
      if (SOURCES.has(patch.source)) item.source = patch.source;
      const merged = pickContent(item);
      for (const field of CONTENT_FIELDS) {
        if (patch[field] !== undefined) merged[field] = patch[field];
      }
      Object.assign(item, normalizeEntry(merged));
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
      .map((item) => pickContent(item));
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

export { DEFAULT_STORAGE_KEY };
