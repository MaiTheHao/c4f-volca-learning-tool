import {
  CARD_STATE,
  RATING,
  calculateDynamicWeight,
  getStudyQueue,
  initVocabCard,
  previewNextIntervals,
  reviewCard
} from '../../../shared/algorithm.js';
import { HttpError } from '../../../shared/http/httpError.js';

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

// Service từ vựng dùng chung: nghiệp vụ deck/SRS/import/update, ngôn ngữ truyền qua profile.
export function createVocabService({ dao, profile }) {
  if (!dao) throw new Error('Thiếu dao cho service từ vựng.');
  if (!profile || typeof profile.validateEntry !== 'function' || typeof profile.duplicateKey !== 'function') {
    throw new Error('Thiếu profile hợp lệ cho service từ vựng.');
  }
  const { validateEntry, duplicateKey, buildUpdatePlan, applyUpdatePlan } = profile;

  async function getAllWords({ now = Date.now() } = {}) {
    const db = await dao.read();
    const words = hydrateDeck(db.words, now);
    return {
      words,
      extraNotes: db.extraNotes,
      stats: computeStats(db.words, now),
      serverTime: now
    };
  }

  async function getStudySession({ limit = 20, includeAhead = false, now = Date.now() } = {}) {
    const db = await dao.read();
    const queue = getStudyQueue(db.words, { limit, includeAhead, now });
    const stats = computeStats(db.words, now);
    return {
      queue,
      queued: queue.length,
      includeAhead,
      stats,
      serverTime: now
    };
  }

  async function submitReview({ id, rating, now = Date.now() } = {}) {
    if (!Object.values(RATING).includes(rating)) {
      throw new HttpError(400, 'rating phải là số nguyên 1–4 (Again/Hard/Good/Easy)');
    }
    const rawId = String(id ?? '');
    const normalizedId = /^\d+$/.test(rawId) ? Number(rawId) : rawId;
    const db = await dao.read();
    const index = db.words.findIndex((word) => String(word.id) === String(normalizedId));
    if (index === -1) {
      throw new HttpError(404, `Không tìm thấy từ có id=${rawId}`);
    }

    const updated = reviewCard(db.words[index], rating, now);
    db.words[index] = updated;
    await dao.write(db);

    return {
      card: updated,
      previews: previewNextIntervals(updated, undefined, now),
      stats: computeStats(db.words, now),
      serverTime: now
    };
  }

  async function importWordsBatch({ words, duplicateStrategy = 'skip', now = Date.now() } = {}) {
    if (!Array.isArray(words) || words.length < 1 || words.length > 500) {
      throw new HttpError(400, 'words phải là mảng từ 1 đến 500 phần tử');
    }

    const db = await dao.read();
    const existingWords = new Set(db.words.map((w) => duplicateKey(w)));
    let nextId = db.words.reduce(
      (max, w) => Math.max(max, Number.isFinite(Number(w.id)) ? Number(w.id) : 0),
      0
    ) + 1;

    const invalidItems = [];
    const validated = words.map((raw, index) => {
      const result = validateEntry(raw);
      if (!result.valid) {
        invalidItems.push({ index, word: result.entry.word, errors: result.errors });
      }
      return result;
    });

    if (invalidItems.length > 0) {
      throw new HttpError(400, 'Dữ liệu từ vựng không hợp lệ', invalidItems);
    }

    const strategy = duplicateStrategy === 'allow' ? 'allow' : 'skip';
    const added = [];
    const skippedDuplicates = [];

    for (const { entry } of validated) {
      const key = duplicateKey(entry);
      if (strategy !== 'allow' && existingWords.has(key)) {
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
      await dao.write(db);
    }

    return {
      status: added.length > 0 ? 201 : 200,
      body: {
        added: hydrateDeck(added, now),
        addedCount: added.length,
        skippedDuplicates,
        stats: computeStats(db.words, now),
        serverTime: now
      }
    };
  }

  async function updateWordsBatch({ words, now = Date.now() } = {}) {
    if (!Array.isArray(words) || words.length < 1 || words.length > 500) {
      throw new HttpError(400, 'words phải là mảng từ 1 đến 500 phần tử');
    }

    const db = await dao.read();
    const rows = words.map((raw, index) => {
      const source = raw && typeof raw === 'object' ? raw : {};
      const { errors, entry } = validateEntry(source);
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
      throw new HttpError(400, 'Dữ liệu cập nhật không hợp lệ', invalidItems);
    }

    const plan = buildUpdatePlan(db.words, rows);
    const { words: nextWords, updated } = applyUpdatePlan(db.words, plan);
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
      await dao.backup();
      await dao.write(db);
    }

    return {
      updated: hydrateDeck(updated, now),
      updatedCount: updated.length,
      skipped,
      stats: computeStats(db.words, now),
      serverTime: now
    };
  }

  async function resetProgress({ now = Date.now() } = {}) {
    const db = await dao.read();
    db.words = db.words.map((word) => initVocabCard({ ...word, srs: undefined }, undefined, now));
    await dao.write(db);
    return {
      words: hydrateDeck(db.words, now),
      extraNotes: db.extraNotes,
      stats: computeStats(db.words, now),
      serverTime: now
    };
  }

  return {
    getAllWords,
    getStudySession,
    submitReview,
    importWordsBatch,
    updateWordsBatch,
    resetProgress
  };
}
