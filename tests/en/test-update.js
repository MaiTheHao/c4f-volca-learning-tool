#!/usr/bin/env node
/**
 * Kiểm thử headless cho kế hoạch cập nhật từ vựng.
 * Chạy: npm run test:update
 * Không đọc/ghi data/vocab.json.
 */
import assert from 'node:assert/strict';
import { applyUpdatePlan, buildUpdatePlan } from '../../src/modules/vocab/dto/en/vocabUpdate.js';

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push(`  ✓ ${name}`);
  } catch (err) {
    checks.push(`  ✗ ${name}\n    ${err.message}`);
    process.exitCode = 1;
  }
}

function makeWords() {
  return [
    {
      id: 66,
      word: 'enter',
      pos: 'verb',
      ipa: '/ˈentər/',
      meaning: 'đi vào',
      example: '',
      sub: 'entrance /ˈentrəns/ (n)',
      srs: { state: 'review', reps: 7, history: [{ rating: 3, at: 1 }] },
      extraNotes: 'giữ nguyên'
    },
    {
      id: 67,
      word: 'elevator',
      pos: 'noun',
      ipa: '/ˈelɪveɪtər/',
      meaning: 'thang máy',
      example: 'The elevator is broken.',
      sub: '',
      srs: { state: 'new', reps: 0, history: [] }
    },
    {
      id: 68,
      word: 'insomnia',
      pos: 'noun',
      ipa: '/ɪnˈsɑːmniə/',
      meaning: 'chứng mất ngủ',
      example: '',
      sub: '',
      srs: { state: 'learning', reps: 2, history: [{ rating: 1, at: 2 }] }
    }
  ];
}

function row(id, entry, extra = {}) {
  return { rowNumber: extra.rowNumber ?? 2, id, entry, errors: extra.errors ?? [], ...extra };
}

check('changed: một field khác được phát hiện, giữ nguyên id/word', () => {
  const words = makeWords();
  const plan = buildUpdatePlan(words, [
    row('66', { word: 'enter', pos: 'verb', ipa: '/ˈentər/', meaning: 'đi vào', example: 'Students enter the building.', sub: 'entrance /ˈentrəns/ (n)' })
  ]);

  assert.equal(plan.items[0].status, 'changed');
  assert.deepEqual(Object.keys(plan.items[0].changes), ['example']);
  assert.equal(plan.items[0].changes.example.before, '');
  assert.equal(plan.items[0].changes.example.after, 'Students enter the building.');
  assert.deepEqual(plan.summary, {
    total: 1, changed: 1, unchanged: 0, invalid: 0, notFound: 0, duplicateId: 0, wordConflict: 0
  });
  assert.deepEqual(plan.changedEntries, [{
    id: 66,
    word: 'enter',
    pos: 'verb',
    ipa: '/ˈentər/',
    meaning: 'đi vào',
    example: 'Students enter the building.',
    sub: 'entrance /ˈentrəns/ (n)'
  }]);
});

check('unchanged: dữ liệu y hệt không tạo thay đổi', () => {
  const words = makeWords();
  const plan = buildUpdatePlan(words, [
    row('66', { word: 'enter', pos: 'verb', ipa: '/ˈentər/', meaning: 'đi vào', example: '', sub: 'entrance /ˈentrəns/ (n)' })
  ]);

  assert.equal(plan.items[0].status, 'unchanged');
  assert.equal(plan.summary.unchanged, 1);
  assert.equal(plan.summary.changed, 0);
});

check('not-found: id không tồn tại bị tách riêng', () => {
  const words = makeWords();
  const plan = buildUpdatePlan(words, [
    row('999', { word: 'ghost', pos: 'noun', ipa: '', meaning: 'ma', example: '', sub: '' })
  ]);

  assert.equal(plan.items[0].status, 'not-found');
  assert.equal(plan.summary.notFound, 1);
  assert.equal(plan.changedEntries.length, 0);
});

check('invalid: thiếu meaning hoặc pos sai bị chặn', () => {
  const words = makeWords();
  const plan = buildUpdatePlan(words, [
    row('66', { word: 'enter', pos: 'verb', ipa: '', meaning: '', example: '', sub: '' }),
    row('67', { word: 'elevator', pos: 'pronoun', ipa: '', meaning: 'thang máy', example: '', sub: '' })
  ]);

  assert.equal(plan.items[0].status, 'invalid');
  assert.equal(plan.items[1].status, 'invalid');
  assert.equal(plan.summary.invalid, 2);
});

