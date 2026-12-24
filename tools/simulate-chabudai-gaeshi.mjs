// ちゃぶ台返しのバランス検証。CPU 同士で大量に遊ばせて、1回の長さ・終わり方・度胸ごとの勝率を見る。
// config.js の数字を変えたら回すこと。
//
//   npm run simulate:chabudai-gaeshi          … 既定（300試合ずつ、30秒ほど）
//   npm run simulate:chabudai-gaeshi -- 2000  … 試合数を指定
import '../src/games/chabudai-gaeshi/config.js';
import '../src/games/chabudai-gaeshi/rules.js';
import '../src/games/chabudai-gaeshi/bot.js';

const { rules, bot, config } = globalThis.ChabudaiGaeshi;
const GAMES = Number(process.argv[2] ?? 300);
const TARGET = 30;

const mean = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1);
const pct = (x) => `${(x * 100).toFixed(0)}%`;
const quantile = (list, q) => list.slice().sort((a, b) => a - b)[Math.floor(q * (list.length - 1))];
const rng = rules.seededRng(20261224);

function playMatch(people) {
  const game = rules.createGame({ target: TARGET, rng });
  const leaders = [];
  while (!rules.isOver(game)) {
    const table = rules.startMeal(game, rng);
    while (game.table) {
      if (table.phase === 'give') {
        rules.give(game, bot.chooseGift(game, people[table.turn], rng), rng);
        continue;
      }
      const spot = bot.choosePlace(game, people[table.turn], rng);
      if (spot) {
        rules.place(game, spot.x, spot.y, rng);
        continue;
      }
      const { safest } = bot.outlook(rules.chart(table, 21), table.hand);
      rules.flip(game);
      game.history.at(-1).cornered = safest; // 返したときの、いちばん安全な置き方のきけん度
    }
    leaders.push(Math.sign(game.score[0] - game.score[1]));
  }
  const winner = game.score[0] > game.score[1] ? 0 : 1;
  const comeback = leaders.slice(0, -1).includes(winner === 0 ? -1 : 1);
  return { game, winner, comeback };
}

const someone = (level = 'normal') => bot.createPersonality(level, rng);
/** person が、ふつうの CPU に勝つ割合 */
function winRate(person, games) {
  let wins = 0;
  for (let g = 0; g < games; g++) {
    const seat = g % 2;
    const people = [someone(), someone()];
    people[seat] = { ...people[seat], ...person };
    if (playMatch(people).winner === seat) wins += 1;
  }
  return wins / games;
}

console.log(`${GAMES} 試合（先に ${TARGET} 点）\n`);
const matches = Array.from({ length: GAMES }, () => playMatch([someone(), someone()]));
const rounds = matches.flatMap(({ game }) => game.history);

console.log('食卓     | お皿 平均(10%/中央/90%) | 置いた回数 | 自分から（うち行き場なし） | 事故 | 入る点 | 赤い所に置く/回(平均きけん度) | 先に置いた人の勝ち');
config.MEALS.forEach((meal, index) => {
  const list = rounds.filter((round) => round.meal === index);
  const plates = list.map((round) => round.plates);
  const risky = list.flatMap((round) => round.log.filter(({ risk }) => risk > 0).map(({ risk }) => risk));
  const how = (key) => pct(list.filter((round) => round.how === key).length / list.length);
  const starter = list.filter((round) => round.log.length > 0);
  console.log([
    meal.name, `${mean(plates).toFixed(1)} (${quantile(plates, 0.1)}/${quantile(plates, 0.5)}/${quantile(plates, 0.9)})`.padEnd(22),
    mean(list.map((round) => round.log.length)).toFixed(1).padEnd(9),
    `${how('flip')} (${pct(list.filter((round) => round.cornered > 0.98).length / list.length)})`.padEnd(24), how('accident').padEnd(4), mean(list.map((round) => round.points)).toFixed(1).padEnd(5),
    `${(risky.length / list.length).toFixed(1)} (${pct(mean(risky))})`.padEnd(26),
    pct(starter.filter((round) => round.log[0].who !== round.by).length / starter.length),
  ].join(' | '));
});
const lengths = matches.map(({ game }) => game.history.length);
console.log(`\n1試合 平均 ${mean(lengths).toFixed(1)} 回（${[1, 2, 3, 4, 5, 6, 7].map((n) => `${n}回 ${pct(lengths.filter((l) => l === n).length / GAMES)}`).join('、')}）`);
console.log(`置く回数 1試合 ${mean(matches.map(({ game }) => game.history.reduce((n, round) => n + round.log.length, 0))).toFixed(0)} 回 / 逆転勝ち ${pct(mean(matches.map((m) => (m.comeback ? 1 : 0))))}`);

// 度胸だけを変えた CPU を、ふつうの CPU と戦わせる。山が中ほどにあれば、降りどきを考える意味がある
console.log('\n度胸ごとの勝率（いちばん安全な置き方のきけん度がこれを超えたら、自分から返す）');
for (const guts of [0, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 0.99]) {
  const rate = winRate({ guts }, GAMES);
  console.log(`  ${pct(guts).padStart(4)}  勝率 ${pct(rate).padStart(4)}  ${'█'.repeat(Math.round(rate * 60))}`);
}

console.log('\nCPU のつよさ（ふつうの CPU に対する勝率）');
for (const level of ['easy', 'normal', 'hard']) console.log(`  ${level.padEnd(7)} ${pct(winRate(bot.LEVELS[level], GAMES))}`);
console.log(`  渡す料理だけ適当  ${pct(winRate({ slip: 9 }, GAMES))}（置き場所の見込みも狂う）`);

// 画面に出す「きけん度」と、実際にひっくり返った割合が合っているか
console.log('\nきけん度の表示と実測');
const bins = Array.from({ length: 10 }, () => ({ shown: 0, hit: 0, n: 0 }));
for (const round of rounds) {
  round.log.forEach(({ risk }, i) => {
    if (risk === 0) return;
    const bin = bins[Math.min(9, Math.floor(risk * 10))];
    bin.shown += risk;
    bin.n += 1;
    if (round.how === 'accident' && i === round.log.length - 1) bin.hit += 1;
  });
}
bins.forEach((bin, i) => {
  if (bin.n < 40) return;
  console.log(`  ${String(i * 10).padStart(2)}〜${(i + 1) * 10}%  表示 ${((bin.shown / bin.n) * 100).toFixed(1).padStart(5)}%  実測 ${((bin.hit / bin.n) * 100).toFixed(1).padStart(5)}%  (n=${bin.n})`);
});
