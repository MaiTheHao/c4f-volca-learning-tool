# Vocab SRS

Ứng dụng học từ vựng **tiếng Anh** và **tiếng Trung** gọn nhẹ, chạy trực tiếp trên trình duyệt. Giúp bạn ghi nhớ từ vựng lâu dài mà không cần cài đặt phức tạp hay tạo tài khoản.

## Điểm nổi bật

- **Học song song 2 ngôn ngữ:** Tách biệt hoàn toàn không gian học cho **Tiếng Anh** và **Tiếng Trung**, dễ dàng chuyển đổi ngay tại màn hình chính.
- **Nhắc ôn tập thông minh:** Hệ thống tự động tính toán thời điểm "vàng" sắp quên để nhắc bạn ôn lại từ vựng (lặp lại ngắt quãng), giúp nhớ lâu mà không tốn nhiều thời gian.
- **Thêm từ vựng linh hoạt:** Nhập nhanh từng từ trực tiếp trên giao diện, hoặc thêm hàng loạt bằng cách dán nội dung / tải lên file Excel (CSV). Khi cập nhật nghĩa hoặc ví dụ của từ cũ, tiến độ học trước đó vẫn được giữ nguyên.
- **Luyện nghe phát âm chuẩn:** Tích hợp sẵn tính năng đọc phát âm tự động bằng giọng bản xứ ngay trên thẻ học.
- **Dữ liệu hoàn toàn thuộc về bạn:** Toàn bộ từ vựng và lịch sử học được lưu gọn nhẹ ngay trên máy tính cá nhân, không phụ thuộc vào mạng internet hay máy chủ bên ngoài.

## Hướng dẫn cài đặt và sử dụng

### Cách 1: Chạy bằng Docker image từ Docker Hub (Ưu tiên — nhanh nhất)

Nếu máy tính đã có Docker, bạn có thể chạy ứng dụng ngay bằng image có sẵn trên Docker Hub mà không cần tải mã nguồn hay build:

```bash
IMAGE="c4fdocker/volca-learning:${TAG:-latest}"
docker run -d --name volca-learning -p 3000:3000 -v volca_data:/app/data "$IMAGE"
```

Sau khi container khởi động, hãy mở trình duyệt web và truy cập địa chỉ: **`http://127.0.0.1:3000`**

_(Mặc định dùng tag `latest`. Để dùng phiên bản cụ thể, hãy đặt biến `TAG` trước khi chạy, ví dụ: `export TAG=1.0.0`.)_

_(Volume `volca_data` giúp tự động giữ lại toàn bộ từ vựng và tiến độ học kể cả khi cập nhật hoặc khởi động lại container)._

### Cách 2: Chạy trực tiếp trên máy tính

Bạn chỉ cần cài đặt sẵn [Node.js](https://nodejs.org/) (phiên bản 18 trở lên) trên máy, sau đó mở Terminal (hoặc Command Prompt) tại thư mục chứa ứng dụng và chạy:

```bash
npm install
npm start
```

Sau khi màn hình báo khởi động thành công, hãy mở trình duyệt web và truy cập địa chỉ: **`http://127.0.0.1:3000`**

_(Tùy chọn nâng cao: Bạn có thể đổi cổng kết nối mặc định thông qua biến `PORT` hoặc địa chỉ `HOST`)._

### Cách 3: Tự build Docker image từ mã nguồn

Nếu bạn muốn tự đóng gói ứng dụng từ mã nguồn, hãy chạy:

```bash
docker build -t volca-learning-tool .
docker run -d -p 3000:3000 -v volca_data:/app/data volca-learning-tool
```

_(Lệnh trên giúp tự động sao lưu toàn bộ từ vựng và tiến độ học của bạn kể cả khi cập nhật hoặc khởi động lại ứng dụng)._

## Sao lưu dữ liệu học tập

Toàn bộ danh sách từ vựng và lịch sử ôn tập của bạn được lưu trữ trong thư mục **`data/`**. Để chuyển dữ liệu sang máy tính khác hoặc sao lưu dự phòng, bạn chỉ cần sao chép thư mục này.

## Giấy phép

Phát hành theo giấy phép [MIT License](LICENSE.txt) — hoàn toàn miễn phí cho mục đích học tập, cá nhân và thương mại.