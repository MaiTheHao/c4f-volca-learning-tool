# GOAL.md — Đa ngôn ngữ theo mô hình "tách module", dùng chung duy nhất thuật toán SRS

> Tài liệu giao việc cho team triển khai. Đọc kỹ phần **Ràng buộc kiến trúc** và **Tiêu chí nghiệm thu** trước khi code.

## 1. Mục tiêu

Chuyển ứng dụng từ **English-only** thành hệ hỗ trợ **nhiều ngôn ngữ học tách biệt**:

- **Tiếng Anh (EN)**: giữ nguyên toàn bộ tính năng và tiến độ SRS hiện có.
- **Tiếng Trung (ZH)**: bổ sung như một module độc lập hoàn chỉnh (storage, schema, UI/UX, nhập liệu, AI prompt, phát âm, test riêng).

Nguyên tắc cốt lõi do chủ dự án chốt:

> **Tách theo ngôn ngữ ở mọi tầng nghiệp vụ. Storage từng ngôn ngữ riêng biệt. Cơ chế UI/UX từng ngôn ngữ khác nhau. Chỉ dùng chung duy nhất thuật toán SRS.**

Nói cách khác: thêm ngôn ngữ mới không được làm phình hoặc rẽ nhánh code của ngôn ngữ khác; mỗi ngôn ngữ là một module tự chứa, chỉ import chung `shared/algorithm.js`.

## 2. Bối cảnh hiện trạng (AS-IS)

Repo: `/home/maithehao/Workspace/projects/_temporary/volca-learning-tool` (không phải git repo).

Công nghệ: Node.js >=18, Express 4, JSON storage, ES Modules thuần ở client, Lucide icon vendored. Không có database, không có i18n, không có build step.

Cấu trúc hiện tại (tất cả đang trộn EN + tiếng Việt trong một cục):

```text
data/vocab.json                 # 1 deck duy nhất: 99 từ IELTS EN + srs + extraNotes
shared/algorithm.js             # SM-2 + dynamic weight + study queue (không phụ thuộc ngôn ngữ)
shared/vocabImport.js           # schema EN cố định word,pos,ipa,meaning,example,sub
shared/vocabUpdate.js           # cập nhật 6 trường cố định
src/server.js                   # Express bootstrap, mount static + /shared + /api/vocab
src/routes/vocabRoutes.js
src/controllers/vocabController.js
src/services/storageService.js  # đọc/ghi atomic data/vocab.json + backup
public/index.html               # UI bảng + Study Mode + Import/Update, hardcode IELTS/EN
public/js/app.js                # UI controller, search, filter, study, import, update
public/js/api.js                # fetch client /api/vocab
public/js/importQueue.js        # staging queue localStorage, 6 trường cố định
public/js/speech.js             # Web Speech, hardcode en-US
public/js/aiPrompts.js          # prompt sinh CSV tiếng Anh, nghĩa tiếng Việt
public/css/style.css            # font Inter/JetBrains Mono (không có glyph CJK)
scripts/migrate.js              # legacy/index.html -> data/vocab.json
scripts/test-srs.js             # test algorithm + data
scripts/test-import.js          # test parser/schema EN
scripts/test-update.js          # test update plan EN
legacy/                         # file gốc tĩnh, không đụng tới
```

Các tính năng EN cần bảo toàn:

- Bảng từ vựng: tìm kiếm, lọc theo POS (`noun/verb/adj/adv/prep/phrase`), lọc chất lượng (thiếu ví dụ/IPA/ghi chú), sắp xếp theo trọng số, che nghĩa, copy CSV, nút sửa từng từ.
- Study Mode (flashcard): lật thẻ, 4 nút Again/Hard/Good/Easy kèm preview intervals, phím tắt `Space`, `1–4`, `Esc`, nghe phát âm, ôn trước thẻ sắp đến hạn, reset tiến độ.
- Nhập từ: Form, nạp file CSV, dán CSV, cập nhật CSV (preview diff, giữ nguyên SRS/history, backup trước khi ghi), AI Prompts; staging queue lưu localStorage, chỉ submit dòng hợp lệ + không trùng; trùng với dữ liệu hiện có thì bỏ qua.
- Server: REST API, ghi atomic có xếp hàng tuần tự, backup `data/vocab.backup-<timestamp>.json`, lỗi trả JSON.

