import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/games/shiranpuri-ookami/config.js';
import '../src/games/shiranpuri-ookami/rules.js';

const { rules, config } = globalThis.ShiranpuriOokami;
const { FIELD, BITE, WHISTLE, DAY, flockSize } = config;
const DT = 1 / 30;

/**
 * かみつける時間になった牧場に、決めた場所の羊だけを置く。先頭から順に、あか・きいろ…のオオカミ。
 * 歩いて場所がずれないように、足はほとんど止めてある
 */
function field(animals, { players = 2, days = 3 } = {}) {
  const rng = rules.seededRng(7);
  const game = rules.createGame({ players, days });
  const day = rules.startDay(game, rng);
  day.time = day.search + 1;
  day.flock = animals.map((a, id) => ({ ...day.flock[id], id, dir: 0, goal: 0, walking: true, timer: 99, size: 1, full: 0, ...a }));
  day.nextId = animals.length;
  day.wolves = Array.from({ length: players }, (_, i) => i);
  return { game, day, rng, step: (held, dt = 0.001) => rules.step(game, dt, held, rng) };
}
const FAR = [{ x: 14, y: 8 }, { x: 12, y: 2 }]; // ほかの羊から離れたところ

test('1日のはじめ：決まった数の羊が牧場の中にいて、オオカミは全員ちがう羊', () => {
  for (let players = 2; players <= 6; players++) {
    for (const scale of [0.75, 1, 1.3]) {
      const game = rules.createGame({ players, days: 3, flock: scale });
      const day = rules.startDay(game, rules.seededRng(players * 10 + scale));
      assert.equal(day.flock.length, flockSize(players, scale));
      assert.equal(new Set(day.wolves).size, players);
      for (const id of day.wolves) assert.ok(rules.find(day, id));
      for (const a of day.flock) assert.ok(a.x > 0 && a.x < FIELD.width && a.y > 0 && a.y < FIELD.height);
    }
  }
});

test('目の前に羊がいるとき指をはなすと、のみこむ。羊は少しあとで消える', () => {
  const { day, step } = field([{ x: 5, y: 5 }, FAR[0], { x: 6, y: 5 }]);
  assert.deepEqual(step([true, true]), []);
  const [bite] = step([false, true]);
  assert.deepEqual([bite.type, bite.by, bite.id], ['bite', 0, 2]);
  assert.equal(rules.wolfOf(day, 0).full, 1);
  assert.equal(day.flock.length, 3, 'まだ消えていない');
  const [gone] = step([true, true], BITE.gulp);
  assert.deepEqual([gone.type, gone.id], ['gone', 2]);
  assert.ok(Number.isInteger(gone.coat) && gone.x > 0);
  assert.equal(day.flock.length, 2);
});

test('横や後ろの羊・遠い羊にはかみつけない。はなしている間に来た羊にもかみつかない', () => {
  for (const spot of [{ x: 4, y: 5 }, { x: 5, y: 6.1 }, { x: 5 + BITE.reach + 0.2, y: 5 }]) {
    const { step } = field([{ x: 5, y: 5 }, FAR[0], spot]);
    step([true, true]);
    assert.deepEqual(step([false, true]), [], JSON.stringify(spot));
  }
  const { day, step } = field([{ x: 5, y: 5 }, FAR[0], { x: 9, y: 5 }]);
  step([false, true]);
  day.flock[2].x = 6;
  assert.deepEqual(step([false, true]), []);
});

test('さがす時間のうちは、だれもかみつけない', () => {
  const { day, step } = field([{ x: 5, y: 5 }, FAR[0], { x: 6, y: 5 }]);
  day.time = 0;
  step([true, true]);
  assert.deepEqual(step([false, true]), []);
  assert.ok(!rules.canWhistle(day, 0), 'ふえもまだふけない');
});

test('口がいっぱいの間は、次の羊をのみこめない', () => {
  const { day, step } = field([{ x: 5, y: 5 }, FAR[0], { x: 6, y: 5 }, { x: 6, y: 5.3 }]);
  step([true, true]);
  step([false, true]);
  step([true, true]);
  assert.deepEqual(step([false, true]), []);
  assert.equal(day.eaten[0], 1);
});

