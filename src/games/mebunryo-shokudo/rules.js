// めぶんりょう食堂のルール。DOM も乱数も直接触らない（乱数は引数）。
// 全員が同じ注文を同時に作り、正解に近かった順に点が入る。
(function (Shokudo) {
  'use strict';
  const { POINTS } = Shokudo.config;
  const { ORDERS } = Shokudo.orders;

  const KINDS = Object.keys(ORDERS);

  function shuffled(list, rng) {
    const result = list.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  /** 注文の順番。全種類をひと回りするまで、同じものは出ない。境目でも続けては出さない */
  function planMenu(count, rng) {
    const menu = [];
    while (menu.length < count) {
      const next = shuffled(KINDS, rng);
      if (next[0] === menu[menu.length - 1]) next.push(next.shift());
      menu.push(...next);
    }
    return menu.slice(0, count);
  }

  /** band は、まだ使っていないはちまき */
  function createGame({ players, count }, rng) {
    return { players, menu: planMenu(count, rng), index: -1, task: null, score: Array(players).fill(0), band: Array(players).fill(true), history: [] };
  }

  const kindOf = (game) => ORDERS[game.menu[game.index]];
  const isLast = (game) => game.index === game.menu.length - 1;
  const isOver = (game) => isLast(game) && game.task === null;

  function nextOrder(game, rng) {
    game.index += 1;
    game.task = kindOf(game).make(rng);
    return game.task;
  }

  /** はちまきをしめられるか。しめの一品では、みんなの点が倍になるので使えない */
  const canBand = (game, player) => game.band[player] && !isLast(game);

  /**
   * できばえをくらべて点を入れる。answers は席順の答え（手つかずなら null）、bands ははちまきをしめているか。
   * 席順の [{ miss, rank, exact, points }] を返す。miss は「ふつうの人のずれ」を1としたもの（手つかずなら null）
   */
  function judge(game, answers, bands) {
    const { task } = game;
    const order = kindOf(game);
    const misses = answers.map((answer) => (answer === null ? Infinity : order.miss(task, answer)));
    const results = misses.map((miss, i) => {
      const done = miss < Infinity;
      const rank = 1 + misses.filter((other) => other < miss - 1e-9).length;
      const exact = done && miss <= order.exact(task);
      const banded = Boolean(bands[i]) && canBand(game, i);
      if (banded) game.band[i] = false;
      const base = (done && rank < game.players ? POINTS.rank[rank - 1] ?? 0 : 0) + (exact ? POINTS.exact : 0);
      return { miss: done ? miss / order.typical(task) : null, rank, exact, band: banded, points: base * (banded ? POINTS.band : 1) * (isLast(game) ? POINTS.last : 1) };
    });
    results.forEach(({ points }, i) => { game.score[i] += points; });
    game.history.push({ id: game.menu[game.index], results });
    game.task = null;
    return results;
  }

  /** 順位。同じ点なら同じ順位。[{ player, score, rank }] */
  function ranking(game) {
    return game.score
      .map((score, player) => ({ player, score, rank: 1 + game.score.filter((s) => s > score).length }))
      .sort((p, q) => p.rank - q.rank || p.player - q.player);
  }

  Shokudo.rules = { KINDS, createGame, planMenu, kindOf, isLast, isOver, nextOrder, canBand, judge, ranking };
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
