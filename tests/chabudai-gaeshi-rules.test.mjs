import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/games/chabudai-gaeshi/config.js';
import '../src/games/chabudai-gaeshi/rules.js';
import '../src/games/chabudai-gaeshi/bot.js';
import '../src/games/chabudai-gaeshi/awards.js';

const { rules, bot, awards, config } = globalThis.ChabudaiGaeshi;
const { DISHES, MEALS, TABLE, POINTS } = config;
const never = () => 0.999999; // 事故が起きない乱数
const always = () => 0; // 少しでも危険なら必ず事故になる乱数

/** お皿の並びと、渡された料理を決め打ちした食卓。置く番は0番の人 */
function newTable({ dishes = [], hand = 'gohan', score = [0, 0], target = 30, meal = 0 } = {}) {
  const game = rules.createGame({ target, rng: rules.seededRng(1) });
  rules.startMeal(game, rules.seededRng(2));
  game.score = score;
  Object.assign(game.table, { meal, dishes: dishes.map(([kind, x, y]) => ({ kind, x, y, by: null })), hand, turn: 0, phase: 'place' });
  return game;
}

test('食卓は朝・昼・晩とめぐり、はじめの2皿は安全な傾きで、真ん中をあけて置かれる', () => {
  for (let seed = 0; seed < 60; seed++) {
    const rng = rules.seededRng(seed);
    const game = rules.createGame({ target: 30, rng });
    for (let round = 0; round < 4; round++) {
      const table = rules.startMeal(game, rng);
      assert.equal(MEALS[table.meal], rules.mealOf(round));
      assert.equal(table.dishes.length, TABLE.start);
      assert.ok(rules.load(table) < 1);
      for (const { kind, x, y } of table.dishes) {
        assert.ok(Math.hypot(x, y) >= TABLE.hollow - 1e-9);
        assert.ok(rules.canPlace({ dishes: table.dishes.filter((d) => d.x !== x) }, kind, x, y));
      }
      assert.equal(table.choices.length, TABLE.choices);
      assert.equal(table.phase, 'give');
      rules.flip(game);
    }
  }
});

test('渡すと相手の番になり、お盆には山から1品たされる。山は使い切るまで同じ品ぞろえ', () => {
  const rng = rules.seededRng(5);
  const game = rules.createGame({ target: 30, rng });
  const table = rules.startMeal(game, rng);
  const giver = table.turn;
  const kind = table.choices[1];
  assert.equal(rules.give(game, 1, rng), kind);
  assert.equal(table.hand, kind);
  assert.equal(table.turn, 1 - giver);
  assert.equal(table.phase, 'place');
  assert.equal(table.choices.length, TABLE.choices);

  const count = {};
  const out = [...table.dishes.map((d) => d.kind), kind, ...table.choices, ...table.bag];
  for (const k of out) count[k] = (count[k] ?? 0) + 1;
  assert.deepEqual(count, { ...MEALS[0].dishes });
});

test('傾きは「重さ×中心からの距離」。反対側に置けば打ち消しあう', () => {
  const weight = DISHES.ohitsu.weight;
  const table = { dishes: [{ kind: 'ohitsu', x: 0.5, y: 0 }] };
  assert.ok(Math.abs(rules.load(table) - (weight * 0.5) / TABLE.limit) < 1e-9);
  assert.ok(rules.load(table, { kind: 'ohitsu', x: -0.5, y: 0 }) < 1e-9);
  assert.ok(rules.load(table, { kind: 'ohitsu', x: 0.5, y: 0.5 }) > rules.load(table));
});

test('きけん度は、限度までは0。そこから比例して増え、flipAt 倍で必ず返る', () => {
  assert.equal(rules.risk(0), 0);
  assert.equal(rules.risk(1), 0);
  assert.ok(Math.abs(rules.risk((1 + TABLE.flipAt) / 2) - 0.5) < 1e-9);
  assert.equal(rules.risk(TABLE.flipAt), 1);
  assert.equal(rules.risk(TABLE.flipAt * 3), 1);
});

