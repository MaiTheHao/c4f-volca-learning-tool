/**
 * API client ZH — gọi backend riêng /api/zh/vocab.
 * Mọi hàm throw Error(message tiếng Việt) khi HTTP không OK.
 */

const API_BASE = '/api/zh/vocab';

async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    ...options
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(payload?.error ?? `Yêu cầu thất bại (HTTP ${res.status})`);
  }
  return payload;
}

/** GET /api/zh/vocab -> { words, extraNotes, stats } */
export function fetchVocab() {
  return request(API_BASE);
}

/**
 * GET /api/zh/vocab/queue
 * @param {{ limit?: number, includeAhead?: boolean }} options
 * @returns {Promise<{queue: object[], stats: object, queued: number}>}
 */
export function fetchStudyQueue({ limit = 50, includeAhead = false } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (includeAhead) params.set('includeAhead', 'true');
  return request(`${API_BASE}/queue?${params.toString()}`);
}

/** POST /api/zh/vocab/:id/review -> { card, previews, stats, serverTime } */
export function postReview(id, rating) {
  return request(`${API_BASE}/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    body: JSON.stringify({ rating })
  });
}

/** POST /api/zh/vocab/reset -> { words, extraNotes, stats } */
export function resetProgress() {
  return request(`${API_BASE}/reset`, { method: 'POST' });
}

/**
 * POST /api/zh/vocab/batch -> { added, addedCount, skippedDuplicates, stats }
 * @param {object[]} words
 * @param {{ duplicateStrategy?: 'skip' | 'allow' }} options
 */
export function postVocabBatch(words, options = {}) {
  return request(`${API_BASE}/batch`, {
    method: 'POST',
    body: JSON.stringify({ words, ...options })
  });
}

/**
 * PATCH /api/zh/vocab/batch -> { updated, updatedCount, skipped, stats }
 * Cập nhật nội dung từ đã có theo id; server giữ nguyên srs/history.
 * @param {object[]} words
 */
export function patchVocabBatch(words) {
  return request(`${API_BASE}/batch`, {
    method: 'PATCH',
    body: JSON.stringify({ words })
  });
}
