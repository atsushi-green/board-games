import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/games/yokubari-diver/config.js';
import '../src/games/yokubari-diver/rules.js';
import '../src/games/yokubari-diver/bot.js';

const { rules, bot, config } = globalThis.YokubariDiver;

/** 決まった値を順に返す乱数。足りなくなったら 0.5 */
const scripted = (...values) => () => (values.length ? values.shift() : 0.5);

function newDive({ players = 4, dives = 5, area = 'calm' } = {}) {
  const game = rules.createGame({ players, dives, rng: rules.seededRng(1) });
  game.areas[0] = area;
  rules.startDive(game);
  return game;
}

/** 山札を1種類だけにして、次に出るものを決め打ちする */
function onlyCard(game, card) {
  const { deck } = game.dive;
  deck.treasure = card === 'treasure' ? 50 : 0;
  deck.pearl = card === 'pearl' ? 5 : 0;
  for (const id of Object.keys(deck.monsters)) deck.monsters[id] = id === card ? 3 : 0;
}

test('宝は潜っている人で山分けし、端数は海に残る', () => {
  const game = newDive({ players: 4 });
  onlyCard(game, 'treasure');
  const event = rules.descend(game, scripted(0.99));
  assert.equal(event.type, 'treasure');
  assert.equal(event.share, Math.floor(event.amount / 4));
  assert.equal(event.share * 4 + event.rest, event.amount);
  assert.deepEqual(game.dive.carry, Array(4).fill(event.share));
  assert.equal(game.dive.leftover, event.rest);
});

test('1回目の怪物は影だけ、同じ怪物の2回目で襲われて手持ちを全部失う', () => {
  const game = newDive({ players: 3 });
  game.dive.carry = [7, 8, 9];
  onlyCard(game, 'shark');
  assert.equal(rules.risk(game), 0);
  assert.deepEqual(rules.descend(game, scripted()), { type: 'shadow', monster: 'shark' });
  assert.deepEqual(game.dive.carry, [7, 8, 9]);
  assert.equal(rules.risk(game), 1); // 残りはサメだけ

  const attack = rules.descend(game, scripted());
  assert.equal(attack.type, 'attack');
  assert.deepEqual(attack.victims, [0, 1, 2]);
  assert.deepEqual(attack.lost, [7, 8, 9]);
  assert.deepEqual(game.dive.carry, [0, 0, 0]);
  assert.deepEqual(game.bank, [0, 0, 0]);
  assert.ok(rules.isDiveOver(game));
});

test('先に浮上した人は、その後の襲撃の影響を受けない', () => {
  const game = newDive({ players: 3 });
  game.dive.carry = [5, 6, 7];
  rules.decide(game, [false, true, true]);
  game.dive.seen = ['shark'];
  onlyCard(game, 'shark');
  rules.descend(game, scripted());
  assert.deepEqual(game.bank, [5, 0, 0]);
});

test('一緒に浮上した人で残り宝を分け、割り切れない分はさらに残る', () => {
  const game = newDive({ players: 4 });
  game.dive.carry = [3, 3, 3, 3];
  game.dive.leftover = 5;
  const result = rules.decide(game, [false, false, true, true]);
  assert.deepEqual(result.surfaced, [0, 1]);
  assert.equal(result.share, 2);
  assert.equal(game.dive.leftover, 1);
  assert.deepEqual(game.bank, [5, 5, 0, 0]);
  assert.deepEqual(rules.divers(game), [2, 3]);
});

test('真珠は、ひとりだけで浮上したときにしか持ち帰れない', () => {
  const together = newDive({ players: 3 });
  together.dive.pearls = 1;
  assert.equal(rules.decide(together, [false, false, true]).pearls, 0);
  assert.equal(together.dive.pearls, 1);
  assert.deepEqual(together.bank, [0, 0, 0]);

  const alone = newDive({ players: 3 });
  alone.dive.pearls = 2;
  const result = rules.decide(alone, [false, true, true]);
  assert.ok(result.solo);
  assert.equal(result.pearls, 2);
  assert.equal(alone.bank[0], config.PEARL_VALUE * 2);
  assert.equal(alone.dive.pearls, 0);
});

test('エサは船の上の人だけ・ゲーム中1回だけ・影がいるときだけ', () => {
  const game = newDive({ players: 3 });
  rules.decide(game, [false, true, true]); // 0番が浮上
  assert.ok(!rules.canBait(game, 0), '影がいなければまけない');
  game.dive.seen = ['shark'];
  assert.ok(rules.canBait(game, 0));
  assert.ok(!rules.canBait(game, 1), '潜っている人はまけない');

  const before = rules.risk(game);
  assert.deepEqual(rules.decide(game, [true, true, true]).baiters, [0]);
  assert.ok(Math.abs(rules.risk(game) - (before + config.BAIT.riskUp)) < 1e-9);
  assert.ok(!rules.canBait(game, 0), '2回目はない');

  onlyCard(game, 'treasure');
  game.dive.seen = ['shark'];
  rules.descend(game, scripted(0.999));
  assert.equal(game.dive.baited, 0, '効くのは次の1段だけ');
});

