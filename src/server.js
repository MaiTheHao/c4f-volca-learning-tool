import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vocabRoutes from './routes/vocabRoutes.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SHARED_DIR = path.join(ROOT, 'shared');

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '127.0.0.1';

const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Frontend assets + thuật toán dùng chung cho client (ES module).
app.use(express.static(PUBLIC_DIR));
app.use('/shared', express.static(SHARED_DIR, { index: false }));

app.use('/api/vocab', vocabRoutes);

app.get('/', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint không tồn tại' });
});

// Error handler cuối cùng: luôn trả JSON cho client.
app.use((err, _req, res, _next) => {
  console.error('[server]', err);
  res.status(err.status ?? 500).json({ error: err.message ?? 'Lỗi máy chủ' });
});

app.listen(PORT, HOST, () => {
  console.log(`Vocab SRS server đang chạy tại http://${HOST}:${PORT}`);
});