test('お皿は重ねられず、ふちからは決めた分だけはみ出せる', () => {
  const { size } = DISHES.gohan;
  const table = { dishes: [{ kind: 'gohan', x: 0, y: 0 }] };
  assert.equal(rules.canPlace(table, 'gohan', size * 2, 0), true); // ぴったり触れ合うのはよい
  assert.equal(rules.canPlace(table, 'gohan', size * 1.9, 0), false);
  const edge = rules.reach('gohan');
  assert.equal(edge, 1 - size * (1 - TABLE.overhang));
  assert.equal(rules.canPlace(table, 'gohan', 0, edge), true);
  assert.equal(rules.canPlace(table, 'gohan', 0, edge + 0.001), false);
  assert.ok(Number.isNaN(rules.riskAt(table, 'gohan', 0, 0)));
});

test('安全な場所に置けば、どんな出目でも事故にならない', () => {
  const game = newTable({ hand: 'gohan' });
  const result = rules.place(game, 0.1, 0, always);
  assert.deepEqual([result.risk, result.end], [0, null]);
  assert.equal(game.table.phase, 'give');
  assert.equal(game.table.turn, 0); // 置いた人が、つぎに渡す
  assert.deepEqual(game.table.dishes.at(-1), { kind: 'gohan', x: 0.1, y: 0, by: 0 });
});

test('事故は、いま置いたお皿も入れた枚数の2倍が相手に入る', () => {
  const game = newTable({ dishes: [['ohitsu', 0.5, 0], ['ocha', 0, 0.5]], hand: 'ohitsu' });
  const stakes = rules.stakes(game.table);
  const { risk, end } = rules.place(game, 0.1, -0.6, always);
  assert.ok(risk > 0 && risk < 1);
  assert.equal(end.how, 'accident');
  assert.equal(end.points, 3 * POINTS.accident);
  assert.equal(end.points, stakes.accident);
  assert.deepEqual(game.score, [0, end.points]);
  assert.equal(game.table, null);
  assert.equal(game.giver, 0); // 返した人が、つぎの配膳をする
});

test('危険な場所でも、出目がよければたえる', () => {
  const game = newTable({ dishes: [['ohitsu', 0.5, 0]], hand: 'ohitsu' });
  const { risk, end } = rules.place(game, 0.1, -0.55, never);
  assert.ok(risk > 0);
  assert.equal(end, null);
  assert.equal(game.table.log.at(-1).risk, risk);
});

test('自分から返すと、のっている枚数だけで済む', () => {
  const game = newTable({ dishes: [['ohitsu', 0.5, 0], ['ocha', 0, 0.5], ['gohan', -0.5, 0]] });
  const stakes = rules.stakes(game.table);
  const end = rules.flip(game);
  assert.equal(end.points, 3 * POINTS.flip);
  assert.equal(end.points, stakes.flip);
  assert.equal(end.winner, 1);
  assert.equal(game.history.at(-1).hand, 'gohan');
  assert.ok(stakes.accident > stakes.flip * 2);
});

test('目標の点に届いたら試合が終わる', () => {
  const game = newTable({ dishes: [['ohitsu', 0.5, 0], ['ocha', 0, 0.5]], score: [0, 27] });
  assert.equal(rules.isOver(game), false);
  rules.flip(game);
  assert.equal(rules.isOver(game), false);
  assert.equal(game.score[1], 29);
  game.score[1] = 30;
  assert.equal(rules.isOver(game), true);
});

test('見取り図の危険は、1点ずつ調べた答えと同じ', () => {
  const game = newTable({ dishes: [['ohitsu', 0.5, 0], ['shake', -0.2, 0.6], ['ocha', -0.5, -0.3]] });
  const map = rules.chart(game.table, 25);
  for (const kind of ['ohitsu', 'ocha']) {
    const risks = rules.risksOn(map, kind);
    let open = 0;
    for (let i = 0; i < map.cells.count; i++) {
      const risk = rules.riskAt(game.table, kind, map.cells.x[i], map.cells.y[i]);
      if (Number.isNaN(risk)) assert.ok(Number.isNaN(risks[i]));
      else assert.ok(Math.abs(risks[i] - risk) < 1e-9);
      if (!Number.isNaN(risk)) open += 1;
    }
    assert.ok(open > 50);
  }
});

