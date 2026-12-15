# Add Vocab Queue, CSV Import & AI Prompts Implementation Plan

## Goal
Implement a local-only vocabulary import workflow with 3 input channels (Form, CSV file upload, CSV copy-paste) feeding into a single persistent staging queue object, submitted via one `SUBMIT` button to `POST /api/vocab/batch`, alongside an `AI Prompts` section strictly specifying the 1-word CSV format.

## Scope
- In:
  - Shared CSV parser (RFC 4180), POS alias normalization, and word schema validator in `shared/vocabImport.js`.
  - Backend batch endpoint `POST /api/vocab/batch` in `src/routes/vocabRoutes.js` and `src/controllers/vocabController.js` with sequential ID assignment, duplicate skipping, and `initVocabCard()` hydration.
  - Frontend single staging queue store (`public/js/importQueue.js`) with `localStorage` persistence, inline editing support, validation, and duplicate detection.
  - Frontend AI prompt templates (`public/js/aiPrompts.js`) focusing exclusively on CSV format constraints for 1 word (no reasoning or workflow constraints).
  - Integrated Add Vocabulary modal UI (`public/index.html`, `public/css/style.css`, `public/js/app.js`) with 4 tabs (`Nhập Form`, `Nạp file CSV`, `Dán CSV`, `AI Prompts`), a shared queue preview table, and 1 single `SUBMIT` button.
- Out:
  - Authentication or authorization (local-only application).
  - Changes to SM-2 scheduling logic in `shared/algorithm.js`.
  - Modifying existing `data/vocab.json` records during automated tests.

## Architecture
A single shared module (`shared/vocabImport.js`) defines the canonical 6-column CSV schema (`word,pos,ipa,meaning,example,sub`) and RFC 4180 parser for both browser and Node.js. On the client, all three input channels enqueue normalized entries into one `VocabImportQueue` instance (`public/js/importQueue.js`) backed by `localStorage`. Users inspect, edit, or remove staged rows in the queue table and click one `SUBMIT` button to send all valid, non-duplicate entries to `POST /api/vocab/batch`, which persists them atomically via `storageService.writeVocab()`.

```mermaid
flowchart TD
    subgraph Inputs ["3 Input Channels (Client)"]
        F["1. Form Input"]
        CF["2. CSV File Upload"]
        CP["3. CSV Copy-Paste"]
    end

    AI["AI Prompts Tab<br/>(1-Word CSV Format Specs)"] -. "Copy prompt -> generate CSV" .-> CF
    AI -. "Copy prompt -> paste CSV" .-> CP

    F --> V["shared/vocabImport.js<br/>(Parse + Normalize + Validate)"]
    CF --> V
    CP --> V

    V -->|"enqueue(entries, source)"| Q["Single Queue Object<br/>(public/js/importQueue.js + localStorage)"]

    Q -->|"Preview / Inline Edit / Remove"| UIQ["Queue Staging Table"]
    UIQ -->|"Single SUBMIT Button"| API["POST /api/vocab/batch"]

    API -->|"Validate + Dedup + initVocabCard()"| DB["storageService.writeVocab()<br/>-> data/vocab.json"]
    DB -->|"201 { added, skippedDuplicates, stats }"| Refresh["Remove submitted items<br/>Refresh table & stats"]
```

### Canonical Word & CSV Format Specification
- **Columns (header order):** `word,pos,ipa,meaning,example,sub`
  - `word` (required, non-empty string): English word or phrase.
  - `pos` (required, enum): `noun` | `verb` | `adj` | `phrase` (parser normalizes aliases: `n` -> `noun`, `v` -> `verb`, `adjective` -> `adj`, `collocation`/`idiom`/`phrasal verb`/`expression` -> `phrase`).
  - `ipa` (optional, default `""`): IPA transcription (e.g. `/əbˈteɪn/`).
  - `meaning` (required, non-empty string): concise Vietnamese meaning.
  - `example` (optional, default `""`): sample English sentence.
  - `sub` (optional, default `""`): word family, synonym, or short note.
- **CSV Rules:** RFC 4180 comma-separated; wrap values containing `,`, `"`, or newlines in `"..."` and escape internal `"` as `""`; UTF-8 BOM (`\uFEFF`) and CRLF (`\r\n`) supported; surrounding markdown fences (` ```csv ` / ` ``` `) stripped automatically on parse; supports both headered (any column order matching header names) and headerless (positional 6-column) CSV input.