test('食べすぎると、のみこむたびにゲップが出て自分の耳も出る', () => {
  for (const full of [BITE.burp - 2, BITE.burp - 1]) {
    const { day, step } = field([{ x: 5, y: 5, full }, FAR[0], { x: 6, y: 5 }]);
    step([true, true]);
    const events = step([false, true]);
    const burped = full + 1 >= BITE.burp;
    assert.deepEqual(events.map((e) => e.type), burped ? ['bite', 'burp'] : ['bite']);
    assert.deepEqual(day.slips.map((s) => s.id), burped ? [0] : []);
    assert.equal(day.burps[0], burped ? 1 : 0);
    assert.ok(events.slice(1).every((e) => !('by' in e)), 'だれの羊かは知らせない');
  }
});

test('オオカミにかみつくと、のみこめずに相手の耳が出る。だれの羊かは知らせない', () => {
  const { day, step } = field([{ x: 5, y: 5 }, { x: 6, y: 5 }]);
  step([true, true]);
  const [slip] = step([false, true]);
  assert.deepEqual(Object.keys(slip).sort(), ['id', 'type', 'x', 'y']);
  assert.deepEqual([slip.type, slip.id], ['slip', 1]);
  assert.equal(day.eaten[0], 0);
  assert.deepEqual(day.yelps, [{ player: 1, by: 0 }]);
  assert.equal(day.slips.length, 1);
  step([true, true], BITE.slip + 0.01);
  assert.equal(day.slips.length, 0);
});

test('席を外した人（null）の羊は、ひとりでに歩いたり止まったりして、けっしてかみつかない', () => {
  const rng = rules.seededRng(3);
  const game = rules.createGame({ players: 2, days: 3 });
  const day = rules.startDay(game, rng);
  const states = new Set();
  for (let t = 0; t < 40; t += DT) {
    assert.ok(rules.step(game, DT, [null, null], rng).every((e) => e.type !== 'bite' && e.type !== 'slip'));
    states.add(rules.wolfOf(day, 0).walking);
  }
  assert.equal(states.size, 2);
});

test('見やぶると、のみこんだ羊の数＋ごほうびが入り、羊が帰ってくる。見やぶられた人は別の羊に', () => {
  const { game, day, rng } = field([{ x: 5, y: 5, full: 4 }, FAR[0], FAR[1]]);
  const court = rules.accuse(game, 1, 0, 0, rng);
  assert.ok(court.correct);
  assert.deepEqual([court.rescued, court.gain, court.loss], [4, 4 + WHISTLE.bonus, 0]);
  assert.deepEqual(game.score, [0, 4 + WHISTLE.bonus]);
  assert.equal(court.back.length, 5, 'のみこまれていた4匹と、皮をかぶられていた1匹');
  assert.equal(day.flock.length, 3 - 1 + 5);
  assert.notEqual(day.wolves[0], 0);
  assert.notEqual(day.wolves[0], day.wolves[1]);
  assert.equal(rules.wolfOf(day, 0).full, 0, 'おなかは空っぽ');
});

test('はずれたら点がへる（0 より下にはならない）。ほかの人のオオカミを指しても、はずれ', () => {
  const { game, day, rng } = field([{ x: 5, y: 5, full: 2 }, FAR[0], FAR[1]], { players: 2 });
  game.score = [0, 10];
  const sheep = rules.accuse(game, 1, 2, 0, rng);
  assert.deepEqual([sheep.correct, sheep.wolf, sheep.loss], [false, false, WHISTLE.lie]);
  assert.deepEqual(game.score, [0, 10 - WHISTLE.lie]);
  game.score = [1, 10];
  const mixed = field([{ x: 5, y: 5 }, FAR[0], FAR[1], { x: 3, y: 3 }], { players: 3 });
  mixed.game.score = [1, 1, 1];
  const other = rules.accuse(mixed.game, 0, 2, 1, rng);
  assert.deepEqual([other.correct, other.wolf, other.loss], [false, true, 1]);
  assert.deepEqual(mixed.day.wolves, [0, 1, 2], 'だれのオオカミもそのまま');
  assert.equal(day.wolves[0], 0);
});

test('ふえは1日の回数だけ。指ささなくても1回は1回', () => {
  const { day } = field([{ x: 5, y: 5 }, FAR[0], FAR[1]]);
  const total = WHISTLE.perDay;
  for (let i = 0; i < total; i++) {
    assert.ok(rules.canWhistle(day, 0));
    rules.whistle(day, 0);
  }
  assert.ok(!rules.canWhistle(day, 0));
  assert.ok(rules.canWhistle(day, 1));
});

