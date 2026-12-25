// らくがき羽根つきのルール。DOM も乱数も時計も直接触らない（乱数と時刻は引数。時刻はミリ秒）。
// 羽根を落とすと、さいごに打った人に顔をぬられる。だれかが limit 回ぬられたら終わりで、
// いちばんぬられていない人が勝ち。
(function (Hane) {
  'use strict';
  const { FLIGHT, SWING, SHOT, SPLIT, GAP } = Hane.config;

  const zeros = (n) => Array(n).fill(0);

  /** pace は羽根の速さ（とどくまでの時間の倍率）。server は、さいしょに打つ人 */
  function createGame({ players, limit, pace = 1, server = 0 }) {
    return { players, limit, pace, server, ink: zeros(players), aces: zeros(players), marks: [], history: [], play: null };
  }

  function startRally(game) {
    const tally = Array.from({ length: game.players }, () => ({ hits: 0, perfect: 0, smash: 0, lob: 0, aimed: 0 }));
    game.play = { hits: 0, shuttles: [], nextId: 1, tally };
  }

  const quickest = Math.ceil(Math.log(FLIGHT.floor / FLIGHT.first) / Math.log(FLIGHT.rate)); // floor まで速くなる回数
  /** hits 回つづいたときに、羽根が相手にとどくまでの時間 */
  const flightTime = (hits) => (hits < quickest ? FLIGHT.first * FLIGHT.rate ** hits : FLIGHT.floor * FLIGHT.slow ** (hits - quickest));
  /** タイミングが前後にどれだけずれても当たるか。たくさんぬられた人ほど、羽子板が大きくなる */
  const reachOf = (game, player) => (SWING.reach + SWING.kind * game.ink[player]) * Math.sqrt(game.pace);

  /** 同じ人に続けて飛んでくるときは、打ち返せるだけの間をあける */
  function spaced(game, shuttle) {
    const others = game.play.shuttles.filter((s) => s !== shuttle && s.to === shuttle.to).map((s) => s.arrive).sort((a, b) => a - b);
    for (const at of others) if (Math.abs(at - shuttle.arrive) < GAP * game.pace) shuttle.arrive = at + GAP * game.pace;
    return shuttle;
  }

  function send(game, shuttle, from, to, kind, factor, now) {
    Object.assign(shuttle, { from, to, kind, start: now, arrive: now + Math.max(FLIGHT.least, flightTime(game.play.hits) * factor) * game.pace });
    game.play.tally[to].aimed += 1;
    return spaced(game, shuttle);
  }

  /** さいしょの1打。power: soft | plain | hard */
  function serve(game, to, power, now) {
    const kind = power === 'soft' ? 'lob' : 'plain';
    const shuttle = { id: game.play.nextId++ };
    game.play.shuttles.push(shuttle);
    return send(game, shuttle, game.server, to, kind, SHOT[kind], now);
  }

  /**
   * from 〜 until の間にふった羽子板が、どの羽根に、どれだけずれて当たるか（error は早いと負）。
   * result: hit（当たる） | early（早すぎて空振り） | none（自分に羽根が来ていない、または、まだ遠い）
   */
  function swing(game, player, from, until) {
    let best = null;
    for (const shuttle of game.play.shuttles) {
      if (shuttle.to !== player) continue;
      const error = until < shuttle.arrive ? until - shuttle.arrive : Math.max(0, from - shuttle.arrive);
      if (!best || Math.abs(error) < Math.abs(best.error)) best = { shuttle, error };
    }
    if (!best) return { result: 'none', shuttle: null, error: 0 };
    const { shuttle, error } = best;
    if (Math.abs(error) <= reachOf(game, player)) return { result: 'hit', shuttle, error };
    const counts = error < 0 && until >= Math.max(shuttle.arrive - SWING.early * game.pace, shuttle.start + SWING.react);
    return { result: counts ? 'early' : 'none', shuttle, error };
  }

  const gradeOf = (error) => (Math.abs(error) <= SWING.perfect ? 'perfect' : Math.abs(error) <= SWING.sharp ? 'good' : 'poor');

  /** はじいた強さと、当たりのよさから、飛び方をきめる */
  function shotOf(power, grade) {
    if (power === 'soft') return 'lob';
    if (power === 'hard') return grade === 'poor' ? 'weak' : 'smash';
    return 'plain';
  }

  /**
   * 羽根を to へ打ち返す。12回つづくごとに、羽根が2つにわかれて飛ぶ。
   * { shuttle, extra（ふえた羽根か null）, grade, kind } を返す
   */
  function strike(game, shuttle, { to, power, error }, now, rng) {
    const { play } = game;
    const player = shuttle.to;
    const grade = gradeOf(error);
    const kind = shotOf(power, grade);
    play.hits += 1;
    const mine = play.tally[player];
    mine.hits += 1;
    if (grade === 'perfect') mine.perfect += 1;
    if (kind === 'smash' || kind === 'lob') mine[kind] += 1;
    send(game, shuttle, player, to, kind, SHOT[kind] * (grade === 'perfect' && kind !== 'lob' ? SHOT.perfect : 1), now);
    let extra = null;
    if (play.hits % SPLIT.every === 0 && play.shuttles.length < Math.min(SPLIT.most, game.players)) {
      const others = Array.from({ length: game.players }, (_, i) => i).filter((i) => i !== player && i !== to);
      const next = others.length ? others[Math.floor(rng() * others.length)] : to;
      extra = { id: play.nextId++ };
      play.shuttles.push(extra);
      send(game, extra, player, next, 'plain', SPLIT.slow, now);
    }
    return { shuttle, extra, grade, kind };
  }

  /** もう間に合わなくなった羽根。なければ null。safe(羽根) が true のものは、のぞく */
  const overdue = (game, now, safe = () => false) => game.play.shuttles
    .filter((s) => now > s.arrive + reachOf(game, s.to) && !safe(s)).sort((p, q) => p.arrive - q.arrive)[0] ?? null;

  /** 羽根が落ちて、ラリーが終わる。why: early（早すぎ） | late（間に合わず） */
  function fall(game, shuttle, why) {
    const { from: scorer, to: loser } = shuttle;
    game.ink[loser] += 1;
    game.aces[scorer] += 1;
    game.server = loser;
    game.history.push({ hits: game.play.hits, tally: game.play.tally, loser, scorer, why });
    game.play = null;
    return { loser, scorer };
  }

  /** らくがきを残す。strokes は [[x, y, 太さ, x, y, 太さ, …], …]（どれも 10 倍した整数） */
  function addMark(game, { on, by, strokes }) { game.marks.push({ on, by, strokes }); }

  const isOver = (game) => Math.max(...game.ink) >= game.limit;

  /** 順位。ぬられた数が少ない人が上。同じなら、たくさん決めた人、ぴったりが多い人の順。[{ player, ink, aces, perfect, rank }] */
  function ranking(game) {
    const rows = game.ink.map((ink, player) => ({
      player, ink, aces: game.aces[player], perfect: game.history.reduce((sum, { tally }) => sum + tally[player].perfect, 0),
    }));
    const lead = (p, q) => p.ink - q.ink || q.aces - p.aces || q.perfect - p.perfect;
    return rows.map((row) => ({ ...row, rank: 1 + rows.filter((other) => lead(other, row) < 0).length })).sort((p, q) => p.rank - q.rank || p.player - q.player);
  }

  Hane.rules = {
    createGame, startRally, flightTime, reachOf, serve, swing, gradeOf, shotOf, strike, overdue, fall, addMark, isOver, ranking,
  };
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
