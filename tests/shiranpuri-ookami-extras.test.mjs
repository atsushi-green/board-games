import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/table/seats.js';
import '../src/games/shiranpuri-ookami/config.js';
import '../src/games/shiranpuri-ookami/rules.js';
import '../src/games/shiranpuri-ookami/bot.js';
import '../src/games/shiranpuri-ookami/awards.js';
import '../src/games/shiranpuri-ookami/layout.js';

const { rules, bot, awards, layout, config } = globalThis.ShiranpuriOokami;
const { FIELD } = config;
const DT = 1 / 20;

/** 自分の席の分だけを読める配列。ほかの人の番号に触れたら失敗にする */
const onlyMine = (list, me, what) => new Proxy(list, {
  get(target, key) {
    if (typeof key === 'string' && /^\d+$/.test(key)) assert.equal(Number(key), me, `CPU が、ほかの人の ${what} をのぞいた`);
    else assert.ok(key === 'length', `CPU が ${what} を丸ごと見ようとした（${String(key)}）`);
    return target[key];
  },
});
/** CPU に渡す、その席から見える1日。だれがどの羊か・だれがかみついたかは見えない */
const seenBy = (day, me) => new Proxy(day, {
  get(target, key) {
    if (key === 'wolves' || key === 'whistles') return onlyMine(target[key], me, key);
    assert.ok(!['eaten', 'caught', 'burps', 'yelps'].includes(key), `CPU が記録（${String(key)}）を見た`);
    return target[key];
  },
});
const hideOwner = (events) => events.map(({ by, ...event }) => event);

/** CPU 同士で1試合。見えてはいけないものに触れたら、その場で失敗する */
function playGame(players, seed, days = 3) {
  const rng = rules.seededRng(seed);
  const people = Array.from({ length: players }, () => bot.createPersonality(rng));
  const game = rules.createGame({ players, days });
  for (let d = 0; d < days; d++) {
    const day = rules.startDay(game, rng);
    const views = people.map((_, i) => seenBy(day, i));
    const minds = people.map((person, i) => bot.createMind(players, i, person, rng));
    while (!rules.isDusk(day)) {
      const held = minds.map((mind, i) => bot.chooseFinger(mind, views[i], DT, rng));
      const events = rules.step(game, DT, held, rng);
      minds.forEach((mind, i) => bot.watch(mind, views[i], held, hideOwner(events), DT, rng));
      for (const [i, mind] of minds.entries()) {
        const call = bot.chooseWhistle(mind, views[i], DT, rng);
        if (!call) continue;
        assert.notEqual(call.target, i, '自分は指ささない');
        assert.ok(rules.find(day, call.id), 'もういない羊は指ささない');
        rules.whistle(day, i);
        const court = rules.accuse(game, i, call.id, call.target, rng);
        rules.settle(day, rng);
        minds.forEach((m, j) => bot.learn(m, views[j], court));
        break;
      }
    }
    rules.endDay(game);
  }
  return game;
}

test('CPU は、ほかの人がどの羊かを見ないで最後まで遊べる', () => {
  for (let players = 2; players <= 6; players++) {
    const game = playGame(players, players * 31);
    assert.equal(game.history.length, 3);
    for (const day of game.history) {
      day.kept.forEach((n, i) => assert.ok(n >= 0 && n <= day.eaten[i]));
      assert.ok(day.courts.length <= players * config.WHISTLE.perDay);
    }
    assert.ok(game.score.every((s) => s >= 0));
  }
});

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
  for (let seed = 1; seed <= 25; seed++) checkAwards(playGame(2 + (seed % 5), seed, 2).history, 2 + (seed % 5));
});

test('だれも何もしなかった試合や、全員がまったく同じ試合でも、称号は重複しない', () => {
  for (let players = 2; players <= 6; players++) {
    const same = (n) => Array(players).fill(n);
    const quiet = { eaten: same(0), kept: same(0), gains: same(0), caught: same(0), burps: same(0), yelps: [], courts: [] };
    checkAwards([quiet, quiet, quiet], players);
    checkAwards([{ ...quiet, eaten: same(4), kept: same(4), gains: same(4) }], players);
    checkAwards([{ ...quiet, eaten: same(7), kept: same(7), burps: same(3) }], players);
    checkAwards([{ ...quiet, eaten: same(1), caught: same(2) }], players);
  }
});

