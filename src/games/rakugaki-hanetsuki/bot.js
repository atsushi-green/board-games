// CPU の打ち手。羽根がとどく瞬間を、腕前なりのずれで見こんで打つ。羽根が速いほど、ずれは大きくなる。
(function (Hane) {
  'use strict';
  const { LEVELS, READ } = Hane.config;
  const { rules } = Hane;

  /** 平均 0・ばらつき 1 の、つりがね形の乱数 */
  const bell = (rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

  function createRival(level, rng) {
    const { sigma, cunning, smash } = LEVELS[level];
    return { sigma: sigma * (0.88 + rng() * 0.24), cunning, smash: smash * (0.6 + rng() * 0.8), lob: 0.08 + rng() * 0.16 };
  }

  /** 速い羽根ほど、あわてる */
  const hurry = (ms) => 1 + 1.3 * Math.max(0, (1000 - ms) / 600);

  /** いつ羽子板をふるか */
  function swingAt(game, shuttle, rival, rng) {
    const crowd = game.play.shuttles.some((s) => s !== shuttle && s.to === shuttle.to && Math.abs(s.arrive - shuttle.arrive) < 900) ? 1.3 : 1;
    return shuttle.arrive + bell(rng) * rival.sigma * hurry((shuttle.arrive - shuttle.start) / game.pace) * READ[shuttle.kind] * crowd * Math.sqrt(game.pace);
  }

  const choosePower = ({ smash, lob }, rng) => {
    const dice = rng();
    return dice < smash ? 'hard' : dice < smash + lob ? 'soft' : 'plain';
  };

  /** target が落として試合が終わったら、自分が勝つか */
  function wins(game, player, target) {
    const after = { ...game, ink: game.ink.slice(), aces: game.aces.slice() };
    after.ink[target] += 1;
    after.aces[player] += 1;
    return rules.ranking(after)[0].player === player || rules.ranking(after).some((r) => r.rank === 1 && r.player === player);
  }

  /**
   * だれへ打つか。あと1回で終わる人は、自分が勝てるときだけねらう。
   * それ以外は、顔のきれいな人（いま勝っている人）ほどねらわれやすい
   */
  function chooseTarget(game, player, rival, rng, sender = null) {
    const worst = Math.max(...game.ink);
    const others = game.ink.map((_, i) => i).filter((i) => i !== player);
    const weights = others.map((i) => {
      const grudge = i === sender ? 1.25 : 1;
      if (game.ink[i] + 1 >= game.limit) return grudge * (wins(game, player, i) ? 1 + 5 * rival.cunning : 1 - 0.9 * rival.cunning);
      return grudge * (1 + 1.4 * rival.cunning * (worst - game.ink[i]));
    });
    let dice = rng() * weights.reduce((a, b) => a + b, 0);
    return others.find((_, n) => (dice -= weights[n]) <= 0) ?? others[others.length - 1];
  }

  Hane.bot = { createRival, swingAt, choosePower, chooseTarget };
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