## User Review Required
> [!IMPORTANT]
> - Duplicate words (case-insensitive `word.trim().toLowerCase()`) against existing `data/vocab.json` or earlier items in the queue are flagged in the Queue UI and skipped by default during batch submit so existing SRS progress is never overwritten.
> - `express.json` limit in `src/server.js` (L16) increases from `256kb` to `1mb` (max `500` words per batch request).
> - Hardcoded `37` in `public/index.html` (L18) and `public/js/app.js` (L497) is replaced with dynamic `state.words.length`.
> - Note: `scripts/test-srs.js` (L40-54) asserts `data/vocab.json` has 37 `new` words. Do not mutate `data/vocab.json` during automated tests; back up `data/vocab.json` before manual UI submit tests if you need to keep the original 37-word fixture untouched.

## Open Questions
None

## AffectedFiles
| File | Action | Why |
| :--- | :--- | :--- |
| `shared/vocabImport.js` | NEW | Shared RFC 4180 CSV parser, POS alias normalization, word validation, and sample CSV generator |
| `scripts/test-import.js` | NEW | Headless tests for CSV parsing, validation, and batch import controller behavior without mutating `data/vocab.json` |
| `src/server.js` | MODIFY | Raise `express.json` body limit from `256kb` to `1mb` for batch payloads |
| `src/routes/vocabRoutes.js` | MODIFY | Register `POST /api/vocab/batch` route |
| `src/controllers/vocabController.js` | MODIFY | Implement `importWordsBatch` handler (validate, deduplicate, assign IDs, hydrate SRS, atomic write) |
| `package.json` | MODIFY | Add `"test:import"` npm script |
| `public/js/importQueue.js` | NEW | Single `VocabImportQueue` state manager with `localStorage` persistence, validation, and deduplication |
| `public/js/aiPrompts.js` | NEW | Set of AI prompt templates constrained strictly to 1-word CSV output format |
| `public/js/api.js` | MODIFY | Add `postVocabBatch(words, options)` client method |
| `public/index.html` | MODIFY | Add header trigger button, 4-tab Add Vocab modal (Form, CSV File, Paste CSV, AI Prompts), Queue table, and single `SUBMIT` button |
| `public/css/style.css` | MODIFY | Styles for import modal, tabs, CSV dropzone, AI prompt cards, queue table, and responsive layout |
| `public/js/app.js` | MODIFY | Wire 3 input channels into `importQueue`, render queue/prompts, handle single `SUBMIT` action, and use dynamic word count |

## Constraints
- Zero new npm dependencies; use standard Node.js built-ins and browser ES modules only.
- Escape all user-entered and CSV-parsed strings with `escapeHtml()` before injecting into DOM `innerHTML`.
- Keep `shared/algorithm.js` unmodified.
- Keep `data/vocab.json` untouched by automated test scripts (`scripts/test-import.js`).

## Conventions
- ES Modules (`"type": "module"`) across `shared/`, `src/`, `public/js/`, and `scripts/`.
- Controller async handlers wrapped with `wrap(...)` and returning `{ error: string }` in Vietnamese on 4xx/5xx.
- Automated tests written with `node:assert/strict` following `scripts/test-srs.js` style.
- CSS uses existing `:root` tokens (`--surface`, `--border`, `--primary`, `--danger`, `--radius`) and modal overlay pattern from `.study-overlay`.

## TaskUnits

