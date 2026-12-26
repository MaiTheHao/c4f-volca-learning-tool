#!/usr/bin/env node
/**
 * Kiểm thử headless cho controller EN (review/batch/update/backup).
 * Chỉ dùng thư mục/file tạm (os.tmpdir), không ghi data/ thật.
 */
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createJsonStore } from '../../src/shared/storage/atomicJsonStore.js';
import { initVocabCard } from '../../src/shared/algorithm.js';
import { createEmptyDeck, normalizeDeck } from '../../src/modules/vocab/dto/vocabDto.js';
import { createVocabDao } from '../../src/modules/vocab/dao/vocabDao.js';
import { createVocabService } from '../../src/modules/vocab/service/vocabService.js';
import { createVocabController } from '../../src/modules/vocab/controller/api/vocabController.js'
import { enProfile } from '../../src/modules/vocab/dto/en/profile.js';;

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
  const service = createVocabService({ dao, profile: enProfile });
  const controller = createVocabController({ service });
  return { filePath, store, controller };
}

function seedEntry(overrides = {}) {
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

const run = async () => {
  await check('enControllerReview: review trên store tạm trả card/previews/stats/serverTime, srs ghi bền', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'en-review-'));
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
  });

  await check('enControllerReview: id lạ trả 404 lỗi tiếng Việt', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'en-review404-'));
    const { store, controller } = makeStore(dir);
    await store.write({ ...createEmptyDeck(), words: [initVocabCard({ id: 1, ...seedEntry() })] });

    const res = mockRes();
    await controller.submitReview({ params: { id: '999' }, body: { rating: 3 } }, res);

    assert.equal(res.statusCode, 404);
    assert.match(String(res.body?.error ?? ''), /Không tìm thấy/);
  });

  await check('enControllerBatchLimits: trùng khác hoa/thường/khoảng trắng chỉ thêm 1, skippedDuplicates đúng', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'en-batchdupe-'));
    const { store, controller } = makeStore(dir);
    await store.write({ ...createEmptyDeck(), words: [initVocabCard({ id: 1, ...seedEntry({ word: 'Hello' }) })] });

    const res = mockRes();
    await controller.importWordsBatch({
      body: {
        words: [
          seedEntry({ word: 'HELLO' }),
          seedEntry({ word: '  hello  ' }),
          seedEntry({ word: 'newword' })
        ]
      }
    }, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.addedCount, 1);
    assert.equal(res.body.added[0].word, 'newword');
    assert.equal(res.body.skippedDuplicates.length, 2);
    assert.ok(res.body.stats, 'thiếu stats');
    assert.equal(typeof res.body.serverTime, 'number');
  });

  await check('enControllerBatchLimits: batch rỗng / rating ngoài 1..4 trả 400 lỗi tiếng Việt', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'en-batch400-'));
    const { store, controller } = makeStore(dir);
    await store.write({ ...createEmptyDeck(), words: [initVocabCard({ id: 1, ...seedEntry() })] });

    const emptyRes = mockRes();
    await controller.importWordsBatch({ body: { words: [] } }, emptyRes);
    assert.equal(emptyRes.statusCode, 400);
    assert.match(String(emptyRes.body?.error ?? ''), /mảng từ 1 đến 500/);

    const ratingRes = mockRes();
    await controller.submitReview({ params: { id: '1' }, body: { rating: 9 } }, ratingRes);
    assert.equal(ratingRes.statusCode, 400);
    assert.match(String(ratingRes.body?.error ?? ''), /rating/);
  });

  await check('enControllerUpdateBackup: PATCH đổi nội dung, giữ srs/history, tạo backup cùng thư mục', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'en-update-'));
    const { store, controller } = makeStore(dir);
    const before = initVocabCard({ id: 7, ...seedEntry({ word: 'enter', meaning: 'đi vào', example: '' }) });
    const srsBefore = JSON.stringify(before.srs);
    await store.write({ ...createEmptyDeck(), words: [before] });

    const res = mockRes();
    await controller.updateWordsBatch({
      body: {
        words: [{ id: 7, ...seedEntry({ word: 'enter', meaning: 'bước vào', example: 'Students enter.' }) }]
      }
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.updatedCount, 1);
    assert.equal(res.body.updated[0].meaning, 'bước vào');

    const persisted = JSON.parse(await readFile(path.join(dir, 'vocab.json'), 'utf8'));
    const target = persisted.words.find((w) => String(w.id) === '7');
    assert.equal(target.meaning, 'bước vào');
    assert.equal(JSON.stringify(target.srs), srsBefore, 'srs phải giữ nguyên sau PATCH');

    const files = await readdir(dir);
    assert.ok(files.some((f) => /vocab\.backup-.*\.json/.test(f)), `thiếu file backup, có: ${files.join(', ')}`);
  });

  await check('enControllerUpdateBackup: id không hợp lệ trả 400', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'en-update400-'));
    const { store, controller } = makeStore(dir);
    await store.write({ ...createEmptyDeck(), words: [initVocabCard({ id: 7, ...seedEntry() })] });

    const res = mockRes();
    await controller.updateWordsBatch({ body: { words: [{ id: 'abc', ...seedEntry() }] } }, res);

    assert.equal(res.statusCode, 400);
    assert.match(String(res.body?.error ?? ''), /cập nhật không hợp lệ/);
  });

  console.log('EN controller test suite:');
  console.log(checks.join('\n'));
  console.log(process.exitCode ? '\n✗ Có test thất bại' : '\n✓ Tất cả test controller EN đã qua');
};

await run();
