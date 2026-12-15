# Đa ngôn ngữ (EN + ZH) — tách module, dùng chung SRS Plan

**Status:** APPROVED

## Goal

Chuyển ứng dụng English-only hiện tại thành hệ nhiều module ngôn ngữ tách biệt: EN giữ nguyên tính năng + dữ liệu/tiến độ SRS, thêm module ZH tự chứa hoàn chỉnh, chỉ dùng chung duy nhất `shared/algorithm.js`.

## Out of Scope

- Không tài khoản/multi-user, không database, không build step, không thêm dependency mới.
- Không traditional Chinese (`zh-TW`), không dịch UI tổng thể, không đụng `legacy/`.
- Không refactor thuật toán SRS ngoài việc bổ sung test invariant.
- Không thêm `--force` cho migration; không xóa `data/vocab.json` gốc.

## Open Questions

- None

## Flow

```mermaid
graph TD
    U0[U0: Baseline + git init] --> U3[U3: Data split + migration]
    U1[U1: Hermetic SRS tests] --> U8[U8: Wiring, cleanup, docs]
    U2[U2: Platform store + router helpers] --> U4[U4: EN backend module]
    U2 --> U5[U5: ZH backend module]
    U5 --> U6[U6: ZH web UI]
    U4 --> U7[U7: EN web + platform server + APIs]
    U5 --> U7
    U6 --> U7
    U3 --> U8
    U4 --> U8
    U6 --> U8
    U7 --> U8
```

## Assumptions & Baseline

- Chủ dự án đã chốt: deck ZH khởi tạo rỗng + sample CSV 5 từ; `examplePinyin` có trong schema/CSV/UI/AI prompt ngay từ đầu; tìm kiếm pinyin không dấu trong MVP (helper thuần JS); `/` là trang chọn ngôn ngữ; bỏ `public/` cũ sau khi EN parity đạt và có backup; `data/<lang>/vocab.json` đặt ở `data/` gốc repo; `git init` + commit baseline trước khi sửa.
- Node >=18, ES Modules, chỉ dùng `express` và `lucide` hiện có; repo chưa phải git; workers có shell.
- Baseline cũ ghi nhận: `npm run test:srs` -> FAIL (assert fixture stale 37 từ/all-NEW so với deck 99 từ hiện tại; trước đây 5/10 check fail); `npm run test:import` -> PASS; `npm run test:update` -> PASS; `npm start` -> một SPA EN duy nhất tại `/`, API `/api/vocab`. U0 chạy lại và ghi kết quả chính xác vào walkthrough trước khi sửa bất kỳ source nào.

## AffectedFiles

