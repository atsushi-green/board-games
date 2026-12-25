import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/table/seats.js';
import '../src/games/rakugaki-hanetsuki/config.js';
import '../src/games/rakugaki-hanetsuki/rules.js';
import '../src/games/rakugaki-hanetsuki/bot.js';
import '../src/games/rakugaki-hanetsuki/swings.js';

const { rules, bot, config, createSwings } = globalThis.RakugakiHanetsuki;
const { FLIGHT, SWING, SPLIT, GAP, FLICK } = config;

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

/** サーブまですませた試合 */
function served({ players = 4, limit = 3, pace = 1, server = 0, to = 1, power = 'plain', now = 0 } = {}) {
  const game = rules.createGame({ players, limit, pace, server });
  rules.startRally(game);
  return { game, shuttle: rules.serve(game, to, power, now) };
}
const HIT = { to: 0, power: 'plain', error: 0 };

// ───────── 羽根と羽子板 ─────────

test('サーブは、ねらった人へ飛ぶ。そっとはじくと、ゆっくり飛ぶ', () => {
  const { shuttle } = served({ server: 2, to: 3 });
  assert.deepEqual([shuttle.from, shuttle.to, shuttle.kind, shuttle.start, shuttle.arrive], [2, 3, 'plain', 0, FLIGHT.first]);
  const soft = served({ power: 'soft' }).shuttle;
  assert.equal(soft.kind, 'lob');
  assert.ok(soft.arrive > FLIGHT.first * 1.2);
  assert.equal(served({ power: 'hard' }).shuttle.kind, 'plain'); // サーブは、強くはじいても速くならない
});

test('羽根がとどく前後なら当たる。早すぎれば空振り、ずっと前や、ほかの人への羽根なら何も起きない', () => {
  const { game, shuttle } = served();
  const { arrive } = shuttle;
  for (const error of [-SWING.reach, -30, 0, SWING.reach]) assert.deepEqual(rules.swing(game, 1, arrive + error), { result: 'hit', shuttle, error });
  assert.equal(rules.swing(game, 1, arrive - SWING.reach - 1).result, 'early');
  assert.equal(rules.swing(game, 1, arrive - SWING.early).result, 'early');
  assert.equal(rules.swing(game, 1, arrive - SWING.early - 1).result, 'none');
  assert.equal(rules.swing(game, 1, arrive + SWING.reach + 1).result, 'none');
  assert.equal(rules.swing(game, 2, arrive).result, 'none');
});

test('打たれた直後の素振りは、まだ見えていないので空振りに数えない', () => {
  const { game, shuttle } = served();
  Object.assign(shuttle, { start: 1000, arrive: 1430 });
  assert.equal(rules.swing(game, 1, 1000 + SWING.react - 1).result, 'none');
  assert.equal(rules.swing(game, 1, 1000 + SWING.react).result, 'early');
});

test('強くはじくと速い。ただしタイミングが外れると、へろへろになる', () => {
  const kindOf = (power, error) => rules.shotOf(power, rules.gradeOf(error));
  assert.deepEqual([0, SWING.perfect, SWING.perfect + 1, SWING.sharp, SWING.sharp + 1].map(rules.gradeOf), ['perfect', 'perfect', 'good', 'good', 'poor']);
  assert.deepEqual([kindOf('hard', -SWING.sharp), kindOf('hard', SWING.sharp + 1), kindOf('plain', 150), kindOf('soft', 150)], ['smash', 'weak', 'plain', 'lob']);
  const flight = (power, error) => {
    const { game, shuttle } = served();
    rules.strike(game, shuttle, { to: 0, power, error }, 5000, Math.random);
    return shuttle.arrive - 5000;
  };
  const [smash, plain, lob, weak] = [flight('hard', 70), flight('plain', 70), flight('soft', 70), flight('hard', 120)];
  assert.ok(smash < plain && plain < lob && lob < weak, `${[smash, plain, lob, weak]}`);
  assert.ok(flight('plain', 0) < plain, 'ぴったりなら、少し速い');
});

test('打つたびに速くなり、とどくまでの時間には下限がある。pace で全体の速さがかわる', () => {
  const times = Array.from({ length: 200 }, (_, i) => rules.flightTime(i));
  times.slice(1).forEach((t, i) => assert.ok(t < times[i], `${i + 1}回め`));
  assert.ok(times[24] <= FLIGHT.floor * 1.02 && times[24] >= FLIGHT.floor * 0.9);
  const { game, shuttle } = served({ pace: 1.25 });
  game.play.hits = 500;
  rules.strike(game, shuttle, { ...HIT, power: 'hard' }, 0, Math.random);
  assert.equal(shuttle.arrive, FLIGHT.least * 1.25);
});

