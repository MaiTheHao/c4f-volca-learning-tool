#!/usr/bin/env node
/**
 * Kiểm thử kiến trúc modular trong src/.
 * Exit non-zero và in rõ từng vi phạm nếu kiến trúc không hợp lệ.
 *
 * Phạm vi kiểm tra:
 *  1. Root có index.js ngang hàng src/; src/{core,shared,modules} tồn tại;
 *     các thư mục cũ (platform/, languages/, shared/ root, public/) đã bị xóa.
 *  2. shared/ không phụ thuộc core/ hay modules/.
 *  3. Module theo domain trong src/modules/ có controller/{api,view}, service,
 *     dao, dto; module chỉ được import nội bộ module hoặc src/shared/.
 *  4. core/ được phép compose modules và shared.
 *  5. Không import/tham chiếu chéo EN <-> ZH trong code runtime/client.
 *  6. Client web chỉ import /shared/algorithm.js từ /shared/.
 *  7. Không còn tham chiếu shared/vocab* hay API chung cũ /api/vocab.
 */
import assert from 'node:assert/strict';
import { access, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const CORE = path.join(SRC, 'core');
const SHARED = path.join(SRC, 'shared');
const MODULES = path.join(SRC, 'modules');

const OLD_PATHS = [
  'platform',
  'languages',
  'shared',
  'public',
  'src/server.js',
  'src/routes/vocabRoutes.js',
  'src/controllers/vocabController.js',
  'src/services/storageService.js'
];

const checks = [];

async function check(name, fn) {
  try {
    await fn();
    checks.push(`  ✓ ${name}`);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    checks.push(`  ✗ ${name}\n    ${message.split('\n').join('\n    ')}`);
    process.exitCode = 1;
  }
}

async function exists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function isDir(target) {
  try {
    return (await stat(target)).isDirectory();
  } catch {
    return false;
  }
}

// Duyệt đệ quy, trả đường dẫn tương đối (dấu /) của mọi file.
async function walk(dir, base = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const out = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walk(full, base)));
    } else if (entry.isFile()) {
      out.push(path.relative(base, full).split(path.sep).join('/'));
    }
  }
  return out;
}

