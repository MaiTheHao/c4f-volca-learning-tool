#!/usr/bin/env node
/**
 * Kiểm thử tĩnh asset web ZH (node:assert, đọc file trực tiếp từ đĩa).
 * Exit non-zero khi có vi phạm tự chứa / hook cấu hình / ranh giới import.
 */
import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODULE_DIR = path.resolve(HERE, '..', '..', 'src', 'modules', 'vocab');
const WEB_DIR = path.join(MODULE_DIR, 'controller', 'view', 'zh');
const DTO_DIR = path.join(MODULE_DIR, 'dto', 'zh');

const REQUIRED_FILES = [
  'index.html',
  'app.js',
  'api.js',
  'importQueue.js',
  'speech.js',
  'aiPrompts.js',
  'icons.js',
  'style.css',
  'vendor/lucide.min.js',
  'vendor/lucide.LICENSE'
];

const DTO_FILES = ['schema.js', 'sampleCsv.js'];

const TEXT_FILES = [
  'index.html',
  'app.js',
  'api.js',
  'importQueue.js',
  'speech.js',
  'aiPrompts.js',
  'icons.js',
  'style.css',
  'vendor/lucide.min.js',
  'vendor/lucide.LICENSE'
];

// Các chuỗi tham chiếu chéo bị cấm trong asset ZH.
const FORBIDDEN_REFERENCES = [
  '/shared/vocabImport.js',
  '/shared/vocabUpdate.js',
  '/api/en',
  '/en/',
  'public/'
];

const CJK_FONT_STACK = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", "Source Han Sans SC", sans-serif';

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

function webPath(relative) {
  return path.join(WEB_DIR, relative);
}

async function readWeb(relative) {
  return readFile(webPath(relative), 'utf8');
}

async function readDto(relative) {
  return readFile(path.join(DTO_DIR, relative), 'utf8');
}

