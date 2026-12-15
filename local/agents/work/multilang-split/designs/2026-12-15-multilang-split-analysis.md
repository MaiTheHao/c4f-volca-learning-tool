# Phân tích đánh giá trước DEV — Đa ngôn ngữ (EN + ZH), dùng chung duy nhất SRS

- Ngày: 2026-12-15
- Work id: multilang-split
- Mức phân loại: **Architectural**
- Trạng thái: **Phân tích xong, chờ chủ dự án chốt các quyết định trước khi lập plan/DEV**
- Nguồn yêu cầu: `GOAL.md` (repo `/home/maithehao/Workspace/projects/_temporary/volca-learning-tool`, không phải git repo)

## 1. Design card

### Goal
Tách ứng dụng English-only hiện tại thành hệ nhiều module ngôn ngữ tách biệt: EN giữ nguyên toàn bộ tính năng + dữ liệu/tiến độ SRS; thêm module ZH tự chứa (schema, storage, API, UI/UX, nhập liệu, AI prompt, phát âm, test); `shared/` chỉ còn thuật toán SRS language-agnostic.

### Non-goals / Constraints
- Không tài khoản/multi-user, không database, không thêm dependency nặng, không build step.
- Không traditional Chinese (`zh-TW`), không dịch UI tổng thể, không đụng `legacy/`.
- Cấm import chéo EN ↔ ZH; cấm logic nghiệp vụ ngôn ngữ trong `shared/` hay `platform/`.
- Client mỗi ngôn ngữ chỉ import asset của chính nó + `/shared/algorithm.js`.
- Không dùng chung UI/API/schema content giữa EN và ZH.
- `shared/algorithm.js` chỉ làm việc trên `id` + `srs`, giữ nguyên field nội dung.

### Success Criteria
Theo GOAL.md §7 (checklist DoD): kiến trúc sạch (cross-import = 0, shared chỉ còn SRS), storage/backup tách thư mục, cô lập byte giữa EN/ZH có test, migration giữ nguyên 99 từ + `srs`/`history`/`extraNotes` và idempotent, EN parity qua `/en/`, ZH end-to-end qua `/zh/`, test tự động đầy đủ, README + checklist bàn giao.

### Assumptions (chưa xác nhận bởi chủ dự án)
- A1: ZH deck khởi tạo rỗng + sample CSV 5 từ (không seed sẵn vào `data/zh/vocab.json`).
- A2: `examplePinyin` đưa vào schema/CSV/UI/AI prompt ZH ngay từ đầu.
- A3: Tìm kiếm pinyin không dấu làm trong MVP.
- A4: `data/<lang>/vocab.json` đặt ở thư mục `data/` gốc repo (đúng GOAL §3.2), không đặt trong `languages/<lang>/data`.
- A5: `/` là trang chọn ngôn ngữ (neutral), không redirect mặc định.
- A6: Sau khi EN parity đạt, bỏ `public/` cũ khỏi phục vụ (có backup trước).
- A7: Không cần git; vẫn khuyến nghị backup toàn bộ thư mục (hoặc init git) trước khi DEV.