## 3. Ràng buộc kiến trúc (BẮT BUỘC)

### 3.1. Ranh giới module ngôn ngữ

- Mỗi ngôn ngữ là một module độc lập, ví dụ `languages/en/` và `languages/zh/`.
- **Cấm** import chéo giữa các module ngôn ngữ (`en` không được import gì của `zh` và ngược lại).
- **Cấm** đặt logic riêng của một ngôn ngữ vào `shared/`, `platform/`, hay module ngôn ngữ khác.
- `shared/` chỉ chứa thuật toán SRS dùng chung. Không thêm schema, prompt, UI, hay kiểm tra nội dung ngôn ngữ vào `shared/`.
- Hạ tầng kỹ thuật trung lập (khởi động Express, static serving, helper ghi file atomic, helper tạo router) được phép đặt ở `platform/` nhưng **không được chứa logic nghiệp vụ ngôn ngữ**, và mỗi module ngôn ngữ phải tự khai báo phần riêng của mình (routes, storage path, schema, UI).

### 3.2. Storage riêng biệt

- Mỗi ngôn ngữ có file dữ liệu riêng, không dùng chung file:
  - `data/en/vocab.json`
  - `data/zh/vocab.json`
- Backup cũng tách riêng theo thư mục ngôn ngữ (`data/en/vocab.backup-*.json`, `data/zh/vocab.backup-*.json`).
- Thao tác ghi/đọc/reset/import/update của ngôn ngữ này **tuyệt đối không được chạm** file của ngôn ngữ kia.
- Dữ liệu EN hiện tại phải được di chuyển sang `data/en/vocab.json` và **giữ nguyên id, nội dung, `srs`, `history`, `extraNotes`**; không reset tiến độ người dùng.
- Server không tự gộp chung queue/stats giữa các ngôn ngữ. Mỗi ngôn ngữ có deck và SRS riêng.
- File `data/vocab.json` cũ: chỉ dùng làm nguồn migration (giữ backup), không được server mới đọc trực tiếp sau khi migrate.

### 3.3. UI/UX riêng biệt

- Mỗi ngôn ngữ có bộ giao diện riêng, tự chứa HTML/CSS/JS (ví dụ `public/en/` và `public/zh/`), được phục vụ tại đường dẫn riêng: `/en/` và `/zh/` (hoặc route tương đương có tiền tố ngôn ngữ).
- **Không bắt buộc** UI hai ngôn ngữ giống nhau. ZH cần UX phù hợp tiếng Trung (chữ Hán, pinyin, font CJK, phát âm zh-CN, cột/lọc/nhập liệu riêng). EN giữ UX hiện tại.
- Client của mỗi ngôn ngữ chỉ được import: asset của chính nó và `/shared/algorithm.js` (để tính preview interval). Không dùng chung `app.js`, `importQueue.js`, `api.js`, `speech.js`, `aiPrompts.js` giữa hai ngôn ngữ.
- Trang gốc `/` là trang chọn ngôn ngữ (hoặc redirect mặc định về `/en/`), không trộn hai ứng dụng vào một trang.
- Không làm hỏng deep-link/refresh trong từng ứng dụng ngôn ngữ.

### 3.4. Thuật toán dùng chung

- `shared/algorithm.js` giữ vai trò engine SM-2 + dynamic weight + `getStudyQueue` + `previewNextIntervals` + `initVocabCard` + `RATING` + `CARD_STATE` + `DEFAULT_CONFIG`.
- Engine phải tiếp tục **language-agnostic**: chỉ làm việc trên `card.id` và `card.srs`, không đọc/ghi các field nội dung (`word`, `meaning`, `pinyin`...). Các field nội dung phải được giữ nguyên khi card đi qua engine.
- Mọi thay đổi thuật toán (nếu có) phải là tổng quát, không thêm `if (lang === 'zh')`; nếu cần cấu hình khác theo ngôn ngữ (ví dụ `newPerDay`) thì truyền qua `config` do module ngôn ngữ quyết định.
- `scripts/test-srs.js` và các test thuật toán phải tiếp tục pass; bổ sung test khẳng định engine không mutate/không phụ thuộc field nội dung.

## 4. Kiến trúc đích (gợi ý, team có thể tinh chỉnh miễn giữ ràng buộc mục 3)