test('上がったその回の人はエサをまけず、だれも潜っていなければエサは減らない', () => {
  const game = newDive({ players: 2 });
  game.dive.seen = ['shark'];
  rules.decide(game, [false, true]);
  const result = rules.decide(game, [true, false]); // 1番が上がって全員が船の上
  assert.deepEqual(result.baiters, []);
  assert.equal(game.baitLeft[0], config.BAIT.perPlayer);
});

test('ラストダイブは宝石1つが2点', () => {
  const game = newDive({ players: 2, area: 'last' });
  game.dive.carry = [4, 6];
  game.dive.leftover = 1;
  game.dive.pearls = 1;
  rules.decide(game, [false, true]);
  assert.equal(game.bank[0], (4 + 1 + config.PEARL_VALUE) * 2);
});

test('席を外している人は船の上で休む', () => {
  const game = rules.createGame({ players: 3, dives: 3, rng: rules.seededRng(3) });
  rules.startDive(game, [true, false, true]);
  assert.deepEqual(rules.divers(game), [0, 2]);
});

test('海の並びは、最初がおだやか・最後がラスト・あいだは重複なし', () => {
  for (let seed = 0; seed < 50; seed++) {
    const areas = rules.planAreas(5, rules.seededRng(seed));
    assert.equal(areas[0], 'calm');
    assert.equal(areas[4], 'last');
    assert.equal(new Set(areas).size, 5);
  }
});

test('同点は同じ順位になる', () => {
  const game = rules.createGame({ players: 4, dives: 3, rng: rules.seededRng(1) });
  game.bank = [10, 30, 30, 5];
  assert.deepEqual(rules.ranking(game).map((r) => [r.player, r.rank]), [[1, 1], [2, 1], [0, 3], [3, 4]]);
});

test('表示するきけん度は、実際に襲われる割合と一致する', () => {
  const rng = rules.seededRng(99);
  const bins = new Map();
  for (let g = 0; g < 3000; g++) {
    const people = Array.from({ length: 5 }, () => bot.createPersonality(rng));
    const game = rules.createGame({ players: 5, dives: 3, rng });
    while (!game.dive || !rules.isLastDive(game)) {
      rules.startDive(game);
      while (!rules.isDiveOver(game)) {
        const shown = rules.risk(game);
        const key = Math.floor(shown * 10);
        const bin = bins.get(key) ?? { shown: 0, hit: 0, n: 0 };
        const { type } = rules.descend(game, rng);
        bin.shown += shown; bin.n += 1; bin.hit += type === 'attack';
        bins.set(key, bin);
        if (type === 'attack') break;
        rules.decide(game, people.map((p, i) => (game.dive.diving[i]
          ? bot.wantsToDive(game, i, p, rng) : bot.wantsToBait(game, i, p, rng))));
      }
      rules.finishDive(game);
    }
  }
  for (const { shown, hit, n } of bins.values()) {
    if (n < 300) continue;
    const p = shown / n;
    const margin = 4 * Math.sqrt((p * (1 - p)) / n) + 1e-9; // 4σ
    assert.ok(Math.abs(hit / n - p) < margin, `表示 ${p.toFixed(3)} 実測 ${(hit / n).toFixed(3)} (n=${n})`);
  }
});

test('どんな選択をしても宝石は増えも減りもしない（つじつまが合う）', () => {
  const rng = rules.seededRng(5);
  for (let g = 0; g < 400; g++) {
    const players = 2 + Math.floor(rng() * 5);
    const game = rules.createGame({ players, dives: 3, rng });
    while (!game.dive || !rules.isLastDive(game)) {
      rules.startDive(game);
      let found = 0; let pearls = 0; let taken = 0; let lost = 0;
      const { gemValue } = game.dive;
      const bankBefore = game.bank.reduce((a, b) => a + b, 0);
      while (!rules.isDiveOver(game)) {
        const event = rules.descend(game, rng);
        if (event.type === 'treasure') found += event.amount * gemValue;
        if (event.type === 'attack') { lost = event.lost.reduce((a, b) => a + b, 0); break; }
        const result = rules.decide(game, Array.from({ length: players }, () => rng() < 0.8));
        taken += result.gains.reduce((a, b) => a + b, 0);
        pearls += result.pearls * config.PEARL_VALUE * gemValue;
      }
      assert.equal(taken - pearls + lost + game.dive.leftover * gemValue, found);
      assert.equal(game.bank.reduce((a, b) => a + b, 0) - bankBefore, taken);
      rules.finishDive(game);
    }
    assert.equal(game.history.length, 3);
    assert.deepEqual(JSON.parse(JSON.stringify(game)), game, '状態は JSON で保存できる');
  }
});