test('日がくれたら1匹1点。最後の日は、羊もふえも2倍', () => {
  const { game, rng } = field([{ x: 5, y: 5, full: 3 }, { ...FAR[0], full: 1 }, FAR[1]], { days: 1 });
  assert.ok(rules.isLastDay(game));
  assert.deepEqual(rules.accuse(game, 1, 2, 0, rng).loss, 0, '0点からは減らない');
  assert.deepEqual(rules.endDay(game), { kept: [3, 1], gains: [3 * DAY.lastValue, 1 * DAY.lastValue] });
  const hit = field([{ x: 5, y: 5, full: 3 }, FAR[0], FAR[1]], { days: 1 });
  assert.equal(rules.accuse(hit.game, 1, 0, 0, rng).gain, (3 + WHISTLE.bonus) * DAY.lastValue);
});

test('順位は点の多い順で、同点は同じ順位', () => {
  const game = rules.createGame({ players: 4, days: 3 });
  game.score = [5, 9, 5, 1];
  assert.deepEqual(rules.ranking(game).map((r) => [r.player, r.rank]), [[1, 1], [0, 2], [2, 2], [3, 4]]);
});

test('歩き方では見分けられない：指をおいている間のオオカミは、羊と同じ速さで進む', () => {
  const { day, step } = field([{ x: 3, y: 2 }, FAR[0], { x: 3, y: 7 }]);
  step([true, true], 0.5);
  const [wolf, , sheep] = day.flock;
  const [byWolf, bySheep] = [Math.hypot(wolf.x - 3, wolf.y - 2), Math.hypot(sheep.x - 3, sheep.y - 7)];
  assert.ok(Math.abs(byWolf - bySheep) < 1e-9 && byWolf > 0.4, `${byWolf} / ${bySheep}`);
});

test('笛のあと歩きだした直後にも、ただの羊がすぐ止まることがある（止まった羊＝オオカミ、にならない）', () => {
  let stopped = 0;
  let sheep = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const rng = rules.seededRng(seed);
    const game = rules.createGame({ players: 4, days: 3 });
    const day = rules.startDay(game, rng);
    for (let t = 0; t < 20; t += DT) rules.step(game, DT, [null, null, null, null], rng);
    rules.settle(day, rng);
    const plain = day.flock.filter((a) => rules.ownerOf(day, a.id) < 0);
    const early = new Set();
    for (let t = 0; t < 0.6; t += DT) {
      rules.step(game, DT, [true, true, true, true], rng);
      plain.forEach((a) => { if (!a.walking) early.add(a.id); });
    }
    stopped += early.size;
    sheep += plain.length;
  }
  assert.ok(stopped / sheep > 0.15, `0.6秒以内に止まる羊が ${(stopped / sheep * 100).toFixed(0)}% しかいない`);
});

test('長く歩かせても、牧場からはみ出さず、重なりもしない', () => {
  const rng = rules.seededRng(11);
  const game = rules.createGame({ players: 6, days: 3, flock: 1.3 });
  const day = rules.startDay(game, rng);
  const held = Array(6).fill(true);
  let closest = Infinity;
  for (let t = 0; t < 60; t += DT) {
    if (Math.floor(t * 2) % 3 === 0) held[Math.floor(rng() * 6)] = rng() < 0.6;
    rules.step(game, DT, held, rng);
    for (const a of day.flock) {
      assert.ok(Number.isFinite(a.x + a.y + a.dir));
      assert.ok(a.x > 0.4 && a.x < FIELD.width - 0.4 && a.y > 0.4 && a.y < FIELD.height - 0.4);
    }
    if (t < 5) continue; // はじめの散らばりが落ちつくまで
    for (const a of day.flock) for (const b of day.flock) if (a.id < b.id) closest = Math.min(closest, Math.hypot(a.x - b.x, a.y - b.y));
  }
  assert.ok(closest > 0.45, `いちばん近づいた距離 ${closest.toFixed(2)}`);
});

test('状態は JSON にでき、途中で保存しても同じ続きになる', () => {
  const run = (save) => {
    const rng = rules.seededRng(5);
    let game = rules.createGame({ players: 3, days: 3 });
    rules.startDay(game, rng);
    const held = [true, true, true];
    for (let n = 0; n < 1200; n++) {
      if (n % 25 === 0) held[n % 3] = !held[n % 3];
      if (save && n === 500) game = JSON.parse(JSON.stringify(game));
      rules.step(game, DT, held, rng);
    }
    return game;
  };
  assert.deepEqual(run(true), JSON.parse(JSON.stringify(run(false))));
});
