// DTO / shape chuẩn cho deck từ vựng.
export function createEmptyDeck() {
  return {
    meta: { version: 1, updatedAt: null },
    words: [],
    extraNotes: []
  };
}

// Chuẩn hóa deck đọc từ đĩa; chấp nhận mảng thuần để tương thích cũ.
export function normalizeDeck(raw) {
  if (Array.isArray(raw)) return { ...createEmptyDeck(), words: raw };
  if (!raw || typeof raw !== 'object') return createEmptyDeck();
  return {
    meta: raw.meta && typeof raw.meta === 'object'
      ? raw.meta
      : { version: 1, updatedAt: null },
    words: Array.isArray(raw.words) ? raw.words : [],
    extraNotes: Array.isArray(raw.extraNotes) ? raw.extraNotes : []
  };
}