| File                                   | Action | Unit | Why                                                                 |
| :------------------------------------- | :----- | :--- | :------------------------------------------------------------------ |
| `.gitignore`                           | MODIFY | U0   | Ignore backup/tmp data theo thư mục ngôn ngữ                         |
| `scripts/test-srs.js`                  | MODIFY | U1   | Hermetic fixture + invariant language-agnostic                      |
| `platform/atomicJsonStore.js`          | NEW    | U2   | Store factory đọc/ghi atomic + backup + writeChain theo instance     |
| `platform/routerHelpers.js`            | NEW    | U2   | Helper wrap async handler trung lập                                 |
| `platform/tests/atomicJsonStore.test.js` | NEW  | U2   | Test store: ENOENT, atomic, backup, serialize, isolation            |
| `scripts/migrate-split.js`             | NEW    | U3   | Migration idempotent sang data/en + tạo data/zh rỗng                |
| `scripts/migrate.js`                   | MODIFY | U3   | Đổi đích ghi legacy migrate sang data/en/vocab.json                 |
| `scripts/test-migrate-split.js`        | NEW    | U3   | Test migration với temp root                                        |
| `data/en/vocab.json`                   | NEW    | U3   | Kết quả byte-copy deck EN 99 từ                                     |
| `data/zh/vocab.json`                   | NEW    | U3   | Deck ZH rỗng hợp lệ                                                 |
| `languages/en/tests/test-data.js`      | NEW    | U3   | Test invariant dữ liệu EN (99 từ, 9 notes, id/srs)                  |
| `languages/en/routes.js`               | NEW    | U4   | Router `/api/en/vocab`                                              |
| `languages/en/controller.js`           | NEW    | U4   | Controller EN dùng store + schema EN                                |
| `languages/en/web/vocabImport.js`      | NEW    | U4   | Chuyển schema/CSV EN từ shared (browser-safe)                       |
| `languages/en/web/vocabUpdate.js`      | NEW    | U4   | Chuyển update plan EN từ shared (browser-safe)                      |
| `languages/en/tests/test-import.js`    | NEW    | U4   | Test import EN chuyển từ scripts/test-import.js                     |
| `languages/en/tests/test-update.js`    | NEW    | U4   | Test update EN chuyển từ scripts/test-update.js                     |
| `languages/en/tests/test-controller.js` | NEW   | U4   | Test controller EN (review, batch/dupe, update/backup)              |
| `languages/zh/web/schema.js`           | NEW    | U5   | Schema/validate/CSV/update trùng/dedupe + toneless pinyin helper    |
| `languages/zh/web/sampleCsv.js`        | NEW    | U5   | CSV mẫu ZH 5 từ import được ngay                                    |
| `languages/zh/routes.js`               | NEW    | U5   | Router `/api/zh/vocab`                                              |
| `languages/zh/controller.js`           | NEW    | U5   | Controller ZH dùng store + schema ZH                                |
| `languages/zh/tests/test-schema.js`    | NEW    | U5   | Test schema/CSV/duplicate/update/toneless pinyin                    |
| `languages/zh/tests/test-controller.js` | NEW   | U5   | Test controller ZH review end-to-end + isolation                    |
| `languages/zh/web/index.html`          | NEW    | U6   | Trang ứng dụng ZH riêng                                             |
| `languages/zh/web/app.js`              | NEW    | U6   | UI controller ZH (bảng, study, import, update, search pinyin)       |
| `languages/zh/web/api.js`              | NEW    | U6   | Fetch client `/api/zh/vocab`                                        |
| `languages/zh/web/importQueue.js`      | NEW    | U6   | Staging queue localStorage key riêng ZH                             |
| `languages/zh/web/speech.js`           | NEW    | U6   | Web Speech zh-CN + fallback thông báo tiếng Việt                    |
| `languages/zh/web/aiPrompts.js`        | NEW    | U6   | AI prompts ZH, header ZH, nghĩa tiếng Việt                          |
| `languages/zh/web/icons.js`            | NEW    | U6   | Bridge Lucide cho ZH                                                |
| `languages/zh/web/style.css`           | NEW    | U6   | CSS riêng ZH + font stack CJK                                       |
| `languages/zh/web/vendor/lucide.min.js` | NEW   | U6   | Lucide vendor riêng ZH                                              |
| `languages/zh/web/vendor/lucide.LICENSE` | NEW  | U6   | License copy cho vendor ZH                                          |
| `languages/zh/tests/test-web-assets.js` | NEW   | U6   | Static checks asset/API key/speech/font/import ZH                   |
| `languages/en/web/index.html`          | NEW    | U7   | Trang ứng dụng EN (chuyển từ public/index.html)                     |
| `languages/en/web/app.js`              | NEW    | U7   | UI controller EN (chuyển public/js/app.js, đổi import)              |
| `languages/en/web/api.js`              | NEW    | U7   | Fetch client `/api/en/vocab`                                        |
| `languages/en/web/importQueue.js`      | NEW    | U7   | Staging queue EN, giữ key `vocab_import_queue_v1`                   |
| `languages/en/web/speech.js`           | NEW    | U7   | Speech en-US EN                                                      |
| `languages/en/web/aiPrompts.js`        | NEW    | U7   | AI prompts EN                                                        |
| `languages/en/web/icons.js`            | NEW    | U7   | Bridge Lucide EN                                                     |
| `languages/en/web/style.css`           | NEW    | U7   | CSS riêng EN (giữ UX hiện tại)                                       |
| `languages/en/web/vendor/lucide.min.js` | NEW   | U7   | Lucide vendor riêng EN                                              |
| `languages/en/web/vendor/lucide.LICENSE` | NEW  | U7   | License copy cho vendor EN                                          |
| `platform/server.js`                   | NEW    | U7   | Bootstrap Express mới, mount module ngôn ngữ + `/` picker           |
| `platform/public/index.html`           | NEW    | U7   | Trang chọn ngôn ngữ trung lập tại `/`                               |
| `languages/en/tests/test-api.js`       | NEW    | U7   | API integration test EN + isolation + route/picker checks           |
| `languages/zh/tests/test-api.js`       | NEW    | U7   | API integration test ZH end-to-end + isolation                      |
| `scripts/test-architecture.js`         | NEW    | U8   | Scan cross-import / shared contents / cleanup assertions            |
| `package.json`                         | MODIFY | U8   | `main`, scripts start/dev/migrate/migrate:split/test:*              |
| `README.md`                            | MODIFY | U8   | Tài liệu cấu trúc mới, chạy, API, schema ZH, thêm ngôn ngữ thứ 3   |
| `DELIVERY.md`                          | NEW    | U8   | Checklist DoD đã tick + lệnh test/kết quả + quyết định thực tế     |
| `src/server.js`                        | DELETE | U8   | Thay bằng `platform/server.js`                                      |
| `src/routes/vocabRoutes.js`            | DELETE | U8   | Thay bằng language modules                                          |
| `src/controllers/vocabController.js`   | DELETE | U8   | Thay bằng controller từng ngôn ngữ                                  |
| `src/services/storageService.js`       | DELETE | U8   | Thay bằng platform store + module store factory                     |
| `public/index.html`                    | DELETE | U8   | Đã chuyển sang `languages/en/web/` và các module ZH                 |
| `public/css/style.css`                 | DELETE | U8   | Đã chuyển sang `languages/en/web/style.css`                         |
| `public/js/app.js`                     | DELETE | U8   | Đã chuyển sang `languages/en/web/app.js`                            |
| `public/js/api.js`                     | DELETE | U8   | Đã chuyển sang `languages/en/web/api.js`                            |
| `public/js/importQueue.js`             | DELETE | U8   | Đã chuyển sang `languages/en/web/importQueue.js`                    |
| `public/js/speech.js`                  | DELETE | U8   | Đã chuyển sang `languages/en/web/speech.js`                         |
| `public/js/aiPrompts.js`               | DELETE | U8   | Đã chuyển sang `languages/en/web/aiPrompts.js`                      |
| `public/js/icons.js`                   | DELETE | U8   | Đã chuyển sang `languages/en/web/icons.js`                          |
| `public/vendor/lucide.min.js`          | DELETE | U8   | Đã copy sang vendor từng ngôn ngữ                                   |
| `public/vendor/lucide.LICENSE`         | DELETE | U8   | Đã copy sang vendor từng ngôn ngữ                                   |
| `shared/vocabImport.js`                | DELETE | U8   | Logic EN đã chuyển vào module EN                                   |
| `shared/vocabUpdate.js`                | DELETE | U8   | Logic EN đã chuyển vào module EN                                   |

