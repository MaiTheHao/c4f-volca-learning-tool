#!/usr/bin/env node
// Kiểm thử kho JSON atomic: đọc/ghi/backup/cách ly, dùng thư mục tạm.
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createJsonStore } from '../storage/atomicJsonStore.js';
import { wrapAsync } from '../http/wrapAsync.js';

// Bản rỗng trung lập cho kiểm thử.
const emptyData = () => ({ items: [] });

// Chuẩn hóa: chấp nhận mảng trần hoặc object thiếu trường.
function normalizeData(raw) {
  if (Array.isArray(raw)) return { items: raw };
  if (!raw || typeof raw !== 'object') return { items: [] };
  return { items: Array.isArray(raw.items) ? raw.items : [] };
}

function makeStore(filePath) {
  return createJsonStore({ filePath, empty: emptyData, normalize: normalizeData });
}

function makeDir() {
  return mkdtemp(path.join(os.tmpdir(), 'atomic-store-'));
}

const checks = [];
async function check(name, fn) {
  try {
    await fn();
    checks.push(`  ✓ ${name}`);
  } catch (err) {
    checks.push(`  ✗ ${name}\n    ${err && err.stack ? err.stack : String(err)}`);
    process.exitCode = 1;
  }
}

await check('storeEmptyRead: thiếu tập tin -> read() trả bản rỗng', async () => {
  const dir = await makeDir();
  try {
    const filePath = path.join(dir, 'data.json');
    const store = makeStore(filePath);
    assert.equal(store.filePath, filePath);
    assert.deepEqual(await store.read(), { items: [] });
    // normalize áp lên dữ liệu đọc được (mảng trần -> object).
    await writeFile(filePath, '[1, 2]', 'utf8');
    assert.deepEqual(await store.read(), { items: [1, 2] });
    // JSON hỏng thì ném lỗi để tầng trên diễn giải.
    await writeFile(filePath, '{hong', 'utf8');
    await assert.rejects(() => store.read(), SyntaxError);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await check('storeWriteAtomicSerialized: ghi đồng thời -> khớp lần cuối, sạch tmp', async () => {
  const dir = await makeDir();
  try {
    const filePath = path.join(dir, 'data.json');
    const store = makeStore(filePath);
    const first = { items: [1] };
    const second = { items: [2] };
    const third = { items: [3] };
    const results = await Promise.all([store.write(first), store.write(second), store.write(third)]);
    assert.deepEqual(results[2], third);
    assert.deepEqual(JSON.parse(await readFile(filePath, 'utf8')), third);
    assert.deepEqual(await store.read(), third);
    const leftover = (await readdir(dir)).filter((name) => name.endsWith('.tmp'));
    assert.deepEqual(leftover, []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await check('storeBackupSameDir: có nguồn -> copy cùng thư mục; vắng nguồn -> null', async () => {
  const dir = await makeDir();
  try {
    const filePath = path.join(dir, 'data.json');
    const store = makeStore(filePath);
    assert.equal(await store.backup(), null);
    await store.write({ items: [7] });
    const target = await store.backup();
    assert.ok(target);
    assert.equal(path.dirname(target), dir);
    assert.match(path.basename(target), /^data\.backup-.+\.json$/);
    assert.equal(await readFile(target, 'utf8'), await readFile(filePath, 'utf8'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await check('storeIsolation: hai kho riêng -> ghi/backup kho này không chạm kho kia', async () => {
  const dir = await makeDir();
  try {
    const storeA = makeStore(path.join(dir, 'a.json'));
    const storeB = makeStore(path.join(dir, 'b.json'));
    await storeA.write({ items: [1] });
    await storeB.write({ items: [2] });
    const beforeB = await readFile(storeB.filePath, 'utf8');
    await storeA.write({ items: [3] });
    await storeA.backup();
    assert.equal(await readFile(storeB.filePath, 'utf8'), beforeB);
    assert.deepEqual(await storeB.read(), { items: [2] });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await check('routerForwardsAsyncError: wrapAsync đẩy lỗi async sang next', async () => {
  const failure = new Error('hong async');
  let captured = null;
  const failing = wrapAsync(async () => {
    throw failure;
  });
  await failing({}, {}, (err) => {
    captured = err;
  });
  assert.equal(captured, failure);

  let called = false;
  let nextCalled = false;
  const passing = wrapAsync(async () => {
    called = true;
  });
  await passing(
    {},
    {},
    () => {
      nextCalled = true;
    }
  );
  assert.equal(called, true);
  assert.equal(nextCalled, false);
});

console.log('Atomic store test suite:');
console.log(checks.join('\n'));
console.log(process.exitCode ? '\n✗ Có kiểm thử thất bại' : '\n✓ Tất cả kiểm thử đã qua');
