// よくばりダイバーのバランス検証。CPU同士で大量に遊ばせて、1回の長さ・襲われる割合・
// 欲ばり度ごとの勝率を見る。config.js の数字を変えたら回すこと。
//
//   npm run simulate            … 既定（各人数 4000 ゲーム、数秒）
//   npm run simulate -- 20000   … ゲーム数を指定
import '../src/games/yokubari-diver/config.js';
import '../src/games/yokubari-diver/rules.js';
import '../src/games/yokubari-diver/bot.js';

const { rules, bot, config } = globalThis.YokubariDiver;
const GAMES = Number(process.argv[2] ?? 4000);
const DIVES = 5;

const mean = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1);
const pct = (x) => `${(x * 100).toFixed(0)}%`;
const quantile = (list, q) => list.slice().sort((a, b) => a - b)[Math.floor(q * (list.length - 1))];

function playOnce(players, rng, people) {
  const game = rules.createGame({ players, dives: DIVES, rng });
  let leaderBeforeLast = -1;
  const stats = { steps: [], attacks: 0, wipeouts: 0, risks: [], solo: 0, exits: 0, baitKills: 0, baits: 0 };
  while (!game.dive || !rules.isLastDive(game)) {
    if (game.diveIndex === DIVES - 2) leaderBeforeLast = rules.ranking(game)[0].player;
    rules.startDive(game);
    while (!rules.isDiveOver(game)) {
      const baited = game.dive.baited;
      const divingBefore = rules.divers(game).length;
      const event = rules.descend(game, rng);
      if (event.type === 'attack') {
        stats.attacks += 1;
        if (divingBefore === players) stats.wipeouts += 1;
        if (baited) stats.baitKills += 1;
        break;
      }
      const held = people.map((p, i) => (game.dive.diving[i]
        ? bot.wantsToDive(game, i, p, rng)
        : bot.wantsToBait(game, i, p, rng)));
      const before = rules.risk(game);
      const { surfaced, solo, baiters } = rules.decide(game, held);
      if (surfaced.length) { stats.risks.push(before); stats.exits += 1; if (solo) stats.solo += 1; }
      stats.baits += baiters.length;
    }
    stats.steps.push(game.dive.depth);
    rules.finishDive(game);
  }
  return { game, stats, leaderBeforeLast };
}

const rng = rules.seededRng(20261224);

console.log(`${GAMES} ゲーム × 人数ごと / ${DIVES} 回潜水\n`);
console.log('人数 | 1潜水の段数(中央/90%) | 襲撃で終わる | 全滅 | 浮上時のきけん度 | 一人浮上 | エサ/ゲーム(命中) | 優勝点 | 平均点 | 最終前の首位が優勝');
for (const players of [2, 3, 4, 5, 6]) {
  const all = { steps: [], attacks: 0, wipeouts: 0, risks: [], solo: 0, exits: 0, baitKills: 0, baits: 0 };
  const top = []; const avg = []; let held = 0;
  for (let g = 0; g < GAMES; g++) {
    const people = Array.from({ length: players }, () => bot.createPersonality(rng));
    const { game, stats, leaderBeforeLast } = playOnce(players, rng, people);
    all.steps.push(...stats.steps); all.risks.push(...stats.risks);
    for (const k of ['attacks', 'wipeouts', 'solo', 'exits', 'baitKills', 'baits']) all[k] += stats[k];
    const rank = rules.ranking(game);
    top.push(rank[0].score); avg.push(mean(game.bank));
    if (rank.some((r) => r.rank === 1 && r.player === leaderBeforeLast)) held += 1;
  }
  const dives = GAMES * DIVES;
  console.log([
    `  ${players}  `,
    `${mean(all.steps).toFixed(1)} (${quantile(all.steps, 0.5)}/${quantile(all.steps, 0.9)})`.padEnd(20),
    pct(all.attacks / dives).padEnd(12), pct(all.wipeouts / dives).padEnd(5),
    pct(mean(all.risks)).padEnd(16), pct(all.solo / all.exits).padEnd(8),
    `${(all.baits / GAMES).toFixed(1)} (${pct(all.baitKills / all.baits)})`.padEnd(16),
    mean(top).toFixed(0).padEnd(6), mean(avg).toFixed(0).padEnd(6), pct(held / GAMES),
  ].join(' | '));
}

// 欲ばり度を変えた1人を、ふつうの4人に混ぜたときの勝率（5人なので 20% が五分）
console.log('\n欲ばり度ごとの勝率（ほか4人はふつう。五分なら 20%）');
for (const greed of [0.5, 0.7, 0.85, 1, 1.15, 1.3, 1.5, 2, 5]) {
  let wins = 0; const scores = [];
  const n = Math.max(2000, GAMES / 4);
  for (let g = 0; g < n; g++) {
    const people = Array.from({ length: 5 }, () => bot.createPersonality(rng));
    people[0] = { greed, spite: 0.5 };
    const { game } = playOnce(5, rng, people);
    const best = rules.ranking(game).filter((r) => r.rank === 1);
    if (best.some((r) => r.player === 0)) wins += 1 / best.length;
    scores.push(game.bank[0]);
  }
  console.log(`  greed ${String(greed).padEnd(5)} 勝率 ${pct(wins / n).padStart(4)}  平均 ${mean(scores).toFixed(0).padStart(3)}点  ${'█'.repeat(Math.round((wins / n) * 100))}`);
}

// 画面に出す「きけん度」と、実際に襲われた割合が合っているか
console.log('\nきけん度の表示と実測（表示の帯ごと）');
const bins = Array.from({ length: 10 }, () => ({ shown: 0, hit: 0, n: 0 }));
for (let g = 0; g < GAMES; g++) {
  const people = Array.from({ length: 5 }, () => bot.createPersonality(rng));
  const game = rules.createGame({ players: 5, dives: DIVES, rng });
  while (!game.dive || !rules.isLastDive(game)) {
    rules.startDive(game);
    while (!rules.isDiveOver(game)) {
      const shown = rules.risk(game);
      const event = rules.descend(game, rng);
      const bin = bins[Math.min(9, Math.floor(shown * 10))];
      bin.shown += shown; bin.n += 1; bin.hit += event.type === 'attack' ? 1 : 0;
      if (event.type === 'attack') break;
      rules.decide(game, people.map((p, i) => (game.dive.diving[i]
        ? bot.wantsToDive(game, i, p, rng) : bot.wantsToBait(game, i, p, rng))));
    }
    rules.finishDive(game);
  }
}
for (const [i, b] of bins.entries()) {
  if (b.n < 50) continue;
  console.log(`  ${String(i * 10).padStart(2)}〜${(i + 1) * 10}%  表示 ${(b.shown / b.n * 100).toFixed(1).padStart(5)}%  実測 ${(b.hit / b.n * 100).toFixed(1).padStart(5)}%  (n=${b.n})`);
}
console.log(`\n怪物 ${config.MONSTERS.length}種×${config.DECK.perMonster}枚 / 宝 ${config.DECK.treasure}枚 / 真珠 ${config.DECK.pearl}枚`);