```text
shared/
  algorithm.js                  # DUY NHẤT logic dùng chung
  algorithm.test.js (hoặc scripts/test-srs.js giữ nguyên)

platform/
  server.js                     # Express bootstrap, mount các language module + static
  atomicJsonStore.js            # helper đọc/ghi atomic + backup cho một đường dẫn (không chứa logic ngôn ngữ)
  routerHelpers.js              # helper bọc async handler, parse query chung nếu cần

languages/
  en/
    routes.js                   # /api/en/vocab...
    controller.js
    schema.js                   # validate/normalize/CSV import-export/update của EN
    sampleCsv.js
    tests/                      # test-import, test-update, test-controller riêng EN
    web/                        # index.html, app.js, api.js, importQueue.js, speech.js, aiPrompts.js, style.css
    data/                       # hoặc data/en/ — chốt một convention duy nhất
  zh/
    routes.js                   # /api/zh/vocab...
    controller.js
    schema.js                   # schema tiếng Trung riêng
    sampleCsv.js
    tests/
    web/                        # UI/UX riêng cho tiếng Trung
    aiPrompts.js
    speech.js

data/
  en/vocab.json
  zh/vocab.json
```

Lưu ý: có thể giữ đường dẫn `public/` cho web assets nếu muốn (`public/en`, `public/zh`), miễn mỗi ngôn ngữ tự chứa và không chia sẻ code UI.

## 5. Yêu cầu chi tiết từng module

### 5.1. Module English (EN)

- Chức năng ngang bằng bản hiện tại (xem mục 2).
- Schema nội dung giữ nguyên: `word, pos, ipa, meaning, example, sub` (CSV header 6 cột như cũ), thêm `id` cho CSV cập nhật.
- API tương đương hiện tại nhưng đặt dưới namespace riêng: `/api/en/vocab` (GET list, GET `/queue`, POST `/reset`, POST `/batch`, PATCH `/batch`, POST `/:id/review`).
- Chuyển `data/vocab.json` hiện có sang `data/en/vocab.json`; giữ nguyên 99 từ + tiến độ SRS + `extraNotes`.
- Script migration phải idempotent, có backup trước khi di chuyển/ghi đè.
- `legacy/` không cần sửa; nếu cần migrate lại từ legacy thì vẫn phải giữ được SRS hiện có.

### 5.2. Module Chinese (ZH)

**Giả định phạm vi MVP** (team ghi rõ trong README nếu đổi):

- Người dùng là người Việt học tiếng Trung → UI tiếng Việt, nghĩa tiếng Việt; chữ Hán **giản thể** (`zh-CN`) làm mặc định.
- Học từ vựng theo mô hình SRS giống EN (nhiều từ/cụm từ, không phải học câu dài/hội thoại).

**Schema nội dung đề xuất** (bắt buộc chốt và ghi tài liệu trước khi code):

```text
id            # khóa duy nhất trong deck ZH
word          # chữ Hán (giản thể), normalize Unicode NFC/NFKC, không lowercasing
pinyin        # pinyin có dấu thanh, ví dụ "xué xí"
pos           # mở rộng: noun, verb, adj, adv, particle, classifier, idiom, phrase...
meaning       # nghĩa tiếng Việt
example       # câu ví dụ tiếng Trung
examplePinyin # (tùy chọn) pinyin câu ví dụ
sub           # ghi chú/từ cùng họ/trái nghĩa
srs           # object theo contract shared/algorithm.js
```

Yêu cầu bắt buộc:

