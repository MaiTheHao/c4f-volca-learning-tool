# Vocab SRS v1.0.0 — Học từ vựng đa ngôn ngữ (EN + ZH)

**Release date:** 2026-12-26

## Body

Phiên bản đầu tiên của **Vocab SRS** — ứng dụng học từ vựng chạy cục bộ với ôn tập ngắt quãng (SM-2 + dynamic weight), hỗ trợ song song hai không gian học **Tiếng Anh** và **Tiếng Trung**.

### Điểm nổi bật

- **Đa ngôn ngữ EN + ZH:** Hai deck tách biệt hoàn toàn (`data/en/`, `data/zh/`), có màn hình chọn ngôn ngữ, dữ liệu và tiến độ SRS độc lập theo từng ngôn ngữ.
- **Kiến trúc modular:** Mã nguồn được tổ chức lại thành `src/core`, `src/shared` và `src/modules/vocab` (controller API/view, service, dao, dto); có script migration `npm run migrate:split` để tách dữ liệu cũ `data/vocab.json` sang `data/en/vocab.json`.
- **Nhập/cập nhật CSV linh hoạt:** Parse CSV EN/ZH, chống trùng, preview diff và giữ nguyên tiến độ SRS khi cập nhật nội dung từ đã có.
- **Prompt AI mở rộng:** Bộ prompt mẫu EN/ZH cập nhật quy tắc `sub` 3 phần `Family / Syn / Ant`, thêm quy tắc từng cột và ví dụ chuẩn cho việc sinh CSV.
- **Docker:** Bổ sung `Dockerfile` và `.dockerignore`, hỗ trợ chạy bằng `docker build` + `docker run` với volume dữ liệu bền vững.
- **Kiểm thử:** Bổ sung test suite cho EN, ZH, kiến trúc module, migration split và lưu trữ JSON atomic.
- **Giấy phép:** Phát hành theo MIT License (`LICENSE.txt`).
