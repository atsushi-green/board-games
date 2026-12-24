import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/table/seats.js';
import '../src/games/yokubari-diver/config.js';
import '../src/games/yokubari-diver/rules.js';
import '../src/games/yokubari-diver/bot.js';
import '../src/games/yokubari-diver/awards.js';
import '../src/games/yokubari-diver/layout.js';

const { rules, bot, awards, layout } = globalThis.YokubariDiver;

/** CPU 同士で1試合を最後まで進める。people で性格を決められる */
function playGame(players, seed, eachDecision = () => {}, people = null) {
  const rng = rules.seededRng(seed);
  people ??= Array.from({ length: players }, () => bot.createPersonality(rng));
  const game = rules.createGame({ players, dives: 5, rng });
  while (!game.dive || !rules.isLastDive(game)) {
    rules.startDive(game);
    while (!rules.isDiveOver(game)) {
      if (rules.descend(game, rng).type === 'attack') break;
      const held = people.map((person, i) => (game.dive.diving[i]
        ? bot.wantsToDive(game, i, person, rng) : bot.wantsToBait(game, i, person, rng)));
      eachDecision(game, held);
      rules.decide(game, held);
    }
    rules.finishDive(game);
  }
  return game;
}

function checkAwards(history, players) {
  const given = awards.giveAwards(history, Array.from({ length: players }, (_, i) => `P${i}`));
  assert.equal(given.length, players);
  assert.equal(new Set(given.map((a) => a.title)).size, players, given.map((a) => a.title).join('・'));
  for (const { title, reason } of given) {
    assert.ok(title && reason);
    assert.doesNotMatch(reason, /undefined|NaN|null/);
  }
}

test('称号は全員にひとつずつ、同じ試合で重複しない', () => {
  const never = { greed: 1000, spite: 0 }; // 何があっても指をはなさない
  const timid = { greed: 0, spite: 1 }; // 危なくなったらすぐ上がる
  for (let seed = 1; seed <= 150; seed++) {
    const players = 2 + (seed % 5);
    checkAwards(playGame(players, seed).history, players);
    for (const odd of [1, 2, 3, 4, 5, 6]) {
      const rng = rules.seededRng(seed * 7 + odd);
      const mixed = (extreme) => Array.from({ length: 6 }, (_, i) => (i < odd ? extreme : bot.createPersonality(rng)));
      checkAwards(playGame(6, seed, undefined, mixed(never)).history, 6);
      checkAwards(playGame(6, seed, undefined, mixed(timid)).history, 6);
    }
  }
});

test('記録がまったく同じ6人でも、称号は重複しない', () => {
  const same = (value) => Array(6).fill(value);
  const empty = { depth: 2, exitDepth: same(2), exitWith: same(null), gained: same(0), lost: same(0), solo: same(false), baiters: [], attackedBy: 'shark' };
  checkAwards([empty], 6);
  checkAwards([{ ...empty, exitDepth: same(null), attackedBy: null }], 6); // 全員が休んだ
});

test('エサの手柄は、まいた次の1段で起きた襲撃だけ', () => {
  const dive = {
    depth: 5, attackedBy: 'shark', lost: [0, 8, 6], gained: [3, 0, 0], solo: [true, false, false],
    exitDepth: [3, 5, 5], exitWith: [[], null, null],
  };
  const hit = awards.measure([{ ...dive, baiters: [{ depth: 4, who: [0] }] }], 3);
  assert.equal(hit[0].bait, 14);
  const early = awards.measure([{ ...dive, baiters: [{ depth: 3, who: [0] }] }], 3);
  assert.equal(early[0].bait, 0);
});

test('CPU は、きけん度0では浮上せず、まけないエサはまかない', () => {
  for (let seed = 1; seed <= 60; seed++) {
    playGame(5, seed, (game, held) => held.forEach((down, i) => {
      if (game.dive.diving[i] && rules.risk(game) === 0 && !game.baitLeft.some((_, j) => rules.canBait(game, j))) assert.ok(down);
      if (!game.dive.diving[i] && down) assert.ok(rules.canBait(game, i));
    }));
  }
});

const SCREENS = {
  'iPad 横': [1180, 820], 'iPad 縦': [820, 1180], 'iPad mini': [1133, 744], 'iPad Pro': [1366, 1024],
  'Android 横': [1280, 800], 'スマホ 横': [844, 390],
};
/** 2〜6人の座り方をすべて */
const seatings = Array.from({ length: 256 }, (_, bits) => [0, 1, 2, 3, 4, 5, 6, 7].filter((s) => bits & (1 << s)))
  .filter((seats) => seats.length >= 2 && seats.length <= 6);

for (const [name, [width, height]] of Object.entries(SCREENS)) {
  test(`${name}: どう座っても、穴・浮き輪・メニューが重ならず、画面に収まる`, () => {
    const insets = { left: 0, right: 0, top: 24, bottom: 20 };
    for (const seats of seatings) {
      const at = `席 ${seats.join(',')}`;
      const { pads, hole, outer, menu } = layout.computeLayout(width, height, insets, seats);
      assert.ok(hole.r > Math.min(width, height) * 0.2, `${at}: 穴が小さすぎる ${hole.r}`);
      assert.ok(hole.y - outer >= insets.top && hole.y + outer <= height - insets.bottom + 1, `${at}: 輪がはみ出す`);
      for (const { float, floatRadius } of pads) {
        assert.ok(float.x - floatRadius >= 0 && float.x + floatRadius <= width, `${at}: 浮き輪が横にはみ出す`);
        assert.ok(float.y - floatRadius >= insets.top - 1 && float.y + floatRadius <= height - insets.bottom + 1, `${at}: 浮き輪が縦にはみ出す`);
        assert.ok(Math.hypot(float.x - hole.x, float.y - hole.y) > outer + floatRadius, `${at}: 浮き輪と輪が重なる`);
        assert.ok(Math.hypot(float.x - menu.x, float.y - menu.y) > floatRadius + 23, `${at}: メニューと浮き輪が重なる`);
      }
      pads.forEach((a, i) => pads.slice(i + 1).forEach((b) => {
        assert.ok(Math.hypot(a.float.x - b.float.x, a.float.y - b.float.y) > a.floatRadius * 2, `${at}: 浮き輪同士が重なる`);
      }));
    }
  });
}