### U1: Shared CSV Parser & Word Validation Schema
- **Files:** `shared/vocabImport.js`, `scripts/test-import.js`
- **DependsOn:** none
- **Spec:**
  - [x] **Step 1:** `shared/vocabImport.js` - export constants and normalization/validation functions:
    - `CSV_HEADERS = Object.freeze(['word', 'pos', 'ipa', 'meaning', 'example', 'sub'])`
    - `CANONICAL_POS = Object.freeze(['noun', 'verb', 'adj', 'phrase'])`
    - `POS_ALIASES` mapping `n -> noun`, `v -> verb`, `adjective -> adj`, `collocation -> phrase`, `idiom -> phrase`, `phrasal verb -> phrase`, `expression -> phrase`.
    - `normalizePos(raw: string): string | null` - trims, lowercases, resolves canonical or alias value, returns `null` otherwise.
    - `normalizeWordEntry(raw: object): { word: string, pos: string, ipa: string, meaning: string, example: string, sub: string }` - trims string fields; sets `pos` to `normalizePos(raw?.pos) ?? ''`.
    - `validateWordEntry(raw: object): { valid: boolean, errors: string[], entry: object }` - normalizes entry and checks required `word` (`"Thiếu từ vựng (word)"`), `pos` in `CANONICAL_POS` (`"Loại từ (pos) phải là noun, verb, adj hoặc phrase"`), and `meaning` (`"Thiếu nghĩa tiếng Việt (meaning)"`).
  - [x] **Step 2:** `shared/vocabImport.js` - implement `parseCsvText(rawText: string)` and `buildSampleCsv(): string`:
    - Strip leading UTF-8 BOM `\uFEFF`, normalize `\r\n`/`\r` to `\n`, and strip outer markdown code fences (` ```csv ... ``` ` or ` ``` ... ``` `) when the trimmed text starts with ` ``` ` and ends with ` ``` `.
    - Parse character-by-character per RFC 4180 (comma delimiter, quoted fields `"..."`, `""` escape inside quotes, newlines inside quotes, ignore blank lines). Detect unclosed quotes and push error to `parseErrors`.
    - Detect header row on row 0 if lowercased trimmed cells match known header aliases (`word`, `pos`, `ipa`, `meaning`, `example`, `sub`) with at least `word` and `meaning` present; map columns by header name if present, else positionally by `CSV_HEADERS`.
    - Return `{ rows: Array<{ rowNumber: number, entry: object, errors: string[], valid: boolean }>, hasHeader: boolean, parseErrors: string[] }`.
    - `buildSampleCsv()` returns `word,pos,ipa,meaning,example,sub` header plus 2 valid quoted sample rows.
  - [x] **Step 3:** `scripts/test-import.js` - write assertions covering:
    - Headered CSV, headerless CSV, reordered header columns, UTF-8 BOM + CRLF, markdown ` ```csv ` fence stripping.
    - Embedded commas, escaped quotes `""`, and multiline quoted examples.
    - POS alias normalization (`adjective`, `v`, `collocation`) and rejection of missing `word`/`meaning` or invalid `pos`.
    - Round-trip parsing of `buildSampleCsv()`.
- **Verify:** `node scripts/test-import.js` -> exits 0 with all checks passing.

### U2: Backend Batch Import API
- **Files:** `src/server.js`, `src/routes/vocabRoutes.js`, `src/controllers/vocabController.js`, `package.json`
- **DependsOn:** U1
- **Spec:**
  - [x] **Step 1:** `src/server.js` (L16) - update `app.use(express.json({ limit: '256kb' }));` to `app.use(express.json({ limit: '1mb' }));`.
  - [x] **Step 2:** `src/controllers/vocabController.js` - import `validateWordEntry` from `../../shared/vocabImport.js` and implement `export const importWordsBatch = wrap(async (req, res) => { ... })`:
    - Validate `Array.isArray(req.body?.words)` with `1 <= words.length <= 500`; return `400` JSON error otherwise.
    - Read `db = await readVocab()`, build `existingWords = new Set(db.words.map((w) => String(w.word).trim().toLowerCase()))`, and compute `let nextId = db.words.reduce((max, w) => Math.max(max, Number.isFinite(Number(w.id)) ? Number(w.id) : 0), 0) + 1`.
    - Validate all items first via `validateWordEntry(raw)`; if any item has `valid === false`, return `400` with `{ error: 'Dữ liệu từ vựng không hợp lệ', details: invalidItems }`.
    - Check duplicates against `existingWords` (and within the batch): if `duplicateStrategy !== 'allow'`, add `{ word: entry.word, reason: 'Từ đã tồn tại hoặc bị trùng trong danh sách' }` to `skippedDuplicates`; otherwise create card via `initVocabCard({ id: nextId++, ...entry }, undefined, now)`, add lowercase `word` to `existingWords`, and push to `added`.
    - When `added.length > 0`, append to `db.words`, update `db.meta = { ...db.meta, count: db.words.length }`, and `await writeVocab(db)`.
    - Return HTTP `added.length > 0 ? 201 : 200` with `{ added: hydrateDeck(added, now), addedCount: added.length, skippedDuplicates, stats: computeStats(db.words, now), serverTime: now }`.
  - [x] **Step 3:** `src/routes/vocabRoutes.js` (L11-15) - import `importWordsBatch` and register `router.post('/batch', importWordsBatch);` before `router.post('/:id/review', submitReview);`.
  - [x] **Step 4:** `package.json` (L8-13) - add `"test:import": "node scripts/test-import.js"` under `"scripts"`.
- **Verify:** `npm run test:import && npm run test:srs` -> all pass; start server (`PORT=3199 node src/server.js`) and run `curl -s -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" -d '{"words":[{"word":"test","pos":"noun"}]}' http://127.0.0.1:3199/api/vocab/batch` -> returns `400` without modifying `data/vocab.json`.