## Rules

- Node >=18 ESM, không thêm dependency, không build step; field/key tiếng Anh, copy UI/lỗi tiếng Việt.
- `shared/` chỉ còn `algorithm.js`; client mỗi ngôn ngữ chỉ import asset của mình + `/shared/algorithm.js`; cấm import chéo EN ↔ ZH.
- `platform/` chỉ chứa hạ tầng trung lập, không chứa field/schema/UI nghiệp vụ ngôn ngữ.
- Test phải dùng thư mục tạm, không ghi vào `data/` thật (trừ `scripts/migrate-split.js` và `scripts/migrate.js` khi chạy thật).
- Chỉ U0 được commit (baseline `git init` + commit); các unit khác không commit/push, chỉ stage đúng file trong `Files` nếu được yêu cầu.

## Review Focus

- RF1: file storage vắng/hỏng -> read trả deck rỗng hợp lệ cho ENOENT; migration abort không ghi đè khi destination hỏng.
- RF2: trùng từ khác hoa/thường hoặc Unicode NFC/NFD -> dedupe theo khóa chuẩn hóa đúng loại ngôn ngữ, chỉ thêm 1.
- RF3: thao tác review/import/update/reset trên một ngôn ngữ -> file ngôn ngữ còn lại giữ nguyên byte-for-byte.

## Units

### U0: Baseline + git init - khởi tạo git, backup, ghi baseline test

- **Files:** `.gitignore`
- **DependsOn:** none
- **Consumes:** none
- **Produces:** none
- **Spec:**
  - Cập nhật `.gitignore` thêm pattern bỏ qua backup/tmp dữ liệu của mọi thư mục ngôn ngữ và giữ các dòng hiện có.
  - `git init` tại repo root, commit baseline duy nhất chứa toàn bộ file hiện có (trừ phần bị ignore); không sửa source nào ngoài `.gitignore`.
  - Trước/sau commit ghi lại output thật của `npm run test:srs`, `npm run test:import`, `npm run test:update` vào walkthrough để làm baseline chính xác.
  - Không xóa `data/vocab.backup-*` hiện có; backup mới do migration tạo sẽ bị git ignore.
- **Tests:** (no-test: git init + baseline capture)
- **Verify:** `git rev-parse --is-inside-work-tree && git status --porcelain` -> `true` và output rỗng sau commit baseline
- **Verify class:** doc-only

### U1: Hermetic SRS tests - bỏ phụ thuộc live data, thêm invariant content

- **Files:** `scripts/test-srs.js`
- **DependsOn:** none
- **Consumes:** `shared/algorithm.js` exports hiện có (`RATING`, `CARD_STATE`, `DEFAULT_CONFIG`, `initVocabCard`, `reviewCard`, `calculateDynamicWeight`, `getStudyQueue`, `previewNextIntervals`).
- **Produces:** none
- **Spec:**
  - Bỏ đọc `data/vocab.json`; dùng fixture deck nhỏ khai báo trong script (deterministic thời gian, tắt fuzz) và giữ coverage hành vi engine hiện tại (rating transitions, queue ordering, preview intervals, weight).
  - Không thay đổi `shared/algorithm.js`; test khẳng định engine chỉ chạm `id`/`srs` và không mutate/không làm mất field nội dung tùy ý (`pinyin`, `examplePinyin`, field lạ).
  - Giữ entry `node scripts/test-srs.js`, harness pass/fail hiện có, exit code phản ánh kết quả.
- **Tests:**
  - `srsRatingTransitions`: fixture card rated 1..4 -> state/interval/due theo contract SM-2
  - `srsQueueOrdering`: fixture deck -> `getStudyQueue` đúng thứ tự learning đến giờ / review đến hạn xen new / ahead
  - `srsPreviewIntervals`: fixture card -> keys `1..4`, fuzz tắt, deterministic
  - `srsContentPreservation`: card có `pinyin`/`examplePinyin`/field lạ qua `initVocabCard`/`reviewCard`/`previewNextIntervals` -> field nội dung giữ nguyên (RF2)
  - `srsInputNotMutated`: gọi `reviewCard`/`previewNextIntervals`/`getStudyQueue` -> field nội dung của input không đổi
- **Verify:** `node scripts/test-srs.js` -> exit 0, toàn bộ check pass
- **Verify class:** build

### U2: Platform store + router helpers - hạ tầng trung lập dùng chung

- **Files:** `platform/atomicJsonStore.js`, `platform/routerHelpers.js`, `platform/tests/atomicJsonStore.test.js`
- **DependsOn:** none
- **Consumes:** none
- **Produces:**
  - `createJsonStore({ filePath, empty, normalize }) -> { filePath, read(): Promise<object>, write(db): Promise<object>, backup(): Promise<string|null> }`
  - `wrapAsync(handler: Function) -> Function`
