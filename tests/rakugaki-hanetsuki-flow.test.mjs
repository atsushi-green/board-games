// 進行役（flow.js）を、手で進める時計とにせの舞台で動かす。指は本物と同じ道（swings.js）を通す。
import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/table/seats.js';
import '../src/games/rakugaki-hanetsuki/config.js';
import '../src/games/rakugaki-hanetsuki/rules.js';
import '../src/games/rakugaki-hanetsuki/bot.js';
import '../src/games/rakugaki-hanetsuki/awards.js';
import '../src/games/rakugaki-hanetsuki/layout.js';
import '../src/games/rakugaki-hanetsuki/swings.js';
import '../src/games/rakugaki-hanetsuki/ink.js';
import '../src/games/rakugaki-hanetsuki/doodles.js';
import '../src/games/rakugaki-hanetsuki/flow.js';

const { rules, config, layout, createSwings, createFlow } = globalThis.RakugakiHanetsuki;
const { SWING, TEMPO, INK } = config;

/** 手で進める時計。Chabudai.createClock と同じ使い方ができる */
function handClock() {
  let now = 0;
  const listeners = new Set();
  const waits = new Set();
  const onFrame = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    get now() { return now; },
    onFrame,
    wait: (ms) => new Promise((resolve) => { waits.add({ at: now + ms, resolve }); }),
    tween(ms, step) {
      const from = now;
      return new Promise((resolve) => {
        const off = onFrame(() => {
          const k = Math.min(1, (now - from) / ms);
          step(k);
          if (k < 1) return;
          off();
          resolve();
        });
      });
    },
    /** ms すすめる。1コマ 16 ミリ秒 */
    async pass(ms) {
      for (const end = now + ms; now < end;) {
        now += Math.min(16, end - now);
        for (const wait of [...waits]) {
          if (now < wait.at) continue;
          waits.delete(wait);
          wait.resolve();
        }
        for (const listener of [...listeners]) listener(0.016, now);
        for (let i = 0; i < 6; i++) await null; // 待っていた処理を進める
      }
    },
  };
}

/** humans に書いた席が人で、ほかは CPU の卓 */
function table({ players = 4, humans = [0, 1, 2, 3], limit = 3, server = 0, history = false } = {}) {
  const clock = handClock();
  const calls = [];
  const spy = (name, answers = {}) => new Proxy({}, {
    get: (_, key) => (key in answers ? answers[key] : (...args) => { calls.push([`${name}.${String(key)}`, ...args]); }),
  });
  const game = rules.createGame({ players, limit, server });
  const seats = [0, 4, 2, 6, 3, 7].slice(0, players);
  const place = layout.computeLayout(1180, 820, { top: 0, right: 0, bottom: 0, left: 0 }, seats);
  let flow = null;
  const swings = createSwings({ now: () => clock.now, unit: () => place.unit, onSwing: (i, swing) => flow.onSwing(i, swing) });
  const saves = [];
  let results = null;
  flow = createFlow({
    game, level: 'normal', clock, swings, fanOf: (i) => place.pads[i].fan,
    players: Array.from({ length: players }, (_, i) => ({ name: `${i}番`, isBot: !humans.includes(i) })),
    stage: spy('stage', { wobble: { x: 0, y: 0, turn: 0 }, toEasel: (x, y) => ({ x, y }) }),
    hud: spy('hud'), pads: spy('pads'), sounds: spy('sounds'),
    ui: { showResults: (...args) => { results = args; } },
    checkpoint: (state) => saves.push(JSON.stringify(state)),
  });
  if (history) game.history.push({ hits: 1, tally: Array.from({ length: players }, () => ({ hits: 0, perfect: 0, smash: 0, lob: 0, aimed: 0 })), loser: 0, scorer: 1, why: 'late' });
  const down = (i, x = 0, y = 0) => flow.onFinger(i, x, y, true, clock.now);
  return {
    game, clock, calls, flow, saves, down, up: (i) => swings.up(i),
    get results() { return results; },
    get shuttles() { return game.play.shuttles; },
    count: (name) => calls.filter(([key]) => key === name).length,
    /** i の人が、to のほうへはじく */
    async flick(i, to, far = 40) {
      const { angle } = place.pads[i].fan.find((f) => f.player === to);
      down(i);
      for (let n = 1; n <= 2; n++) {
        await clock.pass(16);
        flow.onFinger(i, (Math.cos(angle) * far * n) / 2, (Math.sin(angle) * far * n) / 2, false, clock.now);
      }
      swings.up(i);
    },
    /** 羽根がとどく瞬間（指と画面の遅れをふくむ）まで進める。ms だけずらせる */
    until: (shuttle, ms = 0) => clock.pass(shuttle.arrive + SWING.lag + ms - clock.now),
    async start() {
      flow.run();
      await clock.pass(history ? 40 : TEMPO.opening + 60);
    },
  };
}

test('サーブは、サーブの人だけができる。とどいた羽根は、はじいた方の人へ飛ぶ', async () => {
  const t = table();
  await t.start();
  await t.flick(2, 1);
  assert.equal(t.shuttles.length, 0);
  await t.flick(0, 3);
  assert.deepEqual([t.shuttles[0].from, t.shuttles[0].to], [0, 3]);
  await t.until(t.shuttles[0], -20);
  await t.flick(3, 1);
  assert.deepEqual([t.shuttles[0].from, t.shuttles[0].to, t.game.play.hits, t.game.play.tally[3].perfect], [3, 1, 1, 1]);
});