### U3: Frontend Import Queue Store & AI Prompts Registry
- **Files:** `public/js/importQueue.js`, `public/js/aiPrompts.js`, `public/js/api.js`
- **DependsOn:** U1
- **Spec:**
  - [x] **Step 1:** `public/js/importQueue.js` - import `validateWordEntry` from `/shared/vocabImport.js` and export `createImportQueue({ storageKey = 'vocab_import_queue_v1' } = {})`:
    - Maintain single internal queue object `{ items: [] }` initialized safely from `localStorage.getItem(storageKey)` (`try/catch`).
    - Each item shape: `{ queueId, word, pos, ipa, meaning, example, sub, source, addedAt, errors, duplicateOf }` where `source` is `'form' | 'csv-file' | 'csv-paste'` and `duplicateOf` is `null | 'existing' | 'queue'`.
    - Implement `reconcile(existingWords = [])`: recompute `errors` via `validateWordEntry(item)` and `duplicateOf` (`'existing'` if in `existingWords`, `'queue'` if an earlier item in `items` has the same trimmed lowercase `word`), then persist `items` to `localStorage`.
    - Implement `enqueue(rawEntries, source, existingWords = [])`: normalize and push entries with unique `queueId`, call `reconcile(existingWords)`, and return `{ addedCount, validCount, invalidCount, duplicateCount }`.
    - Implement `updateItem(queueId, patch, existingWords)`, `removeItem(queueId, existingWords)`, `removeSubmitted(queueIds, existingWords)`, `clear()`, `getItems()`, `getSubmittableItems()` (returns items with `errors.length === 0 && duplicateOf === null`), and `getSummary()` (`{ total, valid, invalid, duplicates }`).
  - [x] **Step 2:** `public/js/aiPrompts.js` - export `AI_PROMPT_TEMPLATES` containing 3 prompt objects (`{ id, title, description, prompt }`):
    1. `topic-or-list`: generate vocabulary rows for a user-supplied `[CHỦ ĐỀ HOẶC DANH SÁCH TỪ]`.
    2. `extract-from-text`: extract vocabulary rows from `[DÁN ĐOẠN VĂN TIẾNG ANH]`.
    3. `normalize-raw-words`: format/complete `[DANH SÁCH TỪ THÔ]` into standard CSV.
    - Every `prompt` strictly specifies ONLY the 1-word CSV output schema (`word,pos,ipa,meaning,example,sub`, allowed `pos` values `noun|verb|adj|phrase`, RFC 4180 quoting/escaping rules, pure CSV output with no extra prose or extra columns) and includes ZERO instructions constraining AI reasoning steps or workflow.
  - [x] **Step 3:** `public/js/api.js` (L43-46) - export `postVocabBatch(words, options = {})` calling `request('/api/vocab/batch', { method: 'POST', body: JSON.stringify({ words, ...options }) })`.
- **Verify:** `node --check public/js/importQueue.js && node --check public/js/aiPrompts.js && node --check public/js/api.js` -> exits 0 with no syntax errors.

