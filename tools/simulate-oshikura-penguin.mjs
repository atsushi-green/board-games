// おしくらペンギンのバランス検証。CPU 同士で遊ばせて、落ちた数・点数・長さと、作戦ごとの強さを見る。
// config.js の数字を変えたら回すこと。
//
//   npm run simulate:oshikura-penguin             … 既定（1分ほど）
//   npm run simulate:oshikura-penguin -- 60 人数  … 試合数と、見たい表（人数 か 作戦）を指定
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import '../src/games/oshikura-penguin/config.js';
import '../src/games/oshikura-penguin/ice.js';
import '../src/games/oshikura-penguin/rules.js';
import '../src/games/oshikura-penguin/bot.js';

const { rules, bot, ice } = globalThis.OshikuraPenguin;
const TURN = 19; // 「せーの！」1回にかかる時間の見積もり（秒）。ねらう9秒＋ふぶき4秒＋すべる4秒＋割れる2秒
const FLOE = 11; // 氷の始まりと終わり（秒）

const mean = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1);
const pct = (x) => `${(x * 100).toFixed(0)}%`;

// くらべる作戦。aim は { floe, me, shown, person, rng } から、ほんとうのねらいを返す
const STYLES = {
  ふつう: { change: {} },
  落としたがり: { change: { nerve: 1.8, fear: 0.6 } },
  こわがり: { change: { nerve: 0.6, fear: 1.7 } },
  いつも正直: { change: { liar: 0, late: 0 } },
  うそだけ: { change: { liar: 1, late: 0 } }, // 見せる矢印はうそ。ふぶきの間に考えなおしはしない
  土壇場だけ: { change: { liar: 0, late: 1 } }, // 正直に見せておき、ふぶきの間にかならず考えなおす
  うそと土壇場: { change: { liar: 1, late: 1 } },
  うたがい深い: { change: { trust: 0.05 } },
  動かない: { aim: () => rules.STAY },
  いつも全力: { aim: (s) => { const { x, y } = bot.decide(s.floe, s.me, s.shown, s.person, s.rng); const d = Math.hypot(x, y) || 1; return { x: x / d, y: y / d }; } },
  でたらめ: { aim: ({ rng }) => bot.polar(rng() * 7, 0.3 + rng() * 0.7) },
  やさしい: { level: 'easy' },
  つよい: { level: 'hard' },
};

export function playGame(styles, rng) {
  const players = styles.length;
  const game = rules.createGame({ players });
  const people = styles.map((name) => ({ ...bot.createPersonality(STYLES[name].level ?? 'normal', rng), ...STYLES[name].change }));
  const log = { falls: [], self: 0, seconds: 0 };
  while (!rules.isOver(game)) {
    const floe = rules.startFloe(game, rng);
    while (!rules.isFloeOver(game)) {
      const nobody = people.map(() => null);
      const think = (me, shown) => bot.decide(floe, me, shown, people[me], rng);
      const honest = styles.map((name, i) => (STYLES[name].aim ? STYLES[name].aim({ floe, me: i, shown: nobody, person: people[i], rng }) : think(i, nobody)));
      // 進行役（flow.js）と同じ順に、見せる矢印とほんとうのねらいを決める
      const moods = people.map((person, i) => (STYLES[styles[i]].aim ? {} : bot.mood(person, rng)));
      const first = honest.map((aim, i) => (moods[i].lying ? bot.decoy(aim, rng) : aim));
      const early = honest.map((aim, i) => (moods[i].again ? think(i, first) : aim));
      const shown = early.map((aim, i) => (moods[i].lying ? first[i] : aim));
      const aims = early.map((aim, i) => (moods[i].late ? think(i, shown) : aim));
      const slide = rules.createSlide(floe, aims);
      while (rules.step(slide, 1 / 90));
      const falls = [...rules.settle(game, slide), ...rules.breakIce(game)];
      log.falls.push(falls.length);
      log.self += falls.filter((f) => f.by === null).length;
      log.seconds += TURN;
    }
    rules.endFloe(game);
    log.seconds += FLOE;
  }
  return { game, log };
}

