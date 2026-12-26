/**
 * ============================================================================
 *  vocabImport.js — Parser CSV + chuẩn hóa/kiểm tra từ vựng dùng chung
 *  ES Module thuần, chạy được cả trong browser (public/) lẫn Node.js (scripts/).
 * ============================================================================
 *
 *  1. SCHEMA CSV CHUẨN
 *     word,pos,ipa,meaning,example,sub
 *     - word     : bắt buộc, từ/cụm từ tiếng Anh.
 *     - pos      : bắt buộc, một hoặc nhiều loại trong
 *                  noun | verb | adj | adv | prep | phrase.
 *                  Nhiều loại ngăn cách bằng `,` `/` `|` `;` `+` hoặc `&`.
 *     - ipa      : tùy chọn (mặc định "").
 *     - meaning  : bắt buộc, nghĩa tiếng Việt ngắn gọn.
 *     - example  : tùy chọn (mặc định "").
 *     - sub      : tùy chọn (mặc định "").
 *
 *  2. QUY TẮC CSV
 *     RFC 4180: dấu phẩy phân tách, field chứa `,` `"` hoặc newline bọc trong
 *     "..." và nhân đôi `"` bên trong. Hỗ trợ BOM UTF-8, CRLF/CR, và tự bóc
 *     markdown fence (```csv ... ```). Chấp nhận cả CSV có header (cột đúng
 *     tên, có thể đổi thứ tự) lẫn không header (đúng 6 cột theo vị trí).
 * ============================================================================
 */

export const CSV_HEADERS = Object.freeze(['word', 'pos', 'ipa', 'meaning', 'example', 'sub']);

/** Header CSV cho chế độ cập nhật từ đã có: thêm id làm khóa. */
export const UPDATE_CSV_HEADERS = Object.freeze(['id', ...CSV_HEADERS]);

export const CANONICAL_POS = Object.freeze(['noun', 'verb', 'adj', 'adv', 'prep', 'phrase']);

/** Bí danh loại từ thường gặp (đã lowercase) -> giá trị chuẩn. */
export const POS_ALIASES = Object.freeze({
  n: 'noun',
  v: 'verb',
  adjective: 'adj',
  adverb: 'adv',
  preposition: 'prep',
  collocation: 'phrase',
  idiom: 'phrase',
  'phrasal verb': 'phrase',
  expression: 'phrase'
});

const toText = (value) => (value == null ? '' : String(value)).trim();
const POS_SEPARATORS = /[,/|;+&]+/;

/** Tách chuỗi loại từ thành các token đã lowercase, bỏ token rỗng. */
export function splitPosTokens(raw) {
  const value = toText(raw).toLowerCase();
  if (!value) return [];
  return value.split(POS_SEPARATORS).map((token) => token.trim()).filter(Boolean);
}

/**
 * Chuẩn hóa danh sách loại từ: nhận bí danh, bỏ trùng, sắp theo CANONICAL_POS.
 * Token không hợp lệ bị bỏ qua; validateWordEntry() sẽ báo lỗi token đó.
 * @param {string} raw
 * @returns {string[]}
 */
export function normalizePosList(raw) {
  const values = new Set();
  for (const token of splitPosTokens(raw)) {
    const pos = CANONICAL_POS.includes(token) ? token : POS_ALIASES[token];
    if (pos) values.add(pos);
  }
  return CANONICAL_POS.filter((pos) => values.has(pos));
}

/**
 * Chuẩn hóa loại từ (một hoặc nhiều) thành chuỗi canonical ngăn cách bởi dấu phẩy.
 * @param {string} raw
 * @returns {string | null} giá trị chuẩn hoặc null nếu không có loại hợp lệ.
 */
export function normalizePos(raw) {
  const tokens = splitPosTokens(raw);
  if (tokens.length === 0) return null;

  // Có token lạ thì không nhận một phần giá trị hợp lệ, tránh âm thầm bỏ dữ liệu.
  const hasInvalid = tokens.some(
    (token) => !CANONICAL_POS.includes(token) && !POS_ALIASES[token]
  );
  if (hasInvalid) return null;

  return normalizePosList(raw).join(',') || null;
}

/**
 * Chuẩn hóa một entry thô về đúng 6 trường của schema (mọi trường là string).
 * @param {object} raw
 * @returns {{word: string, pos: string, ipa: string, meaning: string, example: string, sub: string}}
 */
export function normalizeWordEntry(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    word: toText(source.word),
    pos: normalizePos(source.pos) ?? '',
    ipa: toText(source.ipa),
    meaning: toText(source.meaning),
    example: toText(source.example),
    sub: toText(source.sub)
  };
}

/**
 * Kiểm tra một entry thô theo schema từ vựng.
 * @param {object} raw
 * @returns {{valid: boolean, errors: string[], entry: object}}
 */