function isInside(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function stripComments(text) {
  return text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !/^\s*\/\//.test(line))
    .join('\n');
}

// Trích mọi import/export-from/dynamic import/require trong nội dung JS.
function extractImportSpecifiers(content) {
  const patterns = [
    /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  ];
  const specifiers = [];
  for (const pattern of patterns) {
    for (const match of content.matchAll(pattern)) specifiers.push(match[1]);
  }
  return specifiers;
}

async function listModules() {
  const entries = await readdir(MODULES, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

const CHECKS = [
  [
    'layout: index.js ngang hàng src/ và cấu trúc core/shared/modules',
    async () => {
      assert.ok(await exists(path.join(ROOT, 'index.js')), 'thiếu index.js ở root (ngang hàng src/)');
      assert.ok(await isDir(SRC), 'thiếu thư mục src/');
      for (const dir of ['core', 'shared', 'modules']) {
        assert.ok(await isDir(path.join(SRC, dir)), `thiếu src/${dir}/`);
      }
      for (const rel of OLD_PATHS) {
        assert.equal(await exists(path.join(ROOT, rel)), false, `thư mục/file cũ vẫn tồn tại: ${rel}`);
      }
    }
  ],
  [
    'sharedIsolation: shared chỉ phụ thuộc nội bộ shared, không core/modules',
    async () => {
      assert.ok(await exists(path.join(SHARED, 'algorithm.js')), 'thiếu src/shared/algorithm.js');
      for (const rel of await walk(SHARED)) {
        if (!/\.(?:js|mjs|cjs)$/i.test(rel)) continue;
        const full = path.join(SHARED, rel);
        const content = await readFile(full, 'utf8');
        for (const specifier of extractImportSpecifiers(content)) {
          if (!specifier.startsWith('.')) continue;
          const target = path.resolve(path.dirname(full), specifier);
          assert.ok(
            isInside(SHARED, target),
            `shared/${rel} phụ thuộc ngoài shared: ${specifier}`
          );
          assert.equal(
            isInside(CORE, target) || isInside(MODULES, target),
            false,
            `shared/${rel} không được phụ thuộc core/modules: ${specifier}`
          );
        }
      }
    }
  ],
  [
    'moduleMvcAndDependencyRule: module theo domain có controller(api,view)/service/dao/dto và chỉ phụ thuộc shared + nội bộ',
    async () => {
      const modules = await listModules();
      assert.ok(modules.includes('vocab'), `src/modules phải có module vocab; gặp: ${modules.join(', ')}`);
      assert.equal(await exists(path.join(MODULES, 'en')), false, 'không tách module theo ngôn ngữ (modules/en)');
      assert.equal(await exists(path.join(MODULES, 'zh')), false, 'không tách module theo ngôn ngữ (modules/zh)');

      for (const mod of modules) {
        const moduleDir = path.join(MODULES, mod);
        const requiredDirs = [
          'controller/api',
          'controller/view',
          'service',
          'dao',
          'dto'
        ];
        for (const relDir of requiredDirs) {
          const target = path.join(moduleDir, relDir);
          assert.ok(await isDir(target), `module ${mod}: thiếu ${relDir}/`);
        }
        for (const relDir of ['controller/api', 'service', 'dao', 'dto']) {
          const files = await walk(path.join(moduleDir, relDir));
          assert.ok(files.some((file) => file.endsWith('.js')), `module ${mod}: ${relDir}/ phải có file JS`);
        }
        for (const lang of ['en', 'zh']) {
          const viewDir = path.join(moduleDir, 'controller/view', lang);
          assert.ok(await isDir(viewDir), `module ${mod}: thiếu controller/view/${lang}/`);
          const viewFiles = await walk(viewDir);
          assert.ok(viewFiles.includes('index.html'), `module ${mod}: controller/view/${lang}/ phải có index.html`);
          assert.ok(await isDir(path.join(moduleDir, 'dto', lang)), `module ${mod}: thiếu dto/${lang}/`);
        }

        for (const rel of await walk(moduleDir)) {
          if (!/\.(?:js|mjs|cjs)$/i.test(rel)) continue;
          const full = path.join(moduleDir, rel);
          const content = await readFile(full, 'utf8');
          for (const specifier of extractImportSpecifiers(content)) {
            if (specifier.startsWith('/')) {
              assert.equal(
                specifier,
                '/shared/algorithm.js',
                `${mod}/${rel} import tuyệt đối không hợp lệ: ${specifier}`
              );
              continue;
            }
            if (!specifier.startsWith('.')) continue; // package / node builtin
            const target = path.resolve(path.dirname(full), specifier);
            assert.equal(
              isInside(CORE, target),
              false,
              `${mod}/${rel} không được phụ thuộc core: ${specifier}`
            );
            for (const other of modules) {
              if (other === mod) continue;
              assert.equal(
                isInside(path.join(MODULES, other), target),
                false,
                `${mod}/${rel} không được phụ thuộc module ${other}: ${specifier}`
              );
            }
            const ownOrShared = isInside(moduleDir, target) || isInside(SHARED, target);
            assert.ok(
              ownOrShared,
              `${mod}/${rel} chỉ được phụ thuộc shared hoặc nội bộ module, gặp: ${specifier}`
            );
          }
        }
      }
    }
  ],
  [
    'coreComposesModules: core phụ thuộc module vocab và mount cả EN/ZH',
    async () => {
      const serverFile = path.join(CORE, 'server.js');
      assert.ok(await exists(serverFile), 'thiếu src/core/server.js');
      const content = await readFile(serverFile, 'utf8');
      const specifiers = extractImportSpecifiers(content);
      const modules = await listModules();
      for (const mod of modules) {
        assert.ok(
          specifiers.some((specifier) => specifier.includes(`../modules/${mod}/`)),
          `core/server.js phải compose module ${mod}`
        );
      }
      for (const lang of ['en', 'zh']) {
        assert.ok(content.includes(`/api/${lang}/vocab`), `core/server.js phải mount /api/${lang}/vocab`);
      }
    }
  ],
  [
    'noCrossLanguageImportsAndReferences: không import/tham chiếu chéo EN <-> ZH',
    async () => {
      const modules = await listModules();
      for (const mod of modules) {
        const moduleDir = path.join(MODULES, mod);
        for (const lang of ['en', 'zh']) {
          const other = lang === 'en' ? 'zh' : 'en';
          const scanDirs = [
            path.join(moduleDir, 'controller', 'view', lang),
            path.join(moduleDir, 'dto', lang)
          ];
          const patterns = [
            new RegExp(`src/modules/${mod}/(?:controller/view|dto)/${other}\\b`),
            new RegExp(`/api/${other}(?=/|['"\`?]|$)`),
            new RegExp(`/${other}(?=/|['"\`])`),
            new RegExp(`data/${other}\\b`),
            new RegExp(`\\.\\./${other}\\b`)
          ];
          for (const scanDir of scanDirs) {
            const base = moduleDir;
            for (const rel of await walk(scanDir)) {
              if (!/\.(?:js|mjs|cjs|html)$/i.test(rel) || /(?:^|\/)vendor\//.test(rel)) continue;
              const content = await readFile(path.join(scanDir, rel), 'utf8');
              const display = path.join(path.relative(base, scanDir), rel);
              const specifiers = extractImportSpecifiers(content);
              for (const specifier of specifiers) {
                assert.equal(
                  specifier.includes(`/${other}/`) || specifier.includes(`../${other}/`),
                  false,
                  `${mod}/${lang}/${display} import chéo sang ${other}: ${specifier}`
                );
              }
              for (const pattern of patterns) {
                const match = content.match(pattern);
                assert.equal(
                  match,
                  null,
                  `${mod}/${lang}/${display} tham chiếu chéo ngôn ngữ khác: "${match?.[0] ?? ''}"`
                );
              }
            }
          }
        }
      }
    }
  ],
  [
    'clientWebSharedBoundary: client web chỉ import /shared/algorithm.js từ /shared/',
    async () => {
      const modules = await listModules();
      for (const mod of modules) {
        for (const lang of ['en', 'zh']) {
          const webDir = path.join(MODULES, mod, 'controller', 'view', lang);
          assert.ok(await exists(webDir), `thiếu controller/view/${lang} của module ${mod}`);
          const files = await walk(webDir);
          let hasSharedAlgorithm = false;
          for (const rel of files) {
            const content = await readFile(path.join(webDir, rel), 'utf8');
            assert.equal(
              content.includes('/shared/vocabImport.js'),
              false,
              `module ${mod}/${lang}/view/${rel} còn tham chiếu /shared/vocabImport.js`
            );
            assert.equal(
              content.includes('/shared/vocabUpdate.js'),
              false,
              `module ${mod}/${lang}/view/${rel} còn tham chiếu /shared/vocabUpdate.js`
            );
            if (!rel.endsWith('.js') || rel.startsWith('vendor/')) continue;
            for (const specifier of extractImportSpecifiers(content)) {
              if (specifier.startsWith('/shared/')) {
                assert.equal(
                  specifier,
                  '/shared/algorithm.js',
                  `module ${mod}/${lang}/view/${rel} chỉ được import /shared/algorithm.js, gặp ${specifier}`
                );
                hasSharedAlgorithm = true;
              } else if (specifier.startsWith('/')) {
                assert.fail(`module ${mod}/${lang}/view/${rel} import đường dẫn tuyệt đối không hợp lệ: ${specifier}`);
              } else {
                assert.ok(
                  specifier.startsWith('./'),
                  `module ${mod}/${lang}/view/${rel} chỉ được import tương đối trong module: ${specifier}`
                );
              }
            }
          }
          assert.ok(hasSharedAlgorithm, `module ${mod}/${lang}/view không file nào import /shared/algorithm.js`);
        }
      }
    }
  ],
  [
    'noLegacySharedOrApi: không còn tham chiếu shared/vocab* hay API chung cũ /api/vocab',
    async () => {
      for (const rel of await walk(SRC)) {
        if (/(?:^|\/)vendor\//.test(rel)) continue;
        const raw = await readFile(path.join(SRC, rel), 'utf8');
        const code = stripComments(raw);
        assert.equal(
          /shared\/vocab(?:Import|Update)/.test(code),
          false,
          `src/${rel} còn tham chiếu shared/vocab*`
        );
        assert.equal(
          /(?:^|['"`])\/api\/vocab(?:\/|['"`?]|$)/m.test(code),
          false,
          `src/${rel} còn tham chiếu API chung cũ /api/vocab`
        );
      }
    }
  ]
];

for (const [name, fn] of CHECKS) {
  await check(name, fn);
}

console.log('Architecture test suite:');
console.log(checks.join('\n'));
if (process.exitCode) {
  console.error('\n✗ Kiến trúc có vi phạm');
} else {
  console.log(`\n✓ Kiến trúc hợp lệ (${checks.length}/${checks.length} check)`);
}
