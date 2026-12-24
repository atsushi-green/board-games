// しらんぷりオオカミのバランス検証。CPU 同士で遊ばせて、食べた数・見やぶられた数・長さ・席の公平さと、
// 性格ごとの勝率を見る。config.js の数字を変えたら回すこと。
//
//   npm run simulate:shiranpuri-ookami          … 既定（1分ほど）
//   npm run simulate:shiranpuri-ookami -- 200   … 試合数を指定
//   npm run simulate:shiranpuri-ookami -- 100 4 … 4人だけ
import '../src/games/shiranpuri-ookami/config.js';
import '../src/games/shiranpuri-ookami/rules.js';
import '../src/games/shiranpuri-ookami/bot.js';

const { rules, bot, config } = globalThis.ShiranpuriOokami;
const DAYS = 3;
const DT = 1 / 20;
// 長さの見積もり（秒）。実際の画面で測った値。CPU の笛は10秒ほどで、人は選ぶのに少し長くかかる
const COURT = 12; // 笛1回
const between = (players) => 10 + players * 1.5; // 1日の始まりと終わり

const mean = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1);
const pct = (x) => `${(x * 100).toFixed(0)}%`;

export function playGame(people, rng, flock = 1) {
  const players = people.length;
  const game = rules.createGame({ players, days: DAYS, flock });
  const log = { seconds: 0, courts: 0, early: 0, left: [] };
  for (let d = 0; d < DAYS; d++) {
    const day = rules.startDay(game, rng);
    const minds = people.map((person, i) => bot.createMind(players, i, person, rng));
    while (!rules.isDusk(day)) {
      const held = minds.map((mind) => bot.chooseFinger(mind, day, DT, rng));
      const events = rules.step(game, DT, held, rng);
      for (const mind of minds) bot.watch(mind, day, held, events, DT, rng);
      // 同時に思いついたときに席の早い人が得をしないよう、順番は毎回くじ引き
      for (const mind of minds.slice().sort(() => rng() - 0.5)) {
        const call = bot.chooseWhistle(mind, day, DT, rng);
        if (!call) continue;
        rules.whistle(day, mind.me);
        const court = rules.accuse(game, mind.me, call.id, call.target, rng);
        rules.settle(day, rng);
        for (const m of minds) bot.learn(m, day, court);
        log.courts += 1;
        break;
      }
    }
    if (rules.timeLeft(day) > 0) log.early += 1;
    log.left.push(day.flock.length - players);
    log.seconds += day.time;
    rules.endDay(game);
  }
  log.minutes = (log.seconds + log.courts * COURT + DAYS * between(players)) / 60;
  return { game, log };
}

/** 優勝を山分けした勝ち数 */
function winShare(game) {
  const best = rules.ranking(game).filter((r) => r.rank === 1).map((r) => r.player);
  return game.score.map((_, i) => (best.includes(i) ? 1 / best.length : 0));
}

function overview(games, counts, rng) {
  console.log(`■ 人数ごと（${games}試合ずつ・${DAYS}日）`);
  console.log('人数 | 羊 | 食べる→日ぐれまで守る（1人1日） | 見やぶられる | 笛/日（的中） | 悲鳴/日 | 日ぐれの残り | 早じまい | 1試合の長さ | 優勝/平均点 | 席ごとの勝率');
  for (const players of counts) {
    const rows = Array.from({ length: games }, () => playGame(Array.from({ length: players }, () => bot.createPersonality(rng)), rng));
    const days = rows.flatMap(({ game }) => game.history);
    const courts = days.flatMap((d) => d.courts);
    const wins = rows.map(({ game }) => winShare(game));
    console.log([
      `  ${players} `, config.flockSize(players),
      `${mean(days.flatMap((d) => d.eaten)).toFixed(1)}→${mean(days.flatMap((d) => d.kept)).toFixed(1)}匹`,
      `${mean(days.flatMap((d) => d.caught)).toFixed(2)}回/日`,
      `${(courts.length / days.length).toFixed(1)}回（${pct(mean(courts.map((c) => c.correct)))}）`,
      `${(days.flatMap((d) => d.yelps).length / days.length).toFixed(1)}回`,
      `${mean(rows.flatMap(({ log }) => log.left)).toFixed(1)}匹`,
      pct(mean(rows.map(({ log }) => log.early / DAYS))),
      `${mean(rows.map(({ log }) => log.minutes)).toFixed(1)}分`,
      `${mean(rows.map(({ game }) => Math.max(...game.score))).toFixed(0)}/${mean(rows.flatMap(({ game }) => game.score)).toFixed(0)}`,
      Array.from({ length: players }, (_, i) => pct(mean(wins.map((w) => w[i])))).join(' '),
    ].join(' | '));
  }
}

/** ひとつの性格だけを変えた1人を混ぜて、勝率が人数割りの何倍になるかを見る */
function traits(games, players, rng) {
  const TRAITS = {
    'かみつきたがり greed': ['greed', [0, 0.3, 0.6, 1, 1.4, 2, 4]],
    '見はりのするどさ eye': ['eye', [0, 0.3, 0.5, 0.7, 1]],
    '笛の慎重さ nerve': ['nerve', [0, 0.4, 0.9, 1.5, 3, 99]],
  };
  console.log(`\n■ 性格ごとの勝率（${players}人・${games}試合ずつ。人数割りを1とした倍率）`);
  for (const [label, [key, values]] of Object.entries(TRAITS)) {
    const cells = values.map((value) => {
      let won = 0;
      for (let g = 0; g < games; g++) {
        const people = Array.from({ length: players }, () => bot.createPersonality(rng));
        const seat = g % players;
        people[seat][key] = value;
        won += winShare(playGame(people, rng).game)[seat];
      }
      return `${value}: ${((won / games) * players).toFixed(2)}`;
    });
    console.log(`${label.padEnd(14)} ${cells.join('   ')}`);
  }
}

if (process.argv[1]?.endsWith('simulate-shiranpuri-ookami.mjs')) {
  const games = Number(process.argv[2] ?? 60);
  const only = process.argv[3] ? Number(process.argv[3]) : null;
  const rng = rules.seededRng(20261224);
  overview(games, only ? [only] : [2, 3, 4, 5, 6], rng);
  traits(games, only ?? 4, rng);
}
