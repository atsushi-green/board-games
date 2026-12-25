import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/table/seats.js';
import '../src/games/rakugaki-hanetsuki/config.js';
import '../src/games/rakugaki-hanetsuki/rules.js';
import '../src/games/rakugaki-hanetsuki/awards.js';
import '../src/games/rakugaki-hanetsuki/layout.js';
import '../src/games/rakugaki-hanetsuki/ink.js';
import '../src/games/rakugaki-hanetsuki/doodles.js';

const { config, awards, layout, ink, doodles } = globalThis.RakugakiHanetsuki;
const { INK, TUNE } = config;
const { BOARD } = layout;

function seeded(seed) {
  let a = seed;
  return () => {
    a = (a * 48271) % 2147483647;
    return a / 2147483647;
  };
}

// ───────── 配置とねらい ─────────

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const SCREENS = [
  ['iPad 横', 1180, 820, { ...NONE, top: 24, bottom: 20 }, 1.1], ['iPad 縦', 820, 1180, { ...NONE, top: 24, bottom: 20 }, 1.1],
  ['iPad mini 横', 1024, 768, NONE, 1], ['iPad Pro 縦', 1024, 1366, NONE, 1.4], ['Android 横', 1280, 800, NONE, 1.1],
  ['スマホ 横', 844, 390, { top: 0, right: 47, bottom: 21, left: 47 }, 0.45], ['スマホ 縦', 390, 844, { ...NONE, top: 47, bottom: 34 }, 0.45],
];
function eachTable(check) {
  for (const [name, w, h, insets, least] of SCREENS) {
    for (let bits = 0; bits < 256; bits++) {
      const seats = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => bits & (1 << i));
      if (seats.length < 2 || seats.length > 6 || (bits % 3 && name !== 'iPad 横')) continue;
      check(layout.computeLayout(w, h, insets, seats), { at: `${name} 席${seats}`, w, h, insets, least, seats });
    }
  }
}

test('どの画面・どの座り方でも、羽子板・真ん中の円・メニューボタンが重ならない', () => {
  eachTable(({ unit, boxes, circle, menu, easel }, { at, w, h, insets, least }) => {
    assert.ok(unit >= least, `${at}：羽子板が小さすぎる ${unit.toFixed(2)}`);
    assert.ok(circle.radius >= Math.min(w, h) * 0.17, `${at}：円が小さすぎる ${circle.radius.toFixed(0)}`);
    assert.ok(easel * BOARD.height >= Math.min(w, h) * 0.42, `${at}：らくがきの顔が小さすぎる ${(easel * BOARD.height).toFixed(0)}`);
    boxes.forEach((p, i) => {
      assert.ok(p.x0 >= insets.left && p.x1 <= w - insets.right && p.y0 >= insets.top && p.y1 <= h - insets.bottom, `${at}：はみ出す`);
      for (const q of boxes.slice(0, i)) assert.ok(p.x1 <= q.x0 || q.x1 <= p.x0 || p.y1 <= q.y0 || q.y1 <= p.y0, `${at}：羽子板が重なる`);
      const gap = ({ x, y }) => Math.hypot(Math.max(p.x0 - x, 0, x - p.x1), Math.max(p.y0 - y, 0, y - p.y1));
      assert.ok(gap(circle) >= circle.radius - 1, `${at}：円が羽子板にかかる`);
      assert.ok(gap(menu) > 22, `${at}：メニューが羽子板にかかる`);
    });
  });
});

test('どの席からも、ほかの全員をねらえて、向きがはっきり分かれている', () => {
  eachTable(({ pads }, { at, seats }) => {
    pads.forEach(({ fan }, me) => {
      assert.deepEqual(fan.map((f) => f.player).sort(), seats.map((_, i) => i).filter((i) => i !== me), at);
      const angles = fan.map((f) => f.angle);
      angles.slice(1).forEach((a, i) => assert.ok(a - angles[i] >= (26.9 * Math.PI) / 180, `${at}：向きが近すぎる`));
      for (const { player, angle } of fan) for (const slip of [-0.2, 0, 0.2]) assert.equal(layout.pickTarget(fan, angle + slip + Math.PI * 2), player, at);
    });
  });
});