### Baseline (hiện trạng đã kiểm chứng)
- Repo không phải git; cấu trúc: `src/`, `shared/`, `public/`, `data/`, `scripts/`, `legacy/`.
- `src/server.js:1-40`: Express, static `public/`, `/shared`, `/api/vocab`, `GET /` → `public/index.html`, 404 JSON dưới `/api`, error middleware JSON; không auth/CSP; body limit 1mb.
- `src/routes/vocabRoutes.js:11-18`: 6 endpoint `GET /`, `GET /queue`, `POST /reset`, `POST /batch`, `PATCH /batch`, `POST /:id/review`.
- `src/controllers/vocabController.js`: import trực tiếp `readVocab/writeVocab/backupVocab` (`src/services/storageService.js`), schema EN (`shared/vocabImport.js`), update EN (`shared/vocabUpdate.js`); response kèm `stats` + `serverTime`; lỗi `{error, details?}` tiếng Việt; backup chỉ ở `PATCH /batch`; dedupe import theo `word` trim lowercase; batch 1..500.
- `src/services/storageService.js:5-89`: `DATA_FILE` hardcode `data/vocab.json`; backup `data/vocab.backup-<iso>.json`; `normalize` chấp nhận bare array hoặc `meta/words/extraNotes`; ENOENT → deck rỗng; ghi atomic tmp+rename, `writeChain` tuần tự.
- `scripts/migrate.js:74-114`: parse `legacy/index.html`, giữ `srs` theo `String(id)`, ghi `data/vocab.json` atomic.
- `shared/algorithm.js`: language-agnostic (`RATING`, `CARD_STATE`, `DEFAULT_CONFIG`, `initVocabCard`, `reviewCard`, `calculateDynamicWeight`, `getStudyQueue`, `previewNextIntervals`); chỉ đọc/ghi `id`/`srs`, spread `rawWord` nên giữ nguyên field nội dung.
- `shared/vocabImport.js`: schema CSV EN 6 cột `word,pos,ipa,meaning,example,sub`, POS canonicalize; `shared/vocabUpdate.js`: replace 6 field nội dung theo `id`, giữ `srs`/`history`.
- `public/index.html` + `public/js/{app,api,speech,aiPrompts,importQueue,icons}.js` + `public/css/style.css` + `public/vendor/lucide.min.js`: SPA EN đơn; đường dẫn tuyệt đối gốc (`/css`, `/js`, `/vendor`, `/shared`, `/api/vocab`); browser import cả `/shared/vocabImport.js` và `/shared/vocabUpdate.js`; localStorage key `vocab_import_queue_v1`; speech `en-US`; AI prompt CSV EN.
- `data/vocab.json`: `meta.count=99`, 99 từ (max id 99), `extraNotes` là mảng phẳng 9 `{word, meaning}`; `srs` gồm `state/stepIndex/easeFactor/interval/due/introducedAt/lastReviewed/reps/lapses/streak/weight/isLeech/history`. Backup `data/vocab.backup-2026-12-13T08-44-35-170Z.json` tồn tại.
- `data/en/vocab.json`, `data/zh/vocab.json`: **chưa tồn tại**.
- `scripts/test-srs.js:36-54`: đọc trực tiếp `data/vocab.json` và assert 37 từ / 9 notes / toàn bộ `srs` NEW weight 40 → **stale so với deck 99 từ hiện tại**, trước đây ghi nhận fail 5/10. `test-import`/`test-update` là test in-memory hermetic.
- Giới hạn phiên phân tích: shell bị từ chối (cả orchestrator lẫn analyzer) → **chưa chạy lại được lệnh test trong phiên này**; cần chạy `npm run test:*` ở đầu pha DEV để xác nhận baseline.

### Design (đích đề xuất)
```text
shared/
  algorithm.js                 # DUY NHẤT logic dùng chung (không đổi hành vi; bổ sung test invariants)
platform/
  server.js                    # bootstrap Express: mount language modules + /shared/algorithm.js + trang chọn ngôn ngữ "/"
  atomicJsonStore.js           # createJsonStore({ filePath, empty, normalize }) → read/write/backup, writeChain riêng mỗi instance, tmp+rename cùng thư mục
  routerHelpers.js             # wrapAsync + helper chung không chứa nghiệp vụ ngôn ngữ
languages/
  en/
    routes.js                  # /api/en/vocab...
    controller.js              # dùng store EN + schema EN
    web/                       # index.html, app.js, api.js, importQueue.js, speech.js, aiPrompts.js, icons.js, style.css, vendor/lucide.min.js, vocabImport.js, vocabUpdate.js (browser-safe, shared by controller EN + browser EN)
    sampleCsv.js
    tests/                     # test-import, test-update, test-controller, test-data, test-isolation
  zh/
    routes.js                  # /api/zh/vocab...
    controller.js
    schema.js                  # validate/normalize/CSV import-export/update ZH (browser-safe hoặc web/schema.js dùng chung controller)
    web/                       # UI/UX ZH riêng hoàn toàn (schema.js + app.js + api.js + importQueue.js + speech.js + aiPrompts.js + icons.js + style.css + vendor/lucide.min.js)
    sampleCsv.js
    tests/
data/
  en/vocab.json (+ backup tách thư mục)
  zh/vocab.json (+ backup tách thư mục)
scripts/
  migrate.js                   # cập nhật đích ghi → data/en/vocab.json, giữ SRS từ legacy
  migrate-split.js             # npm run migrate:split: backup + byte-copy data/vocab.json → data/en/vocab.json + hash verify, idempotent, destination-wins, tạo data/zh/vocab.json rỗng nếu thiếu
  test-srs.js                  # chuyển sang fixture hermetic + invariants language-agnostic
```

