#!/usr/bin/env node
/**
 * Integration test cho API ZH end-to-end + isolation EN/ZH + asset client ZH.
 * Chỉ dùng thư mục/file tạm (os.tmpdir), không ghi data/ thật.
 */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../../src/core/server.js';

const checks = [];
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => { checks.push(`  ✓ ${name}`); })
    .catch((err) => {
      checks.push(`  ✗ ${name}\n    ${err.message}`);
      process.exitCode = 1;
    });
}

async function startApp(options = {}) {
  const app = createApp(options);
  const server = await new Promise((resolve, reject) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
    s.on('error', reject);
  });
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const close = () => new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections?.();
  });
  return { base, close };
}

async function api(base, method, url, body) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* giữ null */ }
  return { status: res.status, headers: res.headers, text, json };
}

function zhEntry(overrides = {}) {
  return {
    word: '学习',
    pinyin: 'xuéxí',
    pos: 'verb',
    meaning: 'học tập',
    example: '我在学习中文。',
    examplePinyin: 'Wǒ zài xuéxí Zhōngwén.',
    sub: '',
    ...overrides
  };
}

function enEntry(overrides = {}) {
  return {
    word: 'obtain',
    pos: 'verb',
    ipa: '/əbˈteɪn/',
    meaning: 'đạt được',
    example: 'You need to obtain a visa.',
    sub: 'acquire',
    ...overrides
  };
}

const EN_SEED = {
  meta: { version: 1, updatedAt: null },
  words: [{ id: 1, ...enEntry() }],
  extraNotes: []
};

const ZH_SEED = {
  meta: { version: 1, updatedAt: null },
  words: [{ id: 1, word: '你好', pinyin: 'nǐ hǎo', pos: 'phrase', meaning: 'xin chào', example: '', examplePinyin: '', sub: '' }],
  extraNotes: []
};

const importPattern = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;