const SCREENS = {
  'iPad 横': [1180, 820], 'iPad 縦': [820, 1180], 'iPad mini': [1133, 744], 'iPad Pro': [1366, 1024],
  'Android 横': [1280, 800], 'スマホ 横': [844, 390],
};
/** 2〜6人の座り方をすべて */
const seatings = Array.from({ length: 256 }, (_, bits) => [0, 1, 2, 3, 4, 5, 6, 7].filter((s) => bits & (1 << s)))
  .filter((seats) => seats.length >= 2 && seats.length <= 6);

/** 回転した長方形の四隅 */
function corners({ x, y, angle }, { width, height }, u) {
  const turn = (angle * Math.PI) / 180;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const [dx, dy] = [(sx * width * u) / 2, (sy * height * u) / 2];
    return [x + dx * Math.cos(turn) - dy * Math.sin(turn), y + dx * Math.sin(turn) + dy * Math.cos(turn)];
  });
}
/** 席は90度きざみで回るだけなので、四隅を囲む箱がそのまま席の形になる */
function boxOf(points) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}
const overlaps = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

for (const [name, [width, height]] of Object.entries(SCREENS)) {
  test(`${name}: どう座っても、牧場・席・メニューが重ならず、画面に収まる`, () => {
    const insets = { left: 0, right: 0, top: 24, bottom: 20 };
    for (const seats of seatings) {
      const at = `席 ${seats.join(',')}`;
      const { unit, pads, field, menu } = layout.computeLayout(width, height, insets, seats);
      const fence = { left: field.x - field.fence, right: field.x + field.width + field.fence, top: field.y - field.fence, bottom: field.y + field.height + field.fence };
      assert.ok(fence.left >= 0 && fence.right <= width && fence.top >= insets.top && fence.bottom <= height - insets.bottom + 1, `${at}: 牧場がはみ出す`);
      assert.ok(Math.abs(field.width / field.height - (field.portrait ? FIELD.height / FIELD.width : FIELD.width / FIELD.height)) < 1e-6);
      const boxes = pads.map(({ frame }) => boxOf(corners(frame, layout.PAD, unit)));
      boxes.forEach((box, i) => {
        assert.ok(box.left >= -0.5 && box.right <= width + 0.5 && box.top >= insets.top - 0.5 && box.bottom <= height - insets.bottom + 0.5, `${at}: 席がはみ出す`);
        assert.ok(!overlaps(box, fence), `${at}: 席と牧場が重なる`);
        for (const other of boxes.slice(i + 1)) assert.ok(!overlaps(box, other), `${at}: 席どうしが重なる`);
      });
      assert.ok(menu.room > 0, `${at}: メニューの場所がない`);
    }
  });
}

test('牧場と画面の座標は、横でも縦でも行って戻れる', () => {
  for (const [width, height] of [[1180, 820], [820, 1180]]) {
    const { field } = layout.computeLayout(width, height, { left: 0, right: 0, top: 0, bottom: 0 }, [0, 4]);
    for (const [x, y] of [[0, 0], [16, 10], [3.5, 8.25]]) {
      const p = layout.toScreen(field, x, y);
      const back = layout.toField(field, p.x, p.y);
      assert.ok(Math.hypot(back.x - x, back.y - y) < 1e-9);
      assert.ok(p.x >= field.x - 1e-6 && p.x <= field.x + field.width + 1e-6 && p.y >= field.y - 1e-6 && p.y <= field.y + field.height + 1e-6);
    }
    // 牧場の中で右へ進む羊は、画面でもその向きに進んで見える
    const [a, b] = [layout.toScreen(field, 5, 5), layout.toScreen(field, 6, 5)];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    assert.ok(Math.abs(Math.sin(angle - layout.toScreenAngle(field, 0))) < 1e-9);
  }
});