test('ねらう向きは、その人のいる方からあまり外れない', () => {
  eachTable(({ pads, unit }, { at }) => {
    pads.forEach(({ frame, fan }) => {
      for (const { player, angle } of fan) {
        const [x, y] = [pads[player].frame.x - frame.x, pads[player].frame.y - frame.y];
        assert.ok(Math.abs(layout.turn(Math.atan2(y, x) - angle)) < 1.2, `${at}：${player}番への向き`);
        assert.ok(Math.hypot(x, y) > 100 * unit);
      }
    });
  });
});

test('角度をはなす：近すぎるものだけが動き、並び順は変わらない', () => {
  assert.deepEqual(layout.spread([-1, 0, 1], 0.5), [-1, 0, 1]);
  const near = layout.spread([0, 0.1, 0.2], 0.5);
  assert.ok(near.every((v, i) => Math.abs(v - (0.1 + (i - 1) * 0.5)) < 1e-9), `${near}`);
});

// ───────── 筆とらくがき ─────────

test('筆は、ゆっくりだと太く、速いと細い。墨は決まった長さで切れ、線は整数で残る', () => {
  const widthAt = (speed) => {
    const brush = ink.createBrush();
    brush.down(0, 0, 0);
    for (let i = 1; i <= 12; i++) brush.move(i * 4, 0, (i * 4) / speed);
    return brush.strokes[0][brush.strokes[0].length - 1] / 10;
  };
  const [slow, middle, fast] = [0.1, 0.35, 1.2].map(widthAt);
  assert.ok(slow > middle && middle > fast, `${[slow, middle, fast]}`);
  assert.ok(fast >= INK.thin * 0.9 && slow <= INK.thick);

  const brush = ink.createBrush();
  brush.down(-50, 0, 0);
  for (let i = 1; brush.left > 0; i++) {
    brush.move(-50 + (i % 25) * 4, (i % 7) * 3, i * 16);
    assert.ok(i < 2000, '墨がなくならない');
  }
  const dots = brush.strokes[0].length;
  brush.move(40, 40, 99999);
  brush.up();
  brush.down(0, 0, 99999);
  assert.equal(brush.strokes.length, 1, '墨がなくなったら、もう描けない');
  assert.ok(brush.strokes[0].length <= dots + 18 && brush.strokes.flat().every(Number.isInteger));
});

test('すばやく丸を描いても、角ばらない', () => {
  const brush = ink.createBrush();
  const at = (i) => [Math.cos(i * 0.7) * 30, Math.sin(i * 0.7) * 30];
  brush.down(...at(0), 0);
  for (let i = 1; i <= 9; i++) brush.move(...at(i), i * 16);
  const [stroke] = brush.strokes;
  for (let i = 6; i + 2 < stroke.length; i += 3) {
    const far = Math.hypot(stroke[i], stroke[i + 1]) / 10;
    assert.ok(far > 27 && far < 31, `${i / 3}点めが丸から外れる ${far.toFixed(1)}`);
  }
});

test('CPU のらくがきは、どれも墨が足りて、板の上に収まる。2つ描いても足りる', () => {
  const rng = seeded(4);
  const cost = {};
  for (const [name, { closed }] of Object.entries(doodles.DOODLES)) {
    const brush = ink.createBrush();
    let time = 0;
    for (const path of doodles.sketch(name, rng)) {
      brush.down(...path[0], time);
      path.slice(1).forEach(([x, y], i) => {
        time += Math.hypot(x - path[i][0], y - path[i][1]) / doodles.speedOf(name);
        brush.move(x, y, time);
      });
      brush.up(!closed);
    }
    cost[name] = 1 - brush.left;
    const [xs, ys] = [0, 1].map((n) => brush.strokes.flatMap((s) => s.filter((_, i) => i % 3 === n)));
    assert.ok(Math.max(...xs.map(Math.abs)) < BOARD.width * 6 && Math.max(...ys.map(Math.abs)) < BOARD.height * 5.6, `${name}：板からはみ出す`);
    assert.ok(brush.strokes.every((s) => s.length >= 9), `${name}：点だけの線がある`);
    assert.ok(time < 2600, `${name}：描くのに ${time.toFixed(0)} ミリ秒もかかる`);
  }
  const { DOODLES } = doodles;
  for (const p of Object.keys(cost)) {
    for (const q of Object.keys(cost)) if (DOODLES[p].place !== DOODLES[q].place) assert.ok(cost[p] + cost[q] < 0.95, `${p} と ${q} で ${(cost[p] + cost[q]).toFixed(2)}`);
  }
});