test(`${SPLIT.every}回つづくごとに羽根がふえ、${SPLIT.most}つ（2人なら2つ）まで。ふえた羽根は、ほかの人へ飛ぶ`, () => {
  for (const players of [2, 3, 4, 6]) {
    const { game } = served({ players });
    const rng = seeded(players);
    let now = 0;
    for (let hits = 1; hits <= 40; hits++) {
      const shuttle = game.play.shuttles.slice().sort((p, q) => p.arrive - q.arrive)[0];
      now = shuttle.arrive;
      const me = shuttle.to;
      const { extra } = rules.strike(game, shuttle, { ...HIT, to: (me + 1) % players }, now, rng);
      const most = Math.min(SPLIT.most, players);
      assert.equal(game.play.shuttles.length, Math.min(most, 1 + Math.floor(hits / SPLIT.every)), `${players}人 ${hits}回`);
      assert.equal(Boolean(extra), hits % SPLIT.every === 0 && hits / SPLIT.every < most);
      if (extra && players > 2) assert.ok(extra.to !== me && extra.to !== shuttle.to);
      if (extra) assert.equal(extra.from, me);
    }
    assert.equal(new Set(game.play.shuttles.map((s) => s.id)).size, game.play.shuttles.length);
  }
});

test('同じ人に続けて飛んでくる羽根は、打ち返せるだけ間があく', () => {
  const rng = seeded(8);
  for (let n = 0; n < 200; n++) {
    const { game, shuttle } = served({ players: 4 });
    const others = [2, 3].map((from, i) => ({ id: 10 + i, from, to: 1, kind: 'plain', start: 0, arrive: 900 + rng() * 900 }));
    if (Math.abs(others[0].arrive - others[1].arrive) < GAP) continue;
    game.play.shuttles.push(...others);
    shuttle.to = 0;
    rules.strike(game, shuttle, { to: 1, power: 'plain', error: 0 }, rng() * 900, rng);
    const at = game.play.shuttles.filter((s) => s.to === 1).map((s) => s.arrive).sort((a, b) => a - b);
    at.slice(1).forEach((t, i) => assert.ok(t - at[i] >= GAP - 1e-6, `${at}`));
  }
});

// ───────── 落とす・ぬる・順位 ─────────

test('間に合わなければ落とす。落とした人がぬられて次にサーブし、打った人が筆をにぎる', () => {
  const { game, shuttle } = served({ server: 3, to: 2 });
  const { arrive } = shuttle;
  assert.equal(rules.overdue(game, arrive + SWING.reach), null);
  assert.equal(rules.overdue(game, arrive + SWING.reach + 1), shuttle);
  assert.equal(rules.overdue(game, arrive + SWING.reach + 1, (s) => s === shuttle), null, 'のぞいた羽根は、落としたことにならない');
  assert.deepEqual(rules.fall(game, shuttle, 'late'), { loser: 2, scorer: 3 });
  assert.deepEqual([game.ink, game.aces, game.server, game.play], [[0, 0, 1, 0], [0, 0, 0, 1], 2, null]);
  assert.deepEqual([game.history[0].hits, game.history[0].why, game.history[0].tally[2].aimed], [0, 'late', 1]);
  rules.addMark(game, { on: 2, by: 3, strokes: [[1, 2, 3]] });
  assert.deepEqual(game.marks, [{ on: 2, by: 3, strokes: [[1, 2, 3]], what: null }]);
});

test('ぬられるほど、当たる幅が広くなる', () => {
  const { game } = served();
  game.ink = [0, 1, 2, 0];
  const [clean, once, twice] = [0, 1, 2].map((i) => rules.reachOf(game, i));
  assert.ok(clean < once && once < twice);
  assert.equal(clean, SWING.reach);
});

test('だれかが決めた回数ぬられたら終わり。ぬられた数、決めた数、ぴったりの数の順で順位がつく', () => {
  const game = rules.createGame({ players: 5, limit: 3 });
  game.ink = [1, 2, 1, 1, 2];
  assert.equal(rules.isOver(game), false);
  game.ink[4] = 3;
  assert.equal(rules.isOver(game), true);
  game.aces = [2, 5, 1, 2, 0];
  game.history = [{ tally: [2, 0, 9, 4, 0].map((perfect) => ({ perfect })) }];
  assert.deepEqual(rules.ranking(game).map((r) => [r.player, r.rank]), [[3, 1], [0, 2], [2, 3], [1, 4], [4, 5]]);
  game.history = [];
  assert.deepEqual(rules.ranking(game).map((r) => [r.player, r.rank]), [[0, 1], [3, 1], [2, 3], [1, 4], [4, 5]], 'ぜんぶ同じなら、同じ順位');
});

