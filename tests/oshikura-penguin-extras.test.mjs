import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/table/seats.js';
import '../src/games/oshikura-penguin/config.js';
import '../src/games/oshikura-penguin/ice.js';
import '../src/games/oshikura-penguin/rules.js';
import '../src/games/oshikura-penguin/bot.js';
import '../src/games/oshikura-penguin/awards.js';
import '../src/games/oshikura-penguin/layout.js';

const { config, ice: iceKit, rules, bot, awards, layout } = globalThis.OshikuraPenguin;
const { seededRng } = iceKit;
const { FLOCK, SLIDE } = config;

// ───────── 配置 ─────────

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const SCREENS = [
  ['iPad 横', 1180, 820, { ...NONE, top: 24, bottom: 20 }, 30], ['iPad 縦', 820, 1180, { ...NONE, top: 24, bottom: 20 }, 30],
  ['iPad mini 横', 1024, 768, NONE, 26], ['iPad Pro 縦', 1024, 1366, NONE, 38], ['Android 横', 1280, 800, NONE, 30],
  ['スマホ 横', 844, 390, { top: 0, right: 47, bottom: 21, left: 47 }, 12], ['スマホ 縦', 390, 844, { ...NONE, top: 47, bottom: 34 }, 12],
];
const SEATINGS = [];
for (let bits = 0; bits < 256; bits++) {
  const seats = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => bits & (1 << i));
  if (seats.length >= 2 && seats.length <= 6) SEATINGS.push(seats);
}

test('どの画面・どの座り方でも、氷・席・メニューボタンが重ならない', () => {
  for (const [name, w, h, insets, least] of SCREENS) {
    for (const seats of SEATINGS) {
      const at = `${name} 席${seats}`;
      const { field, pads, menu, hintAt } = layout.computeLayout(w, h, insets, seats, FLOCK[seats.length] * seats.length);
      assert.ok(field.scale >= least, `${at}：ペンギンが小さすぎる ${field.scale.toFixed(1)}px`);
      const [a, b] = [field.width / 2, field.height / 2];
      assert.ok(field.center.x - a >= insets.left && field.center.x + a <= w - insets.right && field.center.y - b >= insets.top && field.center.y + b <= h - insets.bottom, `${at}：氷がはみ出す`);
      const boxes = pads.flatMap((pad) => pad.boxes);
      for (const { x0, y0, x1, y1 } of boxes) {
        assert.ok(x0 >= insets.left && x1 <= w - insets.right && y0 >= insets.top && y1 <= h - insets.bottom, `${at}：席がはみ出す`);
        for (let i = 0; i < 48; i++) { // 氷のふちが、席にかからない
          const t = (i / 48) * Math.PI * 2;
          const round = (Math.abs(Math.cos(t) / a) ** 2.5 + Math.abs(Math.sin(t) / b) ** 2.5) ** (-1 / 2.5);
          const [x, y] = [field.center.x + Math.cos(t) * round, field.center.y + Math.sin(t) * round];
          assert.ok(!(x > x0 && x < x1 && y > y0 && y < y1), `${at}：氷が席にかかる`);
        }
        assert.ok(Math.hypot(Math.max(x0 - menu.x, 0, menu.x - x1), Math.max(y0 - menu.y, 0, menu.y - y1)) > 23, `${at}：メニューが席にかかる`);
      }
      assert.ok(menu.room > -8, `${at}：メニューが氷に深くかかる ${menu.room.toFixed(1)}`);
      assert.ok(hintAt >= 0.38 && hintAt <= 0.63);
    }
  }
});

test('画面を回しても、氷の上での向きと、席の人の位置の関係は変わらない', () => {
  const seats = [0, 2, 3, 4, 6, 7];
  const views = [[1180, 820], [820, 1180]].map(([w, h]) => layout.computeLayout(w, h, NONE, seats, 12));
  for (const { field } of views) {
    const p = layout.toScreen(field, 1.5, -0.7);
    const back = layout.toField(field, p.x, p.y);
    assert.ok(Math.hypot(back.x - 1.5, back.y + 0.7) < 1e-9);
    const way = layout.wayToScreen(field, layout.wayToField(field, 0.3, -0.8));
    assert.ok(Math.hypot(way.x - 0.3, way.y + 0.8) < 1e-9);
    // 向きの角度と、向きのベクトルは同じ方を指す
    const shown = layout.wayToScreen(field, { x: Math.cos(0.6), y: Math.sin(0.6) });
    const angle = layout.toScreenAngle(field, 0.6);
    assert.ok(Math.hypot(shown.x - Math.cos(angle), shown.y - Math.sin(angle)) < 1e-9);
  }
  seats.forEach((_, i) => {
    const [p, q] = views.map(({ field, pads }) => layout.toField(field, pads[i].dial.x, pads[i].dial.y)).map(({ x, y }) => Math.atan2(y, x));
    const turn = Math.abs(Math.atan2(Math.sin(p - q), Math.cos(p - q)));
    assert.ok(turn < 0.35, `席${seats[i]} が ${turn.toFixed(2)} ずれる`);
  });
});