- Validate: bắt buộc `word`, `pos`, `pinyin`, `meaning`; báo lỗi rõ ràng bằng tiếng Việt; không chấp nhận ký tự rỗng/whitespace.
- Chống trùng từ trong deck ZH dùng khóa chuẩn hóa Unicode (không dùng `toLowerCase` là đủ); xử lý thống nhất toàn bộ luồng: form, CSV, queue, API batch, update plan.
- **Storage**: `data/zh/vocab.json`, backup riêng, atomic write như EN, xử lý file chưa tồn tại (khởi tạo deck rỗng hợp lệ).
- **API**: `/api/zh/vocab` với cùng bộ endpoint chức năng: list, queue, review, reset, import batch, update batch. Response/errors JSON như EN, nhưng schema và validation dùng của ZH. Không dùng endpoint chung kiểu `/api/vocab` cho cả hai.
- **UI/UX ZH** (khác EN ở chỗ cần thiết):
  - Bảng từ: cột Hán tự, Pinyin (thay IPA), Nghĩa, Ví dụ, Trạng thái, Trọng số; tìm kiếm theo Hán tự / pinyin / nghĩa / ví dụ (cân nhắc không dấu pinyin là nice-to-have, ghi rõ có làm hay không); lọc theo POS phù hợp ZH; lọc chất lượng phù hợp (thiếu ví dụ, thiếu pinyin, thiếu ghi chú).
  - Study Mode: flashcard hiển thị chữ Hán lớn (font CJK), pinyin (có thể ẩn/hiện tùy thiết kế), mặt sau nghĩa + ví dụ (+ pinyin câu ví dụ nếu có); preview interval, phím tắt, reset, ôn trước như EN.
  - Phát âm: Web Speech `zh-CN` (hoặc chọn voice zh khả dụng), xử lý trường hợp trình duyệt không có voice tiếng Trung một cách rõ ràng; nút nghe phát âm ở bảng và flashcard.
  - Nhập/cập nhật: Form trường riêng ZH, CSV riêng ZH, cập nhật CSV riêng ZH (giữ nguyên SRS/history khi sửa nội dung), staging queue riêng ZH (localStorage key riêng, không đụng queue EN), nút tải CSV mẫu ZH, AI prompts riêng ZH (yêu cầu AI trả đúng header ZH và nghĩa tiếng Việt).
  - CSS/font: thêm font stack hỗ trợ CJK (ví dụ Noto Sans SC hoặc system CJK), đảm bảo hiển thị đúng dấu pinyin và chữ Hán; không làm vỡ style chung của EN (vì CSS tách riêng).
  - Dữ liệu khởi tạo: deck ZH có thể rỗng + workflow thêm từ/CSV; hoặc seed vài từ mẫu hợp lệ để demo (ghi rõ trong README). Không bắt buộc phải có đủ 99 từ.
- **Tests ZH**: validate schema, parse/import CSV ZH, update plan giữ SRS, duplicate detection Unicode, API isolation, và ít nhất một luồng review end-to-end (có thể headless test controller/service không cần browser).

### 5.3. Phạm vi không làm trong đợt này (Non-goals)

- Không xây hệ thống tài khoản/multi-user, không thêm database.
- Không làm bài kiểm tra viết tay/HSK structured course/sentence mining.
- Không bắt buộc hỗ trợ traditional Chinese (`zh-TW`) hay đa accent ở MVP; nếu làm thì phải là cấu hình riêng trong module ZH, không ảnh hưởng EN.
- Không dịch UI tổng thể sang tiếng Trung/tiếng Anh trong đợt này (UI hiện hành tiếng Việt; ZH dùng UI tiếng Việt phù hợp nội dung Trung).
- Không refactor `legacy/`.

## 6. Kế hoạch dữ liệu & migration

1. Trước khi sửa code: backup toàn bộ `data/vocab.json` và xác nhận số lượng từ/tiến độ SRS.
2. Tách dữ liệu:
   - `data/en/vocab.json` = nội dung hiện tại (có thể cập nhật `meta.source`/ghi chú migration).
   - `data/zh/vocab.json` = deck ZH (rỗng hoặc seed), đúng format `meta/words/extraNotes` hoặc format thống nhất do team chốt.
3. Cung cấp script `npm run migrate:split` (hoặc tương đương) idempotent: chạy lại không làm mất dữ liệu; không ghi đè file đích đã có dữ liệu mới hơn.
4. Cập nhật README: cấu trúc mới, cách chạy, đường dẫn UI từng ngôn ngữ, API từng ngôn ngữ, cách thêm ngôn ngữ thứ 3 trong tương lai.

## 7. Tiêu chí nghiệm thu (Definition of Done)

Team chỉ bàn giao khi tất cả mục sau được kiểm chứng (ghi lại lệnh test + kết quả):

**Kiến trúc**
- [ ] `shared/` chỉ còn thuật toán SRS (và test của nó); không có logic/schema/UI ngôn ngữ trong `shared/` hay `platform/`.
- [ ] Không có import chéo giữa module EN và ZH (kiểm tra bằng grep/script).
- [ ] Không còn file UI/API/schema dùng chung cho nội dung từ vựng giữa EN và ZH.
- [ ] `shared/algorithm.js` vẫn language-agnostic; test thuật toán pass.