- **Spec:**
  - Store là factory theo instance: closure giữ `writeChain`, temp file và thư mục đích lấy từ `filePath`; không singleton toàn cục.
  - `read()`: ENOENT trả `empty()`; JSON lỗi ném lỗi (để module dịch sang lỗi tiếng Việt); `normalize` áp lên dữ liệu đọc được.
  - `write(db)`: xếp hàng tuần tự, ghi tmp cùng thư mục rồi rename; trả payload đã ghi; không tự bịa field nghiệp vụ (module tự xử lý meta nếu cần).
  - `backup()`: copy file hiện tại sang cùng thư mục tên `<basename-không-.json>.backup-<timestamp>.json`, chạy qua cùng writeChain; trả `null` nếu file nguồn chưa tồn tại.
  - `platform/` không import `languages/**`, không chứa tên field nghiệp vụ; `wrapAsync` chuyển lỗi async cho middleware Express.
- **Tests:**
  - `storeEmptyRead`: file chưa tồn tại -> `read()` trả deck rỗng do `empty()` tạo (RF1)
  - `storeWriteAtomicSerialized`: nhiều `write()` gọi đồng thời -> file cuối valid JSON theo lần ghi cuối, không còn file `.tmp`
  - `storeBackupSameDir`: có file nguồn -> `backup()` tạo bản copy cùng thư mục, trả đường dẫn; chưa có file -> `null`
  - `storeIsolation`: hai store trỏ hai file khác nhau -> ghi/backup store này không đổi byte file store kia (RF3)
- **Verify:** `node platform/tests/atomicJsonStore.test.js` -> exit 0
- **Verify class:** build

### U3: Data split + migration - tách deck EN/ZH, migrate idempotent

- **Files:** `scripts/migrate-split.js`, `scripts/migrate.js`, `scripts/test-migrate-split.js`, `data/en/vocab.json`, `data/zh/vocab.json`, `languages/en/tests/test-data.js`
- **DependsOn:** U0
- **Consumes:** none
- **Produces:** CLI contract: `node scripts/migrate-split.js [--root <dir>]`; `node scripts/migrate.js [legacyFile] [--root <dir>]` (root mặc định repo root).
- **Spec:**
  - `migrate-split`: backup `data/vocab.json` sang `data/vocab.backup-<timestamp>.json` trước mọi thao tác ghi (không ghi đè backup cũ); byte-copy sang `data/en/vocab.json` qua tmp cùng thư mục + rename, verify sha256 bằng nguồn; giữ nguyên `data/vocab.json` làm nguồn migration.
  - Idempotent destination-wins: destination EN giống hệt nguồn -> no-op exit 0; destination EN valid non-empty khác nguồn -> giữ nguyên, log, exit 0; destination EN JSON hỏng -> exit non-zero, không ghi đè; destination vắng hoặc valid nhưng rỗng (`words` và `extraNotes` đều rỗng) -> điền sau backup.
  - `migrate-split` tạo `data/zh/vocab.json` chỉ khi vắng, nội dung `{meta:{version:1,updatedAt:null}, words:[], extraNotes:[]}`; không bao giờ ghi đè deck ZH đã có.
  - `scripts/migrate.js`: đổi đích ghi từ `data/vocab.json` sang `data/en/vocab.json`, giữ nguyên logic parse `legacy/index.html` và giữ `srs` theo `String(id)`, không chạm `data/zh` và không đổi `data/vocab.json`.
  - `languages/en/tests/test-data.js`: assert `data/en/vocab.json` có `meta.count=99`, 99 từ, max id 99, 9 `extraNotes`, id duy nhất, mọi từ có `srs` với đủ key contract, và deep-equal `data/vocab.json`.
- **Tests:**
  - `splitCopiesByteIdentical`: temp root có deck mẫu -> `data/en/vocab.json` byte-identical, `data/zh/vocab.json` rỗng hợp lệ (RF1)
  - `splitIdempotent`: chạy 2 lần -> lần 2 exit 0, hash EN không đổi
  - `splitDestinationWins`: EN destination valid khác nội dung -> giữ nguyên, exit 0 (RF1)
  - `splitCorruptDestinationAborts`: EN destination JSON hỏng -> exit non-zero, file không đổi (RF1)
  - `legacyMigrateTargetsEn`: fixture legacy + deck EN cũ -> ghi `data/en/vocab.json` giữ `srs` theo id, không chạm `data/zh`/`data/vocab.json`
- **Verify:** `node scripts/migrate-split.js && node scripts/migrate-split.js && node scripts/test-migrate-split.js && node languages/en/tests/test-data.js` -> exit 0, `cmp -s data/vocab.json data/en/vocab.json` -> giống hệt
- **Verify class:** build

### U4: EN backend module - schema EN + controller/routes `/api/en/vocab`

- **Files:** `languages/en/routes.js`, `languages/en/controller.js`, `languages/en/web/vocabImport.js`, `languages/en/web/vocabUpdate.js`, `languages/en/tests/test-import.js`, `languages/en/tests/test-update.js`, `languages/en/tests/test-controller.js`
- **DependsOn:** U2
- **Consumes:**
  - `createJsonStore({ filePath, empty, normalize })` (U2)
  - `wrapAsync(handler)` (U2)
