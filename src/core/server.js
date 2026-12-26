import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createModule as createVocabModule } from '../modules/vocab/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Ghép app Express trung lập: picker + hai module ngôn ngữ tách biệt.
export function createApp({
  enDataFile = path.join(ROOT, 'data/en/vocab.json'),
  zhDataFile = path.join(ROOT, 'data/zh/vocab.json'),
  enWebDir = path.join(ROOT, 'src/modules/vocab/controller/view/en'),
  zhWebDir = path.join(ROOT, 'src/modules/vocab/controller/view/zh'),
  enDtoDir = path.join(ROOT, 'src/modules/vocab/dto/en'),
  zhDtoDir = path.join(ROOT, 'src/modules/vocab/dto/zh'),
  sharedDir = path.join(ROOT, 'src/shared'),
  pickerFile = path.join(ROOT, 'src/core/public/index.html')
} = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // API riêng từng ngôn ngữ, mỗi module giữ store/file riêng.
  const enModule = createVocabModule({ lang: 'en', dataFile: enDataFile });
  const zhModule = createVocabModule({ lang: 'zh', dataFile: zhDataFile });
  app.use('/api/en/vocab', enModule.router);
  app.use('/api/zh/vocab', zhModule.router);

  // Mọi /api/* không khớp trả JSON lỗi tiếng Việt.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint không tồn tại' });
  });

  // Trang chọn ngôn ngữ tại /.
  app.get('/', (_req, res) => {
    res.sendFile(pickerFile);
  });

  // Chuẩn hóa URL không có dấu / cuối về dạng có dấu / (chỉ khớp chính xác).
  app.get(/^\/en$/, (_req, res) => res.redirect(302, '/en/'));
  app.get(/^\/zh$/, (_req, res) => res.redirect(302, '/zh/'));

  // DTO pure-JS dùng chung cho server và client của từng module.
  app.use('/en/dto', express.static(enDtoDir));
  app.use('/zh/dto', express.static(zhDtoDir));

  // Asset tĩnh của từng SPA.
  app.use('/en', express.static(enWebDir, { index: 'index.html' }));
  app.use('/zh', express.static(zhWebDir, { index: 'index.html' }));

  // Deep-link/refresh trong SPA (đường dẫn không có phần mở rộng file) -> index.html.
  const spaFallback = (webDir) => (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (path.extname(req.path)) return next();
    return res.sendFile(path.join(webDir, 'index.html'));
  };
  app.use('/en', spaFallback(enWebDir));
  app.use('/zh', spaFallback(zhWebDir));

  // Chỉ chia sẻ duy nhất shared/algorithm.js; không lộ các file shared khác.
  app.get('/shared/algorithm.js', (_req, res) => {
    res.sendFile(path.join(sharedDir, 'algorithm.js'));
  });
  app.use('/shared', (_req, res) => {
    res.status(404).json({ error: 'Tài nguyên dùng chung không tồn tại' });
  });

  // Error handler cuối cùng: luôn trả JSON {error} cho client.
  app.use((err, _req, res, _next) => {
    console.error('[server]', err);
    const status = err.status ?? err.statusCode ?? 500;
    const payload = { error: err.message ?? 'Lỗi máy chủ' };
    if (err.details !== undefined) payload.details = err.details;
    res.status(status).json(payload);
  });

  return app;
}
