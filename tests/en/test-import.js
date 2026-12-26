#!/usr/bin/env node
/**
 * Kiểm thử headless cho parser CSV + schema từ vựng dùng chung.
 * Chạy: npm run test:import
 * Không đọc/ghi data/vocab.json nên không làm hỏng fixture SRS.
 */
import assert from 'node:assert/strict';
import {
  CANONICAL_POS,
  CSV_HEADERS,
  POS_ALIASES,
  UPDATE_CSV_HEADERS,
  buildCsvText,
  buildSampleCsv,
  normalizePos,
  normalizePosList,
  normalizeWordEntry,
  parseCsvText,
  parseUpdateCsvText,
  validateWordEntry
} from '../../src/modules/vocab/dto/en/vocabImport.js';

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

const HEADER = 'word,pos,ipa,meaning,example,sub';

check('schema: 6 cột chuẩn và 6 loại từ canonical', () => {
  assert.deepEqual([...CSV_HEADERS], ['word', 'pos', 'ipa', 'meaning', 'example', 'sub']);
  assert.deepEqual([...CANONICAL_POS], ['noun', 'verb', 'adj', 'adv', 'prep', 'phrase']);
  assert.equal(POS_ALIASES['phrasal verb'], 'phrase');
});

check('CSV có header: parse đúng 2 dòng hợp lệ', () => {
  const csv = `${HEADER}
obtain,verb,/əbˈteɪn/,đạt được,You need to obtain a visa.,acquire
give up,phrase,/ˌɡɪv ˈʌp/,từ bỏ,She gave up sugar.,quit`;
  const result = parseCsvText(csv);

  assert.equal(result.hasHeader, true);
  assert.deepEqual(result.parseErrors, []);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].rowNumber, 2);
  assert.equal(result.rows[1].rowNumber, 3);
  assert.deepEqual(result.rows[0].entry, {
    word: 'obtain',
    pos: 'verb',
    ipa: '/əbˈteɪn/',
    meaning: 'đạt được',
    example: 'You need to obtain a visa.',
    sub: 'acquire'
  });
  assert.equal(result.rows.every((row) => row.valid), true);
});

check('CSV không header: map theo đúng 6 cột vị trí', () => {
  const csv = 'obtain,verb,/əbˈteɪn/,đạt được,You obtain it.,';
  const result = parseCsvText(csv);

  assert.equal(result.hasHeader, false);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].rowNumber, 1);
  assert.equal(result.rows[0].entry.word, 'obtain');
  assert.equal(result.rows[0].entry.sub, '');
  assert.equal(result.rows[0].valid, true);
});

check('header đổi thứ tự cột vẫn map theo tên', () => {
  const csv = 'meaning,word,pos,sub,ipa,example\nđạt được,obtain,verb,gain,/əbˈteɪn/,You obtain it.';
  const result = parseCsvText(csv);

  assert.equal(result.hasHeader, true);
  assert.equal(result.rows[0].entry.word, 'obtain');
  assert.equal(result.rows[0].entry.meaning, 'đạt được');
  assert.equal(result.rows[0].entry.sub, 'gain');
  assert.equal(result.rows[0].entry.example, 'You obtain it.');
  assert.equal(result.rows[0].valid, true);
});

check('BOM UTF-8 + CRLF được xử lý', () => {
  const csv = `\uFEFF${HEADER}\r\nobtain,verb,,đạt được,,acquire\r\n`;
  const result = parseCsvText(csv);

  assert.equal(result.hasHeader, true);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].entry.word, 'obtain');
  assert.equal(result.rows[0].valid, true);
});

check('markdown fence ```csv ... ``` được bóc tự động', () => {
  const csv = `\`\`\`csv
${HEADER}
obtain,verb,,đạt được,,acquire
\`\`\``;
  const result = parseCsvText(csv);

  assert.equal(result.hasHeader, true);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].entry.word, 'obtain');
  assert.deepEqual(result.parseErrors, []);
});

check('dấu phẩy, quote "" và example nhiều dòng nằm trong ngoặc kép', () => {
  const csv = `${HEADER}
obtain,verb,,đạt được,"You obtain a visa, a permit, or ""approval"".",acquire
give up,phrase,,từ bỏ,"First line
second line",quit`;
  const result = parseCsvText(csv);

  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].entry.example, 'You obtain a visa, a permit, or "approval".');
  assert.equal(result.rows[1].entry.example, 'First line\nsecond line');
  assert.equal(result.rows[1].valid, true);
  assert.deepEqual(result.parseErrors, []);
});

check('quote chưa đóng sinh parseError nhưng không crash', () => {
  const csv = `${HEADER}
obtain,verb,,đạt được,"You obtain it.,acquire`;
  const result = parseCsvText(csv);

  assert.equal(result.parseErrors.length, 1);
  assert.match(result.parseErrors[0], /ngoặc kép/);
});