test('触れた瞬間に打つ音が鳴り、1回の打ち返しで2度は鳴らない', async () => {
  const t = table();
  await t.start();
  await t.flick(0, 1);
  await t.until(t.shuttles[0]);
  const before = t.count('sounds.hit');
  t.down(1);
  assert.equal(t.count('sounds.hit'), before + 1);
  await t.clock.pass(40);
  t.up(1);
  assert.equal(t.count('sounds.hit'), before + 1);
  assert.deepEqual([t.game.play.hits, t.shuttles[0].to], [1, 0], 'たたくと、打ってきた人へ返る');
});

test('同じ人に羽根が続けて来て、1つめを打つ間に2つめが近づいても、両方打てる', async () => {
  const t = table();
  await t.start();
  await t.flick(0, 1);
  const [first] = t.shuttles;
  const second = { id: 99, from: 2, to: 1, kind: 'plain', start: first.start, arrive: first.arrive + 330 };
  t.shuttles.push(second);
  await t.until(first, 150); // 1つめには、おくれぎみ。はじき終わるころには、2つめのほうが近い
  await t.flick(1, 3);
  assert.deepEqual([first.to, second.to], [3, 1]);
  await t.until(second, -60);
  await t.flick(1, 0);
  assert.deepEqual([second.to, t.game.play.hits, t.game.history.length], [0, 2, 0]);
});

test('早くから指をおいて待っていても、空振りにならない。たたくと空振りになる', async () => {
  const t = table();
  await t.start();
  await t.flick(0, 1);
  await t.until(t.shuttles[0], -350);
  t.down(1);
  await t.clock.pass(200);
  assert.equal(t.game.history.length, 0);
  t.up(1);
  t.down(1);
  t.up(1);
  await t.clock.pass(16);
  assert.equal(t.game.play?.hits, 1, 'もう当たる時刻なので、たたけば当たる');

  const u = table();
  await u.start();
  await u.flick(0, 1);
  await u.until(u.shuttles[0], -350);
  u.down(1);
  u.up(1);
  assert.deepEqual([u.game.history[0]?.why, u.game.history[0]?.loser, u.game.history[0]?.scorer], ['early', 1, 0]);
});

test('打たないでいると落とす。落とした人の顔に描き、次はその人がサーブする', async () => {
  const t = table();
  await t.start();
  await t.flick(0, 2);
  await t.until(t.shuttles[0], SWING.reach - 20);
  assert.equal(t.game.history.length, 0);
  await t.clock.pass(60);
  assert.deepEqual([t.game.history[0].why, t.game.ink], ['late', [0, 0, 1, 0]]);
  await t.clock.pass(TEMPO.fallen + 700);
  assert.equal(t.flow.drawing, true);
  t.flow.onBrush(-20, 0, true, t.clock.now);
  for (let i = 1; i <= 20; i++) {
    await t.clock.pass(16);
    t.flow.onBrush(-20 + i * 2, 0, false, t.clock.now);
    if (i % 5 === 0) t.down(2); // 落とした人が、じたばたする
  }
  t.flow.onBrushUp();
  await t.clock.pass(INK.time - 700);
  assert.equal(t.game.marks.length, 0, '時間がある間は、描き足せる');
  await t.clock.pass(800);
  const [mark] = t.game.marks;
  assert.deepEqual([mark.on, mark.by, mark.what, mark.strokes.length, t.game.history[0].squirm], [2, 0, null, 1, 4]);
  assert.deepEqual(JSON.parse(t.saves[t.saves.length - 1]), t.game);
  await t.clock.pass(TEMPO.signed + 900);
  await t.flick(2, 1);
  assert.deepEqual([t.shuttles[0].from, t.shuttles[0].to], [2, 1]);
});

test('描く人が何もしなければ、代わりに×がつく', async () => {
  const t = table();
  await t.start();
  await t.flick(0, 2);
  await t.until(t.shuttles[0], SWING.reach + 40);
  await t.clock.pass(TEMPO.fallen + 700 + TEMPO.idle + 2500);
  assert.deepEqual(t.game.marks[0]?.what, ['cross']);
  assert.equal(t.game.marks[0].strokes.length, 2);
});

test('ひと休みから戻ると、羽根は少し手前から。くっついている羽根は、そのまま', async () => {
  const t = table();
  await t.start();
  await t.flick(0, 1);
  const [shuttle] = t.shuttles;
  const { arrive } = shuttle;
  t.flow.breathe();
  assert.equal(shuttle.arrive, arrive + TEMPO.breathe);
  await t.until(shuttle);
  t.down(1);
  t.flow.breathe();
  assert.equal(shuttle.arrive, arrive + TEMPO.breathe);
  t.up(1);
  assert.equal(t.game.play.hits, 1);
});

test('CPU だけの卓も、だれも触れない卓も、結果まで進む', async () => {
  for (const [players, humans] of [[2, []], [6, []], [3, [0]], [4, [0, 1, 2, 3]]]) {
    const t = table({ players, humans, limit: 2 });
    t.flow.run();
    for (let i = 0; i < 60 && !t.results; i++) await t.clock.pass(10000);
    assert.ok(t.results, `${players}人（人は${humans.length}人）`);
    const [ranking, awards] = t.results;
    assert.equal(ranking.length, players);
    assert.equal(awards.length, players);
    assert.equal(t.game.marks.length, t.game.history.length);
    assert.ok(t.game.marks.every((mark, i) => mark.strokes.length > 0 && mark.on === t.game.history[i].loser && mark.by === t.game.history[i].scorer));
    assert.equal(t.saves[t.saves.length - 1], 'null', '終わったら「つづきから」を消す');
  }
});

test('途中から始めても、開会のことばは出ない', async () => {
  const t = table({ history: true });
  await t.start();
  assert.equal(t.count('sounds.opening'), 0);
  assert.equal(t.count('sounds.toss'), 1);
});