export function validateWordEntry(raw) {
  const entry = normalizeWordEntry(raw);
  const errors = [];
  const source = raw && typeof raw === 'object' ? raw : {};
  const posTokens = splitPosTokens(source.pos);
  const invalidPos = posTokens.filter(
    (token) => !CANONICAL_POS.includes(token) && !POS_ALIASES[token]
  );

  if (!entry.word) errors.push('Thiếu từ vựng (word)');
  if (invalidPos.length > 0) {
    errors.push(`Loại từ (pos) không hợp lệ: ${invalidPos.join(', ')}`);
  } else if (!entry.pos) {
    errors.push('Loại từ (pos) phải là noun, verb, adj, adv, prep hoặc phrase');
  }
  if (!entry.meaning) errors.push('Thiếu nghĩa tiếng Việt (meaning)');

  return { valid: errors.length === 0, errors, entry };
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

/**
 * Tách text CSV thành các record theo RFC 4180.
 * @param {string} text
 * @param {string[]} parseErrors nơi ghi lỗi cấu trúc (vd. quote chưa đóng)
 * @returns {Array<{ fields: string[], line: number }>}
 */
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

/** Map tên cột header (lowercase) -> chỉ số cột. */
function buildHeaderMap(cells, headers = CSV_HEADERS) {
  const map = new Map();
  cells.forEach((cell, index) => {
    const key = cell.trim().toLowerCase();
    if (headers.includes(key) && !map.has(key)) map.set(key, index);
  });
  return map;
}

/**
 * Parse text CSV theo một bộ header cho trước.
 * Trả thêm `id` cho mỗi dòng (rỗng nếu CSV không có cột id).
 */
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

    const { valid, errors, entry } = validateWordEntry(raw);
    return {
      rowNumber: record.line,
      id: toText(raw.id),
      entry,
      errors,
      valid
    };
  });

  return { rows, hasHeader, hasId, parseErrors };
}

/**
 * Parse text CSV thành danh sách entry đã chuẩn hóa + kiểm tra.
 * @param {string} rawText
 * @returns {{
 *   rows: Array<{rowNumber: number, entry: object, errors: string[], valid: boolean}>,
 *   hasHeader: boolean,
 *   parseErrors: string[]
 * }}
 */
export function parseCsvText(rawText) {
  const { rows, hasHeader, parseErrors } = parseWithHeaders(rawText, CSV_HEADERS);
  return { rows, hasHeader, parseErrors };
}

/**
 * Parse CSV cập nhật: bắt buộc có header id,word,pos,ipa,meaning,example,sub.
 * Mỗi dòng trả thêm `id`; id không phải số nguyên dương bị đánh dấu lỗi.
 * @param {string} rawText
 * @returns {{
 *   rows: Array<{rowNumber: number, id: string, entry: object, errors: string[], valid: boolean}>,
 *   hasHeader: boolean,
 *   hasId: boolean,
 *   parseErrors: string[]
 * }}
 */
export function parseUpdateCsvText(rawText) {
  const { rows, hasHeader, hasId, parseErrors } = parseWithHeaders(rawText, UPDATE_CSV_HEADERS);
  const headerError = !hasHeader || !hasId
    ? 'CSV cập nhật phải có header: id,word,pos,ipa,meaning,example,sub'
    : '';

  const updateRows = rows.map((row) => {
    const errors = [...row.errors];
    if (headerError) errors.push(headerError);
    if (!/^\d+$/.test(row.id)) errors.push('id phải là số nguyên dương');
    return { ...row, errors, valid: errors.length === 0 };
  });

  return { rows: updateRows, hasHeader, hasId, parseErrors };
}

/** Escape một ô CSV theo RFC 4180. */
function escapeCsvCell(value) {
  const text = String(value ?? '');
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Sinh CSV chuẩn từ danh sách entry (header + rows).
 * Nhiều loại từ được xuất bằng `|` để không phải quote ô `pos`.
 * @param {object[]} entries
 * @param {{ posSeparator?: string, includeId?: boolean }} options
 */
export function buildCsvText(entries, { posSeparator = '|', includeId = false } = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const headers = includeId ? UPDATE_CSV_HEADERS : CSV_HEADERS;
  const rows = list.map((entry) => {
    const item = entry && typeof entry === 'object' ? entry : {};
    const pos = normalizePosList(item.pos).join(posSeparator);
    const cells = [item.word, pos, item.ipa, item.meaning, item.example, item.sub];
    if (includeId) cells.unshift(item.id);
    return cells.map(escapeCsvCell).join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

/** Sinh CSV mẫu (header + 3 dòng hợp lệ, có quoting) để tải về. */
export function buildSampleCsv() {
  return buildCsvText([
    {
      word: 'obtain',
      pos: 'verb',
      ipa: '/əbˈteɪn/',
      meaning: 'đạt được',
      example: 'You need to obtain a student visa before you move abroad.',
      sub: 'acquire; gain'
    },
    {
      word: 'give up',
      pos: 'phrase',
      ipa: '/ˌɡɪv ˈʌp/',
      meaning: 'từ bỏ',
      example: 'She decided to "give up" sugar, despite the cravings.',
      sub: 'quit; stop'
    },
    {
      word: 'opposite',
      pos: 'adj|noun|adv|prep',
      ipa: '/ˈɒpəzɪt/',
      meaning: 'đối diện; điều trái ngược',
      example: 'The bank is opposite the station.',
      sub: 'opposition /ˌɒpəˈzɪʃn/ (n)'
    }
  ]);
}