- **Produces:**
  - `languages/en/routes.js: createRouter({ dataFile? } = {}) -> Express.Router` (default dataFile `<repo>/data/en/vocab.json`)
  - `languages/en/controller.js: createController({ store }) -> Controller`; `normalizeDeck(raw) -> deck`; `createEmptyDeck() -> deck`
- **Spec:**
  - `vocabImport.js`/`vocabUpdate.js` chuyển nguyên hành vi từ `shared/` vào `languages/en/web/` (browser-safe, không Node built-ins); `vocabUpdate` import `validateWordEntry` từ `./vocabImport.js`; file cũ trong `shared/` chỉ xóa ở U8.
  - Controller + routes giữ nguyên contract hành vi hiện tại của `/api/vocab` nhưng mount `/api/en/vocab`: 6 endpoint (GET list, GET queue, POST reset, POST batch, PATCH batch, POST `/:id/review`); response kèm `stats` + `serverTime`; lỗi JSON tiếng Việt `{error}` / `{error, details}`; queue limit 1..200 default 20, `includeAhead`; batch 1..500, dedupe theo `word` trim+lowercase, status 201 nếu thêm / 200 nếu không; PATCH cần `id` số, backup trước khi ghi và chỉ thay 6 field nội dung giữ `srs`/`history`; review rating 1..4, 404 khi thiếu id.
  - Deck EN shape `{meta:{version, updatedAt}, words:[], extraNotes:[]}`; `normalizeDeck` chấp nhận bare array; ENOENT -> deck rỗng; store backup tên trong `data/en/` theo pattern hiện tại; lỗi file hỏng thông báo tiếng Việt.
  - Test existing chuyển sang `languages/en/tests/` giữ nguyên assertions; `test-controller.js` dùng store/file tạm, không đụng `data/` thật.
- **Tests:**
  - `enImportSuite`: toàn bộ assertion test-import hiện tại -> pass
  - `enUpdateSuite`: toàn bộ assertion test-update hiện tại -> pass
  - `enControllerReview`: review trên file tạm -> trả card/previews/stats/serverTime, srs được ghi bền
  - `enControllerBatchLimits`: batch trùng word khác hoa/thường/khoảng trắng -> chỉ thêm 1, `skippedDuplicates` đúng; batch rỗng/rating ngoài 1..4 -> 400 lỗi tiếng Việt (RF2)
  - `enControllerUpdateBackup`: PATCH đổi nội dung -> giữ `srs`/`history`, tạo backup cùng thư mục `data/en`, id không hợp lệ -> 400 (RF1)
- **Verify:** `node languages/en/tests/test-import.js && node languages/en/tests/test-update.js && node languages/en/tests/test-controller.js` -> exit 0
- **Verify class:** build

### U5: ZH backend module - schema/CSV/update ZH + controller/routes `/api/zh/vocab`

- **Files:** `languages/zh/web/schema.js`, `languages/zh/web/sampleCsv.js`, `languages/zh/routes.js`, `languages/zh/controller.js`, `languages/zh/tests/test-schema.js`, `languages/zh/tests/test-controller.js`
- **DependsOn:** U2
- **Consumes:**
  - `createJsonStore({ filePath, empty, normalize })` (U2)
  - `wrapAsync(handler)` (U2)
- **Produces:**
  - `languages/zh/web/schema.js`: `ZH_CSV_HEADERS` (thứ tự `word,pinyin,pos,meaning,example,examplePinyin,sub`), `ZH_UPDATE_CSV_HEADERS` (thêm `id` đầu), `ZH_POS`, `validateZhEntry(entry) -> errors[]`, `normalizeZhText(text) -> string`, `zhDuplicateKey(entry) -> string`, `parseZhCsvText(text) -> entries[]`, `buildZhCsvText(entries) -> string`, `parseZhUpdateCsvText(text) -> rows[]`, `buildZhUpdatePlan(deck, rows) -> plan`, `applyZhUpdatePlan(deck, plan) -> deck`, `toTonelessPinyin(text) -> string`
  - `languages/zh/web/sampleCsv.js`: `ZH_SAMPLE_CSV: string` (header `ZH_CSV_HEADERS` + 5 từ hợp lệ)
  - `languages/zh/routes.js: createRouter({ dataFile? } = {}) -> Express.Router`
  - `languages/zh/controller.js: createController({ store }) -> Controller`; `normalizeDeck(raw) -> deck`; `createEmptyDeck() -> deck`
- **Spec:**
  - Schema entry ZH: `id` (server cấp số nguyên `max id + 1`, không tái sử dụng), `word` (Hán giản thể, chuẩn hóa NFC + trim + gộp khoảng trắng giữa, không lowercase), `pinyin` (bắt buộc, có dấu thanh, NFC), `pos` (bắt buộc, token canonical trong `noun,verb,adj,adv,pronoun,numeral,classifier,preposition,conjunction,particle,interjection,idiom,phrase`, nhiều giá trị chuẩn hóa giống EN), `meaning` (bắt buộc, tiếng Việt), `example`, `examplePinyin`, `sub` (tùy chọn), `srs` (giữ contract engine).
  - Validate báo lỗi tiếng Việt rõ ràng; bắt buộc `word,pinyin,pos,meaning` sau trim khác rỗng; `word`/`meaning` không chấp nhận chỉ khoảng trắng; trùng lặp chỉ xét khóa chuẩn hóa `word` cho mọi luồng (form/CSV/queue/API/update), đồng âm khác tự cho phép.
  - CSV ZH đúng 7 cột (update thêm `id`), hỗ trợ parse header/positional, BOM/CRLF như EN; update plan keyed by `id`, chỉ thay 7 field nội dung, giữ `srs`/`history`, báo lý do skip bằng tiếng Việt; `toTonelessPinyin` strip dấu thanh (NFD bỏ combining marks, chuẩn hóa `ü`), lowercase để tìm kiếm không dấu.
  - API `/api/zh/vocab` cùng 6 endpoint, status/response/error shape tiếng Việt như EN, storage default `data/zh/vocab.json`, ENOENT deck rỗng, backup trong `data/zh/` trước PATCH, tuyệt đối không ghi `data/en`.
  - `ZH_SAMPLE_CSV` có đúng header ZH, 5 từ hợp lệ (có `examplePinyin`), parse ra 5 entry pass validate và round-trip build/parse/tải về import được ngay.
