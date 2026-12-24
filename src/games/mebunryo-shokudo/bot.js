// CPU の料理人。正解をのぞいてから、人と同じくらいの手元のくるいを足す。得意料理では、くるいが小さい。
(function (Shokudo) {
  'use strict';
  const { LEVELS, FAVOURITE } = Shokudo.config;
  const { rules } = Shokudo;

  /** 平均 0・ばらつき 1 の、つりがね形の乱数 */
  const bell = (rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

  function createCook(level, rng) {
    return { hand: LEVELS[level] * (0.85 + rng() * 0.3), favourite: rules.KINDS[Math.floor(rng() * rules.KINDS.length)] };
  }

  function answer(game, { hand, favourite }, rng) {
    const order = rules.kindOf(game);
    const skill = hand * (game.menu[game.index] === favourite ? FAVOURITE : 1);
    return order.guess(game.task, bell(rng) * skill * order.typical(game.task) * 1.25, rng);
  }

  /** はちまきは得意料理で。出てこなければ、使えるさいごの注文で */
  function wantsBand(game, player, { favourite }) {
    if (!rules.canBand(game, player)) return false;
    const rest = game.menu.slice(game.index, -1);
    return rest[0] === favourite || rest.length === 1 || (!rest.includes(favourite) && rest.length === 2);
  }

  Shokudo.bot = { createCook, answer, wantsBand, bell };
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
