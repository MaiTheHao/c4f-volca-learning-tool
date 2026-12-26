#!/usr/bin/env node
/**
 * Kiểm thử headless cho controller ZH (review/batch/update/backup + isolation).
 * Chỉ dùng thư mục/file tạm (os.tmpdir), không ghi data/ thật.
 */
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createJsonStore } from '../../src/shared/storage/atomicJsonStore.js';
import { initVocabCard } from '../../src/shared/algorithm.js';
import { createEmptyDeck, normalizeDeck } from '../../src/modules/vocab/dto/vocabDto.js';
import { createVocabDao } from '../../src/modules/vocab/dao/vocabDao.js';
import { createVocabService } from '../../src/modules/vocab/service/vocabService.js';
import { createVocabController } from '../../src/modules/vocab/controller/api/vocabController.js'
import { zhProfile } from '../../src/modules/vocab/dto/zh/profile.js';;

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

// Res giả lập Express: ghi lại status + body JSON.
function mockRes() {
  const res = {
    statusCode: 200,
    body: undefined,
    status(code) { res.statusCode = code; return res; },
    json(payload) { res.body = payload; return res; }
  };
  return res;
}

function makeStore(dir, name = 'vocab.json') {
  const filePath = path.join(dir, name);
  const store = createJsonStore({ filePath, empty: createEmptyDeck, normalize: normalizeDeck });
  const dao = createVocabDao({ store });
  const service = createVocabService({ dao, profile: zhProfile });
  const controller = createVocabController({ service });
  return { filePath, store, controller };
}

function seedEntry(overrides = {}) {
  return {
    word: '学习',
    pinyin: 'xuéxí',
    pos: 'verb',
    meaning: 'học tập',
    example: '我在学习中文。',
    examplePinyin: 'Wǒ zài xuéxí Zhōngwén.',
    sub: 'học',
    ...overrides
  };
}