- **Tests:**
  - `zhSchemaRequiredNormalize`: thiếu/rỗng `word,pinyin,pos,meaning` -> lỗi tiếng Việt; `word` NFC/NFD chuẩn hóa, không lowercase (RF1)
  - `zhCsvSampleRoundTrip`: sample CSV parse 5 entry hợp lệ; header đúng thứ tự; build->parse round-trip giữ `examplePinyin` (RF1)
  - `zhDuplicateUnicode`: hai `word` khác dạng Unicode -> cùng khóa trùng; đồng âm khác chữ Hán -> khác khóa; dedupe chống trùng hoạt động (RF2)
  - `zhUpdatePreservesSrs`: update plan/apply theo `id` đổi nội dung, giữ `srs`/`history`, id lạ bị skip
  - `zhControllerReviewAndIsolation`: review end-to-end trên file tạm -> lưu `srs` bền; thao tác file ZH không đổi byte file EN cùng temp dir (RF3)
- **Verify:** `node languages/zh/tests/test-schema.js && node languages/zh/tests/test-controller.js` -> exit 0
- **Verify class:** build

### U6: ZH web UI - SPA tiếng Trung tự chứa tại `/zh/`

- **Files:** `languages/zh/web/index.html`, `languages/zh/web/app.js`, `languages/zh/web/api.js`, `languages/zh/web/importQueue.js`, `languages/zh/web/speech.js`, `languages/zh/web/aiPrompts.js`, `languages/zh/web/icons.js`, `languages/zh/web/style.css`, `languages/zh/web/vendor/lucide.min.js`, `languages/zh/web/vendor/lucide.LICENSE`, `languages/zh/tests/test-web-assets.js`
- **DependsOn:** U5
- **Consumes:** `languages/zh/web/schema.js` exports (U5); `languages/zh/web/sampleCsv.js` `ZH_SAMPLE_CSV` (U5); `/shared/algorithm.js` (`previewNextIntervals`).
- **Produces:** none
- **Spec:**
  - SPA ZH riêng phục vụ tại `/zh/`, asset đường dẫn tương đối tới file của chính nó (css/js/vendor/schema/sampleCsv); client chỉ import thêm `/shared/algorithm.js`; gọi API base `/api/zh/vocab`; không tham chiếu `public/`, `/api/en`, `/shared/vocabImport.js`, `/shared/vocabUpdate.js`.
  - UI tiếng Việt cho người Việt học tiếng Trung: bảng cột Hán tự / Pinyin / Nghĩa / Ví dụ / Trạng thái / Trọng số; tìm kiếm theo Hán tự, pinyin (có dấu và không dấu dùng helper `toTonelessPinyin` của schema), nghĩa, ví dụ; lọc POS ZH; lọc chất lượng (thiếu ví dụ, thiếu pinyin, thiếu ghi chú); sắp xếp theo weight, che nghĩa, copy CSV, nút sửa từng từ.
  - Study Mode ZH: flashcard chữ Hán lớn font CJK, pinyin (ẩn/hiện), mặt sau nghĩa + ví dụ (+ `examplePinyin` nếu có); lật thẻ, rating 1–4 kèm preview interval, phím tắt Space/1–4/Esc, ôn trước thẻ sắp đến hạn, reset tiến độ, nghe phát âm.
  - Nhập/cập nhật ZH: form trường ZH, nạp file CSV, dán CSV, cập nhật CSV preview diff giữ nguyên SRS, staging queue lưu localStorage key riêng ZH khác key EN (`vocab_import_queue_v1`), chỉ submit dòng hợp lệ + không trùng, bỏ qua trùng với deck hiện có, tải CSV mẫu ZH (`ZH_SAMPLE_CSV`), AI prompts ZH yêu cầu trả đúng header ZH + nghĩa tiếng Việt (có `examplePinyin`).
  - Speech ZH: ưu tiên voice `zh-CN`, fallback voice bắt đầu bằng `zh`, lắng nghe `voiceschanged`; không có voice tiếng Trung -> hiển thị thông báo tiếng Việt rõ ràng, không crash/không chặn UI.
  - `style.css` ZH tự chứa với font stack CJK hệ thống (`"Noto Sans SC", "PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", "Source Han Sans SC", sans-serif`) và style cho pinyin/Hán; copy `lucide.min.js` + license từ vendor hiện có (cùng version).