/** CPU だけで、最後まで遊ぶ。power は、0番の人の打ち方 */
function playOut(game, level, rng, afterRally = () => game, power = null) {
  const rivals = game.ink.map(() => bot.createRival(level, rng));
  let now = 0;
  while (!rules.isOver(game)) {
    rules.startRally(game);
    const plans = new Map();
    const plan = (s) => plans.set(s.id, bot.swingAt(game, s, rivals[s.to], rng));
    plan(rules.serve(game, bot.chooseTarget(game, game.server, rivals[game.server], rng), 'plain', now));
    while (game.play) {
      const shuttle = game.play.shuttles.slice().sort((p, q) => plans.get(p.id) - plans.get(q.id))[0];
      now = Math.max(now, plans.get(shuttle.id));
      const error = now - shuttle.arrive;
      const me = shuttle.to;
      if (Math.abs(error) > rules.reachOf(game, me)) {
        rules.fall(game, shuttle, error < 0 ? 'early' : 'late');
        break;
      }
      const { extra } = rules.strike(game, shuttle, { to: bot.chooseTarget(game, me, rivals[me], rng, shuttle.from), power: (me === 0 && power) || bot.choosePower(rivals[me], rng), error }, now, rng);
      plan(shuttle);
      if (extra) plan(extra);
    }
    game = afterRally(game);
  }
  return game;
}

test('CPU だけで最後まで進み、数がどこでも合う', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const players = 2 + (seed % 5);
    const game = playOut(rules.createGame({ players, limit: [2, 3, 5][seed % 3], server: seed % players }), 'normal', seeded(seed));
    const total = (list) => list.reduce((a, b) => a + b, 0);
    assert.equal(total(game.ink), game.history.length);
    assert.equal(total(game.aces), game.history.length);
    assert.equal(Math.max(...game.ink), game.limit);
    for (const { hits, tally, loser, scorer } of game.history) {
      assert.equal(total(tally.map((t) => t.hits)), hits);
      assert.notEqual(loser, scorer);
      for (const t of tally) assert.ok(t.perfect <= t.hits && t.smash + t.lob <= t.hits);
    }
  }
});

test('状態は JSON にでき、ラリーごとに保存しても同じ続きになる', () => {
  const run = (afterRally) => playOut(rules.createGame({ players: 5, limit: 3 }), 'hard', seeded(77), afterRally);
  assert.deepEqual(run((g) => JSON.parse(JSON.stringify(g))), run());
});

test('CPU は、強さの順によくつづく', () => {
  const mean = (level) => {
    const rng = seeded(5);
    const rallies = Array.from({ length: 40 }, () => playOut(rules.createGame({ players: 4, limit: 3 }), level, rng).history).flat();
    return rallies.reduce((sum, r) => sum + r.hits, 0) / rallies.length;
  };
  const [easy, normal, hard] = ['easy', 'normal', 'hard'].map(mean);
  assert.ok(easy + 3 < normal && normal + 3 < hard, `${[easy, normal, hard].map((v) => v.toFixed(1))}`);
});

test('強く・ふつう・そっとの、どれか1つだけが勝ちすぎたり、役に立たなかったりしない', () => {
  for (const power of ['hard', 'plain', 'soft']) {
    const rng = seeded(21);
    const games = 1200;
    let wins = 0;
    for (let n = 0; n < games; n++) {
      const top = rules.ranking(playOut(rules.createGame({ players: 4, limit: 3, server: n % 4 }), 'normal', rng, undefined, power)).filter((r) => r.rank === 1);
      if (top.some((r) => r.player === 0)) wins += 1 / top.length;
    }
    assert.ok(wins / games > 0.18 && wins / games < 0.32, `${power}：${((100 * wins) / games).toFixed(1)}%`);
  }
});

test('つよい CPU は、自分が負けて終わる相手には、あまり打たない', () => {
  const rng = seeded(3);
  const count = (ink, aces) => {
    const game = { ...rules.createGame({ players: 4, limit: 3 }), ink, aces };
    const rival = bot.createRival('hard', rng);
    return Array.from({ length: 3000 }, () => bot.chooseTarget(game, 0, rival, rng)).filter((i) => i === 1).length / 3000;
  };
  const [win, lose] = [count([0, 2, 1, 1], [0, 0, 0, 0]), count([2, 2, 0, 1], [0, 0, 0, 0])];
  assert.ok(win > 0.5 && lose < 0.15, `勝てるとき ${win} 負けるとき ${lose}`);
});

