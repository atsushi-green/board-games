import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/games/oshikura-penguin/config.js';
import '../src/games/oshikura-penguin/ice.js';
import '../src/games/oshikura-penguin/rules.js';

const { config, ice: iceKit, rules } = globalThis.OshikuraPenguin;
const { FLOCK, FLOE, SLIDE, POINTS } = config;
const { createIce, seededRng, isJoined } = iceKit;
const DT = 1 / 120;

const run = (slide, emit) => { while (rules.step(slide, DT, emit)); return slide; };
const polar = (angle, pull) => ({ x: Math.cos(angle) * pull, y: Math.sin(angle) * pull });

/** 氷の真ん中に、決まった場所のペンギンだけをのせた試合 */
function stand(birds, { players = 2, floes = 2, turn = 1, index = 0 } = {}) {
  const game = rules.createGame({ players, floes });
  game.floeIndex = index;
  for (let i = 0; i <= index; i++) game.history.push({ turns: [], left: null });
  game.floe = { seed: 5, turn, birds: birds.map(([player, x, y, sea = false]) => ({ player, x, y, sea, by: null })) };
  // 氷の広さはペンギンの数で変わるので、足りない分は海に浮かべておく
  while (game.floe.birds.length < 8) game.floe.birds.push({ player: 1, x: 99, y: 99, sea: true, by: null });
  return game;
}

test('氷：同じ種からは同じ氷ができ、毎回決まった広さだけ残って、離れ島はできない', () => {
  for (const birds of [8, 9, 10, 12]) {
    for (let seed = 1; seed <= 12; seed++) {
      const ice = createIce(seed, birds);
      assert.deepEqual(createIce(seed, birds).breaks, ice.breaks);
      const total = ice.tiles.reduce((sum, t) => sum + t.area, 0);
      assert.ok(Math.abs(total / (birds * FLOE.room) - 1) < 0.12, `広さ ${total}`);
      FLOE.keep.forEach((share, i) => {
        const alive = ice.tiles.map((_, n) => n).filter((n) => ice.breaks[n] > i + 1);
        const left = alive.reduce((sum, n) => sum + ice.tiles[n].area, 0) / total;
        assert.ok(left <= share && left > share - 0.08, `${i + 1}回目のあと ${left}（目標 ${share}）`);
        assert.ok(isJoined(new Set(alive), ice.near), '離れ島ができた');
        assert.ok(ice.breaks.some((b) => b === i + 1), 'どこも割れない回がある');
      });
    }
  }
});

test('氷の上のはじまり：同じ数ずつ、離れて、すぐ割れる所をさけて立つ', () => {
  for (const players of [2, 3, 4, 5, 6]) {
    for (let seed = 1; seed <= 8; seed++) {
      const game = rules.createGame({ players });
      const floe = rules.startFloe(game, seededRng(seed));
      const ice = rules.iceOf(floe);
      assert.equal(floe.birds.length, players * FLOCK[players]);
      floe.birds.forEach((bird, i) => {
        assert.equal(floe.birds.filter((b) => b.player === bird.player).length, FLOCK[players]);
        assert.ok(rules.isIce(ice, 2, bird.x, bird.y), 'すぐ割れる所に立っている');
        for (const other of floe.birds.slice(0, i)) assert.ok(Math.hypot(other.x - bird.x, other.y - bird.y) >= 1.7);
      });
    }
  }
});

test('ねらい：短く引けば動かず、いっぱいで決まった距離。引くほど遠くへ', () => {
  assert.equal(rules.travel(rules.STAY).distance, 0);
  assert.equal(rules.travel(polar(1, SLIDE.dead * 0.9)).distance, 0);
  assert.ok(Math.abs(rules.travel(polar(2, 1)).distance - SLIDE.reach) < 1e-9);
  assert.ok(Math.abs(rules.travel(polar(2, 3)).distance - SLIDE.reach) < 1e-9, '引きすぎても同じ');
  let last = 0;
  for (let pull = SLIDE.dead + 0.01; pull <= 1; pull += 0.05) {
    const { distance } = rules.travel(polar(0, pull));
    assert.ok(distance > last);
    last = distance;
  }
});

test('ぶつからなければ、矢印の先でぴったり止まる', () => {
  for (const pull of [0.3, 0.55, 0.8]) {
    const game = stand([[0, -1.5, 0]]);
    const slide = run(rules.createSlide(game.floe, [polar(0.4, pull), rules.STAY]));
    const { distance } = rules.travel(polar(0.4, pull));
    assert.equal(slide.mode[0], rules.ICE);
    assert.ok(Math.hypot(slide.x[0] - (-1.5 + Math.cos(0.4) * distance), slide.y[0] - Math.sin(0.4) * distance) < 0.05);
  }
});

