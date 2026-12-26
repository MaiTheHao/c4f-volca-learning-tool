/**
 * ============================================================================
 *  schema.js — Schema/CSV/update ZH + helper pinyin không dấu
 *  ES Module thuần, browser-safe (không dùng Node built-ins).
 * ============================================================================
 *
 *  1. SCHEMA CSV ZH CHUẨN (đúng thứ tự):
 *     word,pinyin,pos,meaning,example,examplePinyin,sub
 *     - word         : bắt buộc, Hán giản thể (NFC + trim + gộp khoảng trắng,
 *                      KHÔNG lowercase).
 *     - pinyin       : bắt buộc, có dấu thanh (NFC).
 *     - pos          : bắt buộc, token chuẩn trong ZH_POS, nhiều giá trị
 *                      ngăn cách `,` `/` `|` `;` `+` `&`, chuẩn hóa giống EN.
 *     - meaning      : bắt buộc, nghĩa tiếng Việt.
 *     - example      : tùy chọn (mặc định "").
 *     - examplePinyin: tùy chọn (mặc định "").
 *     - sub          : tùy chọn (mặc định "").
 *
 *  2. QUY TẮC CSV: như EN (RFC 4180, BOM, CRLF/CR, markdown fence, header
 *     hoặc positional). CSV cập nhật thêm cột `id` đầu làm khóa.
 *
 *  3. TRÙNG LẶP: chỉ xét khóa `word` đã chuẩn hóa (đồng âm khác chữ Hán
 *     được phép) cho mọi luồng form/CSV/queue/API/update.
 *
 *  4. toTonelessPinyin: chữ `ü` và 4 biến thể thanh điệu (ǖǘǚǜ, kể cả dạng
 *     NFD `u` + dấu) đều quy về `v`, rồi strip dấu thanh, lowercase.
 *     Cả index lẫn query đều qua cùng hàm này nên luôn nhất quán; khi tìm
 *     không dấu, gõ `v` thay cho `ü` (vd. `nv` cho `nǚ`).
 * ============================================================================
 */

export const ZH_CSV_HEADERS = Object.freeze([
  'word',
  'pinyin',
  'pos',
  'meaning',
  'example',
  'examplePinyin',
  'sub'
]);

/** Header CSV cập nhật ZH: thêm `id` làm khóa ở đầu. */
export const ZH_UPDATE_CSV_HEADERS = Object.freeze(['id', ...ZH_CSV_HEADERS]);

export const ZH_POS = Object.freeze([
  'noun',
  'verb',
  'adj',
  'adv',
  'pronoun',
  'numeral',
  'classifier',
  'preposition',
  'conjunction',
  'particle',
  'interjection',
  'idiom',
  'phrase'
]);

/** Bí danh loại từ thường gặp (đã lowercase) -> giá trị chuẩn ZH. */
const ZH_POS_ALIASES = Object.freeze({
  n: 'noun',
  v: 'verb',
  a: 'adj',
  adjective: 'adj',
  adverb: 'adv',
  adv: 'adv',
  pron: 'pronoun',
  num: 'numeral',
  cl: 'classifier',
  clf: 'classifier',
  mw: 'classifier',
  prep: 'preposition',
  conj: 'conjunction',
  part: 'particle',
  interj: 'interjection',
  exclamation: 'interjection',
  collocation: 'phrase',
  expression: 'phrase',
  'phrasal verb': 'phrase'
});

const ZH_POS_SEPARATORS = /[,/|;+&]+/;