// ───────── 指の動き ─────────

/** 時計を手で進める羽子板。at: ゲームの時刻、指の時刻は少しずれている */
function racket(unit = 1.3) {
  let now = 1000;
  const got = [];
  const swings = createSwings({ now: () => now, unit: () => unit, onSwing: (key, swing) => got.push({ key, ...swing }) });
  const stamp = () => now + 5e6;
  return {
    got,
    pass(ms) {
      for (let t = 0; t < ms; t += 16) {
        now += Math.min(16, ms - t);
        swings.tick();
      }
    },
    down: (x = 0, y = 0, key = 0) => swings.down(key, x, y, stamp()),
    up: (key = 0) => swings.up(key),
    /** (dx, dy) へ、1秒に speed px の速さで動く */
    slide(from, [dx, dy], speed, key = 0) {
      const far = Math.hypot(dx, dy);
      const steps = Math.ceil((far / speed) * 1000 / 8);
      for (let i = 1; i <= steps; i++) {
        now += 8;
        swings.tick();
        swings.move(key, from[0] + (dx * i) / steps, from[1] + (dy * i) / steps, stamp());
      }
    },
  };
}

test('触れてすぐはじくと、触れた瞬間にふったことになり、向きと強さがわかる', () => {
  // 羽子板の大きさ（1.3 はタブレット、0.6 はスマホ）が変わっても、同じ速さの指なら同じ強さ
  for (const [speed, power, unit] of [[320, 'soft', 1.3], [900, 'plain', 1.3], [2600, 'hard', 1.3], [320, 'soft', 0.6], [900, 'plain', 0.6], [2600, 'hard', 0.6]]) {
    const r = racket(unit);
    r.down();
    r.slide([0, 0], [60, -60], speed);
    r.up();
    assert.equal(r.got.length, 1, power);
    const [{ at, angle, still }] = r.got;
    assert.deepEqual([at, still, r.got[0].power], [1000, false, power]);
    assert.ok(Math.abs(angle + Math.PI / 4) < 1e-6);
  }
});

test('触れてから少し止まってはじいても、強さは、はじいた速さで決まる', () => {
  const r = racket();
  r.down();
  r.pass(90);
  r.slide([0, 0], [80, 0], 2600);
  assert.equal(r.got.length, 1);
  assert.deepEqual([r.got[0].at, r.got[0].power], [1000, 'hard']);
});

test('ポンとたたくと、向きのない一打になる', () => {
  const r = racket();
  r.down();
  r.pass(60);
  r.up();
  assert.deepEqual(r.got, [{ key: 0, at: 1000, angle: null, power: 'plain', still: false }]);
});

test('触れたまま動かなければ、still を1回だけ知らせる', () => {
  const r = racket();
  r.down();
  r.pass(900);
  r.up();
  assert.deepEqual(r.got, [{ key: 0, at: 1000, angle: null, power: 'plain', still: true }]);
});

test('先においておいた指は、はじいた瞬間にふったことになる（おいた時刻ではない）', () => {
  const r = racket();
  r.down();
  r.pass(2000);
  const before = r.got.length;
  r.slide([0, 0], [0, -90], 1800);
  assert.equal(r.got.length, before + 1);
  const swing = r.got[before];
  assert.ok(swing.at >= 3000 - 16 && swing.at <= 3100, `${swing.at}`);
  assert.ok(swing.angle < -1.5 && !swing.still && swing.power === 'hard');
});

test('1回はじいたら、指が止まるまでは次のはじきにならない。止まれば、はなさなくてもまたはじける', () => {
  const r = racket();
  r.down();
  r.slide([0, 0], [300, 0], 1800);
  assert.equal(r.got.length, 1);
  for (let i = 0; i < 12; i++) { // 指をおいたまま、わずかにゆれる
    r.pass(16);
    r.slide([300, 0], [i % 2, 0.5], 60);
  }
  r.slide([300, 0], [-200, 0], 1800);
  assert.equal(r.got.length, 2);
  assert.ok(Math.abs(Math.abs(r.got[1].angle) - Math.PI) < 0.1);
});

test('となりの人の指とは、まざらない。触れていない指が動いても、何も起きない', () => {
  const r = racket();
  r.down(0, 0, 0);
  r.down(500, 0, 1);
  r.slide([500, 0], [0, 80], 1500, 1);
  r.slide([0, 0], [80, 0], 1500, 7);
  r.up(0);
  assert.deepEqual(r.got.map(({ key, angle }) => [key, angle === null ? null : Math.round(angle * 10) / 10]), [[1, 1.6], [0, null]]);
  assert.ok(FLICK.far > 0);
});