// ───────── CPU ─────────

test('CPU：いつも引ける範囲のねらいを返し、つよい CPU は、ふちの相手を落とす', () => {
  for (const level of Object.keys(bot.LEVELS)) {
    const rng = seededRng(3);
    const game = rules.createGame({ players: 4 });
    const floe = rules.startFloe(game, rng);
    for (let i = 0; i < 6; i++) {
      const { x, y } = bot.decide(floe, i % 4, [null, null, null, null], bot.createPersonality(level, rng), rng);
      assert.ok(Math.hypot(x, y) <= 1 + 1e-9);
    }
  }
  const birds = Array.from({ length: 8 }, (_, i) => ({ player: i % 2, x: 99, y: 99, sea: true, by: null }));
  const floe = { seed: 5, turn: 1, birds };
  const ice = rules.iceOf(floe);
  let edge = 0;
  while (rules.isIce(ice, 1, edge + 0.1, 0)) edge += 0.1;
  Object.assign(birds[0], { x: edge - 2.2, y: 0, sea: false });
  Object.assign(birds[1], { x: edge - 0.5, y: 0, sea: false });
  let knocked = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const rng = seededRng(seed);
    // 相手は動かないつもりでいる（矢印を見せたまま、ふぶきに入った）
    const aim = bot.decide(floe, 0, [null, rules.STAY], { ...bot.createPersonality('hard', rng), trust: 1 }, rng);
    const slide = rules.createSlide(floe, [aim, rules.STAY]);
    while (rules.step(slide, 1 / 120));
    if (slide.mode[1] === rules.SEA && slide.by[1] === 0) knocked += 1;
  }
  assert.ok(knocked >= 5, `6回のうち ${knocked}回しか落とせない`);
});

test('CPU のうその矢印は、ほんとうのねらいとはっきり違う', () => {
  const rng = seededRng(8);
  for (let i = 0; i < 200; i++) {
    const real = bot.polar(rng() * 7, 0.3 + rng() * 0.7);
    const fake = bot.decoy(real, rng);
    const cos = (real.x * fake.x + real.y * fake.y) / (Math.hypot(real.x, real.y) * Math.hypot(fake.x, fake.y));
    assert.ok(cos < 0.6);
    assert.ok(Math.hypot(fake.x, fake.y) > SLIDE.dead && Math.hypot(fake.x, fake.y) <= 1);
  }
});

test('CPU のふるまい：つよいほど、ふぶきの間に考えなおす。うそをつく回は、見せる矢印を直さない', () => {
  const rng = seededRng(4);
  const share = (level) => {
    const list = Array.from({ length: 600 }, () => bot.mood(bot.createPersonality(level, rng), rng));
    assert.ok(list.every((m) => !(m.lying && m.again)));
    return list.filter((m) => m.late).length / list.length;
  };
  const [easy, normal, hard] = ['easy', 'normal', 'hard'].map(share);
  assert.ok(easy < 0.2 && normal > 0.3 && normal < 0.6 && hard > 0.8);
});

// ───────── 称号 ─────────

test('称号：どんな試合でも、全員にちがうものがひとつずつ', () => {
  for (const players of [2, 3, 4, 5, 6]) {
    for (let seed = 0; seed < 60; seed++) {
      const rng = seededRng(seed);
      const flags = (rate) => Array.from({ length: players }, () => rng() < rate);
      const wild = (seed % 6) / 5; // まったく何も起きない試合も混ぜる
      const history = Array.from({ length: 3 }, () => ({
        turns: Array.from({ length: 6 }, () => ({
          falls: Array.from({ length: Math.floor(rng() * 7 * wild) }, () => ({ index: 0, player: Math.floor(rng() * players), by: rng() < 0.4 ? null : Math.floor(rng() * players) })),
          lies: flags(wild), stays: flags(wild * 0.3), full: flags(wild), leaps: flags(wild).map(Number),
        })),
        left: flags(0.5).map(Number),
      }));
      const result = awards.giveAwards(history, players);
      assert.equal(new Set(result.map((r) => r.title)).size, players);
      assert.ok(result.every((r) => r.title.length <= 12 && r.reason && !/undefined|NaN/.test(r.reason)));
    }
  }
});