const run = async () => {
  await check('zhControllerReviewAndIsolation: review end-to-end trên file tạm, srs ghi bền', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'zh-review-'));
    const { store, controller } = makeStore(dir);
    const card = initVocabCard({ id: 1, ...seedEntry() });
    await store.write({ ...createEmptyDeck(), words: [card] });

    const res = mockRes();
    await controller.submitReview({ params: { id: '1' }, body: { rating: 3 } }, res);

    assert.equal(res.statusCode, 200);
    assert.ok(res.body.card, 'thiếu card');
    assert.ok(res.body.previews, 'thiếu previews');
    assert.deepEqual(Object.keys(res.body.previews).sort(), ['1', '2', '3', '4']);
    assert.ok(res.body.stats, 'thiếu stats');
    assert.equal(typeof res.body.serverTime, 'number');

    const persisted = JSON.parse(await readFile(path.join(dir, 'vocab.json'), 'utf8'));
    assert.equal(persisted.words.length, 1);
    assert.ok(persisted.words[0].srs, 'srs không được ghi bền');
    assert.ok((persisted.words[0].srs.reps ?? 0) > 0, 'reps phải tăng sau review');
    assert.equal(persisted.words[0].examplePinyin, 'Wǒ zài xuéxí Zhōngwén.', 'examplePinyin phải giữ sau review');
  });

  await check('zhControllerReviewAndIsolation: thao tác ZH không đổi byte file EN cùng temp dir (RF3)', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'zh-isolation-'));
    const enFile = path.join(dir, 'en-vocab.json');
    const enDeck = { meta: { version: 1, updatedAt: null }, words: [{ id: 1, word: 'obtain', srs: { state: 'new' } }], extraNotes: [] };
    await writeFile(enFile, `${JSON.stringify(enDeck, null, 2)}\n`, 'utf8');
    const before = await readFile(enFile, 'utf8');

    const { store, controller } = makeStore(dir, 'zh-vocab.json');
    await store.write(createEmptyDeck());

    const batchRes = mockRes();
    await controller.importWordsBatch({ body: { words: [seedEntry()] } }, batchRes);
    assert.equal(batchRes.statusCode, 201);

    const reviewRes = mockRes();
    await controller.submitReview({ params: { id: '1' }, body: { rating: 3 } }, reviewRes);
    assert.equal(reviewRes.statusCode, 200);

    const resetRes = mockRes();
    await controller.resetProgress({}, resetRes);
    assert.equal(resetRes.statusCode, 200);

    const after = await readFile(enFile, 'utf8');
    assert.equal(after, before, 'file EN phải giữ nguyên byte-for-byte sau thao tác ZH');

    const zhFiles = await readdir(dir);
    assert.ok(!zhFiles.some((f) => f.startsWith('en-vocab.backup')), 'không được tạo backup cho file EN');
  });

  await check('zhControllerBatch: dedupe theo word chuẩn hóa (NFC/khoảng trắng), đồng âm khác chữ được thêm', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'zh-batchdupe-'));
    const { store, controller } = makeStore(dir);
    await store.write({ ...createEmptyDeck(), words: [initVocabCard({ id: 1, ...seedEntry({ word: '学习' }) })] });

    const res = mockRes();
    await controller.importWordsBatch({
      body: {
        words: [
          seedEntry({ word: ' 学习 ' }), // trim -> trùng
          seedEntry({ word: '學習' }), // khác chữ -> khác khóa, được thêm
          seedEntry({ word: '号', pinyin: 'hào', meaning: 'số hiệu' }) // đồng âm khác chữ, được thêm
        ]
      }
    }, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.addedCount, 2);
    assert.equal(res.body.skippedDuplicates.length, 1);
    assert.ok(res.body.stats, 'thiếu stats');
  });

  await check('zhControllerBatch: batch rỗng / entry thiếu pinyin / rating ngoài 1..4 trả 400 tiếng Việt', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'zh-batch400-'));
    const { store, controller } = makeStore(dir);
    await store.write({ ...createEmptyDeck(), words: [initVocabCard({ id: 1, ...seedEntry() })] });

    const emptyRes = mockRes();
    await controller.importWordsBatch({ body: { words: [] } }, emptyRes);
    assert.equal(emptyRes.statusCode, 400);
    assert.match(String(emptyRes.body?.error ?? ''), /mảng từ 1 đến 500/);

    const invalidRes = mockRes();
    await controller.importWordsBatch({ body: { words: [seedEntry({ pinyin: '' })] } }, invalidRes);
    assert.equal(invalidRes.statusCode, 400);
    assert.match(String(invalidRes.body?.error ?? ''), /không hợp lệ/);

    const ratingRes = mockRes();
    await controller.submitReview({ params: { id: '1' }, body: { rating: 9 } }, ratingRes);
    assert.equal(ratingRes.statusCode, 400);
    assert.match(String(ratingRes.body?.error ?? ''), /rating/);

    const missingRes = mockRes();
    await controller.submitReview({ params: { id: '999' }, body: { rating: 3 } }, missingRes);
    assert.equal(missingRes.statusCode, 404);
    assert.match(String(missingRes.body?.error ?? ''), /Không tìm thấy/);
  });

  await check('zhControllerUpdateBackup: PATCH đổi nội dung giữ srs/history, backup cùng thư mục, tuyệt đối không chạm data/en', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'zh-update-'));
    const { store, controller } = makeStore(dir);
    const before = initVocabCard({ id: 7, ...seedEntry({ word: '爱', meaning: 'yêu', examplePinyin: '' }) });
    const srsBefore = JSON.stringify(before.srs);
    await store.write({ ...createEmptyDeck(), words: [before] });

    const res = mockRes();
    await controller.updateWordsBatch({
      body: {
        words: [{ id: 7, ...seedEntry({ word: '爱', meaning: 'yêu thương', examplePinyin: 'Wǒ ài nǐ.' }) }]
      }
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.updatedCount, 1);
    assert.equal(res.body.updated[0].meaning, 'yêu thương');
    assert.equal(res.body.updated[0].examplePinyin, 'Wǒ ài nǐ.');

    const persisted = JSON.parse(await readFile(path.join(dir, 'vocab.json'), 'utf8'));
    const target = persisted.words.find((w) => String(w.id) === '7');
    assert.equal(target.meaning, 'yêu thương');
    assert.equal(JSON.stringify(target.srs), srsBefore, 'srs phải giữ nguyên sau PATCH');

    const files = await readdir(dir);
    assert.ok(files.some((f) => /vocab\.backup-.*\.json/.test(f)), `thiếu file backup, có: ${files.join(', ')}`);
  });

  await check('zhControllerUpdateBackup: id không hợp lệ trả 400', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'zh-update400-'));
    const { store, controller } = makeStore(dir);
    await store.write({ ...createEmptyDeck(), words: [initVocabCard({ id: 7, ...seedEntry() })] });

    const res = mockRes();
    await controller.updateWordsBatch({ body: { words: [{ id: 'abc', ...seedEntry() }] } }, res);

    assert.equal(res.statusCode, 400);
    assert.match(String(res.body?.error ?? ''), /cập nhật không hợp lệ/);
  });

  console.log('ZH controller test suite:');
  console.log(checks.join('\n'));
  console.log(process.exitCode ? '\n✗ Có test thất bại' : '\n✓ Tất cả test controller ZH đã qua');
};

await run();