/** 優勝を山分けした勝ち数 */
function winShare(game) {
  const best = rules.ranking(game).filter((r) => r.rank === 1).map((r) => r.player);
  return game.score.map((_, i) => (best.includes(i) ? 1 / best.length : 0));
}

if (!isMainThread) {
  const { jobs } = workerData;
  for (const { id, styles, seed } of jobs) {
    const { game, log } = playGame(styles, ice.seededRng(seed));
    parentPort.postMessage({ id, styles, score: game.score, wins: winShare(game), left: game.history.map((h) => h.left), ...log });
  }
} else {
  const games = Number(process.argv[2]) || 14;
  const table = process.argv[3];
  const jobs = [];
  const counts = table === '作戦' ? [] : [2, 3, 4, 5, 6];
  const rivals = table === '人数' ? [] : Object.keys(STYLES).slice(1);
  for (const n of counts) for (let i = 0; i < games; i++) jobs.push({ id: `n${n}`, styles: Array(n).fill('ふつう'), seed: jobs.length + 1 });
  for (const style of rivals) {
    for (let i = 0; i < games * 2; i++) {
      const styles = Array(4).fill('ふつう');
      styles[i % 4] = style;
      jobs.push({ id: style, styles, seed: jobs.length + 1 });
    }
  }
  const results = [];
  const count = Math.max(1, Math.min(8, availableParallelism() - 2));
  await Promise.all(Array.from({ length: count }, (_, k) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { jobs: jobs.filter((_job, i) => i % count === k) } });
    worker.on('message', (m) => results.push(m)).on('error', reject).on('exit', resolve);
  })));
  if (counts.length > 0) console.log(`■ 人数ごと（${games}試合ずつ）`);
  for (const n of counts) {
    const list = results.filter((r) => r.id === `n${n}`);
    const falls = list.flatMap((r) => r.falls);
    const scores = list.map((r) => r.score);
    const seats = Array.from({ length: n }, (_, i) => mean(list.map((r) => r.wins[i])));
    console.log(`${n}人: 落ちた数 1回に${mean(falls).toFixed(2)}羽（0羽の回 ${pct(mean(falls.map((f) => (f === 0 ? 1 : 0))))}、4羽以上 ${pct(mean(falls.map((f) => (f >= 4 ? 1 : 0))))}）`
      + ` ひとりで落ちた ${pct(mean(list.map((r) => r.self)) / mean(list.map((r) => r.falls.reduce((a, b) => a + b, 0))))}`
      + ` | さいごに残る ${mean(list.flatMap((r) => r.left.map((l) => l.reduce((a, b) => a + b, 0)))).toFixed(1)}羽`
      + ` | 点 平均${mean(scores.flat()).toFixed(1)} 優勝${mean(scores.map((s) => Math.max(...s))).toFixed(1)} 最下位${mean(scores.map((s) => Math.min(...s))).toFixed(1)}`
      + ` | 約${(mean(list.map((r) => r.seconds)) / 60).toFixed(1)}分 | 席ごとの勝率 ${seats.map(pct).join(' ')}`);
  }
  if (rivals.length > 0) console.log(`\n■ 作戦ごとの勝率（4人のうち1人だけがその作戦。${games * 2}試合ずつ、五分なら25%）`);
  for (const style of rivals) {
    const list = results.filter((r) => r.id === style);
    const at = (r) => r.styles.indexOf(style);
    const win = mean(list.map((r) => r.wins[at(r)]));
    console.log(`${style.padEnd(7, '　')} ${pct(win).padStart(4)} ±${(100 * Math.sqrt((win * (1 - win)) / list.length)).toFixed(0)}  点 ${mean(list.map((r) => r.score[at(r)])).toFixed(1)}（ほかの人 ${mean(list.map((r) => mean(r.score.filter((_, i) => i !== at(r))))).toFixed(1)}）`);
  }
}
