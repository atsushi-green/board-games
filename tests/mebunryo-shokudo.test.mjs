import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/table/seats.js';
import '../src/games/mebunryo-shokudo/config.js';
import '../src/games/mebunryo-shokudo/orders.js';
import '../src/games/mebunryo-shokudo/rules.js';
import '../src/games/mebunryo-shokudo/bot.js';
import '../src/games/mebunryo-shokudo/layout.js';

const { orders, rules, bot, layout, config } = globalThis.MebunryoShokudo;
const { ORDERS } = orders;
const { POINTS } = config;

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('どの注文も、正解はずれ0で「ぴったり」、ずらした分だけ遠くなり、文がそろっている', () => {
  for (const [id, order] of Object.entries(ORDERS)) {
    const rng = seeded(11);
    for (let i = 0; i < 80; i++) {
      const task = order.make(rng);
      assert.deepEqual(JSON.parse(JSON.stringify(task)), task, `${id}：保存できない形`);
      const perfect = order.guess(task, 0, rng);
      assert.ok(order.miss(task, perfect) <= order.exact(task), `${id}：正解なのに ${order.miss(task, perfect)} ずれる ${JSON.stringify(task)}`);
      let last = -1;
      for (const k of [0, 0.7, 1.6, 3]) {
        const miss = order.miss(task, order.guess(task, k * order.typical(task), rng));
        assert.ok(miss > last - 1e-6, `${id}：ずらすほど遠くなるはず`);
        last = miss;
      }
      assert.ok(last > order.exact(task));
      assert.ok(order.exact(task) < order.typical(task) || id === 'count');
      for (const text of [order.text(task), order.how, order.goal(task), order.show(task, perfect)]) assert.ok(text && !/undefined|NaN|Infinity/.test(text), `${id}：${text}`);
      assert.ok(order.text(task).length <= 20, `${id}：注文が長い`);
    }
  }
});

test('引いて動かす注文は、台と名札の上のどこかに指をおけば、正解にとどく', () => {
  for (const [id, order] of Object.entries(ORDERS)) {
    if (order.tap) continue;
    const rng = seeded(5);
    // 指の置き場所。左右だけ・上下だけ・まわり・台の上ぜんぶ、のどれかで足りる
    const spots = [];
    for (let x = -150; x <= 150; x += 0.5) spots.push([x, 0]);
    for (let y = -65; y <= 109; y += 0.5) spots.push([0, y]);
    for (let a = 0; a < 720; a++) spots.push([Math.sin((a / 360) * Math.PI) * 60, -Math.cos((a / 360) * Math.PI) * 60]);
    if (order.rest?.x) for (let x = -150; x <= 150; x += 2) for (let y = -65; y <= 109; y += 2) spots.push([x, y]);
    for (let i = 0; i < 8; i++) {
      const task = order.make(rng);
      const best = Math.min(...spots.map(([x, y]) => order.miss(task, order.move(task, x, y))));
      assert.ok(best <= order.exact(task), `${id}：いちばん近くても ${best}（${JSON.stringify(task)}）`);
      for (const [x, y] of [[-900, -900], [900, 900], [0, 0]]) assert.ok(Number.isFinite(order.miss(task, order.move(task, x, y))), `${id}：はみ出すと壊れる`);
    }
  }
});

test('めん・白身・重さの計算が正しい', () => {
  const rng = seeded(3);
  for (let i = 0; i < 40; i++) {
    const { length, waves, span, tall } = ORDERS.noodle.make(rng);
    let path = 0;
    for (let k = 0; k < 4000; k++) {
      const [t, u] = [k / 4000, (k + 1) / 4000];
      path += Math.hypot((u - t) * span, tall * (Math.sin(u * waves * 2 * Math.PI) - Math.sin(t * waves * 2 * Math.PI)));
    }
    assert.ok(Math.abs(path / length - 1) < 0.005, `めんの長さ ${path} / ${length}`);
    assert.ok(tall < 38, `波が台からはみ出す ${tall}`);
    const half = ORDERS.half.make(rng);
    assert.ok(Math.abs(orders.weightLeft(half, ORDERS.half.guess(half, 0)) - 0.5) < 1e-6);
  }
  assert.ok(Math.hypot(...Object.values(orders.centerOf({ bumps: [[2, 0.2, 1]] }))) < 0.1, '左右対称なら真ん中');
});

test('献立：全種類をひと回りするまで同じものは出ず、続けても出ない', () => {
  for (let seed = 0; seed < 50; seed++) {
    const menu = rules.planMenu(15, seeded(seed));
    assert.equal(menu.length, 15);
    assert.equal(new Set(menu.slice(0, 10)).size, 10);
    assert.ok(menu.every((id, i) => id !== menu[i + 1]));
  }
});

const settled = (players, menu) => {
  const game = rules.createGame({ players, count: menu.length }, seeded(1));
  game.menu = menu;
  return game;
};