async function run() {
  await check('zhAssetsSelfContained: đủ file asset bắt buộc và không tham chiếu chéo', async () => {
    for (const file of REQUIRED_FILES) {
      await access(webPath(file));
    }
    for (const file of DTO_FILES) {
      await access(path.join(DTO_DIR, file));
    }

    const schema = await readDto('schema.js');
    for (const forbidden of FORBIDDEN_REFERENCES) {
      assert.equal(
        schema.includes(forbidden),
        false,
        `dto/schema.js không được chứa tham chiếu ${forbidden}`
      );
    }

    for (const file of TEXT_FILES) {
      const content = await readWeb(file);
      for (const forbidden of FORBIDDEN_REFERENCES) {
        assert.equal(
          content.includes(forbidden),
          false,
          `${file} không được chứa tham chiếu ${forbidden}`
        );
      }
    }

    const html = await readWeb('index.html');
    assert.ok(html.includes('href="./style.css"'), 'index.html phải dùng ./style.css');
    assert.ok(html.includes('src="./vendor/lucide.min.js"'), 'index.html phải dùng ./vendor/lucide.min.js');
    assert.ok(html.includes('src="./app.js"'), 'index.html phải dùng ./app.js');
    assert.ok(!html.includes('href="/css/'), 'index.html không được tham chiếu /css/ tuyệt đối');
    assert.ok(!html.includes('src="/js/'), 'index.html không được tham chiếu /js/ tuyệt đối');
    assert.ok(!html.includes('src="/vendor/'), 'index.html không được tham chiếu /vendor/ tuyệt đối');

    // Vendor lucide phải cùng version với bản gốc (so khớp kích thước/license header).
    const license = await readWeb('vendor/lucide.LICENSE');
    assert.match(license, /ISC License/i, 'vendor/lucide.LICENSE phải là license ISC của Lucide');
    const vendor = await readWeb('vendor/lucide.min.js');
    assert.ok(vendor.length > 1000, 'vendor/lucide.min.js phải là bundle thật');
  });

  await check('zhHooksAndConfig: API base, localStorage key, speech zh-CN, font CJK, header CSV AI, toneless pinyin', async () => {
    const api = await readWeb('api.js');
    assert.match(api, /const\s+API_BASE\s*=\s*['"]\/api\/zh\/vocab['"]/, 'api.js phải có API_BASE = /api/zh/vocab');
    assert.ok(!api.includes("'/api/vocab'"), 'api.js không được trỏ API chung kiểu cũ');

    const queue = await readWeb('importQueue.js');
    const keyMatch = queue.match(/DEFAULT_STORAGE_KEY\s*=\s*['"]([^'"]+)['"]/);
    assert.ok(keyMatch, 'importQueue.js phải khai báo DEFAULT_STORAGE_KEY');
    assert.notEqual(keyMatch[1], 'vocab_import_queue_v1', 'key localStorage ZH phải khác key queue');
    assert.ok(queue.includes('localStorage'), 'importQueue.js phải dùng localStorage');

    const speech = await readWeb('speech.js');
    assert.ok(speech.includes('zh-CN'), 'speech.js phải ưu tiên zh-CN');
    assert.match(speech, /startsWith\(\s*['"]zh['"]\s*\)/, 'speech.js phải fallback voice bắt đầu bằng zh');
    assert.match(speech, /giọng đọc tiếng Trung/i, 'speech.js phải có thông báo tiếng Việt khi thiếu giọng Trung');
    assert.match(speech, /[àáâãèéêìíòóôõùúýăđĩũơưởửữỷỹ]/i, 'thông báo speech phải có dấu tiếng Việt');

    const style = await readWeb('style.css');
    assert.ok(style.includes(CJK_FONT_STACK), 'style.css phải chứa font stack CJK hệ thống');
    assert.ok(style.includes('.hanzi'), 'style.css phải có style cho Hán tự');
    assert.ok(style.includes('.pinyin'), 'style.css phải có style cho pinyin');

    const prompts = await readWeb('aiPrompts.js');
    assert.ok(
      prompts.includes('word,pinyin,pos,meaning,example,examplePinyin,sub'),
      'aiPrompts.js phải chứa đúng header CSV ZH'
    );

    const app = await readWeb('app.js');
    assert.ok(app.includes('toTonelessPinyin'), 'app.js phải dùng toTonelessPinyin để tìm pinyin không dấu');
    assert.ok(app.includes('previewNextIntervals'), 'app.js phải dùng previewNextIntervals từ /shared/algorithm.js');
    assert.ok(app.includes('zh-vocab-import-sample.csv'), 'app.js phải có download CSV mẫu ZH');
  });

  await check('zhSharedImportBoundary: chỉ import /shared/algorithm.js, schema/sampleCsv dùng đường dẫn tương đối', async () => {
    const entries = await readdir(WEB_DIR, { withFileTypes: true });
    const jsFiles = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
      .map((entry) => entry.name)
      .sort();

    const dtoEntries = await readdir(DTO_DIR, { withFileTypes: true });
    const dtoFiles = dtoEntries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
      .map((entry) => entry.name)
      .sort();

    assert.ok(jsFiles.includes('app.js'), 'thiếu app.js trong controller/view ZH');
    assert.ok(dtoFiles.includes('schema.js'), 'schema.js phải nằm trong dto ZH');
    assert.ok(dtoFiles.includes('sampleCsv.js'), 'sampleCsv.js phải nằm trong dto ZH');

    const importPattern = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
    const sharedSpecifiers = new Set();
    const appSpecifiers = [];
    const byFile = {};

    for (const file of jsFiles) {
      const content = await readWeb(file);
      const specifiers = [...content.matchAll(importPattern)].map((match) => match[1]);
      byFile[file] = specifiers;

      for (const specifier of specifiers) {
        if (specifier.startsWith('/shared/')) {
          sharedSpecifiers.add(specifier);
          assert.equal(
            specifier,
            '/shared/algorithm.js',
            `${file} chỉ được import /shared/algorithm.js, gặp ${specifier}`
          );
        } else if (specifier.startsWith('/')) {
          assert.fail(`${file} không được import đường dẫn tuyệt đối ${specifier}`);
        } else {
          assert.ok(
            specifier.startsWith('./'),
            `${file} phải import asset cùng module bằng đường dẫn tương đối ./, gặp ${specifier}`
          );
        }
      }
    }

    assert.ok(sharedSpecifiers.has('/shared/algorithm.js'), 'app.js phải import /shared/algorithm.js');
    assert.ok(byFile['app.js'].includes('./dto/schema.js'), 'app.js phải import ./dto/schema.js');
    assert.ok(byFile['app.js'].includes('./dto/sampleCsv.js'), 'app.js phải import ./dto/sampleCsv.js');
    assert.ok(byFile['importQueue.js'].includes('./dto/schema.js'), 'importQueue.js phải import ./dto/schema.js');
    const sampleCsvContent = await readDto('sampleCsv.js');
    assert.ok(sampleCsvContent.includes("from './schema.js'"), 'sampleCsv.js phải import ./schema.js');

    // Schema DTO là pure module, không import vượt module.
    const schemaContent = await readDto('schema.js');
    assert.deepEqual([...schemaContent.matchAll(importPattern)], [], 'dto/schema.js không nên import module khác');

    // Không file nào trong web ZH được import module nằm ngoài thư mục web ZH, trừ /shared/algorithm.js.
    for (const [file, specifiers] of Object.entries(byFile)) {
      for (const specifier of specifiers) {
        assert.ok(
          specifier === '/shared/algorithm.js' || specifier.startsWith('./'),
          `${file} có import vượt ranh giới module: ${specifier}`
        );
      }
    }
  });

  console.log(checks.join('\n'));
  if (process.exitCode) {
    console.error('\nWeb asset ZH test FAILED');
  } else {
    console.log(`\nWeb asset ZH test PASSED (${checks.length}/${checks.length})`);
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