check('duplicate-id: cùng id xuất hiện hai lần đều bị chặn', () => {
  const words = makeWords();
  const plan = buildUpdatePlan(words, [
    row('66', { word: 'enter', pos: 'verb', ipa: '', meaning: 'đi vào', example: 'A', sub: '' }),
    row('66', { word: 'enter', pos: 'verb', ipa: '', meaning: 'đi vào', example: 'B', sub: '' })
  ]);

  assert.equal(plan.items[0].status, 'duplicate-id');
  assert.equal(plan.items[1].status, 'duplicate-id');
  assert.equal(plan.summary.duplicateId, 2);
  assert.equal(plan.changedEntries.length, 0);
});

check('word-conflict: đổi sang từ đã thuộc id khác bị chặn', () => {
  const words = makeWords();
  const plan = buildUpdatePlan(words, [
    row('66', { word: 'elevator', pos: 'verb', ipa: '', meaning: 'đi vào', example: '', sub: '' })
  ]);

  assert.equal(plan.items[0].status, 'word-conflict');
  assert.equal(plan.summary.wordConflict, 1);
});

check('word-conflict: hai dòng cùng đổi về một từ mới đều bị chặn', () => {
  const words = makeWords();
  const plan = buildUpdatePlan(words, [
    row('66', { word: 'arrive', pos: 'verb', ipa: '', meaning: 'đến', example: '', sub: '' }),
    row('67', { word: 'arrive', pos: 'verb', ipa: '', meaning: 'đến', example: '', sub: '' })
  ]);

  assert.equal(plan.items[0].status, 'word-conflict');
  assert.equal(plan.items[1].status, 'word-conflict');
  assert.equal(plan.summary.wordConflict, 2);
});

check('multi-POS được canonical hóa khi so sánh và apply', () => {
  const words = makeWords();
  const plan = buildUpdatePlan(words, [
    row('66', { word: 'enter', pos: 'adjective|verb|noun', ipa: '', meaning: 'đi vào', example: '', sub: '' })
  ]);

  assert.equal(plan.items[0].status, 'changed');
  assert.equal(plan.items[0].entry.pos, 'noun,verb,adj');
  assert.equal(plan.changedEntries[0].pos, 'noun,verb,adj');
});

check('apply: chỉ thay content fields, giữ srs/history/extraNotes, không mutate input', () => {
  const words = makeWords();
  const before = JSON.stringify(words);
  const plan = buildUpdatePlan(words, [
    row('66', { word: 'enter', pos: 'verb', ipa: '/ˈentər/', meaning: 'bước vào', example: 'Students enter the building.', sub: '' })
  ]);
  const { words: next, updated } = applyUpdatePlan(words, plan.items);

  assert.equal(JSON.stringify(words), before, 'input không được mutate');
  assert.equal(next.length, 3);
  assert.equal(updated.length, 1);

  const target = next.find((word) => word.id === 66);
  assert.equal(target.meaning, 'bước vào');
  assert.equal(target.example, 'Students enter the building.');
  assert.equal(target.sub, '');
  assert.deepEqual(target.srs, words[0].srs);
  assert.equal(target.extraNotes, 'giữ nguyên');
});

check('apply: bỏ qua dòng không phải changed', () => {
  const words = makeWords();
  const plan = buildUpdatePlan(words, [
    row('66', { word: 'enter', pos: 'verb', ipa: '/ˈentər/', meaning: 'đi vào', example: '', sub: 'entrance /ˈentrəns/ (n)' }),
    row('67', { word: 'elevator', pos: 'noun', ipa: '/ˈelɪveɪtər/', meaning: 'thang máy', example: 'The elevator is broken.', sub: '' })
  ]);
  const { updated } = applyUpdatePlan(words, plan.items);

  assert.equal(plan.summary.unchanged, 2);
  assert.equal(updated.length, 0);
});

console.log('Update test suite:');
console.log(checks.join('\n'));
console.log(process.exitCode ? '\n✗ Có test thất bại' : '\n✓ Tất cả test update đã qua');