test('CPU は、同じ顔の同じ場所には、なるべく重ねて描かない', () => {
  const rng = seeded(9);
  const places = new Set(Object.values(doodles.DOODLES).map((d) => d.place)).size;
  for (let n = 0; n < 200; n++) {
    const marks = [];
    const used = [];
    while (used.length + 2 <= places) {
      const what = doodles.choose(marks, rng);
      assert.equal(what.length, 2);
      used.push(...what.map((name) => doodles.DOODLES[name].place));
      marks.push({ what });
      if (n % 3 === 0) marks.push({ what: null }); // 人が描いたものには、名前がない
    }
    assert.equal(new Set(used).size, used.length, `${used}`);
  }
  assert.equal(doodles.choose(Array(9).fill({ what: Object.keys(doodles.DOODLES) }), rng).length, 2, '場所がうまっても、描くものはある');
});

// ───────── 曲と称号 ─────────

test('曲は49音で、主音で終わり、歌える高さに収まる', () => {
  assert.equal(TUNE.length, 49);
  assert.equal(TUNE[TUNE.length - 1], 0);
  assert.ok(TUNE.every((n) => Number.isInteger(n) && n >= -5 && n <= 12));
});

const blank = { hits: 0, perfect: 0, smash: 0, lob: 0, aimed: 0 };
/** [落とした人, 決めた人, { 席: 記録 }, そのほか] の並びから、試合の記録を作る */
function story(players, limit, rows) {
  const game = { players, limit, ink: Array(players).fill(0), aces: Array(players).fill(0), history: [] };
  for (const [loser, scorer, tally = {}, more = {}] of rows) {
    game.ink[loser] += 1;
    game.aces[scorer] += 1;
    game.history.push({ hits: 9, loser, scorer, why: 'late', tally: Array.from({ length: players }, (_, i) => ({ ...blank, ...tally[i] })), ...more });
  }
  return game;
}

test('称号：どんな試合でも、全員にちがう称号と理由がつく', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const rng = seeded(seed);
    const players = 2 + (seed % 5);
    const pick = (n) => Math.floor(rng() * n);
    const rows = Array.from({ length: 1 + pick(9) }, () => {
      const loser = pick(players);
      const tally = Object.fromEntries(Array.from({ length: players }, (_, i) => [i, { hits: pick(6), perfect: pick(4), smash: pick(3), lob: pick(3), aimed: pick(7) }]));
      return [loser, (loser + 1 + pick(players - 1)) % players, tally, { why: rng() < 0.5 ? 'early' : 'late', squirm: pick(14) }];
    });
    const game = story(players, 3, rows);
    const given = awards.giveAwards(game);
    assert.equal(given.length, players);
    assert.equal(new Set(given.map((a) => a.title)).size, players);
    for (const { title, reason } of given) assert.ok(title.length <= 10 && reason && !/undefined|NaN|null/.test(reason), `${title} ${reason}`);
    assert.deepEqual(awards.giveAwards(JSON.parse(JSON.stringify(game))), given);
  }
});

test('称号：ぬられきった人、いちどもぬられなかった人、筆をにぎった人がわかる', () => {
  const given = awards.giveAwards(story(4, 2, [[0, 2, { 1: { hits: 4 } }], [3, 2], [0, 2, { 3: { lob: 4 } }]]));
  assert.deepEqual(given.map((a) => a.title), ['魔よけは ばっちり', 'つるつるほっぺ', 'らくがき画伯', 'ふんわり仙人']);
  assert.equal(given[2].reason, '筆を 3回も にぎった');
});

test('称号：早すぎ・見とれ・じたばたは、落とした人のもの', () => {
  const early = { why: 'early' };
  const given = awards.giveAwards(story(4, 5, [[1, 0, {}, early], [1, 2, {}, early], [2, 3], [2, 0], [3, 1, {}, { ...early, squirm: 9 }]]));
  assert.deepEqual([given[1].title, given[2].title, given[3].title], ['せっかちさん', 'のんびりさん', 'じたばた王']);
});