Nguyên tắc chi tiết:
- **EN backend**: `languages/en/routes.js` + `controller.js` nhận store EN qua factory `createStore`/module bootstrap; schema EN chuyển từ `shared/vocabImport.js` + `shared/vocabUpdate.js` sang `languages/en/web/` (browser-safe, controller import tương đối); `shared/` xóa 2 file này. Giữ nguyên endpoint/status/response/backup/dedupe hiện tại.
- **ZH backend**: schema riêng (trường `id, word, pinyin, pos, meaning, example, examplePinyin, sub, srs`); chuẩn hóa NFC + trim + gộp whitespace `word`, không lowercase; trùng = `word` chuẩn hóa; bắt buộc `word, pos, pinyin, meaning`; lỗi tiếng Việt; CSV header `word,pinyin,pos,meaning,example,examplePinyin,sub` (update thêm `id`); POS ZH canonical (`noun, verb, adj, adv, pronoun, numeral, classifier, preposition, conjunction, particle, interjection, idiom, phrase`); `id` server tự cấp `max+1`; deck rỗng hợp lệ khi chưa có file.
- **Storage isolation**: mỗi module tạo một instance store với path riêng (`data/en/vocab.json`, `data/zh/vocab.json`); writeChain nằm trong closure instance; backup cùng thư mục ngôn ngữ, serialize qua cùng chain; không singleton toàn cục dùng chung giữa hai ngôn ngữ. Test dùng thư mục tạm.
- **UI/UX**: `/en/` phục vụ `languages/en/web`, `/zh/` phục vụ `languages/zh/web`; `/` là trang chọn ngôn ngữ tĩnh trung lập; static mount phải xử lý `/en` → `/en/` và refresh/deep-link không 404; client EN/ZH chỉ import module của chính nó + `/shared/algorithm.js`. Giữ key localStorage EN `vocab_import_queue_v1`, key ZH riêng. Speech ZH: ưu tiên `zh-CN`, fallback voice `zh` bất kỳ, lắng nghe `voiceschanged`, không có voice → thông báo tiếng Việt rõ ràng, không crash. Font stack CJK hệ thống (`"Noto Sans SC", "PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", "Source Han Sans SC", sans-serif`), không thêm CDN font CJK. Copy `vendor/lucide.min.js` vào từng `web/vendor/`.
- **Migration**: `npm run migrate:split` backup nguồn trước, byte-copy `data/vocab.json` → `data/en/vocab.json` (tmp+rename + hash verify), không xóa nguồn; đích đã có dữ liệu valid khác → không ghi đè (log rồi thoát sạch); giống hệt → no-op; đích hỏng → abort; chỉ điền khi đích vắng/rỗng; tạo `data/zh/vocab.json` rỗng nếu vắng.
- **Tests**: `scripts/test-srs.js` hermetic (fixture riêng, không đọc `data/vocab.json`) + thêm invariant: engine không mutate input, chỉ chạm `id`/`srs`, giữ nguyên mọi field nội dung lạ (`pinyin`, `examplePinyin`…). Test dữ liệu EN (99 từ, 9 notes, unique id, srs/history hợp lệ, so khớp backup) đặt ở `languages/en/tests/`. Thêm test script kiểm tra không có import chéo EN↔ZH và `shared/` chỉ còn `algorithm.js`; test cô lập storage/API EN↔ZH bằng thư mục tạm.

### Decisions (đã chốt trong phân tích, chờ xác nhận tổng thể)
- D-01: Bố cục `languages/<lang>/{routes,controller,web,sampleCsv,tests}` + `platform/` + `data/<lang>/`.
- D-02: Schema EN browser-safe đặt tại `languages/en/web/` (từ `shared/vocabImport.js` + `shared/vocabUpdate.js`), controller EN import cùng file; xóa khỏi `shared/`.
- D-03: Sửa `test-srs.js` stale bằng fixture hermetic + tách data integrity test riêng EN.
- D-04: `platform/atomicJsonStore.js` dạng factory `createJsonStore({filePath, empty, normalize})`, writeChain + backup trong closure.
- D-05: Migration destination-wins, không heuristic theo mtime/`meta.updatedAt`, byte-copy + hash verify.
- D-06: Schema ZH include `examplePinyin` từ đầu; key trùng là `word` chuẩn hóa NFC; CSV 7 cột + id cho update.
- D-07: ZH UI parity đầy đủ, tìm pinyin không dấu trong MVP, speech zh-CN có fallback tiếng Việt.
- D-08: Lucide vendor copy riêng cho từng ngôn ngữ (giữ cùng version).