**Storage & API**
- [ ] EN đọc/ghi `data/en/vocab.json`, ZH đọc/ghi `data/zh/vocab.json`; backup tách thư mục.
- [ ] Thao tác (review, import, update, reset) trên ZH không làm đổi byte/nội dung file EN; và ngược lại (có test chứng minh).
- [ ] Migration giữ nguyên 99 từ EN, toàn bộ `srs`/`history`/`extraNotes`; chạy lại migration không mất dữ liệu.
- [ ] API `/api/en/vocab/...` và `/api/zh/vocab/...` hoạt động độc lập, trả JSON lỗi đúng chuẩn; endpoint không tồn tại trả 404 JSON.

**EN parity**
- [ ] Toàn bộ tính năng EN ở mục 2 hoạt động lại bình thường qua `/en/` (table, filter, search, study, speech en-US, import/update/queue, reset, copy CSV).
- [ ] Test hiện có (`test:srs`, `test:import`, `test:update`) pass hoặc được chuyển đúng vào module EN với coverage tương đương.

**ZH end-to-end**
- [ ] Truy cập `/zh/` mở ứng dụng ZH riêng; `/` cho chọn ngôn ngữ / điều hướng rõ ràng.
- [ ] Thêm từ ZH bằng form/CSV/dán/CSV cập nhật hoạt động; dữ liệu sai bị chặn với thông báo tiếng Việt dễ hiểu; từ trùng bị phát hiện.
- [ ] Học thẻ ZH: lật thẻ, chấm 1–4, preview interval đúng nhờ `shared/algorithm.js`, lưu bền vào `data/zh/vocab.json`, refresh vẫn giữ tiến độ.
- [ ] Phát âm ZH dùng `zh-CN` (hoặc fallback có thông báo); hiển thị chữ Hán/pinyin đẹp, không lỗi font trên trình duyệt phổ biến.
- [ ] AI prompts ZH xuất CSV đúng header ZH; tải CSV mẫu ZH import được ngay.
- [ ] Có test tự động cho schema/import/update/duplicate/API ZH và hướng dẫn chạy test trong README.

**Chất lượng chung**
- [ ] Không phá vỡ backward compatibility của dữ liệu EN.
- [ ] Code style nhất quán hiện có (ES modules, comment tiếng Việt ngắn gọn, không thêm dependency nặng nếu không cần).
- [ ] README cập nhật đầy đủ; có ghi rõ các quyết định thiết kế (schema ZH, giản thể, phạm vi pinyin, font, migration).

## 8. Rủi ro & điểm cần chốt sớm

1. **Chữ Hán giản thể vs phồn thể**: chốt giản thể mặc định; nếu cần cả hai, thiết kế trường/chuẩn hóa ngay từ đầu nhưng vẫn nằm trong module ZH.
2. **Pinyin & dấu thanh**: chuẩn hóa Unicode, nhập liệu NFC; tránh so trùng sai do tổ hợp dấu.
3. **Ví dụ có cần pinyin câu ví dụ?** Nếu có, thêm trường `examplePinyin` vào schema/CSV/UI/AI prompt ZH ngay từ đầu để tránh sửa schema lần hai.
4. **Web Speech tiếng Trung**: một số trình duyệt/OS không có voice `zh-CN`; phải có fallback message, không làm crash UI.
5. **Migration dữ liệu người dùng**: luôn backup trước, script idempotent, không xóa `data/vocab.json` gốc cho tới khi xác nhận.
6. **Mở rộng ngôn ngữ thứ 3 sau này**: cấu trúc `languages/<code>/` phải đủ rõ để thêm ngôn ngữ mới mà không sửa code EN/ZH (chỉ thêm module + mount + link chọn ngôn ngữ).

## 9. Ghi chú bàn giao

- Repo không có git; trước khi làm nên khởi tạo git hoặc sao lưu toàn bộ thư mục.
- Lệnh hiện tại: `npm start`, `npm run dev`, `npm run migrate`, `npm run test:srs`, `npm run test:import`, `npm run test:update`.
- Sau khi hoàn thành, cập nhật lại GOAL.md này bằng checklist đã tick + ghi chú quyết định thực tế (hoặc thêm `DELIVERY.md`).
