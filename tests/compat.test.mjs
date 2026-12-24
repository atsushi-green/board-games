import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

// 家で余っている古い iPad でも遊べるように、iPadOS 15 の Safari にない機能を使っていないかを調べる
const TOO_NEW = {
  'ctx.roundRect': /\.roundRect\(/,
  'Array.at': /(?<!\.)\.at\(/, // 「...at(」（関数 at の展開）は別物
  'findLast': /\.findLast(Index)?\(/,
  'toSorted など': /\.to(Sorted|Reversed|Spliced)\(/,
  'groupBy': /\bgroupBy\(/,
  'structuredClone': /\bstructuredClone\(/,
  'createConicGradient': /createConicGradient/,
  'OffscreenCanvas': /OffscreenCanvas/,
};

test('iPadOS 15 にない機能を使っていない', async () => {
  const src = new URL('../src/', import.meta.url);
  const files = (await readdir(src, { recursive: true })).filter((file) => file.endsWith('.js'));
  assert.ok(files.length > 10);
  for (const file of files) {
    const lines = (await readFile(new URL(file, src), 'utf8')).split('\n').map((line) => line.replace(/\/\/.*|^\s*\/?\*.*/, ''));
    for (const [name, pattern] of Object.entries(TOO_NEW)) {
      const n = lines.findIndex((line) => pattern.test(line));
      assert.equal(n, -1, `src/${file} の ${n + 1}行目で ${name} を使っている`);
    }
  }
});