test('近い順に点が入る。いちばん遠い人と、手つかずの人には入らない', () => {
  const game = settled(4, ['cut', 'cut', 'cut', 'cut']);
  rules.nextOrder(game, seeded(2));
  Object.assign(game.task, { num: 1, den: 3 });
  let results = rules.judge(game, [1 / 3 + 0.02, 1 / 3 - 0.05, 0.7, 2 / 3], []);
  assert.deepEqual(results.map((r) => r.rank), [1 + 1, 4, 3, 1]);
  assert.deepEqual(game.score, [POINTS.rank[1], 0, POINTS.rank[2], POINTS.rank[0] + POINTS.exact]);
  assert.ok(results[3].exact && !results[0].exact);
  rules.nextOrder(game, seeded(3));
  results = rules.judge(game, [null, 0.5, null, 0.45], []);
  assert.deepEqual(results.map((r) => r.points > 0), [false, true, false, true]);
  assert.equal(results[0].miss, null);
  // 2人なら、近い方だけ
  const duel = settled(2, ['boil', 'boil', 'boil']);
  rules.nextOrder(duel, seeded(2));
  const { seconds } = duel.task;
  rules.judge(duel, [seconds + 1, seconds + 2], []);
  assert.deepEqual(duel.score, [POINTS.rank[0], 0]);
  // 同じずれなら、同じ点
  rules.nextOrder(duel, seeded(2));
  rules.judge(duel, [duel.task.seconds + 0.5, duel.task.seconds - 0.5], []);
  assert.deepEqual(duel.score, [POINTS.rank[0] * 2, POINTS.rank[0]]);
});

test('はちまきは1試合に1回だけ2倍。しめの一品では使えず、かわりに全員が2倍', () => {
  const game = settled(2, ['boil', 'boil', 'boil']);
  const play = (bands) => {
    rules.nextOrder(game, seeded(4));
    return rules.judge(game, [game.task.seconds + 0.5, game.task.seconds + 2], bands);
  };
  assert.equal(play([true, false])[0].points, POINTS.rank[0] * POINTS.band);
  assert.deepEqual(game.band, [false, true]);
  assert.equal(play([true, false])[0].points, POINTS.rank[0], '2回目は効かない');
  assert.ok(!rules.isOver(game));
  assert.equal(play([false, true])[0].points, POINTS.rank[0] * POINTS.last);
  assert.deepEqual(game.band, [false, true], 'しめの一品では、はちまきは減らない');
  assert.ok(rules.isOver(game));
  assert.deepEqual(rules.ranking(game).map((r) => r.player), [0, 1]);
});

test('CPU：つよいほど正解に近く、はちまきはかならず1回使う', () => {
  const rng = seeded(9);
  const miss = (level) => {
    let [total, n] = [0, 0];
    for (let i = 0; i < 40; i++) {
      const game = JSON.parse(JSON.stringify(rules.createGame({ players: 2, count: 10 }, rng)));
      const cooks = [bot.createCook(level, rng), bot.createCook(level, rng)];
      while (!rules.isOver(game)) {
        rules.nextOrder(game, rng);
        const results = rules.judge(game, cooks.map((c) => bot.answer(game, c, rng)), cooks.map((c, p) => bot.wantsBand(game, p, c)));
        for (const r of results) [total, n] = [total + r.miss, n + 1];
      }
      assert.deepEqual(game.band, [false, false]);
    }
    return total / n;
  };
  const [easy, normal, hard] = ['easy', 'normal', 'hard'].map(miss);
  assert.ok(easy > normal * 1.3 && normal > hard * 1.3, `${easy.toFixed(2)} ${normal.toFixed(2)} ${hard.toFixed(2)}`);
});

test('どの画面・どの座り方でも、台・真ん中の注文・メニューボタンが重ならない', () => {
  const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
  const screens = [
    ['iPad 横', 1180, 820, { ...NONE, top: 24, bottom: 20 }, 0.9], ['iPad 縦', 820, 1180, { ...NONE, top: 24, bottom: 20 }, 0.9],
    ['iPad mini 横', 1024, 768, NONE, 0.8], ['iPad Pro 縦', 1024, 1366, NONE, 1.05], ['Android 横', 1280, 800, NONE, 0.9],
    ['スマホ 横', 844, 390, { top: 0, right: 47, bottom: 21, left: 47 }, 0.36], ['スマホ 縦', 390, 844, { ...NONE, top: 47, bottom: 34 }, 0.36],
  ];
  for (const [name, w, h, insets, least] of screens) {
    for (let bits = 0; bits < 256; bits++) {
      const seats = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => bits & (1 << i));
      if (seats.length < 2 || seats.length > 6 || (bits % 3 && name !== 'iPad 横')) continue;
      const at = `${name} 席${seats}`;
      const { unit, boxes, center, menu, pads } = layout.computeLayout(w, h, insets, seats);
      assert.ok(unit >= least, `${at}：台が小さすぎる ${unit.toFixed(2)}`);
      boxes.forEach((p, i) => {
        assert.ok(p.x0 >= insets.left && p.x1 <= w - insets.right && p.y0 >= insets.top && p.y1 <= h - insets.bottom, `${at}：はみ出す`);
        for (const q of boxes.slice(0, i)) assert.ok(p.x1 <= q.x0 || q.x1 <= p.x0 || p.y1 <= q.y0 || q.y1 <= p.y0, `${at}：台が重なる`);
        const c = { x0: center.x - center.width / 2, x1: center.x + center.width / 2, y0: center.y - center.height / 2, y1: center.y + center.height / 2 };
        assert.ok(p.x1 <= c.x0 + 1 || c.x1 <= p.x0 + 1 || p.y1 <= c.y0 + 1 || c.y1 <= p.y0 + 1, `${at}：注文が台にかかる`);
        assert.ok(Math.hypot(Math.max(p.x0 - menu.x, 0, menu.x - p.x1), Math.max(p.y0 - menu.y, 0, menu.y - p.y1)) > 22, `${at}：メニューが台にかかる`);
      });
      const { x, y } = layout.toBoard({ unit }, pads[0], pads[0].frame.x, pads[0].frame.y);
      assert.ok(Math.abs(x) < 1e-9 && Math.abs(y - layout.STRIP / 2) < 1e-9);
    }
  }
});