check('dòng trống bị bỏ qua', () => {
  const csv = `${HEADER}

obtain,verb,,đạt được,,

`;
  const result = parseCsvText(csv);

  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].entry.word, 'obtain');
});

check('POS alias: adjective -> adj, adverb -> adv, preposition -> prep', () => {
  assert.equal(normalizePos('adjective'), 'adj');
  assert.equal(normalizePos('adverb'), 'adv');
  assert.equal(normalizePos('preposition'), 'prep');
  assert.equal(normalizePos('V'), 'verb');
  assert.equal(normalizePos('Collocation'), 'phrase');
  assert.equal(normalizePos('Phrasal Verb'), 'phrase');
  assert.equal(normalizePos('idiom'), 'phrase');
  assert.equal(normalizePos('expression'), 'phrase');
  assert.equal(normalizePos('noun'), 'noun');
  assert.equal(normalizePos('pronoun'), null);
  assert.equal(normalizePos(''), null);
});

check('nhiều loại từ: tách, bỏ trùng, sắp theo thứ tự canonical', () => {
  assert.equal(normalizePos('adj|noun'), 'noun,adj');
  assert.equal(normalizePos('noun, adjective / adv'), 'noun,adj,adv');
  assert.equal(normalizePos('preposition+phrase'), 'prep,phrase');
  assert.equal(normalizePos('adj|noun|adj'), 'noun,adj');
  assert.equal(normalizePos('adj|pronoun'), null);
  assert.deepEqual(normalizePosList('adverb & preposition | adjective'), ['adj', 'adv', 'prep']);
});

check('nhiều loại từ: entry hợp lệ và báo lỗi token lạ', () => {
  const valid = validateWordEntry({
    word: 'opposite',
    pos: 'adjective|noun|adverb|preposition',
    meaning: 'đối diện'
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.entry.pos, 'noun,adj,adv,prep');

  const invalid = validateWordEntry({
    word: 'opposite',
    pos: 'adj|noun|pronoun',
    meaning: 'đối diện'
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.some((message) => message.includes('pronoun')));
});

check('POS alias áp dụng khi parse CSV', () => {
  const result = parseCsvText(`${HEADER}
obtain,v,,đạt được,,
give up,collocation,,từ bỏ,,`);

  assert.equal(result.rows[0].entry.pos, 'verb');
  assert.equal(result.rows[1].entry.pos, 'phrase');
  assert.equal(result.rows.every((row) => row.valid), true);
});

check('CSV nhận nhiều loại từ: pipe và ô pos có dấu phẩy được quote', () => {
  const result = parseCsvText(`${HEADER}
opposite,adj|noun|adv|prep,/ˈɒpəzɪt/,đối diện,The bank is opposite the station.,
opposite,"adjective,noun",/ˈɒpəzɪt/,điều trái ngược,,`);

  assert.equal(result.rows[0].valid, true);
  assert.equal(result.rows[0].entry.pos, 'noun,adj,adv,prep');
  assert.equal(result.rows[1].valid, true);
  assert.equal(result.rows[1].entry.pos, 'noun,adj');
});

check('thiếu word / meaning / pos sai đều bị đánh dấu lỗi', () => {
  const missingWord = validateWordEntry({ pos: 'noun', meaning: 'nghĩa' });
  assert.equal(missingWord.valid, false);
  assert.ok(missingWord.errors.includes('Thiếu từ vựng (word)'));

  const missingMeaning = validateWordEntry({ word: 'obtain', pos: 'verb' });
  assert.equal(missingMeaning.valid, false);
  assert.ok(missingMeaning.errors.includes('Thiếu nghĩa tiếng Việt (meaning)'));

  const badPos = validateWordEntry({ word: 'obtain', pos: 'pronoun', meaning: 'đạt được' });
  assert.equal(badPos.valid, false);
  assert.ok(badPos.errors.some((message) => message.includes('Loại từ (pos)')));
});

check('entry hợp lệ luôn đủ 6 trường string, tùy chọn mặc định rỗng', () => {
  const { valid, errors, entry } = validateWordEntry({
    word: '  obtain  ',
    pos: ' verb ',
    meaning: ' đạt được ',
    ipa: null,
    example: undefined,
    sub: null
  });

  assert.equal(valid, true);
  assert.deepEqual(errors, []);
  assert.deepEqual(entry, {
    word: 'obtain',
    pos: 'verb',
    ipa: '',
    meaning: 'đạt được',
    example: '',
    sub: ''
  });
  assert.deepEqual(normalizeWordEntry(null), {
    word: '', pos: '', ipa: '', meaning: '', example: '', sub: ''
  });
});

check('buildCsvText: export multi-POS bằng dấu | và quote đúng', () => {
  const csv = buildCsvText([
    {
      word: 'opposite',
      pos: 'adj|noun',
      ipa: '/ˈɒpəzɪt/',
      meaning: 'đối diện',
      example: 'A, B',
      sub: ''
    }
  ]);
  const lines = csv.split('\n');

  assert.equal(lines[0], HEADER);
  assert.equal(lines[1], 'opposite,noun|adj,/ˈɒpəzɪt/,đối diện,"A, B",');

  const result = parseCsvText(csv);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].entry.pos, 'noun,adj');
  assert.equal(result.rows[0].entry.example, 'A, B');
});