- **Tests:**
  - `zhAssetsSelfContained`: các file asset bắt buộc tồn tại; không file nào import `/shared/vocabImport.js`, `/shared/vocabUpdate.js`, `/api/en`, `/en/`, `public/` (RF3)
  - `zhHooksAndConfig`: `api.js` base `/api/zh/vocab`; `importQueue.js` dùng localStorage key riêng khác `vocab_import_queue_v1`; `speech.js` có `zh-CN` + fallback + thông báo; `style.css` có font stack CJK; `aiPrompts.js` chứa header ZH; app dùng `toTonelessPinyin` (RF3)
  - `zhSharedImportBoundary`: import từ `/shared/` duy nhất là `/shared/algorithm.js`; schema/sampleCsv nằm trong `/zh/` (relative import)
- **Verify:** `node languages/zh/tests/test-web-assets.js` -> exit 0
- **Verify class:** build

### U7: EN web + platform server + picker + API integration tests

- **Files:** `languages/en/web/index.html`, `languages/en/web/app.js`, `languages/en/web/api.js`, `languages/en/web/importQueue.js`, `languages/en/web/speech.js`, `languages/en/web/aiPrompts.js`, `languages/en/web/icons.js`, `languages/en/web/style.css`, `languages/en/web/vendor/lucide.min.js`, `languages/en/web/vendor/lucide.LICENSE`, `platform/server.js`, `platform/public/index.html`, `languages/en/tests/test-api.js`, `languages/zh/tests/test-api.js`
- **DependsOn:** U4, U5, U6
- **Consumes:**
  - `createRouter({ dataFile? })` (U4, U5)
  - `wrapAsync(handler)` (U2)
- **Produces:**
  - `platform/server.js: createApp({ enDataFile?, zhDataFile?, enWebDir?, zhWebDir?, sharedDir?, pickerFile? } = {}) -> Express app`; chạy listen khi là entry chính với `PORT` default 3000, `HOST` default 127.0.0.1.
- **Spec:**
  - EN web chuyển từ `public/` sang `languages/en/web/` (giữ nguyên hành vi/tính năng): đường dẫn asset tương đối; `app.js` import schema từ `./vocabImport.js`, `./vocabUpdate.js` và chỉ shared từ `/shared/algorithm.js`; `api.js` base `/api/en/vocab`; `importQueue.js` giữ key `vocab_import_queue_v1`; speech `en-US`; AI prompts EN; CSS/UX như cũ; copy vendor lucide + license.
  - Platform server: mount `/api/en/vocab` và `/api/zh/vocab`; static `/en/` -> EN web (redirect `/en` → `/en/`) và `/zh/` -> ZH web (redirect `/zh` → `/zh/`); static `/shared/` chỉ phục vụ `algorithm.js`; `GET /` trả `platform/public/index.html` (trang chọn ngôn ngữ trung lập có link `/en/` và `/zh/`); route `/api/*` không khớp trả 404 JSON `{error}`; middleware lỗi JSON `{error}`; JSON body limit 1mb; tắt `x-powered-by`; không auth/CORS; giữ hoạt động refresh/deep-link trong từng app.
  - API tests dùng `createApp` với file dữ liệu + thư mục web tạm/riêng (hoặc copy fixture temp), không ghi `data/` thật.
- **Tests:**
  - `platformRoutesAndPicker`: GET `/`, `/en/`, `/zh/` -> 200; `/en`,`/zh` redirect; `/shared/algorithm.js` -> 200; `/api/khong-ton-tai` -> 404 JSON `{error}` (RF1)
  - `enApiParity`: list/queue/batch/update/reset/review trên temp deck EN -> status/response shape đúng contract cũ (kèm stats/serverTime/previews)
  - `zhApiEndToEnd`: batch thêm từ ZH rồi POST review rating -> 200, `srs` ghi bền vào temp file ZH, previews/stats đúng (RF2)
  - `enZhByteIsolation`: review/batch/update/reset trên EN -> byte file ZH không đổi; và ngược lại (RF3)
  - `clientAssetsIsolation`: GET `/en/` chỉ tham chiếu asset `/en/...` + `/shared/algorithm.js`; GET `/zh/` tương tự; không tham chiếu chéo
- **Verify:** `node languages/en/tests/test-api.js && node languages/zh/tests/test-api.js` -> exit 0
- **Verify class:** build

### U8: Wiring, cleanup, architecture tests, docs - hoàn tất bàn giao