/** Chuẩn hóa text ZH: NFC + trim + gộp khoảng trắng giữa, KHÔNG lowercase. */
export function normalizeZhText(text) {
  return String(text ?? '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Khóa dedupe ZH: chỉ xét `word` đã chuẩn hóa (đồng âm khác chữ cho phép). */
export function zhDuplicateKey(entry) {
  const source = entry && typeof entry === 'object' ? entry.word : entry;
  return normalizeZhText(source);
}

/** Tách chuỗi loại từ thành token lowercase, bỏ token rỗng. */
function splitZhPosTokens(raw) {
  const value = String(raw ?? '').trim().toLowerCase();
  if (!value) return [];
  return value.split(ZH_POS_SEPARATORS).map((token) => token.trim()).filter(Boolean);
}

/** Chuẩn hóa POS ZH thành chuỗi canonical ngăn cách `,`, null nếu không hợp lệ. */
function normalizeZhPos(raw) {
  const tokens = splitZhPosTokens(raw);
  if (tokens.length === 0) return null;
  const hasInvalid = tokens.some(
    (token) => !ZH_POS.includes(token) && !ZH_POS_ALIASES[token]
  );
  if (hasInvalid) return null;
  const values = new Set();
  for (const token of tokens) {
    values.add(ZH_POS.includes(token) ? token : ZH_POS_ALIASES[token]);
  }
  return ZH_POS.filter((pos) => values.has(pos)).join(',') || null;
}

/** Chuẩn hóa entry thô về đúng 7 trường schema ZH (mọi trường là string). */
function normalizeZhEntry(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    word: normalizeZhText(source.word),
    pinyin: normalizeZhText(source.pinyin),
    pos: normalizeZhPos(source.pos) ?? '',
    meaning: normalizeZhText(source.meaning),
    example: normalizeZhText(source.example),
    examplePinyin: normalizeZhText(source.examplePinyin),
    sub: normalizeZhText(source.sub)
  };
}

/**
 * Kiểm tra một entry thô theo schema ZH.
 * @param {object} raw
 * @returns {{valid: boolean, errors: string[], entry: object}}
 */
export function validateZhEntry(raw) {
  const entry = normalizeZhEntry(raw);
  const errors = [];
  const source = raw && typeof raw === 'object' ? raw : {};
  const posTokens = splitZhPosTokens(source.pos);
  const invalidPos = posTokens.filter(
    (token) => !ZH_POS.includes(token) && !ZH_POS_ALIASES[token]
  );

  if (!entry.word) errors.push('Thiếu chữ Hán (word)');
  if (!entry.pinyin) errors.push('Thiếu pinyin (pinyin)');
  if (invalidPos.length > 0) {
    errors.push(`Loại từ (pos) không hợp lệ: ${invalidPos.join(', ')}`);
  } else if (!entry.pos) {
    errors.push('Loại từ (pos) phải là noun, verb, adj, adv, pronoun, numeral, classifier, preposition, conjunction, particle, interjection, idiom hoặc phrase');
  }
  if (!entry.meaning) errors.push('Thiếu nghĩa tiếng Việt (meaning)');

  return { valid: errors.length === 0, errors, entry };
}

/** Bỏ pinyin dấu thanh: ü/4 biến thể -> `v`, strip combining marks, lowercase. */
export function toTonelessPinyin(text) {
  let s = String(text ?? '').normalize('NFD');
  s = s.replace(/u\u0308/gi, 'v');
  s = s.replace(/[ÜüǕǖǘǙǚǛǜ]/g, 'v');
  s = s.replace(/[\u0300-\u036f]/g, '');
  return s.toLowerCase().trim().replace(/\s+/g, ' ');
}

/** Bóc BOM, chuẩn hóa newline và bóc markdown fence bọc ngoài (nếu có). */
function normalizeCsvText(rawText) {
  let text = String(rawText ?? '');
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  const trimmed = text.trim();
  const opensFence = trimmed.match(/^```[A-Za-z0-9_-]*[ \t]*\n?/);
  if (!opensFence) return text;

  const withoutOpen = trimmed.slice(opensFence[0].length);
  if (!/[ \t]*\n?```[ \t]*$/.test(withoutOpen)) return text;

  return withoutOpen.replace(/[ \t]*\n?```[ \t]*$/, '');
}

/** Tách text CSV thành record theo RFC 4180. */
function parseRecords(text, parseErrors) {
  const records = [];
  let fields = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;

  const pushField = () => {
    fields.push(field);
    field = '';
  };

  const pushRecord = () => {
    pushField();
    if (fields.some((value) => value.trim() !== '')) {
      records.push({ fields, line: recordLine });
    }
    fields = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line += 1;
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      pushField();
    } else if (ch === '\n') {
      pushRecord();
      line += 1;
      recordLine = line;
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    parseErrors.push(`Dòng ${recordLine}: dấu ngoặc kép chưa được đóng`);
  }

  if (field !== '' || fields.length > 0) pushRecord();

  return records;
}

/** Map tên cột header (lowercase) -> chỉ số cột (so khớp không phân biệt hoa/thường). */
function buildHeaderMap(cells, headers) {
  const lowerToHeader = new Map(headers.map((header) => [header.toLowerCase(), header]));
  const map = new Map();
  cells.forEach((cell, index) => {
    const key = cell.trim().toLowerCase();
    const header = lowerToHeader.get(key);
    if (header && !map.has(header)) map.set(header, index);
  });
  return map;
}

/** Parse text CSV theo bộ header ZH; trả rows kèm id (rỗng nếu không có cột id). */
function parseWithHeaders(rawText, headers) {
  const parseErrors = [];
  const records = parseRecords(normalizeCsvText(rawText), parseErrors);

  if (records.length === 0) {
    return { rows: [], hasHeader: false, hasId: false, parseErrors };
  }

  const headerMap = buildHeaderMap(records[0].fields, headers);
  const hasHeader = headerMap.has('word') && headerMap.has('meaning');
  const hasId = headerMap.has('id');
  const dataRecords = hasHeader ? records.slice(1) : records;

  const rows = dataRecords.map((record) => {
    const raw = {};
    headers.forEach((header, index) => {
      const columnIndex = hasHeader ? (headerMap.get(header) ?? -1) : index;
      raw[header] = columnIndex >= 0 ? (record.fields[columnIndex] ?? '') : '';
    });

    const { valid, errors, entry } = validateZhEntry(raw);
    return {
      rowNumber: record.line,
      id: normalizeZhText(raw.id),
      entry,
      errors,
      valid
    };
  });

  return { rows, hasHeader, hasId, parseErrors };
}

/**
 * Parse text CSV ZH thành danh sách entry đã chuẩn hóa (một entry mỗi dòng
 * dữ liệu, header hoặc positional đều được). Dòng lỗi vẫn trả entry để
 * caller tự kiểm tra bằng `validateZhEntry`.
 * @param {string} rawText
 * @returns {object[]}
 */
export function parseZhCsvText(rawText) {
  const { rows } = parseWithHeaders(rawText, ZH_CSV_HEADERS);
  return rows.map((row) => row.entry);
}

/** Escape một ô CSV theo RFC 4180. */
function escapeCsvCell(value) {
  const text = String(value ?? '');
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Chuẩn hóa POS ZH thành chuỗi xuất CSV (token nối bằng `sep`). */
function joinZhPosForCsv(value, sep) {
  const tokens = splitZhPosTokens(value)
    .map((token) => (ZH_POS.includes(token) ? token : ZH_POS_ALIASES[token]))
    .filter(Boolean);
  const ordered = ZH_POS.filter((pos) => tokens.includes(pos));
  return ordered.join(sep);
}

/**
 * Sinh CSV ZH chuẩn từ danh sách entry (header + rows).
 * @param {object[]} entries
 * @param {{ posSeparator?: string, includeId?: boolean }} options
 */
export function buildZhCsvText(entries, { posSeparator = '|', includeId = false } = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const headers = includeId ? ZH_UPDATE_CSV_HEADERS : ZH_CSV_HEADERS;
  const rows = list.map((entry) => {
    const item = entry && typeof entry === 'object' ? entry : {};
    const pos = joinZhPosForCsv(item.pos, posSeparator);
    const cells = [item.word, item.pinyin, pos, item.meaning, item.example, item.examplePinyin, item.sub];
    if (includeId) cells.unshift(item.id);
    return cells.map(escapeCsvCell).join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

/**
 * Parse CSV cập nhật ZH: yêu cầu header có `id`; id không phải số nguyên
 * dương bị đánh dấu lỗi. Trả mảng rows `{rowNumber, id, entry, errors, valid}`.
 * @param {string} rawText
 * @returns {Array<{rowNumber: number, id: string, entry: object, errors: string[], valid: boolean}>}
 */
export function parseZhUpdateCsvText(rawText) {
  const { rows, hasHeader, hasId } = parseWithHeaders(rawText, ZH_UPDATE_CSV_HEADERS);
  const headerError = !hasHeader || !hasId
    ? 'CSV cập nhật phải có header: id,word,pinyin,pos,meaning,example,examplePinyin,sub'
    : '';

  return rows.map((row) => {
    const errors = [...row.errors];
    if (headerError) errors.push(headerError);
    if (!/^\d+$/.test(row.id)) errors.push('id phải là số nguyên dương');
    return { ...row, errors, valid: errors.length === 0 };
  });
}

const ZH_UPDATE_CONTENT_FIELDS = Object.freeze([
  'word',
  'pinyin',
  'pos',
  'meaning',
  'example',
  'examplePinyin',
  'sub'
]);

const normalizeZhId = (value) => {
  const text = normalizeZhText(value);
  return /^\d+$/.test(text) ? text : '';
};

/**
 * So sánh các dòng cập nhật với deck hiện tại, trả kế hoạch update.
 * @param {object|object[]} deckOrWords deck `{words}` hoặc mảng words
 * @param {Array<{id?: string|number, entry?: object, errors?: string[], rowNumber?: number}>} rows
 */
export function buildZhUpdatePlan(deckOrWords, rows) {
  const words = Array.isArray(deckOrWords)
    ? deckOrWords
    : (deckOrWords && Array.isArray(deckOrWords.words) ? deckOrWords.words : []);
  const byId = new Map(words.map((word) => [String(word.id), word]));
  const wordOwner = new Map();
  for (const word of words) {
    const key = zhDuplicateKey(word);
    if (key && !wordOwner.has(key)) wordOwner.set(key, String(word.id));
  }

  const rowList = Array.isArray(rows) ? rows : [];
  const idCounts = new Map();
  for (const row of rowList) {
    const id = normalizeZhId(row?.id);
    if (id) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  }

  const prepared = rowList.map((row, index) => {
    const source = row && typeof row === 'object' ? row : {};
    const id = normalizeZhId(source.id);
    const { errors, entry } = validateZhEntry(source.entry ?? source);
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

  const finalWordCounts = new Map();
  for (const item of prepared) {
    if (item.errors.length > 0 || !item.target || item.duplicateId) continue;
    const key = zhDuplicateKey(item.entry);
    if (key) finalWordCounts.set(key, (finalWordCounts.get(key) ?? 0) + 1);
  }

  const items = prepared.map((item) => {
    const changes = {};
    if (item.target) {
      for (const field of ZH_UPDATE_CONTENT_FIELDS) {
        const before = String(item.target[field] ?? '');
        const after = String(item.entry[field] ?? '');
        if (before !== after) changes[field] = { before, after };
      }
    }

    const wordKey = zhDuplicateKey(item.entry);
    const currentWord = zhDuplicateKey(item.target ?? {});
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
 * Áp dụng các dòng `changed` vào bản sao deck; chỉ thay 7 trường nội dung,
 * giữ nguyên `srs`/history. Không mutate đầu vào.
 * @param {object|object[]} deckOrWords deck `{meta, words, extraNotes}` hoặc mảng words
 * @param {object|Array} plan kế hoạch từ `buildZhUpdatePlan` (hoặc mảng items)
 * @returns {object} deck mới (hoặc mảng words mới nếu đầu vào là mảng)
 */
export function applyZhUpdatePlan(deckOrWords, plan) {
  const isArrayInput = Array.isArray(deckOrWords);
  const words = isArrayInput
    ? deckOrWords
    : (deckOrWords && Array.isArray(deckOrWords.words) ? deckOrWords.words : []);
  const items = Array.isArray(plan) ? plan : (plan && Array.isArray(plan.items) ? plan.items : []);

  const next = words.map((word) => ({ ...word }));
  const byId = new Map(next.map((word) => [String(word.id), word]));

  for (const item of items) {
    if (!item || item.status !== 'changed') continue;
    const target = byId.get(String(item.id));
    if (!target) continue;

    for (const field of ZH_UPDATE_CONTENT_FIELDS) {
      target[field] = String(item.entry[field] ?? '');
    }
  }

  if (isArrayInput) return next;
  return { ...(deckOrWords ?? {}), words: next };
}
