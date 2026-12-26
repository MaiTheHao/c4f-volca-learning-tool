#!/usr/bin/env node
/**
 * Kiểm thử schema/CSV/update/pinyin ZH (harness node:assert, không ghi data/ thật).
 */
import assert from 'node:assert/strict';
import {
  ZH_CSV_HEADERS,
  ZH_POS,
  ZH_UPDATE_CSV_HEADERS,
  applyZhUpdatePlan,
  buildZhCsvText,
  buildZhUpdatePlan,
  parseZhCsvText,
  parseZhUpdateCsvText,
  toTonelessPinyin,
  validateZhEntry,
  zhDuplicateKey
} from '../../src/modules/vocab/dto/zh/schema.js';
import { ZH_SAMPLE_CSV } from '../../src/modules/vocab/dto/zh/sampleCsv.js';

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

function validEntry(overrides = {}) {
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
  await check('zhSchemaRequiredNormalize: thiếu/rỗng word,pinyin,pos,meaning báo lỗi tiếng Việt', async () => {
    for (const field of ['word', 'pinyin', 'pos', 'meaning']) {
      const result = validateZhEntry(validEntry({ [field]: '   ' }));
      assert.equal(result.valid, false, `${field} rỗng phải invalid`);
      assert.ok(result.errors.length > 0, `${field} phải có errors`);
      assert.match(result.errors.join(' | '), /[àáâãèéêìíòóôõùúýăđĩũơưÀ-ỹ]/, `${field} lỗi phải là tiếng Việt`);
    }

    const missing = validateZhEntry({});
    assert.equal(missing.valid, false);
    assert.ok(missing.errors.length >= 4, `thiếu cả 4 trường bắt buộc, có: ${missing.errors.join(' | ')}`);
  });

  await check('zhSchemaRequiredNormalize: word NFC/NFD chuẩn hóa, không lowercase', async () => {
    const nfd = 'é'; // e + combining acute (minh họa chuẩn hóa Unicode)
    const result = validateZhEntry(validEntry({ word: ` ${nfd} ` }));
    assert.equal(result.entry.word, nfd.normalize('NFC'), 'word phải NFC + trim');

    const han = validateZhEntry(validEntry({ word: '  中国  ' }));
    assert.equal(han.entry.word, '中国', 'word trim + gộp khoảng trắng');

    const spaced = validateZhEntry(validEntry({ word: '你  好' }));
    assert.equal(spaced.entry.word, '你 好', 'khoảng trắng giữa gộp thành 1');

    const upper = validateZhEntry(validEntry({ meaning: 'HỌC TẬP', examplePinyin: 'Wǒ Ài Nǐ' }));
    assert.equal(upper.entry.meaning, 'HỌC TẬP', 'meaning KHÔNG lowercase');
    assert.equal(upper.entry.examplePinyin, 'Wǒ Ài Nǐ', 'examplePinyin giữ nguyên chữ hoa');
    assert.ok(upper.valid, `entry hợp lệ phải valid: ${upper.errors.join(' | ')}`);
  });

  await check('zhCsvSampleRoundTrip: sample parse 5 entry hợp lệ, đúng header, round-trip giữ examplePinyin', async () => {
    const lines = ZH_SAMPLE_CSV.split('\n');
    assert.equal(lines[0], ZH_CSV_HEADERS.join(','), 'dòng đầu phải đúng header ZH');
    assert.deepEqual([...ZH_CSV_HEADERS], ['word', 'pinyin', 'pos', 'meaning', 'example', 'examplePinyin', 'sub']);
    assert.deepEqual([...ZH_UPDATE_CSV_HEADERS], ['id', 'word', 'pinyin', 'pos', 'meaning', 'example', 'examplePinyin', 'sub']);

    const entries = parseZhCsvText(ZH_SAMPLE_CSV);
    assert.equal(entries.length, 5, `sample phải có 5 từ, có ${entries.length}`);
    for (const entry of entries) {
      const result = validateZhEntry(entry);
      assert.ok(result.valid, `entry "${entry.word}" phải valid: ${result.errors.join(' | ')}`);
      assert.ok(entry.examplePinyin, `entry "${entry.word}" phải có examplePinyin`);
    }

    const rebuilt = buildZhCsvText(entries);
    const reparsed = parseZhCsvText(rebuilt);
    assert.equal(reparsed.length, 5);
    assert.deepEqual(
      reparsed.map((e) => e.examplePinyin),
      entries.map((e) => e.examplePinyin),
      'round-trip phải giữ nguyên examplePinyin'
    );
  });

  await check('zhCsvSampleRoundTrip: BOM/CRLF + positional (không header) vẫn parse được', async () => {
    const positional = '你好,nǐ hǎo,phrase,chào bạn,你好吗,Nǐ hǎo ma?,chào hỏi\r\n谢谢,xièxie,verb,cảm ơn,,,cảm tạ\r\n';
    const entries = parseZhCsvText(`\uFEFF${positional}`);
    assert.equal(entries.length, 2);
    assert.equal(entries[0].word, '你好');
    assert.equal(entries[0].pinyin, 'nǐ hǎo');
    assert.ok(validateZhEntry(entries[0]).valid);
    assert.ok(validateZhEntry(entries[1]).valid);
  });

  await check('zhDuplicateUnicode: NFC/NFD cùng khóa, đồng âm khác chữ khác khóa, dedupe chặn trùng', async () => {
    const a = zhDuplicateKey({ word: 'é' });
    const b = zhDuplicateKey({ word: 'é' });
    assert.equal(a, b, 'NFC/NFD phải cùng khóa trùng');
    assert.notEqual(zhDuplicateKey({ word: '好' }), zhDuplicateKey({ word: '号' }), 'đồng âm khác chữ phải khác khóa');

    const deck = [
      { id: 1, ...validEntry({ word: '学习' }) },
      { id: 2, ...validEntry({ word: '号', pinyin: 'hào', meaning: 'số hiệu' }) }
    ];
    const seen = new Set(deck.map(zhDuplicateKey));
    const incoming = [
      validEntry({ word: '學習' }), // khác chữ (traditional) -> khác khóa, được thêm
      validEntry({ word: ' 号 ' }) // trim -> trùng id 2, bị chặn
    ];
    const added = [];
    const skipped = [];
    for (const entry of incoming) {
      const key = zhDuplicateKey(validateZhEntry(entry).entry);
      if (seen.has(key)) skipped.push(key);
      else { seen.add(key); added.push(key); }
    }
    assert.equal(added.length, 1);
    assert.equal(skipped.length, 1);
  });

  await check('zhUpdatePreservesSrs: plan/apply theo id đổi nội dung, giữ srs/history, id lạ bị skip', async () => {
    const deck = {
      meta: { version: 1, updatedAt: null },
      words: [
        { id: 1, ...validEntry({ word: '学习', meaning: 'học' }), srs: { state: 'review', reps: 5 }, history: ['h1'] },
        { id: 2, ...validEntry({ word: '爱', pinyin: 'ài', meaning: 'yêu' }), srs: { state: 'new', reps: 0 }, history: [] }
      ],
      extraNotes: []
    };
    const srsBefore = JSON.stringify(deck.words[0].srs);

    const rows = parseZhUpdateCsvText(
      'id,word,pinyin,pos,meaning,example,examplePinyin,sub\n'
      + '1,学习,xuéxí,verb,học tập,"我在学习中文。",Wǒ zài xuéxí Zhōngwén.,học\n'
      + '999,猫,māo,noun,con mèo,,,,gợi nhớ\n'
    );
    assert.equal(rows.length, 2);
    assert.ok(rows.every((r) => r.valid), `rows phải valid: ${JSON.stringify(rows.flatMap((r) => r.errors))}`);

    const plan = buildZhUpdatePlan(deck, rows);
    assert.equal(plan.summary.changed, 1);
    assert.equal(plan.summary.notFound, 1);

    const next = applyZhUpdatePlan(deck, plan);
    assert.equal(deck.words[0].meaning, 'học', 'không mutate deck gốc');
    const target = next.words.find((w) => w.id === 1);
    assert.equal(target.meaning, 'học tập');
    assert.equal(target.examplePinyin, 'Wǒ zài xuéxí Zhōngwén.');
    assert.equal(JSON.stringify(target.srs), srsBefore, 'srs phải giữ nguyên');
    assert.deepEqual(target.history, ['h1'], 'history phải giữ nguyên');
    assert.equal(next.words.length, 2, 'id lạ không được thêm');
    assert.equal(next.extraNotes.length, 0);
  });

  await check('zhTonelessPinyin: strip dấu thanh, ü/4 biến thể -> v, lowercase', async () => {
    assert.equal(toTonelessPinyin('nǐ hǎo'), 'ni hao');
    assert.equal(toTonelessPinyin('Zhōngguó'), 'zhongguo');
    assert.equal(toTonelessPinyin('lǚxíng'), 'lvxing');
    assert.equal(toTonelessPinyin('nǚ'), 'nv');
    assert.equal(toTonelessPinyin('NǙ'), 'nv');
    assert.ok(ZH_POS.includes('classifier') && ZH_POS.includes('idiom'), 'ZH_POS phải có classifier/idiom');
  });

  console.log('ZH schema test suite:');
  console.log(checks.join('\n'));
  console.log(process.exitCode ? '\n✗ Có test thất bại' : '\n✓ Tất cả test schema ZH đã qua');
};

await run();