- **Files:** `scripts/test-architecture.js`, `package.json`, `README.md`, `DELIVERY.md`, `src/server.js`, `src/routes/vocabRoutes.js`, `src/controllers/vocabController.js`, `src/services/storageService.js`, `public/index.html`, `public/css/style.css`, `public/js/app.js`, `public/js/api.js`, `public/js/importQueue.js`, `public/js/speech.js`, `public/js/aiPrompts.js`, `public/js/icons.js`, `public/vendor/lucide.min.js`, `public/vendor/lucide.LICENSE`, `shared/vocabImport.js`, `shared/vocabUpdate.js`
- **DependsOn:** U1, U3, U4, U5, U6, U7
- **Consumes:** tất cả CLI/test hiện có từ U1–U7.
- **Produces:** `scripts/test-architecture.js` (exit 0 khi kiến trúc hợp lệ, exit non-zero kèm vi phạm).
- **Spec:**
  - `package.json`: `main` = `platform/server.js`; scripts: `start` = `node platform/server.js`, `dev` = `node --watch platform/server.js`, `migrate` = `node scripts/migrate.js`, `migrate:split` = `node scripts/migrate-split.js`, `test:srs` = `node scripts/test-srs.js`, `test:import` = `node languages/en/tests/test-import.js`, `test:update` = `node languages/en/tests/test-update.js`, `test:en` chạy import + update + data + controller + api EN, `test:zh` chạy schema + controller + web-assets + api ZH, `test:architecture` = `node scripts/test-architecture.js`, `test` chạy `test:srs` + `test:en` + `test:zh` + `test:architecture`.
  - Xóa các file cũ đã thay thế: toàn bộ `src/`, toàn bộ `public/`, `shared/vocabImport.js`, `shared/vocabUpdate.js`; giữ `shared/algorithm.js` và `legacy/` nguyên vẹn; giữ `data/vocab.json` làm nguồn migration.
  - `scripts/test-architecture.js`: assert `shared/` chỉ còn `algorithm.js`; không file nào trong `languages/en/**` import `languages/zh/**` (và ngược lại, kể cả đường dẫn `/zh/`, `/en/`); `platform/**` không chứa import từ `shared/vocab*`/field schema nghiệp vụ; client web chỉ import `/shared/algorithm.js`; `src/`, `public/` không còn tồn tại; fail in rõ vi phạm.
  - `README.md`: cập nhật cấu trúc mới, cách chạy, URL `/en/` + `/zh/`, API từng ngôn ngữ, schema/CSV ZH (giản thể, NFC, `examplePinyin`, pinyin không dấu), font/speech fallback, migration/backup, test commands, hướng dẫn thêm ngôn ngữ thứ 3 (`languages/<code>/` + mount + link picker).
  - `DELIVERY.md`: checklist DoD của GOAL đã tick kèm lệnh test + kết quả thực tế và ghi chú quyết định thực tế; không sửa nội dung yêu cầu trong `GOAL.md`.
- **Tests:**
  - `architectureScan`: chạy trên repo sau cleanup -> pass các assert shared-only/cross-import/platform/old-files (RF1)
  - `(no-test: package/docs/cleanup changes are covered by architecture scan + full regression)`
- **Verify:** `npm test` -> toàn bộ suite `test:srs`, `test:en`, `test:zh`, `test:architecture` pass, exit 0
- **Verify class:** build

## Acceptance

- AC1: Engine SRS language-agnostic giữ coverage + invariant content: `node scripts/test-srs.js` -> exit 0, không đọc `data/*.json` (verified by U1)
- AC2: Migration split giữ nguyên deck EN 99 từ + 9 notes và idempotent: `node scripts/migrate-split.js && node scripts/migrate-split.js && node languages/en/tests/test-data.js && cmp -s data/vocab.json data/en/vocab.json` -> exit 0, exit 0, pass, giống hệt (verified by U3)
- AC3: EN schema/update/controller module hoạt động: `node languages/en/tests/test-import.js && node languages/en/tests/test-update.js && node languages/en/tests/test-controller.js` -> exit 0 (verified by U4)
- AC4: ZH schema/CSV/duplicate/update/toneless + controller + web assets: `node languages/zh/tests/test-schema.js && node languages/zh/tests/test-controller.js && node languages/zh/tests/test-web-assets.js` -> exit 0 (verified by U5, U6)
- AC5: API `/api/en/vocab` & `/api/zh/vocab` độc lập, isolation byte-for-byte, 404 JSON, route picker/UI: `node languages/en/tests/test-api.js && node languages/zh/tests/test-api.js` -> exit 0 (verified by U7)
- AC6: Kiến trúc sạch: `node scripts/test-architecture.js` -> exit 0: shared chỉ `algorithm.js`, không import chéo, không còn `src/`/`public/`/shared vocab files (verified by U8)
- AC7: Full regression: `npm test` -> tất cả suite pass (thay baseline `test:srs` fail) (verified by U8)
- AC8: Server smoke thật: chạy `PORT=3100 npm start` rồi `curl -sf http://127.0.0.1:3100/ http://127.0.0.1:3100/en/ http://127.0.0.1:3100/zh/` và `/api/en/vocab`, `/api/zh/vocab` -> HTTP 200/JSON hợp lệ (verified by U7, U8)

## Risks

- EN parity có thể hồi quy khi đổi static path/import/API base/localStorage key: giữ đúng key/schema/hành vi, test controller/API/smoke trước khi xóa `public/`; nếu fail, quay lại bản backup git baseline.
- Font CJK và Web Speech `zh-CN` phụ thuộc OS/trình duyệt, không tự động hóa hết được: đã có static checks + fallback an toàn; cần manual smoke matrix trên trình duyệt phổ biến ghi vào DELIVERY.
- Code UI hai ngôn ngữ là bản copy riêng (ràng buộc không share UI) nên có thể trôi lệch: chấp nhận, giảm thiểu bằng test schema/controller/asset scan.
- Migration chạm dữ liệu người dùng: byte-copy + sha256 + backup trước + destination-wins + abort khi đích hỏng; không có `--force`.
- Baseline test trong phiên phân tích chưa chạy được vì shell bị từ chối; U0 chạy lại và ghi kết quả thật trước khi sửa source.
- Ghi chú ngoài phạm vi: `scripts/migrate.js` vẫn parse `legacy/index.html` bằng `Function`-eval như hiện tại; không refactor thêm trong đợt này.
