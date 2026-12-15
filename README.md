# Vocab SRS App

Ứng dụng học từ vựng IELTS 99 từ, migration từ file `index.html` tĩnh sang **Express.js + JSON storage + Anki SM-2 engine**.

## Chạy nhanh

```bash
npm install
npm run migrate   # (tuỳ chọn) tạo lại data/vocab.json từ legacy/index.html
npm start         # http://127.0.0.1:3000
```

Biến môi trường: `PORT` (mặc định `3000`), `HOST` (mặc định `127.0.0.1`).

```bash
npm run test:srs     # kiểm thử engine SRS + dữ liệu (headless)
npm run test:import  # kiểm thử parser CSV + schema từ vựng
npm run test:update  # kiểm thử kế hoạch cập nhật + giữ nguyên SRS
```

## Cấu trúc

```text
data/vocab.json                 # 99 từ + srs + extraNotes (database JSON)
shared/algorithm.js             # Engine SM-2 + weight (dùng chung server & client)
shared/vocabImport.js           # parser/validator CSV + builder CSV
shared/vocabUpdate.js           # lập kế hoạch + áp dụng cập nhật từ đã có
src/server.js                   # Express entry point
src/routes/vocabRoutes.js       # REST endpoints
src/controllers/vocabController.js
src/services/storageService.js  # đọc/ghi atomic, ghi tuần tự, backup
public/index.html               # Table view + Study Mode + Import/Update
public/css/style.css
public/js/app.js                # UI controller, study session, update preview
public/js/api.js                # fetch client
public/js/speech.js             # Web Speech API
public/js/icons.js              # cầu nối Lucide: icon() + renderIcons()
public/vendor/lucide.min.js     # Lucide UMD vendored (không phụ thuộc CDN)
scripts/migrate.js              # legacy/index.html -> data/vocab.json
scripts/test-srs.js             # test engine + dữ liệu
scripts/test-import.js          # test parser CSV
scripts/test-update.js          # test cập nhật từ đã có
legacy/                         # bản gốc index.html + algothirm.js
```

## API

| Method | Endpoint | Mô tả |
| --- | --- | --- |
| `GET` | `/api/vocab` | Danh sách từ + `weight` tính lại theo thời gian thực, `stats` |
| `GET` | `/api/vocab/queue?limit=50&includeAhead=true` | Hàng đợi ưu tiên (learning đến giờ → review đến hạn xen từ mới) |
| `POST` | `/api/vocab/:id/review` | Body `{ "rating": 1..4 }` (Again/Hard/Good/Easy) → lưu và trả card mới |
| `POST` | `/api/vocab/batch` | Thêm hàng loạt từ mới từ staging queue |
| `PATCH` | `/api/vocab/batch` | Body `{ "words": [{ "id": 66, "word": "...", "pos": "...", "ipa": "...", "meaning": "...", "example": "...", "sub": "..." }] }` → cập nhật từ đã có; giữ nguyên `srs`/`history`, backup trước khi ghi |
| `POST` | `/api/vocab/reset` | Đặt toàn bộ `srs` về trạng thái `new` |

`rating`: `1 = Again`, `2 = Hard`, `3 = Good`, `4 = Easy`.

Mỗi response review trả kèm `previews` (`{1:'1m',2:'6m',3:'10m',4:'4d'}`) để hiển thị nhãn thời gian.

## Ghi chú thiết kế

- **Một nguồn logic duy nhất:** frontend import trực tiếp `/shared/algorithm.js` để tính nhãn `previewNextIntervals()` — không chép lại công thức.
- **Đa loại từ:** `pos` vẫn là string để tương thích dữ liệu cũ; từ nhiều loại lưu canonical dạng `noun,adj,adv`, nhập CSV có thể dùng `adj|noun` hoặc `"adj,noun"`.
- **Queue nhập từ:** chip thống kê vừa là bộ lọc trạng thái (tất cả / sẵn sàng / trùng / lỗi) vừa cập nhật số lượng; nút Copy CSV xuất đúng các dòng đang lọc để sửa rồi paste lại.
- **Cập nhật từ đã có:** bảng chính có bộ lọc chất lượng (thiếu ví dụ / IPA / ghi chú) và nút Copy CSV kèm `id`; tab **Cập nhật CSV** parse, preview diff và chỉ gửi các dòng thay đổi. Server giữ nguyên `srs`/`history`, tự backup `data/vocab.backup-<timestamp>.json` trước khi ghi. Nút bút chì ở mỗi dòng mở nhanh CSV của riêng từ đó.
- **Icon đồng bộ:** toàn bộ icon dùng Lucide; HTML tĩnh khai báo `<i data-lucide="...">`, JS render động dùng `icon()` rồi gọi `renderIcons(root)`. Asset vendored trong `public/vendor/` để chạy offline, không phụ thuộc CDN.
- **Ghi atomic:** `storageService` ghi file tạm rồi `rename`, tránh hỏng JSON khi tiến trình dừng giữa chừng; các lần ghi được xếp hàng tuần tự.
- **Migration idempotent:** chạy lại `npm run migrate` sẽ giữ tiến độ `srs` cũ theo `id`.
- **`newPerDay = 20`** (mặc định trong `DEFAULT_CONFIG`): mỗi ngày mở tối đa 20 thẻ mới, nên badge có thể hiển thị `20 đến hạn` dù còn nhiều từ chưa học. Đổi trong `shared/algorithm.js` nếu muốn mở toàn bộ 99 từ/ngày.
- **Weight 1–100** chỉ dùng để xếp thứ tự ưu tiên và hiển thị, không thay đổi lịch ôn.

## Phím tắt Study Mode

`Space` lật thẻ · `1`–`4` đánh giá Again/Hard/Good/Easy · `Esc` đóng.
