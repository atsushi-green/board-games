// めぶんりょう食堂のバランス検証。CPU 同士で大量に遊ばせて、点の散らばり・ぴったり賞の出やすさ・はちまきの効きめを見る。
//
//   npm run simulate:mebunryo-shokudo          … 既定（500試合ずつ、15秒ほど）
//   npm run simulate:mebunryo-shokudo -- 8000  … 試合数を指定
import '../src/games/mebunryo-shokudo/config.js';
import '../src/games/mebunryo-shokudo/orders.js';
import '../src/games/mebunryo-shokudo/rules.js';
import '../src/games/mebunryo-shokudo/bot.js';

const { rules, bot, orders } = globalThis.MebunryoShokudo;
const games = Number(process.argv[2]) || 500;
const mean = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1);
const pct = (x) => `${(x * 100).toFixed(0)}%`;

function play(levels, { count = 10, band = bot.wantsBand } = {}) {
  const game = rules.createGame({ players: levels.length, count }, Math.random);
  const cooks = levels.map((level) => bot.createCook(level, Math.random));
  while (!rules.isOver(game)) {
    rules.nextOrder(game, Math.random);
    rules.judge(game, cooks.map((cook) => bot.answer(game, cook, Math.random)), cooks.map((cook, i) => band(game, i, cook)));
  }
  return game;
}
const wins = (game) => {
  const best = rules.ranking(game).filter((r) => r.rank === 1).map((r) => r.player);
  return game.score.map((_, i) => (best.includes(i) ? 1 / best.length : 0));
};

console.log(`■ 人数ごと（ふつうの CPU 同士、注文10、${games}試合ずつ）`);
for (const n of [2, 3, 4, 5, 6]) {
  const list = Array.from({ length: games }, () => play(Array(n).fill('normal')));
  const sorted = list.map((g) => g.score.slice().sort((a, b) => b - a));
  // さいごの注文で、1位が入れかわった割合
  const upset = list.map((g) => {
    const before = g.score.map((s, i) => s - g.history[g.history.length - 1].results[i].points);
    return before.indexOf(Math.max(...before)) === g.score.indexOf(Math.max(...g.score)) ? 0 : 1;
  });
  console.log(`${n}人: 優勝 ${mean(sorted.map((s) => s[0])).toFixed(1)}点 平均 ${mean(sorted.flat()).toFixed(1)}点 最下位 ${mean(sorted.map((s) => s[n - 1])).toFixed(1)}点 | 1位と2位の差 ${mean(sorted.map((s) => s[0] - s[1])).toFixed(1)}点 同点優勝 ${pct(mean(sorted.map((s) => (s[0] === s[1] ? 1 : 0))))} | しめの一品で逆転 ${pct(mean(upset))}`);
}
console.log('\n■ 注文ごとの「ぴったり賞」の割合（手元のくるい：やさしい / ふつう / つよい）');
for (const id of rules.KINDS) {
  const rate = (hand) => mean(Array.from({ length: 600 }, () => {
    const task = orders.ORDERS[id].make(Math.random);
    const game = { menu: [id, id], index: 0, task };
    return orders.ORDERS[id].miss(task, bot.answer(game, { hand, favourite: null }, Math.random)) <= orders.ORDERS[id].exact(task) ? 1 : 0;
  }));
  console.log(`${id.padEnd(7)} ${[1.9, 1.1, 0.6].map((h) => pct(rate(h)).padStart(4)).join(' / ')}`);
}
console.log('\n■ 1人だけがちがうときの勝率（4人。五分なら25%）');
const style = (name, levels, options) => {
  const list = Array.from({ length: games }, () => wins(play(levels, options))[0]);
  console.log(`${name.padEnd(14, '　')} ${pct(mean(list)).padStart(4)}`);
};
style('ふつう', ['normal', 'normal', 'normal', 'normal']);
style('やさしい', ['easy', 'normal', 'normal', 'normal']);
style('つよい', ['hard', 'normal', 'normal', 'normal']);
style('はちまきを使わない', ['normal', 'normal', 'normal', 'normal'], { band: (g, i, c) => i > 0 && bot.wantsBand(g, i, c) });
style('はちまきをすぐ使う', ['normal', 'normal', 'normal', 'normal'], { band: (g, i, c) => (i === 0 ? rules.canBand(g, 0) : bot.wantsBand(g, i, c)) });
