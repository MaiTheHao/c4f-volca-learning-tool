#!/usr/bin/env node
/**
 * Integration test cho platform server: routes/picker, API EN parity,
 * isolation byte-for-byte EN/ZH và ranh giới asset client.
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

async function readJson(res) {
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* giữ null */ }
  return { status: res.status, headers: res.headers, text, json };
}

async function api(base, method, url, body) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  return readJson(res);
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

function zhEntry(overrides = {}) {
  return {
    word: '你好',
    pinyin: 'nǐ hǎo',
    pos: 'phrase',
    meaning: 'xin chào',
    example: '你好！',
    examplePinyin: 'Nǐ hǎo!',
    sub: '',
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
  words: [{ id: 1, word: '学习', pinyin: 'xuéxí', pos: 'verb', meaning: 'học tập', example: '', examplePinyin: '', sub: '' }],
  extraNotes: []
};

const importPattern = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;

async function assertImportsIsolated(base, jsPath, ownPrefix) {
  const res = await fetch(base + jsPath);
  assert.equal(res.status, 200, `${jsPath} phải trả 200`);
  const content = await res.text();
  const forbidden = ownPrefix === '/en/'
    ? ['/shared/vocabImport.js', '/shared/vocabUpdate.js', '/api/zh', '/zh/']
    : ['/shared/vocabImport.js', '/shared/vocabUpdate.js', '/api/en', '/en/', 'public/'];
  for (const token of forbidden) {
    assert.equal(content.includes(token), false, `${jsPath} không được chứa ${token}`);
  }
  for (const match of content.matchAll(importPattern)) {
    const specifier = match[1];
    assert.ok(
      specifier === '/shared/algorithm.js' || specifier.startsWith('./') || specifier.startsWith(ownPrefix),
      `${jsPath} import không hợp lệ: ${specifier}`
    );
  }
}

async function run() {
  await check('platformRoutesAndPicker: picker, static EN/ZH, redirect, shared/algorithm.js, API 404 JSON', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'platform-routes-'));
    const { base, close } = await startApp({
      enDataFile: path.join(dir, 'en.json'),
      zhDataFile: path.join(dir, 'zh.json')
    });
    try {
      const picker = await fetch(base + '/');
      const pickerText = await picker.text();
      assert.equal(picker.status, 200, '/ phải trả 200');
      assert.match(picker.headers.get('content-type') ?? '', /text\/html/);
      assert.ok(pickerText.includes('href="/en/"'), 'picker phải có link /en/');
      assert.ok(pickerText.includes('href="/zh/"'), 'picker phải có link /zh/');
      assert.equal(pickerText.includes('/api/'), false, 'picker không được trộn app/API');

      const en = await fetch(base + '/en/');
      assert.equal(en.status, 200, '/en/ phải trả 200');
      const enText = await en.text();
      assert.match(enText, /IELTS Vocabulary/);
      assert.equal(en.headers.get('x-powered-by'), null, 'phải tắt x-powered-by');

      const zh = await fetch(base + '/zh/');
      assert.equal(zh.status, 200, '/zh/ phải trả 200');
      const zhText = await zh.text();
      assert.ok(zhText.includes('Hán ngữ'), 'index ZH phải là trang ZH');

      for (const [url, target] of [['/en', '/en/'], ['/zh', '/zh/']]) {
        const res = await fetch(base + url, { redirect: 'manual' });
        assert.ok([301, 302].includes(res.status), `${url} phải redirect 301/302`);
        assert.equal(res.headers.get('location'), target, `${url} phải redirect tới ${target}`);
      }

      const algo = await fetch(base + '/shared/algorithm.js');
      assert.equal(algo.status, 200, '/shared/algorithm.js phải trả 200');
      const algoText = await algo.text();
      assert.ok(algoText.includes('export function initVocabCard'), 'algorithm.js phải là module thật');

      for (const hidden of ['/shared/vocabImport.js', '/shared/vocabUpdate.js']) {
        const res = await api(base, 'GET', hidden);
        assert.notEqual(res.status, 200, `${hidden} không được phục vụ`);
        assert.equal(res.status, 404, `${hidden} phải trả 404`);
        assert.ok(res.json?.error, `${hidden} phải trả JSON {error}`);
      }

      const missingApi = await api(base, 'GET', '/api/khong-ton-tai');
      assert.equal(missingApi.status, 404, '/api/* lạ phải trả 404');
      assert.match(String(missingApi.json?.error ?? ''), /không tồn tại/);

      // Deep-link trong SPA trả index.html để refresh hoạt động.
      const deep = await fetch(base + '/en/khong-ton-tai');
      assert.equal(deep.status, 200, 'deep-link /en/* phải fallback về index.html');
      assert.match(await deep.text(), /IELTS Vocabulary/);
    } finally {
      await close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  await check('enApiParity: list/queue/batch/update/reset/review đúng contract cũ trên deck EN tạm', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'en-api-'));
    const enDataFile = path.join(dir, 'vocab.json');
    await writeFile(enDataFile, JSON.stringify(EN_SEED, null, 2), 'utf8');
    const { base, close } = await startApp({ enDataFile, zhDataFile: path.join(dir, 'zh.json') });
    try {
      // GET list
      const list = await api(base, 'GET', '/api/en/vocab');
      assert.equal(list.status, 200);
      assert.equal(list.json.words.length, 1);
      assert.ok(Array.isArray(list.json.extraNotes));
      assert.equal(list.json.stats.total, 1);
      assert.equal(typeof list.json.serverTime, 'number');
      assert.ok(list.json.words[0].srs, 'word trả về phải có srs');

      // GET queue
      const queue = await api(base, 'GET', '/api/en/vocab/queue?limit=5&includeAhead=true');
      assert.equal(queue.status, 200);
      assert.ok(Array.isArray(queue.json.queue));
      assert.equal(queue.json.queued, queue.json.queue.length);
      assert.equal(queue.json.includeAhead, true);
      assert.ok(queue.json.stats);
      assert.equal(typeof queue.json.serverTime, 'number');

      // POST batch + duplicate
      const batch = await api(base, 'POST', '/api/en/vocab/batch', {
        words: [enEntry({ word: 'newword', meaning: 'từ mới' })]
      });
      assert.equal(batch.status, 201);
      assert.equal(batch.json.addedCount, 1);
      assert.equal(batch.json.added[0].word, 'newword');
      assert.equal(batch.json.added[0].id, 2);
      assert.deepEqual(batch.json.skippedDuplicates, []);
      assert.equal(batch.json.stats.total, 2);
      assert.equal(typeof batch.json.serverTime, 'number');

      const dupe = await api(base, 'POST', '/api/en/vocab/batch', {
        words: [enEntry({ word: 'NEWWORD' })]
      });
      assert.equal(dupe.status, 200);
      assert.equal(dupe.json.addedCount, 0);
      assert.equal(dupe.json.skippedDuplicates.length, 1);

      // POST review
      const review = await api(base, 'POST', '/api/en/vocab/1/review', { rating: 3 });
      assert.equal(review.status, 200);
      assert.ok(review.json.card?.srs, 'thiếu card.srs');
      assert.ok((review.json.card.srs.reps ?? 0) > 0, 'reps phải tăng');
      assert.deepEqual(Object.keys(review.json.previews).sort(), ['1', '2', '3', '4']);
      assert.ok(review.json.stats);
      assert.equal(typeof review.json.serverTime, 'number');

      // PATCH batch giữ nguyên srs/history
      const before = JSON.parse(await readFile(enDataFile, 'utf8'));
      const srsBefore = JSON.stringify(before.words.find((w) => String(w.id) === '2').srs);
      const patch = await api(base, 'PATCH', '/api/en/vocab/batch', {
        words: [enEntry({ id: 2, word: 'newword', meaning: 'nghĩa mới', example: 'An example.' })]
      });
      assert.equal(patch.status, 200);
      assert.equal(patch.json.updatedCount, 1);
      assert.equal(patch.json.updated[0].meaning, 'nghĩa mới');
      assert.deepEqual(patch.json.skipped, []);
      assert.ok(patch.json.stats);
      assert.equal(typeof patch.json.serverTime, 'number');
      const after = JSON.parse(await readFile(enDataFile, 'utf8'));
      const target = after.words.find((w) => String(w.id) === '2');
      assert.equal(target.meaning, 'nghĩa mới');
      assert.equal(JSON.stringify(target.srs), srsBefore, 'PATCH phải giữ nguyên srs');

      // POST reset
      const reset = await api(base, 'POST', '/api/en/vocab/reset');
      assert.equal(reset.status, 200);
      assert.equal(reset.json.words.length, 2);
      assert.ok(Array.isArray(reset.json.extraNotes));
      assert.equal(reset.json.stats.total, 2);
      assert.equal(typeof reset.json.serverTime, 'number');

      // Validation errors
      const emptyBatch = await api(base, 'POST', '/api/en/vocab/batch', { words: [] });
      assert.equal(emptyBatch.status, 400);
      assert.match(String(emptyBatch.json?.error ?? ''), /mảng từ 1 đến 500/);

      const badRating = await api(base, 'POST', '/api/en/vocab/1/review', { rating: 9 });
      assert.equal(badRating.status, 400);
      assert.match(String(badRating.json?.error ?? ''), /rating/);

      const notFound = await api(base, 'POST', '/api/en/vocab/999/review', { rating: 3 });
      assert.equal(notFound.status, 404);
      assert.match(String(notFound.json?.error ?? ''), /Không tìm thấy/);

      const badPatch = await api(base, 'PATCH', '/api/en/vocab/batch', {
        words: [enEntry({ id: 'abc' })]
      });
      assert.equal(badPatch.status, 400);
      assert.match(String(badPatch.json?.error ?? ''), /cập nhật không hợp lệ/);
    } finally {
      await close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  await check('enZhByteIsolation: thao tác EN không đổi byte file ZH và ngược lại', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'api-isolation-'));
    const enDataFile = path.join(dir, 'en-vocab.json');
    const zhDataFile = path.join(dir, 'zh-vocab.json');
    await writeFile(enDataFile, JSON.stringify(EN_SEED, null, 2), 'utf8');
    await writeFile(zhDataFile, JSON.stringify(ZH_SEED, null, 2), 'utf8');
    const zhOriginal = await readFile(zhDataFile);
    const { base, close } = await startApp({ enDataFile, zhDataFile });
    try {
      // EN: review, batch, update, reset.
      assert.equal((await api(base, 'POST', '/api/en/vocab/1/review', { rating: 3 })).status, 200);
      assert.deepEqual(await readFile(zhDataFile), zhOriginal, 'review EN làm đổi file ZH');

      const enBatch = await api(base, 'POST', '/api/en/vocab/batch', {
        words: [enEntry({ word: 'extra', meaning: 'thêm' })]
      });
      assert.equal(enBatch.status, 201);
      const enExtraId = enBatch.json.added[0].id;
      assert.deepEqual(await readFile(zhDataFile), zhOriginal, 'batch EN làm đổi file ZH');

      const enPatch = await api(base, 'PATCH', '/api/en/vocab/batch', {
        words: [enEntry({ id: enExtraId, word: 'extra', meaning: 'thêm nữa' })]
      });
      assert.equal(enPatch.status, 200);
      assert.equal(enPatch.json.updatedCount, 1);
      assert.deepEqual(await readFile(zhDataFile), zhOriginal, 'update EN làm đổi file ZH');

      assert.equal((await api(base, 'POST', '/api/en/vocab/reset')).status, 200);
      assert.deepEqual(await readFile(zhDataFile), zhOriginal, 'reset EN làm đổi file ZH');

      const enChanged = await readFile(enDataFile);
      assert.notDeepEqual(enChanged, Buffer.from(JSON.stringify(EN_SEED, null, 2), 'utf8'), 'file EN phải được ghi');

      // ZH: batch, review, update, reset.
      const zhBatch = await api(base, 'POST', '/api/zh/vocab/batch', { words: [zhEntry()] });
      assert.equal(zhBatch.status, 201);
      assert.deepEqual(await readFile(enDataFile), enChanged, 'batch ZH làm đổi file EN');

      const zhId = zhBatch.json.added[0].id;
      assert.equal((await api(base, 'POST', `/api/zh/vocab/${zhId}/review`, { rating: 3 })).status, 200);
      assert.deepEqual(await readFile(enDataFile), enChanged, 'review ZH làm đổi file EN');

      const zhPatch = await api(base, 'PATCH', '/api/zh/vocab/batch', {
        words: [zhEntry({ id: zhId, meaning: 'xin chào (cập nhật)' })]
      });
      assert.equal(zhPatch.status, 200);
      assert.equal(zhPatch.json.updatedCount, 1);
      assert.deepEqual(await readFile(enDataFile), enChanged, 'update ZH làm đổi file EN');

      assert.equal((await api(base, 'POST', '/api/zh/vocab/reset')).status, 200);
      assert.deepEqual(await readFile(enDataFile), enChanged, 'reset ZH làm đổi file EN');

      const zhAfter = await readFile(zhDataFile);
      assert.notDeepEqual(zhAfter, zhOriginal, 'file ZH phải được ghi');
    } finally {
      await close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  await check('clientAssetsIsolation: HTML/JS EN và ZH chỉ dùng asset của mình + /shared/algorithm.js', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'api-assets-'));
    const { base, close } = await startApp({
      enDataFile: path.join(dir, 'en.json'),
      zhDataFile: path.join(dir, 'zh.json')
    });
    try {
      const enHtml = await (await fetch(base + '/en/')).text();
      assert.ok(enHtml.includes('href="./style.css"'));
      assert.ok(enHtml.includes('src="./vendor/lucide.min.js"'));
      assert.ok(enHtml.includes('src="./app.js"'));
      assert.equal(enHtml.includes('/api/zh'), false);
      assert.equal(enHtml.includes('/zh/'), false);
      assert.equal(enHtml.includes('/shared/vocabImport.js'), false);
      assert.equal(enHtml.includes('/shared/vocabUpdate.js'), false);

      const zhHtml = await (await fetch(base + '/zh/')).text();
      assert.ok(zhHtml.includes('href="./style.css"'));
      assert.ok(zhHtml.includes('src="./vendor/lucide.min.js"'));
      assert.ok(zhHtml.includes('src="./app.js"'));
      assert.equal(zhHtml.includes('/api/en'), false);
      assert.equal(zhHtml.includes('/en/'), false);
      assert.equal(zhHtml.includes('/shared/vocabImport.js'), false);
      assert.equal(zhHtml.includes('/shared/vocabUpdate.js'), false);

      for (const file of ['style.css', 'vendor/lucide.min.js', 'vendor/lucide.LICENSE']) {
        assert.equal((await fetch(base + `/en/${file}`)).status, 200, `/en/${file} phải trả 200`);
        assert.equal((await fetch(base + `/zh/${file}`)).status, 200, `/zh/${file} phải trả 200`);
      }

      const enJs = ['app.js', 'api.js', 'importQueue.js', 'speech.js', 'aiPrompts.js', 'icons.js', 'dto/vocabImport.js', 'dto/vocabUpdate.js'];
      for (const file of enJs) await assertImportsIsolated(base, `/en/${file}`, '/en/');

      const zhJs = ['app.js', 'api.js', 'importQueue.js', 'speech.js', 'aiPrompts.js', 'icons.js', 'dto/schema.js', 'dto/sampleCsv.js'];
      for (const file of zhJs) await assertImportsIsolated(base, `/zh/${file}`, '/zh/');

      const enApp = await (await fetch(base + '/en/app.js')).text();
      assert.ok(enApp.includes("from './dto/vocabImport.js'"));
      assert.ok(enApp.includes("from './dto/vocabUpdate.js'"));
      assert.ok(enApp.includes("from '/shared/algorithm.js'"));

      const enApi = await (await fetch(base + '/en/api.js')).text();
      assert.ok(enApi.includes("'/api/en/vocab'"));

      const zhApi = await (await fetch(base + '/zh/api.js')).text();
      assert.ok(zhApi.includes("'/api/zh/vocab'"));
    } finally {
      await close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  console.log('EN API integration test suite:');
  console.log(checks.join('\n'));
  if (process.exitCode) {
    console.error('\n✗ Có test thất bại');
  } else {
    console.log('\n✓ Tất cả test API EN đã qua');
  }
}

await run();