### U4: Add Vocabulary UI, Queue Panel & AI Prompts View
- **Files:** `public/index.html`, `public/css/style.css`, `public/js/app.js`
- **DependsOn:** U2, U3
- **Spec:**
  - [x] **Step 1:** `public/index.html` -
    - In `.header-side` (L20-26), add `<button class="btn btn-add-vocab" id="openImportBtn" type="button">➕ Thêm từ mới <span class="queue-pill" id="queuePill" hidden>0</span></button>`. Update `#vocabSubtitle` (L18) to avoid hardcoded `37`.
    - Add modal `<div class="import-overlay" id="importOverlay" hidden>` containing `.import-panel` (`role="dialog"`, `aria-modal="true"`):
      - Topbar with title + close button `#closeImportBtn`.
      - 4-tab bar (`data-import-tab="form | csv-file | csv-paste | ai-prompts"`):
        - Tab `form`: inputs `#formWord`, `#formPos` (`noun`, `verb`, `adj`, `phrase`), `#formIpa`, `#formMeaning`, `#formExample`, `#formSub`, and submit-to-queue button `#addFormToQueueBtn` (`➕ Thêm vào hàng đợi`).
        - Tab `csv-file`: dropzone `#csvDropzone`, `<input type="file" id="csvFileInput" accept=".csv,text/csv">`, and `#downloadSampleCsvBtn`.
        - Tab `csv-paste`: `<textarea id="csvPasteInput">` + `#parsePasteToQueueBtn` (`➕ Nạp CSV vào hàng đợi`) + `#clearPasteBtn`.
        - Tab `ai-prompts`: `#aiPromptsList` rendering prompt cards with copy buttons.
      - Persistent Queue section (`#queueSection`) below the tabs:
        - Queue summary chips `#queueSummary` + `#clearQueueBtn`.
        - Queue preview table `#queueTableBody` showing `#`, `Word`, `POS`, `IPA`, `Meaning`, `Example`, `Sub`, `Nguồn`, `Trạng thái` (with inline `<input>`/`<select>` editing on fields and row delete button).
        - Single submit button `#submitQueueBtn` (`🚀 SUBMIT toàn bộ vào hệ thống`).
  - [x] **Step 2:** `public/css/style.css` - add styles for `.btn-add-vocab`, `.queue-pill`, `.import-overlay`, `.import-panel` (`width: min(960px, 100%)`), `.import-tabs`, `.import-tab.active`, `.import-form-grid`, `.csv-dropzone` (and `.is-dragover`), `.prompt-card`, `.queue-section`, `.queue-table`, `.queue-row-error`, `.queue-row-dup`, `.queue-footer`, and mobile adjustments under `@media (max-width: 768px)`.
  - [x] **Step 3:** `public/js/app.js` -
    - Import `parseCsvText`, `buildSampleCsv` from `/shared/vocabImport.js`, `createImportQueue` from `./importQueue.js`, `AI_PROMPT_TEMPLATES` from `./aiPrompts.js`, and `postVocabBatch` from `./api.js`.
    - Instantiate `const importQueue = createImportQueue();`, run `importQueue.reconcile(state.words)` after `loadData()` and `resetProgress`, and update `#vocabSubtitle` and `resetProgressBtn` confirm message dynamically from `state.words.length`.
    - Wire Tab 1 (`#vocabForm` submit -> `importQueue.enqueue([entry], 'form', state.words)`), Tab 2 (`#csvFileInput` change & `#csvDropzone` drag/drop -> `file.text()` -> `parseCsvText` -> `importQueue.enqueue(..., 'csv-file', state.words)`), and Tab 3 (`#parsePasteToQueueBtn` -> `parseCsvText` -> `importQueue.enqueue(..., 'csv-paste', state.words)`).
    - Render `#aiPromptsList` with `escapeHtml()` and copy-to-clipboard handler (`navigator.clipboard.writeText`).
    - Render `#queueTableBody`, `#queueSummary`, `#queuePill`, and `#submitQueueBtn` disabled/label state; handle inline edits (`change` -> `importQueue.updateItem`) and row removal (`importQueue.removeItem`).
    - Wire `#submitQueueBtn` click: call `postVocabBatch(payload)` with `importQueue.getSubmittableItems()`, remove submitted `queueId`s, append `data.added` to `state.words`, update `state.stats = data.stats`, call `renderTable()`, `renderQueue()`, and show summary toast.
- **Verify:** `node --check public/js/app.js` -> exits 0; run `npm start`, open `http://127.0.0.1:3000`, enqueue words via Form, CSV file, and CSV paste into the same queue, verify AI Prompts copy works, click the single `SUBMIT` button, confirm `POST /api/vocab/batch` returns `201`, new words render in the main table, and reload persists them.

## Acceptance
- [x] All 3 input methods (Form, CSV file upload, CSV copy-paste) push into the same `VocabImportQueue` object without calling the backend until `SUBMIT` is clicked.
- [x] Only one `SUBMIT` button exists to batch-submit queued words to `POST /api/vocab/batch`.
- [x] `AI Prompts` contains a set of copyable prompts that strictly specify 1-word CSV format without constraining AI reasoning or workflow.
- [ ] `npm run test:import` and `npm run test:srs` pass cleanly.

## Risks
- Manual UI testing that clicks `SUBMIT` writes new words to `data/vocab.json`, which causes `scripts/test-srs.js` (L41 `assert.equal(db.words.length, 37)`) to fail if run afterward against the modified file; back up `data/vocab.json` before manual end-to-end testing or restore it afterward.
- AI-generated CSV occasionally contains markdown fences or BOM/CRLF variations; mitigated by automatic fence/BOM stripping in `parseCsvText()` and inline editing in the queue table before `SUBMIT`.
