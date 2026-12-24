// CPU の判断。ひとりで遊ぶときの相手役と、バランス検証（tools/simulate-chabudai-gaeshi.mjs）で同じものを使う。
//
// 考え方はひとつだけ：「その料理を渡された人が、どれだけ置きやすいか」。
// 渡すときは相手がいちばん困る料理を、置くときは置いたあとに相手がいちばん困る場所を選ぶ。
(function (Gaeshi) {
  'use strict';
  const { chart, withDish, risksOn, stakes, other } = Gaeshi.rules;

  const SIZE = 21; // 見取り図の細かさ
  const CELL = (2 / SIZE) ** 2; // 升ひとつの広さ
  const ROOMY = 0.3; // 安全な場所がこれだけあれば、置きやすさは半分

  // look＝置き場所をいくつ比べるか、slip＝見込みちがいの大きさ、
  // dare＝相手を困らせるために、いちばん安全な場所よりどれだけ危ない所まで考えるか
  const LEVELS = {
    easy: { look: 2, slip: 0.6, dare: 0.03 },
    normal: { look: 8, slip: 0.2, dare: 0.06 },
    hard: { look: 45, slip: 0, dare: 0.2 },
  };

  /** guts は度胸。いちばん安全な置き方でも、きけん度がこれを超えたら自分から返す */
  function createPersonality(level, rng) {
    return { ...LEVELS[level], guts: 0.2 + rng() * 0.3 };
  }

  /** いちばん安全な置き方の危険（safest）と、置きやすさ（comfort、0〜1） */
  function outlook(map, kind) {
    let safest = 1;
    let room = 0;
    for (const risk of risksOn(map, kind)) {
      if (Number.isNaN(risk)) continue;
      if (risk < safest) safest = risk;
      room += 1 - risk;
    }
    room *= CELL;
    return { safest, comfort: ((1 - safest) * room) / (room + ROOMY) };
  }

  const blur = (slip, rng) => (slip > 0 ? (rng() - 0.5) * slip : 0);

  /** 相手がいちばん困る料理の番号と、そのときの置きやすさ */
  function meanest(map, choices, slip, rng) {
    let best = { index: 0, comfort: Infinity };
    choices.forEach((kind, index) => {
      if (choices.indexOf(kind) !== index) return; // 同じ料理は1回だけ調べる
      const comfort = outlook(map, kind).comfort + blur(slip, rng);
      if (comfort < best.comfort) best = { index, comfort };
    });
    return best;
  }

  const chooseGift = ({ table }, { slip }, rng) => meanest(chart(table, SIZE), table.choices, slip, rng).index;

  /** 点差によって度胸を変える。返したら負けるなら最後まで賭け、事故だけが負けにつながるなら慎重に */
  function nerve(game, guts) {
    const rival = game.score[other(game.table.turn)];
    const { flip, accident } = stakes(game.table);
    if (rival + flip >= game.target) return 0.995;
    return rival + accident >= game.target ? guts * 0.75 : guts;
  }

  /** 置く場所 { x, y }。返すほうがよいと思ったら null */
  function choosePlace(game, { look, slip, dare, guts }, rng) {
    const { table } = game;
    const map = chart(table, SIZE);
    const spots = [];
    let safest = 1;
    risksOn(map, table.hand).forEach((risk, i) => {
      if (Number.isNaN(risk)) return;
      spots.push({ x: map.cells.x[i], y: map.cells.y[i], risk });
      if (risk < safest) safest = risk;
    });
    const limit = nerve(game, guts);
    if (spots.length === 0 || safest > limit) return null;

    const worth = spots.filter(({ risk }) => risk <= Math.max(safest + 0.02, Math.min(safest + dare, limit)));
    let best = null;
    for (let n = 0; n < Math.min(look, worth.length); n++) {
      const pick = n + Math.floor(rng() * (worth.length - n));
      [worth[n], worth[pick]] = [worth[pick], worth[n]];
      const { x, y, risk } = worth[n];
      const next = withDish(map, { kind: table.hand, x, y });
      const value = (1 - risk) * (1 - meanest(next, table.choices, slip, rng).comfort);
      if (!best || value > best.value) best = { x, y, value };
    }
    return { x: best.x, y: best.y };
  }

  Gaeshi.bot = { LEVELS, createPersonality, chooseGift, choosePlace, outlook };
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
