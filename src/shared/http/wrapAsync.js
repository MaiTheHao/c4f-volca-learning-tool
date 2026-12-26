// Bọc handler async, chuyển lỗi sang next của Express.
export function wrapAsync(handler) {
  return (req, res, next) => {
    try {
      return Promise.resolve(handler(req, res, next)).catch(next);
    } catch (err) {
      next(err);
      return undefined;
    }
  };
}