test('重なった場所では、近くの置ける場所に寄せる。遠すぎるときは寄せない', () => {
  const { size } = DISHES.gohan;
  const table = { dishes: [{ kind: 'gohan', x: 0, y: 0 }] };
  const spot = rules.nearestSpot(table, 'gohan', size * 1.9, 0, 0.08);
  assert.ok(rules.canPlace(table, 'gohan', spot.x, spot.y));
  assert.ok(Math.hypot(spot.x - size * 1.9, spot.y) < 0.03);
  assert.equal(rules.nearestSpot(table, 'gohan', 0, 0, 0.08), null);
  assert.deepEqual(rules.nearestSpot(table, 'gohan', 0.6, 0.1, 0.08), { x: 0.6, y: 0.1 });
});

test('状態は JSON にして戻しても、同じ続きになる', () => {
  const play = (game, seed, steps) => {
    const rng = rules.seededRng(seed);
    const person = bot.createPersonality('normal', rng);
    for (let i = 0; i < steps && !rules.isOver(game); i++) {
      if (!game.table) rules.startMeal(game, rng);
      else if (game.table.phase === 'give') rules.give(game, bot.chooseGift(game, person, rng), rng);
      else {
        const spot = bot.choosePlace(game, person, rng);
        if (spot) rules.place(game, spot.x, spot.y, rng);
        else rules.flip(game);
      }
    }
    return game;
  };
  const game = play(rules.createGame({ target: 50, rng: rules.seededRng(3) }), 4, 9);
  const copy = JSON.parse(JSON.stringify(game));
  assert.deepEqual(play(copy, 6, 40), play(game, 6, 40));
});

test('CPU は必ずルールどおりに動き、試合は終わる', () => {
  for (const level of Object.keys(bot.LEVELS)) {
    const rng = rules.seededRng(level.length);
    for (let g = 0; g < 4; g++) {
      const game = rules.createGame({ target: 30, rng });
      const people = [0, 1].map(() => bot.createPersonality(level, rng));
      let turns = 0;
      while (!rules.isOver(game)) {
        assert.ok((turns += 1) < 2000);
        if (!game.table) rules.startMeal(game, rng);
        const { table } = game;
        if (table.phase === 'give') {
          const index = bot.chooseGift(game, people[table.turn], rng);
          assert.ok(index >= 0 && index < TABLE.choices);
          rules.give(game, index, rng);
          continue;
        }
        const spot = bot.choosePlace(game, people[table.turn], rng);
        if (spot) rules.place(game, spot.x, spot.y, rng); // 置けない場所なら例外になる
        else rules.flip(game);
      }
    }
  }
});

test('CPU は、返すと負ける場面では返さずに賭ける', () => {
  // 右に傾いていて、軽い料理ではどこに置いても半々くらいで返る
  const dishes = [['ohitsu', 0.7, 0], ['ocha', 0.3, 0]];
  const person = { ...bot.LEVELS.normal, guts: 0.05 };
  const calm = newTable({ dishes, hand: 'natto' });
  assert.equal(bot.choosePlace(calm, person, rules.seededRng(1)), null);
  const cornered = newTable({ dishes, hand: 'natto', score: [0, 28] });
  assert.ok(bot.choosePlace(cornered, person, rules.seededRng(1)));
});

test('称号は2人で重ならず、記録がほとんどなくても出る', () => {
  const rng = rules.seededRng(8);
  for (let g = 0; g < 20; g++) {
    const game = rules.createGame({ target: 20, rng });
    const people = [0, 1].map(() => bot.createPersonality('easy', rng));
    while (!rules.isOver(game)) {
      if (!game.table) rules.startMeal(game, rng);
      const { table } = game;
      if (table.phase === 'give') rules.give(game, bot.chooseGift(game, people[table.turn], rng), rng);
      else {
        const spot = bot.choosePlace(game, people[table.turn], rng);
        if (spot) rules.place(game, spot.x, spot.y, rng);
        else rules.flip(game);
      }
    }
    const [a, b] = awards.giveAwards(game.history);
    assert.ok(a.title && b.title && a.title !== b.title);
    assert.ok(!/undefined|NaN/.test(a.reason + b.reason), `${a.reason} / ${b.reason}`);
  }
  const [a, b] = awards.giveAwards([]);
  assert.ok(a.title && b.title && a.title !== b.title);
});
