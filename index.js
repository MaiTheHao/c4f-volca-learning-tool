import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './src/core/server.js';

export { createApp };

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const PORT = Number(process.env.PORT ?? 3000);
  const HOST = process.env.HOST ?? '127.0.0.1';
  createApp().listen(PORT, HOST, () => {
    console.log(`Vocab SRS đa ngôn ngữ đang chạy tại http://${HOST}:${PORT}`);
  });
}
