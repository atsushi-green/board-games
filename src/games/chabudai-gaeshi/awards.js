// 試合後の称号。終わった食卓の記録（game.history）から、2人にひとつずつ、違うものを選ぶ。
(function (Gaeshi) {
  'use strict';
  const { DISHES } = Gaeshi.config;

  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const percent = (risk) => `${Math.round(risk * 100)}%`;

  // [称号, 理由の文, 強さ（0以下なら対象外）]。上にあるものほど優先して配る
  const TITLES = [
    ['命知らずの料理人', (m) => `きけん度${percent(m.nerve)}に置いて、たえた`, (m) => (m.nerve >= 0.3 ? m.nerve : 0)],
    ['伝説のちゃぶ台返し', (m) => `お皿${m.bigFlip}枚ごと、自分から返した`, (m) => (m.bigFlip >= 12 ? m.bigFlip : 0)],
    ['一発ごちそうさま', (m) => `1回で${m.best}点をかっさらった`, (m) => (m.best >= 20 ? m.best : 0)],
    ['大惨事の主', (m) => `事故で お皿${m.broken}枚が宙を舞った`, (m) => (m.accidents >= 2 ? m.broken : 0)],
    ['いじわる配膳係', (m) => `${DISHES[m.trick]?.name}で ${m.tricked}回しとめた`, (m) => (m.tricked >= 2 ? m.tricked : 0)],
    ['短気な大黒柱', (m) => `${m.flips}回、自分から返した`, (m) => (m.flips >= 2 ? m.flips : 0)],
    ['ぐらぐらの達人', (m) => `赤い所に ${m.risky}回置いて、たえた`, (m) => (m.risky >= 3 ? m.risky : 0)],
    ['石橋をたたく人', () => '赤い所には いちども置かなかった', (m) => (m.placed >= 3 && m.red === 0 ? m.placed : 0)],
    ['力もちの給仕', (m) => `平均 重さ${m.average.toFixed(1)}の料理を置いた`, (m) => (m.placed >= 3 && m.average >= 3 ? m.average : 0)],
    ['はらぺこ', (m) => `お皿を ${m.placed}枚ならべた`, (m) => m.placed],
  ];
  // 上のどれにも当てはまらなかった人へ
  const ANYONE = [
    ['おだやかな食いしんぼう', () => 'ごはんは 楽しくたべたい'],
    ['つぎこそ本気の人', () => '食後の一戦も 受けて立つ'],
  ];

  function measure(history, me) {
    const placed = history.flatMap((meal) => meal.log.map((entry, i) => ({
      ...entry, fell: meal.how === 'accident' && i === meal.log.length - 1,
    }))).filter((entry) => entry.who === me);
    const mine = history.filter((meal) => meal.by === me);
    const survived = placed.filter((entry) => entry.risk > 0 && !entry.fell);
    const flips = mine.filter((meal) => meal.how === 'flip');
    const accidents = mine.filter((meal) => meal.how === 'accident');
    // 相手が返した（返してしまった）ときに、渡してあった料理
    const tricks = {};
    for (const meal of history) {
      if (meal.by === me) continue;
      const kind = meal.hand ?? meal.log[meal.log.length - 1].kind;
      tricks[kind] = (tricks[kind] ?? 0) + 1;
    }
    const [trick, tricked] = Object.entries(tricks).sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    return {
      placed: placed.length,
      average: sum(placed.map(({ kind }) => DISHES[kind].weight)) / (placed.length || 1),
      nerve: Math.max(0, ...survived.map(({ risk }) => risk)),
      risky: survived.length,
      red: placed.filter(({ risk }) => risk > 0).length,
      flips: flips.length,
      bigFlip: Math.max(0, ...flips.map(({ plates }) => plates)),
      accidents: accidents.length,
      broken: sum(accidents.map(({ plates }) => plates)),
      best: Math.max(0, ...history.filter((meal) => meal.by !== me).map(({ points }) => points)),
      trick,
      tricked,
    };
  }

  /** [{ title, reason }, { title, reason }]。同じ称号は2人に出さない */
  function giveAwards(history) {
    const metrics = [0, 1].map((me) => measure(history, me));
    const result = [null, null];
    for (const [title, reason, strength] of [...TITLES, ...ANYONE]) {
      const scores = metrics.map((m, i) => (result[i] ? -1 : strength?.(m) ?? 1));
      const winner = scores[1] > scores[0] ? 1 : 0;
      if (scores[winner] > 0) result[winner] = { title, reason: reason(metrics[winner]) };
      if (result.every(Boolean)) break;
    }
    return result;
  }

  Gaeshi.awards = { giveAwards, measure };
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
