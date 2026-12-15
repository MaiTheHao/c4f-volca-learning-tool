import {
  CARD_STATE,
  RATING,
  calculateDynamicWeight,
  getStudyQueue,
  initVocabCard,
  previewNextIntervals,
  reviewCard
} from '../../shared/algorithm.js';
import { readVocab, writeVocab, backupVocab } from '../services/storageService.js';
import { validateWordEntry } from '../../shared/vocabImport.js';
import { applyUpdatePlan, buildUpdatePlan } from '../../shared/vocabUpdate.js';

const MAX_LIMIT = 200;
const STEP_STATES = new Set([CARD_STATE.LEARNING, CARD_STATE.RELEARNING]);

/** Chuẩn hóa thẻ + tính lại weight theo thời điểm hiện tại. */
function hydrate(word, now) {
  const card = initVocabCard(word, undefined, now);
  card.srs.weight = calculateDynamicWeight(card.srs, now);
  return card;
}

function hydrateDeck(words, now) {
  return words.map((word) => hydrate(word, now));
}

function computeStats(words, now) {
  const cards = hydrateDeck(words, now);
  return {
    total: cards.length,
    new: cards.filter((c) => c.srs.state === CARD_STATE.NEW).length,
    learning: cards.filter((c) => STEP_STATES.has(c.srs.state)).length,
    review: cards.filter((c) => c.srs.state === CARD_STATE.REVIEW).length,
    due: getStudyQueue(words, { limit: 10_000, now }).length
  };
}

function parseLimit(value) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return 20;
  return Math.min(MAX_LIMIT, Math.max(1, n));
}

function parseBoolean(value) {
  return value === 'true' || value === '1' || value === 1;
}

/** Bọc handler async để lỗi rơi vào error middleware của Express 4. */
const wrap = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

/** GET /api/vocab — danh sách từ + weight cập nhật thời gian thực. */
export const getAllWords = wrap(async (_req, res) => {
  const now = Date.now();
  const db = await readVocab();
  const words = hydrateDeck(db.words, now);

  res.json({
    words,
    extraNotes: db.extraNotes,
    stats: computeStats(db.words, now),
    serverTime: now
  });
});

/** GET /api/vocab/queue?limit=20&includeAhead=false — hàng đợi ưu tiên. */
export const getStudySession = wrap(async (req, res) => {
  const now = Date.now();
  const limit = parseLimit(req.query.limit);
  const includeAhead = parseBoolean(req.query.includeAhead);
  const db = await readVocab();

  const queue = getStudyQueue(db.words, { limit, includeAhead, now });
  const stats = computeStats(db.words, now);

  res.json({
    queue,
    queued: queue.length,
    includeAhead,
    stats,
    serverTime: now
  });
});

/** POST /api/vocab/:id/review — chấm điểm 1 thẻ rồi lưu bền vững. */
export const submitReview = wrap(async (req, res) => {
  const now = Date.now();
  const rating = Number(req.body?.rating);
  const rawId = req.params.id;
  const id = /^\d+$/.test(rawId) ? Number(rawId) : rawId;

  if (!Object.values(RATING).includes(rating)) {
    return res.status(400).json({ error: 'rating phải là số nguyên 1–4 (Again/Hard/Good/Easy)' });
  }

  const db = await readVocab();
  const index = db.words.findIndex((word) => String(word.id) === String(id));
  if (index === -1) {
    return res.status(404).json({ error: `Không tìm thấy từ có id=${rawId}` });
  }

  const updated = reviewCard(db.words[index], rating, now);
  db.words[index] = updated;
  await writeVocab(db);

  res.json({
    card: updated,
    previews: previewNextIntervals(updated, undefined, now),
    stats: computeStats(db.words, now),
    serverTime: now
  });
});

