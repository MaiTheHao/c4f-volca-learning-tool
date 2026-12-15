/**
 * API client cho Express backend.
 * Mọi hàm đều throw Error(message tiếng Việt) khi HTTP không OK.
 */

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

/** GET /api/vocab -> { words, extraNotes, stats } */
export function fetchVocab() {
  return request('/api/vocab');
}

/**
 * GET /api/vocab/queue
 * @param {{ limit?: number, includeAhead?: boolean }} options
 * @returns {Promise<{queue: object[], stats: object, queued: number}>}
 */
export function fetchStudyQueue({ limit = 50, includeAhead = false } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (includeAhead) params.set('includeAhead', 'true');
  return request(`/api/vocab/queue?${params.toString()}`);
}

/** POST /api/vocab/:id/review -> { card, previews, stats } */
export function postReview(id, rating) {
  return request(`/api/vocab/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    body: JSON.stringify({ rating })
  });
}

/** POST /api/vocab/reset -> { words, extraNotes, stats } */
export function resetProgress() {
  return request('/api/vocab/reset', { method: 'POST' });
}

/**
 * POST /api/vocab/batch -> { added, addedCount, skippedDuplicates, stats }
 * @param {object[]} words
 * @param {{ duplicateStrategy?: 'skip' | 'allow' }} options
 */
export function postVocabBatch(words, options = {}) {
  return request('/api/vocab/batch', {
    method: 'POST',
    body: JSON.stringify({ words, ...options })
  });
}

/**
 * PATCH /api/vocab/batch -> { updated, updatedCount, skipped, stats }
 * Cập nhật nội dung từ đã có theo id; server giữ nguyên srs/history.
 * @param {object[]} words
 */
export function patchVocabBatch(words) {
  return request('/api/vocab/batch', {
    method: 'PATCH',
    body: JSON.stringify({ words })
  });
}
