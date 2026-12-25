// らくがき羽根つきのバランス検証。CPU 同士で大量に遊ばせて、ラリーの長さ・試合の長さ・ねらい方の効きめを見る。
//
//   npm run simulate:rakugaki-hanetsuki          … 既定（1000試合ずつ）
//   npm run simulate:rakugaki-hanetsuki -- 8000  … 試合数を指定
import '../src/games/rakugaki-hanetsuki/config.js';
import '../src/games/rakugaki-hanetsuki/rules.js';
import '../src/games/rakugaki-hanetsuki/bot.js';

const { rules, bot } = globalThis.RakugakiHanetsuki;
const games = Number(process.argv[2]) || 1000;
const mean = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1);
const pct = (x) => `${(x * 100).toFixed(0)}%`;
const REST = 13500; // ラリーとラリーの間（落とす・らくがき・つぎのサーブまで）

/** ねらい方。指定がなければ、CPU の腕前どおり */
const AIMS = {
  clean: (game, me) => pickBy(game, me, (i) => -game.ink[i]),
  dirty: (game, me) => pickBy(game, me, (i) => game.ink[i]),
  random: (game, me) => pickBy(game, me, () => 0),
};
function pickBy(game, me, value) {
  const others = game.ink.map((_, i) => i).filter((i) => i !== me).map((i) => [value(i) + Math.random() * 0.5, i]);
  return others.sort((p, q) => q[0] - p[0])[0][1];
}

function play(levels, { limit = 3, pace = 1, aim = [], power = [], twist = [] } = {}) {
  const n = levels.length;
  const game = rules.createGame({ players: n, limit, pace, server: Math.floor(Math.random() * n) });
  const rivals = levels.map((level, i) => ({ ...bot.createRival(level, Math.random), ...twist[i] }));
  const target = (i, sender) => (aim[i] ? AIMS[aim[i]](game, i) : bot.chooseTarget(game, i, rivals[i], Math.random, sender));
  let now = 0;
  while (!rules.isOver(game) && game.history.length < 60) {
    rules.startRally(game);
    const plans = new Map(); // 羽根 → ふる時刻
    const plan = (s) => plans.set(s, bot.swingAt(game, s, rivals[s.to], Math.random));
    plan(rules.serve(game, target(game.server), 'plain', now));
    for (;;) {
      const [shuttle, at] = [...plans].sort((p, q) => p[1] - q[1])[0];
      const limitOf = shuttle.arrive + rules.reachOf(game, shuttle.to);
      now = Math.min(at, limitOf);
      const error = at - shuttle.arrive;
      if (Math.abs(error) > rules.reachOf(game, shuttle.to)) {
        rules.fall(game, shuttle, error < 0 ? 'early' : 'late');
        break;
      }
      now += 60;
      const me = shuttle.to;
      const { extra } = rules.strike(game, shuttle, { to: target(me, shuttle.from), power: power[me] ?? bot.choosePower(rivals[me], Math.random), error }, now, Math.random);
      plan(shuttle);
      if (extra) plan(extra);
    }
    now += REST;
  }
  return { game, time: now };
}
const share = ({ game }) => {
  const best = rules.ranking(game).filter((r) => r.rank === 1).map((r) => r.player);
  return game.ink.map((_, i) => (best.includes(i) ? 1 / best.length : 0));
};
const many = (levels, options) => Array.from({ length: games }, () => play(levels, options));

console.log(`■ 人数ごと（ふつうの CPU 同士、3回ぬられたら終わり、${games}試合ずつ）`);
for (const n of [2, 3, 4, 5, 6]) {
  const list = many(Array(n).fill('normal'));
  const rallies = list.flatMap(({ game }) => game.history);
  const reach = (k) => pct(mean(rallies.map((r) => (r.hits >= k ? 1 : 0))));
  const tops = list.map(({ game }) => rules.ranking(game).filter((r) => r.rank === 1).length);
  const half = list.map((one) => { // 半分すぎた所で勝っていた人が、そのまま勝った割合
    const before = Array(n).fill(0);
    one.game.history.slice(0, Math.ceil(one.game.history.length / 2)).forEach((r) => { before[r.loser] += 1; });
    const lead = before.map((v, i) => [v, i]).filter(([v]) => v === Math.min(...before)).map(([, i]) => i);
    return mean(lead.map((i) => share(one)[i])) * lead.length;
  });
  console.log(`${n}人: 1ラリー ${mean(rallies.map((r) => r.hits)).toFixed(1)}回 (12回以上 ${reach(12)} 24回以上 ${reach(24)} 36回以上 ${reach(36)}) 早すぎ ${pct(mean(rallies.map((r) => (r.why === 'early' ? 1 : 0))))} | ${mean(list.map((l) => l.game.history.length)).toFixed(1)}ラリー ${(mean(list.map((l) => l.time)) / 60000).toFixed(1)}分 | 同点優勝 ${pct(mean(tops.map((t) => (t > 1 ? 1 : 0))))} 途中の1位が勝つ ${pct(mean(half))}`);
}
console.log('\n■ 1人だけがちがうときの勝率（4人。五分なら25%）');
const style = (name, levels, options) => console.log(`${name.padEnd(16, '　')} ${pct(mean(many(levels, options).map((g) => share(g)[0]))).padStart(4)}`);
const normal = ['normal', 'normal', 'normal', 'normal'];
style('ふつう', normal);
style('やさしい', ['easy', ...normal.slice(1)]);
style('つよい', ['hard', ...normal.slice(1)]);
for (const [name, aim] of [['きれいな人だけねらう', 'clean'], ['ぬられた人だけねらう', 'dirty'], ['だれでもねらう', 'random']]) style(name, normal, { aim: [aim] });
for (const [name, power] of [['いつも強く', 'hard'], ['いつもふつう', 'plain'], ['いつもそっと', 'soft']]) style(name, normal, { power: [power] });
console.log('\n■ 試合の長さ（4人）');
for (const [name, options] of [['2回', { limit: 2 }], ['3回', {}], ['5回', { limit: 5 }], ['ゆっくり', { pace: 1.25 }], ['はやい', { pace: 0.82 }]]) {
  const list = many(normal, options);
  console.log(`${name}: ${mean(list.map((l) => l.game.history.length)).toFixed(1)}ラリー ${(mean(list.map((l) => l.time)) / 60000).toFixed(1)}分 1ラリー ${mean(list.flatMap((l) => l.game.history.map((r) => r.hits))).toFixed(1)}回`);
}
