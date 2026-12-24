// CPU の判断。人数が足りないときの相手役と、バランス検証（tools/simulate-diver.mjs）で同じものを使う。
(function (Diver) {
  'use strict';
  const { BAIT, PEARL_VALUE } = Diver.config;
  const { risk, divers, canBait, expectedGems, isLastDive } = Diver.rules;

  /** greed：1 が損得どおり。大きいほど欲ばって潜り続ける。 */
  function createPersonality(rng) {
    return { greed: 0.8 + rng() * 0.6, spite: 0.3 + rng() * 0.6 };
  }

  /** 次の1段で、潜っている人ひとりが期待できる宝石の数 */
  function expectedShare(game, stayers) {
    const { dive } = game;
    const { deck } = dive;
    const attackCards = dive.seen.reduce((n, id) => n + deck.monsters[id], 0);
    const others = deck.treasure + deck.pearl
      + Object.values(deck.monsters).reduce((a, b) => a + b, 0) - attackCards;
    if (others <= 0) return 0;
    return (deck.treasure / others) * expectedGems(game, dive.depth + 1, stayers) / stayers;
  }

  /** 最後の潜水では、負けている人ほど欲ばり、勝っている人ほど守りに入る */
  function nerve(game, i) {
    if (!isLastDive(game)) return 1;
    const rival = Math.max(...game.bank.filter((_, j) => j !== i));
    const short = rival - (game.bank[i] + game.dive.carry[i] * game.dive.gemValue);
    return short >= 0 ? 1.45 : 0.85;
  }

  /** もぐり続けるなら true */
  function wantsToDive(game, i, { greed }, rng) {
    const { dive } = game;
    const n = divers(game).length;
    const baitThreat = game.baitLeft.filter((_, j) => canBait(game, j)).length * 0.25 * BAIT.riskUp;
    const p = Math.min(0.95, risk(game) + baitThreat);
    if (p === 0) return true;

    // 他の人がどれくらい一緒に上がりそうかを、きけん度から大ざっぱに見積もる
    const othersLeaving = (n - 1) * Math.min(0.8, p * 1.6);
    const stayers = Math.max(1, n - othersLeaving);
    const share = expectedShare(game, stayers);
    const aloneChance = (1 - Math.min(0.8, p * 1.6)) ** (n - 1);

    const leave = dive.carry[i] + dive.leftover / (1 + othersLeaving)
      + dive.pearls * PEARL_VALUE * aloneChance;
    const stay = (1 - p) * (dive.carry[i] + share * 1.8 + dive.leftover * 0.25);
    const edge = (stay * greed * nerve(game, i) - leave) / (leave + 4);
    return rng() < 1 / (1 + Math.exp(-edge * 9));
  }

  /** エサをまくなら true。大物をかかえた人が残っているほど、まきたくなる */
  function wantsToBait(game, i, { spite }, rng) {
    if (!canBait(game, i)) return false;
    const atStake = game.dive.carry.reduce((a, b) => a + b, 0);
    const typical = expectedShare(game, 1) * 2.2;
    const lateGame = (game.diveIndex + 1) / game.areas.length;
    return rng() < spite * Math.min(1, atStake / typical) * (0.35 + 0.65 * lateGame);
  }

  Diver.bot = { createPersonality, wantsToDive, wantsToBait };
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