async function run() {
  await check('zhApiEndToEnd: POST batch ZH rồi review rating 3 -> 200, srs bền vững, previews/stats đúng', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'zh-api-'));
    const zhDataFile = path.join(dir, 'vocab.json');
    const { base, close } = await startApp({
      enDataFile: path.join(dir, 'en.json'),
      zhDataFile
    });
    try {
      // File ZH chưa có -> ENOENT trả deck rỗng.
      const empty = await api(base, 'GET', '/api/zh/vocab');
      assert.equal(empty.status, 200);
      assert.deepEqual(empty.json.words, []);
      assert.equal(empty.json.stats.total, 0);
      assert.equal(typeof empty.json.serverTime, 'number');

      const batch = await api(base, 'POST', '/api/zh/vocab/batch', { words: [zhEntry()] });
      assert.equal(batch.status, 201);
      assert.equal(batch.json.addedCount, 1);
      assert.equal(batch.json.added[0].word, '学习');
      assert.equal(batch.json.added[0].id, 1);
      assert.deepEqual(batch.json.skippedDuplicates, []);
      assert.equal(batch.json.stats.total, 1);
      assert.equal(typeof batch.json.serverTime, 'number');

      const review = await api(base, 'POST', '/api/zh/vocab/1/review', { rating: 3 });
      assert.equal(review.status, 200);
      assert.ok(review.json.card?.srs, 'thiếu card.srs');
      assert.ok((review.json.card.srs.reps ?? 0) > 0, 'reps phải tăng sau review');
      assert.deepEqual(Object.keys(review.json.previews).sort(), ['1', '2', '3', '4']);
      assert.equal(review.json.stats.total, 1);
      assert.equal(typeof review.json.serverTime, 'number');

      // srs phải được ghi bền vào file tạm ZH.
      const persisted = JSON.parse(await readFile(zhDataFile, 'utf8'));
      assert.equal(persisted.words.length, 1);
      assert.ok((persisted.words[0].srs.reps ?? 0) > 0, 'srs không được ghi bền');
      assert.equal(typeof persisted.meta.updatedAt, 'string');

      const list = await api(base, 'GET', '/api/zh/vocab');
      assert.equal(list.status, 200);
      assert.equal(list.json.words.length, 1);
      assert.equal(list.json.stats.total, 1);
      assert.ok(list.json.words[0].srs?.reps > 0, 'review phải phản ánh vào list');

      // Dữ liệu ZH thiếu pinyin -> 400 lỗi tiếng Việt.
      const invalid = await api(base, 'POST', '/api/zh/vocab/batch', {
        words: [zhEntry({ pinyin: '' })]
      });
      assert.equal(invalid.status, 400);
      assert.match(String(invalid.json?.error ?? ''), /không hợp lệ/);
      assert.match(JSON.stringify(invalid.json?.details ?? []), /pinyin/);

      // Trùng từ khác khoảng trắng -> bỏ qua, không thêm mới (RF2).
      const dupe = await api(base, 'POST', '/api/zh/vocab/batch', {
        words: [zhEntry({ word: ' 学习 ' })]
      });
      assert.equal(dupe.status, 200);
      assert.equal(dupe.json.addedCount, 0);
      assert.equal(dupe.json.skippedDuplicates.length, 1);
    } finally {
      await close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  await check('enZhByteIsolation: thao tác ZH không đổi byte file EN và ngược lại', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'zh-api-isolation-'));
    const enDataFile = path.join(dir, 'en-vocab.json');
    const zhDataFile = path.join(dir, 'zh-vocab.json');
    await writeFile(enDataFile, JSON.stringify(EN_SEED, null, 2), 'utf8');
    await writeFile(zhDataFile, JSON.stringify(ZH_SEED, null, 2), 'utf8');
    const enOriginal = await readFile(enDataFile);
    const { base, close } = await startApp({ enDataFile, zhDataFile });
    try {
      // ZH: batch, review, update, reset.
      const zhBatch = await api(base, 'POST', '/api/zh/vocab/batch', { words: [zhEntry()] });
      assert.equal(zhBatch.status, 201);
      assert.deepEqual(await readFile(enDataFile), enOriginal, 'batch ZH làm đổi file EN');

      const zhId = zhBatch.json.added[0].id;
      assert.equal((await api(base, 'POST', `/api/zh/vocab/${zhId}/review`, { rating: 3 })).status, 200);
      assert.deepEqual(await readFile(enDataFile), enOriginal, 'review ZH làm đổi file EN');

      const zhPatch = await api(base, 'PATCH', '/api/zh/vocab/batch', {
        words: [zhEntry({ id: zhId, meaning: 'học hành' })]
      });
      assert.equal(zhPatch.status, 200);
      assert.equal(zhPatch.json.updatedCount, 1);
      assert.deepEqual(await readFile(enDataFile), enOriginal, 'update ZH làm đổi file EN');

      assert.equal((await api(base, 'POST', '/api/zh/vocab/reset')).status, 200);
      assert.deepEqual(await readFile(enDataFile), enOriginal, 'reset ZH làm đổi file EN');

      const zhChanged = await readFile(zhDataFile);
      assert.notDeepEqual(zhChanged, Buffer.from(JSON.stringify(ZH_SEED, null, 2), 'utf8'), 'file ZH phải được ghi');

      // EN: review, batch, update, reset.
      assert.equal((await api(base, 'POST', '/api/en/vocab/1/review', { rating: 3 })).status, 200);
      assert.deepEqual(await readFile(zhDataFile), zhChanged, 'review EN làm đổi file ZH');

      const enBatch = await api(base, 'POST', '/api/en/vocab/batch', {
        words: [enEntry({ word: 'extra', meaning: 'thêm' })]
      });
      assert.equal(enBatch.status, 201);
      const enExtraId = enBatch.json.added[0].id;
      assert.deepEqual(await readFile(zhDataFile), zhChanged, 'batch EN làm đổi file ZH');

      const enPatch = await api(base, 'PATCH', '/api/en/vocab/batch', {
        words: [enEntry({ id: enExtraId, word: 'extra', meaning: 'thêm nữa' })]
      });
      assert.equal(enPatch.status, 200);
      assert.equal(enPatch.json.updatedCount, 1);
      assert.deepEqual(await readFile(zhDataFile), zhChanged, 'update EN làm đổi file ZH');

      assert.equal((await api(base, 'POST', '/api/en/vocab/reset')).status, 200);
      assert.deepEqual(await readFile(zhDataFile), zhChanged, 'reset EN làm đổi file ZH');
    } finally {
      await close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  await check('clientAssetsIsolation: HTML/JS ZH chỉ dùng asset của mình + /shared/algorithm.js', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'zh-api-assets-'));
    const { base, close } = await startApp({
      enDataFile: path.join(dir, 'en.json'),
      zhDataFile: path.join(dir, 'zh.json')
    });
    try {
      const zhRes = await fetch(base + '/zh/');
      assert.equal(zhRes.status, 200, '/zh/ phải trả 200');
      const zhHtml = await zhRes.text();
      assert.ok(zhHtml.includes('href="./style.css"'));
      assert.ok(zhHtml.includes('src="./vendor/lucide.min.js"'));
      assert.ok(zhHtml.includes('src="./app.js"'));
      assert.equal(zhHtml.includes('/api/en'), false);
      assert.equal(zhHtml.includes('/en/'), false);
      assert.equal(zhHtml.includes('/shared/vocabImport.js'), false);
      assert.equal(zhHtml.includes('/shared/vocabUpdate.js'), false);

      for (const file of ['app.js', 'api.js', 'importQueue.js', 'speech.js', 'aiPrompts.js', 'icons.js', 'style.css', 'vendor/lucide.min.js', 'dto/schema.js', 'dto/sampleCsv.js']) {
        const res = await fetch(base + `/zh/${file}`);
        assert.equal(res.status, 200, `/zh/${file} phải trả 200`);
        if (!file.endsWith('.js') || file.startsWith('vendor/')) continue;
        const content = await res.text();
        for (const token of ['/shared/vocabImport.js', '/shared/vocabUpdate.js', '/api/en', '/en/', 'public/']) {
          assert.equal(content.includes(token), false, `${file} không được chứa ${token}`);
        }
        for (const match of content.matchAll(importPattern)) {
          const specifier = match[1];
          assert.ok(
            specifier === '/shared/algorithm.js' || specifier.startsWith('./'),
            `${file} import vượt module ZH: ${specifier}`
          );
        }
      }

      const zhApp = await (await fetch(base + '/zh/app.js')).text();
      assert.ok(zhApp.includes("from '/shared/algorithm.js'"));
      assert.ok(zhApp.includes("from './dto/schema.js'"));

      const zhApi = await (await fetch(base + '/zh/api.js')).text();
      assert.ok(zhApi.includes("'/api/zh/vocab'"));
      assert.equal(zhApi.includes('/api/en/vocab'), false);
    } finally {
      await close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  console.log('ZH API integration test suite:');
  console.log(checks.join('\n'));
  if (process.exitCode) {
    console.error('\n✗ Có test thất bại');
  } else {
    console.log('\n✓ Tất cả test API ZH đã qua');
  }
}

await run();
