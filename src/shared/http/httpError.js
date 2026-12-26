// Lỗi HTTP có status và payload chi tiết tùy chọn cho tầng core xử lý.
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    if (details !== undefined) this.details = details;
  }
}