/** POST /api/vocab/batch — nhập hàng loạt từ staging queue của client. */
export const importWordsBatch = wrap(async (req, res) => {
  const now = Date.now();
  const body = req.body ?? {};
  const words = body.words;

  if (!Array.isArray(words) || words.length < 1 || words.length > 500) {
    return res.status(400).json({ error: 'words phải là mảng từ 1 đến 500 phần tử' });
  }

  const db = await readVocab();
  const existingWords = new Set(db.words.map((w) => String(w.word).trim().toLowerCase()));
  let nextId = db.words.reduce(
    (max, w) => Math.max(max, Number.isFinite(Number(w.id)) ? Number(w.id) : 0),
    0
  ) + 1;

  const invalidItems = [];
  const validated = words.map((raw, index) => {
    const result = validateWordEntry(raw);
    if (!result.valid) {
      invalidItems.push({ index, word: result.entry.word, errors: result.errors });
    }
    return result;
  });

  if (invalidItems.length > 0) {
    return res.status(400).json({ error: 'Dữ liệu từ vựng không hợp lệ', details: invalidItems });
  }

  const duplicateStrategy = body.duplicateStrategy === 'allow' ? 'allow' : 'skip';
  const added = [];
  const skippedDuplicates = [];

  for (const { entry } of validated) {
    const key = entry.word.trim().toLowerCase();
    if (duplicateStrategy !== 'allow' && existingWords.has(key)) {
      skippedDuplicates.push({
        word: entry.word,
        reason: 'Từ đã tồn tại hoặc bị trùng trong danh sách'
      });
      continue;
    }

    added.push(initVocabCard({ id: nextId, ...entry }, undefined, now));
    nextId += 1;
    existingWords.add(key);
  }

  if (added.length > 0) {
    db.words = [...db.words, ...added];
    db.meta = { ...db.meta, count: db.words.length };
    await writeVocab(db);
  }

  res.status(added.length > 0 ? 201 : 200).json({
    added: hydrateDeck(added, now),
    addedCount: added.length,
    skippedDuplicates,
    stats: computeStats(db.words, now),
    serverTime: now
  });
});

/** PATCH /api/vocab/batch — cập nhật nội dung các từ đã có, giữ nguyên SRS/history. */
export const updateWordsBatch = wrap(async (req, res) => {
  const now = Date.now();
  const body = req.body ?? {};
  const words = body.words;

  if (!Array.isArray(words) || words.length < 1 || words.length > 500) {
    return res.status(400).json({ error: 'words phải là mảng từ 1 đến 500 phần tử' });
  }

  const db = await readVocab();
  const rows = words.map((raw, index) => {
    const source = raw && typeof raw === 'object' ? raw : {};
    const { errors, entry } = validateWordEntry(source);
    const id = String(source.id ?? '').trim();
    const rowErrors = [...errors];
    if (!/^\d+$/.test(id)) rowErrors.push('id phải là số nguyên dương');
    return {
      rowNumber: index + 2,
      id,
      entry,
      errors: rowErrors,
      valid: rowErrors.length === 0
    };
  });

  const invalidItems = rows
    .map((row, index) => ({ index, id: row.id, word: row.entry.word, errors: row.errors }))
    .filter((item) => item.errors.length > 0);
  if (invalidItems.length > 0) {
    return res.status(400).json({ error: 'Dữ liệu cập nhật không hợp lệ', details: invalidItems });
  }

  const plan = buildUpdatePlan(db.words, rows);
  const { words: nextWords, updated } = applyUpdatePlan(db.words, plan.items);
  const reasons = {
    'not-found': 'Không tìm thấy id',
    'duplicate-id': 'id bị lặp trong dữ liệu gửi lên',
    'word-conflict': 'Từ mới trùng với một từ khác'
  };
  const skipped = plan.items
    .filter((item) => item.status !== 'changed' && item.status !== 'unchanged')
    .map((item) => ({ id: item.id, word: item.word, reason: reasons[item.status] ?? item.status }));

  if (updated.length > 0) {
    db.words = nextWords;
    db.meta = { ...db.meta, count: db.words.length };
    await backupVocab();
    await writeVocab(db);
  }

  res.json({
    updated: hydrateDeck(updated, now),
    updatedCount: updated.length,
    skipped,
    stats: computeStats(db.words, now),
    serverTime: now
  });
});

/** POST /api/vocab/reset — trả mọi thẻ về trạng thái new. */
export const resetProgress = wrap(async (_req, res) => {
  const now = Date.now();
  const db = await readVocab();

  db.words = db.words.map((word) => initVocabCard({ ...word, srs: undefined }, undefined, now));
  await writeVocab(db);

  res.json({
    words: hydrateDeck(db.words, now),
    extraNotes: db.extraNotes,
    stats: computeStats(db.words, now),
    serverTime: now
  });
});
