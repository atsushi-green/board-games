import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/table/seats.js';
import '../src/games/mebunryo-shokudo/config.js';
import '../src/games/mebunryo-shokudo/orders.js';
import '../src/games/mebunryo-shokudo/rules.js';
import '../src/games/mebunryo-shokudo/bot.js';
import '../src/games/mebunryo-shokudo/awards.js';
import '../src/games/mebunryo-shokudo/layout.js';

const { rules, bot, awards, layout } = globalThis.MebunryoShokudo;

function seeded(seed) {
  let a = seed;
  return () => {
    a = (a * 48271) % 2147483647;
    return a / 2147483647;
  };
}

// ───────── 配置 ─────────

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
      assert.ok(center.size >= Math.min(w, h) * 0.028, `${at}：注文の文字が小さすぎる ${center.size.toFixed(1)}px`);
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

// ───────── 称号 ─────────

const plain = { miss: 1, rank: 3, exact: false, band: false, points: 0 };
/** [注文, 席順の記録（書かなかった分は、ふつうの3位）] の並びから、称号だけを取りだす */
const titlesOf = (rows, players) => awards.giveAwards(rows.map(([id, results]) => ({ id, results: results.map((r) => ({ ...plain, ...r })) })), players).map((a) => a.title);

test('称号：どんな試合でも、全員にちがう称号と理由がつく', () => {
  for (let seed = 1; seed <= 120; seed++) {
    const rng = seeded(seed);
    const players = 2 + (seed % 5);
    const game = rules.createGame({ players, count: [6, 10, 15][seed % 3] }, rng);
    const cooks = Array.from({ length: players }, () => bot.createCook(['easy', 'normal', 'hard'][seed % 3], rng));
    while (!rules.isOver(game)) {
      rules.nextOrder(game, rng);
      // ときどき、だれかが手つかずのままになる
      rules.judge(game, cooks.map((cook) => (rng() < 0.1 ? null : bot.answer(game, cook, rng))), cooks.map((cook, i) => bot.wantsBand(game, i, cook)));
    }
    const list = awards.giveAwards(game.history, players);
    assert.equal(list.length, players);
    assert.equal(new Set(list.map((a) => a.title)).size, players, list.map((a) => a.title).join('/'));
    for (const { title, reason } of list) assert.ok(title && reason && !/undefined|NaN|Infinity/.test(title + reason), `${title}：${reason}`);
  }
});

test('称号：試合でしたことに合ったものがつく', () => {
  // 0番はお茶で1位、1番は豆で1位（どちらも1回ずつ）、2番はずっと3位＝いちばん遠い
  const skills = titlesOf([['tea', [{ rank: 1, miss: 0.2 }, { rank: 2 }, {}]], ['count', [{ rank: 2 }, { rank: 1, miss: 0.1 }, {}]], ['cut', [{ rank: 2 }, { rank: 1, miss: 0.5 }, {}]]], 3);
  assert.deepEqual(skills, ['利き茶師', 'お豆の会計係', 'どんぶり勘定']);
  // ぴったり賞2回と、はちまきで6点以上
  const stars = titlesOf([['tea', [{ rank: 1, exact: true }, { rank: 2, band: true, points: 6 }]], ['cut', [{ rank: 1, exact: true }, { rank: 2 }]]], 2);
  assert.deepEqual(stars, ['ぴったり職人', 'はちまき大将']);
  // 手つかずのまま同じ順位になった人に、得意料理の称号はつかない
  const idle = titlesOf([['tea', [{ rank: 1, miss: null }, { rank: 1, miss: null }]]], 2);
  assert.ok(!idle.includes('利き茶師'), idle.join('/'));
});
