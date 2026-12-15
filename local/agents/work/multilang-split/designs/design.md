# Design — Đa ngôn ngữ (EN + ZH), dùng chung duy nhất SRS

- Work id: multilang-split
- Ngày: 2026-12-15
- Classification: Architectural
- Status: APPROVED (6 quyết định chủ dự án xác nhận ngày 2026-12-15)

## Goal

Tách ứng dụng English-only thành hệ nhiều module ngôn ngữ tách biệt: EN giữ nguyên tính năng + dữ liệu/tiến độ SRS; ZH là module tự chứa hoàn chỉnh; `shared/` chỉ còn `algorithm.js`.

## Quyết định đã chốt (chủ dự án xác nhận)

1. Deck ZH khởi tạo rỗng (`data/zh/vocab.json` rỗng hợp lệ) + sample CSV 5 từ để import thử.
2. `examplePinyin` có mặt ngay từ đầu trong schema/CSV/UI/AI prompt ZH.
3. Tìm kiếm pinyin không dấu trong MVP bằng helper thuần JS (`toTonelessPinyin`), không thêm dependency.
4. `/` là trang chọn ngôn ngữ trung lập (link `/en/`, `/zh/`); truy cập thẳng `/en/` và `/zh/` vẫn hoạt động.
5. `data/<lang>/vocab.json` gốc repo; bỏ `public/` cũ sau khi EN parity đạt (smoke/test pass + đã có backup).
6. `git init` + commit baseline trước khi sửa source.

Các quyết định thiết kế kèm theo: layout `platform/` + `languages/en|zh/` + `data/<lang>/`; schema EN browser-safe chuyển vào `languages/en/web/`; `platform/atomicJsonStore.js` dạng factory `createJsonStore({filePath, empty, normalize})`; `migrate:split` byte-copy + sha256 + backup + idempotent destination-wins; schema ZH gồm `word,pinyin,pos,meaning,example,examplePinyin,sub` + `id`/`srs`; speech `zh-CN` có fallback voice `zh` + thông báo tiếng Việt; font CJK hệ thống; Lucide vendor copy riêng cho từng ngôn ngữ.

## Chi tiết phân tích hiện trạng

Xem `local/agents/work/multilang-split/designs/2026-12-15-multilang-split-analysis.md` (báo cáo phân tích đầy đủ kèm evidence `file:line`).

Plan triển khai: `local/agents/work/multilang-split/plans/plan.md`.