check('buildSampleCsv round-trip: header + 3 dòng hợp lệ', () => {
  const sample = buildSampleCsv();
  const lines = sample.split('\n');

  assert.equal(lines[0], HEADER);
  assert.ok(sample.includes('"She decided to ""give up"" sugar'));
  assert.ok(sample.includes('opposite,noun|adj|adv|prep'));

  const result = parseCsvText(sample);
  assert.equal(result.hasHeader, true);
  assert.deepEqual(result.parseErrors, []);
  assert.equal(result.rows.length, 3);
  assert.equal(result.rows.every((row) => row.valid), true);
  assert.equal(result.rows[0].entry.word, 'obtain');
  assert.equal(result.rows[1].entry.word, 'give up');
  assert.equal(result.rows[1].entry.example, 'She decided to "give up" sugar, despite the cravings.');
  assert.equal(result.rows[1].entry.pos, 'phrase');
  assert.equal(result.rows[2].entry.word, 'opposite');
  assert.equal(result.rows[2].entry.pos, 'noun,adj,adv,prep');
});

check('chuỗi rỗng / chỉ khoảng trắng trả về 0 dòng', () => {
  assert.deepEqual(parseCsvText(''), { rows: [], hasHeader: false, parseErrors: [] });
  assert.equal(parseCsvText('   \n  \n').rows.length, 0);
});

check('CSV cập nhật: header id được map đúng, giữ nguyên entry 6 trường', () => {
  const csv = `id,word,pos,ipa,meaning,example,sub
66,enter,verb,/ˈentər/,đi vào,Students enter the building.,entrance /ˈentrəns/ (n)`;
  const result = parseUpdateCsvText(csv);

  assert.equal(result.hasHeader, true);
  assert.equal(result.hasId, true);
  assert.deepEqual(result.parseErrors, []);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].id, '66');
  assert.equal(result.rows[0].valid, true);
  assert.deepEqual(result.rows[0].entry, {
    word: 'enter',
    pos: 'verb',
    ipa: '/ˈentər/',
    meaning: 'đi vào',
    example: 'Students enter the building.',
    sub: 'entrance /ˈentrəns/ (n)'
  });
});

check('CSV cập nhật: thiếu header id bị đánh dấu lỗi', () => {
  const result = parseUpdateCsvText(`${HEADER}
enter,verb,,đi vào,,`);
  assert.equal(result.hasId, false);
  assert.equal(result.rows[0].valid, false);
  assert.ok(result.rows[0].errors.some((message) => message.includes('header')));
});

check('CSV cập nhật: id không phải số nguyên dương bị đánh dấu lỗi', () => {
  const result = parseUpdateCsvText(`id,word,pos,ipa,meaning,example,sub
abc,enter,verb,,đi vào,,`);
  assert.equal(result.rows[0].valid, false);
  assert.ok(result.rows[0].errors.some((message) => message.includes('id')));
});

check('CSV cập nhật: quote dấu phẩy và multi-POS vẫn parse đúng', () => {
  const csv = `id,word,pos,ipa,meaning,example,sub
66,opposite,adj|noun,/ˈɑːpəzɪt/,"đối diện, trái ngược","The bank is opposite the station, near the park.",`;
  const result = parseUpdateCsvText(csv);

  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].id, '66');
  assert.equal(result.rows[0].entry.pos, 'noun,adj');
  assert.equal(result.rows[0].entry.meaning, 'đối diện, trái ngược');
  assert.equal(result.rows[0].entry.example, 'The bank is opposite the station, near the park.');
  assert.equal(result.rows[0].valid, true);
});

check('buildCsvText includeId: round-trip header 7 cột', () => {
  const csv = buildCsvText([
    {
      id: 66,
      word: 'enter',
      pos: 'verb',
      ipa: '/ˈentər/',
      meaning: 'đi vào',
      example: 'Students enter the building.',
      sub: 'entrance /ˈentrəns/ (n)'
    }
  ], { includeId: true });
  const lines = csv.split('\n');

  assert.equal(lines[0], UPDATE_CSV_HEADERS.join(','));
  assert.equal(lines[0], 'id,word,pos,ipa,meaning,example,sub');
  assert.equal(lines[1], '66,enter,verb,/ˈentər/,đi vào,Students enter the building.,entrance /ˈentrəns/ (n)');

  const result = parseUpdateCsvText(csv);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].id, '66');
  assert.equal(result.rows[0].entry.word, 'enter');
});

console.log('Import test suite:');
console.log(checks.join('\n'));
console.log(process.exitCode ? '\n✗ Có test thất bại' : '\n✓ Tất cả test import đã qua');