test('さいごにぶつかった人に点が入る。ひとりで落ちても、仲間が落としても、点は動かない', () => {
  // みぎへ押して落とす
  const right = rules.iceOf(stand([]).floe);
  let edge = 0;
  while (rules.isIce(right, 1, edge + 0.1, 0)) edge += 0.1;
  const push = stand([[0, edge - 1.6, 0], [1, edge - 0.4, 0]]);
  let slide = run(rules.createSlide(push.floe, [polar(0, 1), rules.STAY]));
  let falls = rules.settle(push, slide);
  assert.ok(falls.some((f) => f.index === 1 && f.by === 0), '落とした記録がない');
  assert.equal(push.score[0], POINTS.knock * falls.filter((f) => f.by === 0).length);
  assert.deepEqual(push.history[0].turns[0].falls, falls);

  const alone = stand([[0, edge - 0.4, 0]]);
  falls = rules.settle(alone, run(rules.createSlide(alone.floe, [polar(0, 1), rules.STAY])));
  assert.deepEqual(falls, [{ index: 0, player: 0, by: null }]);
  assert.deepEqual(alone.score, [0, 0]);

  const mates = stand([[0, edge - 1.6, 0], [0, edge - 0.4, 0]]);
  falls = rules.settle(mates, run(rules.createSlide(mates.floe, [polar(0, 1), rules.STAY])));
  assert.ok(falls.length > 0 && falls.every((f) => f.by === null));
  assert.deepEqual(mates.score, [0, 0]);

  const last = stand([[0, edge - 1.6, 0], [1, edge - 0.4, 0]], { index: 1 });
  falls = rules.settle(last, run(rules.createSlide(last.floe, [polar(0, 1), rules.STAY])));
  assert.equal(last.score[0], POINTS.knock * POINTS.lastValue * falls.filter((f) => f.by === 0).length, 'さいごの氷は2倍');
});

test('ひびの入った所にいると、割れて落ちる。その回にぶつかった人にだけ点が入る', () => {
  const ice = rules.iceOf(stand([]).floe);
  const { x, y } = ice.tiles[ice.breaks.indexOf(1)];
  const game = stand([[0, x, y], [1, 0, 0]]);
  game.floe.birds[0].by = 1; // 前の回に触れた記録は、つぎの settle で消える
  rules.settle(game, run(rules.createSlide(game.floe, [rules.STAY, rules.STAY])));
  const falls = rules.breakIce(game);
  assert.deepEqual(falls, [{ index: 0, player: 0, by: null }]);
  assert.deepEqual(game.score, [0, 0]);
  assert.equal(game.floe.turn, 2);
  assert.equal(game.history[0].turns[0].falls.length, 1);
});

test('海からは、どちらを向いても、かならず氷に飛びのれる。引かなければ海のまま', () => {
  for (let seed = 1; seed <= 6; seed++) {
    for (let turn = 1; turn <= rules.TURNS; turn++) {
      for (let k = 0; k < 12; k++) {
        const floe = { seed, turn, birds: Array.from({ length: 8 }, (_, i) => ({ player: i % 2, x: 0, y: 0, sea: true, by: null })) };
        const landed = new Set();
        run(rules.createSlide(floe, [polar((k / 12) * Math.PI * 2, 0.3 + (k % 3) * 0.3), rules.STAY]), (e) => { if (e.type === 'land') landed.add(e.i); });
        const mine = floe.birds.map((b, i) => (b.player === 0 ? i : -1)).filter((i) => i >= 0);
        assert.ok(landed.size === mine.length && mine.every((i) => landed.has(i)), `種${seed} ${turn}回目 向き${k}：${[...landed]}`);
      }
    }
  }
});

test('画面に出す得点と、ルールの得点は、いつも同じ。どの試合もきちんと終わる', () => {
  for (const players of [2, 3, 4, 5, 6]) {
    for (let seed = 1; seed <= 6; seed++) {
      const rng = seededRng(seed * 100 + players);
      let game = rules.createGame({ players, floes: 2 });
      while (!rules.isOver(game)) {
        rules.startFloe(game, rng);
        while (!rules.isFloeOver(game)) {
          game = JSON.parse(JSON.stringify(game)); // 途中で保存しても、続きから遊べる
          const before = game.score.slice();
          const seen = before.slice();
          const value = POINTS.knock * rules.pointValue(game);
          const slide = rules.createSlide(game.floe, before.map(() => polar(rng() * 7, rng() * 1.1)));
          run(slide, (e) => { if (e.type === 'fall' && e.by !== null) seen[e.by] += value; });
          assert.ok(slide.time < SLIDE.limit, '止まらない');
          rules.settle(game, slide);
          assert.deepEqual(game.score, seen);
          for (const { by } of rules.breakIce(game)) if (by !== null) seen[by] += value;
          assert.deepEqual(game.score, seen);
        }
        const left = game.floe.birds.filter((b) => !b.sea).length;
        const before = game.score.reduce((a, b) => a + b, 0);
        const value = POINTS.stay * rules.pointValue(game);
        const counts = rules.endFloe(game);
        assert.equal(counts.reduce((a, b) => a + b, 0), left);
        assert.equal(game.score.reduce((a, b) => a + b, 0), before + left * value);
      }
      assert.equal(game.history.length, 2);
      assert.ok(game.history.every((h) => h.turns.length === rules.TURNS && h.left.length === players));
    }
  }
});

test('順位：同じ点なら同じ順位', () => {
  const game = rules.createGame({ players: 4 });
  game.score = [5, 9, 5, 2];
  assert.deepEqual(rules.ranking(game).map((r) => [r.player, r.rank]), [[1, 1], [0, 2], [2, 2], [3, 4]]);
});