### Verify Plan (khi vào DEV)
- Baseline trước khi sửa: backup toàn bộ repo/data; chạy `npm run test:srs`, `npm run test:import`, `npm run test:update` và ghi kết quả.
- Sau từng plan: `npm run test:srs` (hermetic + invariants), test EN module (`test:import`, `test:update`, `test:controller`, `test:data`), test ZH (`test:zh:*`: schema/import/update/duplicate/API/review end-to-end), test cô lập byte EN↔ZH + scan cross-import, migration idempotent chạy 2 lần liên tiếp so hash.
- Smoke thủ công: `/` picker, `/en/` parity đầy đủ, `/zh/` thêm/sửa/học/phát âm/CSV mẫu/AI prompt, refresh deep-link, hiển thị Hán/pinyin.

### Risks
1. **Migration làm hỏng tiến độ EN** (99 từ + srs/history/extraNotes) → backup + byte-copy + hash verify + destination-wins + test so khớp.
2. **EN regression** do đổi static paths, tách schema, đổi API base, localStorage key → giữ nguyên hành vi/key, test controller + smoke parity trước khi bỏ `public/`.
3. **Trôi lệch code UI/spes EN↔ZH copy** → chấp nhận do ràng buộc không share UI; giảm thiểu bằng test cho schema/controller và manual smoke matrix.
4. **Font/speech khác nhau theo OS/browser** (không có voice zh) → font stack hệ thống, fallback thông báo, manual matrix.
5. **Không có git, shell bị hạn chế trong phiên phân tích** → bước 0 của DEV phải backup và chạy baseline thật; cân nhắc `git init` trước khi sửa.

## 2. Khoảng trống AS-IS → GOAL (tóm tắt)
| Hạng mục | AS-IS | Cần làm |
| --- | --- | --- |
| `shared/` | Có `algorithm.js` + `vocabImport.js` + `vocabUpdate.js` | Chỉ còn `algorithm.js` (+ test); chuyển 2 file EN sang module EN |
| Backend | Một cục `src/` cho `/api/vocab` | `platform/` trung lập + module `languages/en` & `languages/zh`, mount `/api/en/vocab`, `/api/zh/vocab` |
| Storage | `data/vocab.json` hardcode | `data/en/vocab.json`, `data/zh/vocab.json`, backup theo thư mục, store factory cô lập |
| Migration | `scripts/migrate.js` ghi `data/vocab.json` | `migrate:split` idempotent có backup; `migrate.js` trỏ `data/en/vocab.json` |
| UI | Một SPA `public/` với đường dẫn gốc tuyệt đối | `languages/en/web` + `languages/zh/web`, serve `/en/` `/zh/`, `/` picker |
| ZH | Chưa có | Schema, API, UI/UX, speech zh-CN, AI prompt, CSV mẫu, test riêng |
| Test SRS | Stale (37 từ vs 99 từ), đọc live data | Hermetic fixture + invariant language-agnostic + test data EN riêng |

## 3. Đề xuất phân rã work-unit (cho bước lập plan sau khi chốt)
- Wave 0: Backup toàn bộ thư mục/data + xác nhận baseline test (chạy thật khi có shell).
- Wave 1: Sửa `test-srs.js` hermetic + invariant content preservation; tách test data EN.
- Wave 2: `platform/atomicJsonStore.js`, `platform/routerHelpers.js`, `platform/server.js`; `migrate-split` + tách dữ liệu; test cô lập storage/migration.
- Wave 3: Tách backend EN sang `languages/en` + `/api/en/vocab`; chuyển EN web sang `/en/`, bỏ phụ thuộc shared vocab; test EN parity.
- Wave 4: Backend ZH (schema, CSV, controller, routes, test schema/import/update/duplicate/API/review).
- Wave 5: UI/UX ZH hoàn chỉnh (web riêng, CJC font, pinyin search, speech fallback, queue riêng, AI prompts, CSV mẫu).
- Wave 6: Tích hợp: router `/` picker, cross-import scan, byte-isolation test, manual smoke checklists, README/GOAL checklist/DELIVERY.

## 4. Điểm cần chủ dự án xác nhận trước khi lập plan/DEV
1. ZH deck khởi tạo rỗng + sample CSV (A1) hay seed vài từ vào `data/zh/vocab.json`?
2. Chốt có `examplePinyin` trong schema/CSV/UI ngay từ đầu (A2, khuyến nghị có)?
3. Đưa tìm kiếm pinyin không dấu vào MVP (A3, khuyến nghị có)?
4. `/` là trang chọn ngôn ngữ (A5) hay redirect về `/en/`?
5. Chấp nhận bỏ `public/` cũ sau khi EN parity đạt (A6) và dùng `data/<lang>/` gốc repo (A4)?
6. Có muốn `git init` trước khi DEV không (khuyến nghị có, hoặc backup toàn bộ thư mục tối thiểu)?
