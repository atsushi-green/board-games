// おしくらペンギンのルール。DOM も乱数も直接触らない（乱数は引数）。
//
// aim（ねらい）は { x, y }。自分の席のダイヤルを引いた向きと長さで、いっぱいに引くと長さ1。
// ひとりのペンギンは、みんな同じねらいで動く。
(function (Penguin) {
  'use strict';
  const { FLOCK, FLOE, SLIDE, LEAP, POINTS } = Penguin.config;
  const { createIce } = Penguin.ice;

  const TURNS = FLOE.keep.length;
  const [SEA, ICE, AIR] = [0, 1, 2]; // ペンギンの居場所
  const STAY = Object.freeze({ x: 0, y: 0 });

  // ───────── 氷 ─────────

  const made = new Map();
  /** その氷の形。作るのに少しかかるので、しばらく覚えておく */
  function iceOf({ seed, birds }) {
    const key = `${seed}/${birds.length}`;
    if (!made.has(key)) {
      if (made.size > 3) made.clear();
      made.set(key, createIce(seed, birds.length));
    }
    return made.get(key);
  }

  /** turn 回目のねらいをつけているとき、そこに氷があるか（ひびの入った所も、まだ氷） */
  function isIce(ice, turn, x, y) {
    const tile = ice.tileAt(x, y);
    return tile >= 0 && ice.breaks[tile] >= turn;
  }

  /** このあと割れる所をのぞいた、氷の真ん中 */
  function heart(ice, turn) {
    if (!ice.hearts) ice.hearts = [];
    if (!ice.hearts[turn]) {
      let [x, y, all] = [0, 0, 0];
      ice.tiles.forEach((tile, i) => {
        if (ice.breaks[i] <= turn) return;
        x += tile.x * tile.area;
        y += tile.y * tile.area;
        all += tile.area;
      });
      ice.hearts[turn] = { x: x / all, y: y / all };
    }
    return ice.hearts[turn];
  }

  // ───────── 試合 ─────────

  function createGame({ players, floes = 3 }) {
    return { players, floes, floeIndex: -1, floe: null, score: Array(players).fill(0), history: [] };
  }

  const isLastFloe = (game) => game.floeIndex === game.floes - 1;
  const isLastTurn = (game) => game.floe.turn === TURNS;
  const pointValue = (game) => (isLastFloe(game) ? POINTS.lastValue : 1);

  /** 新しい氷に、ペンギンをばらばらにのせる。だれも有利にならず、自分の仲間は離れるように選ぶ */
  function startFloe(game, rng) {
    game.floeIndex += 1;
    const { players } = game;
    const each = FLOCK[players];
    const floe = { seed: Math.floor(rng() * 2 ** 31), turn: 1, birds: Array(players * each) };
    const ice = iceOf(floe);
    const total = players * each;
    let best = null;
    for (let trial = 0; trial < 70; trial++) {
      const birds = [];
      for (let tries = 0; birds.length < total && tries < 600; tries++) {
        const [x, y] = [(rng() * 2 - 1) * ice.a, (rng() * 2 - 1) * ice.b];
        const tile = ice.tileAt(x, y);
        if (tile < 0 || ice.breaks[tile] === 1 || birds.some((b) => Math.hypot(b.x - x, b.y - y) < 1.7)) continue;
        birds.push({ player: birds.length % players, x, y });
      }
      if (birds.length < total) continue;
      const middle = Array(players).fill(0); // 真ん中からの遠さ
      let mates = Infinity; // いちばん近い仲間どうしの距離
      birds.forEach((p, i) => {
        middle[p.player] += Math.hypot(p.x / ice.a, p.y / ice.b) / each;
        for (const q of birds.slice(0, i)) if (q.player === p.player) mates = Math.min(mates, Math.hypot(p.x - q.x, p.y - q.y));
      });
      const score = Math.min(mates, 5) - (Math.max(...middle) - Math.min(...middle)) * 14;
      if (!best || score > best.score) best = { birds, score };
    }
    floe.birds = best.birds.map(({ player, x, y }) => ({ player, x, y, sea: false, by: null }));
    game.floe = floe;
    game.history.push({ turns: [], left: null });
    return floe;
  }

  // ───────── ねらい ─────────

  /** ねらいを、すべる向きと距離に直す */
  function travel(aim) {
    const pull = Math.hypot(aim.x, aim.y);
    if (pull < SLIDE.dead) return { x: 0, y: 0, distance: 0 };
    const share = (Math.min(1, pull) - SLIDE.dead) / (1 - SLIDE.dead);
    return { x: aim.x / pull, y: aim.y / pull, distance: SLIDE.reach * (0.06 + 0.94 * share) };
  }

  /** 海にいるペンギンが飛びのる場所。向かう方の反対側の岸の、少し沖 */
  function leapFrom(ice, turn, way, offset = 0) {
    const middle = heart(ice, turn);
    const line = (side) => {
      const [x, y] = [middle.x - way.y * side, middle.y + way.x * side];
      const solid = (back) => isIce(ice, turn, x - way.x * back, y - way.y * back);
      for (let back = 9; back > 0; back -= 0.4) {
        if (!solid(back)) continue;
        let edge = back;
        while (solid(edge + 0.1)) edge += 0.1;
        return { x, y, back: edge };
      }
      return null;
    };
    const { x, y, back } = line(offset) ?? line(offset / 2) ?? line(0);
    return { x: x - way.x * (back + LEAP.gap), y: y - way.y * (back + LEAP.gap) };
  }

  /** player の海にいるペンギンが、ならんで飛びのる場所。[{ index, x, y }] */
  function swimmers(floe, player, way) {
    const wet = [];
    floe.birds.forEach((bird, index) => { if (bird.sea && bird.player === player) wet.push(index); });
    return wet.map((index, n) => ({ index, ...leapFrom(iceOf(floe), floe.turn, way, (n - (wet.length - 1) / 2) * 1.08) }));
  }

  // ───────── すべる ─────────

  /** 全員のねらいから「せーの！」の瞬間をつくる。このあと step で進める */
  function createSlide(floe, aims) {
    const { birds, turn } = floe;
    const n = birds.length;
    const slide = {
      n, turn, ice: iceOf(floe), time: 0, moving: true,
      owner: birds.map((b) => b.player),
      x: birds.map((b) => b.x), y: birds.map((b) => b.y),
      vx: Array(n).fill(0), vy: Array(n).fill(0),
      mode: birds.map((b) => (b.sea ? SEA : ICE)),
      air: Array(n).fill(0), // 岸にとどくまでに、飛んでよい残りの距離
      by: Array(n).fill(null), // さいごにぶつかった、ほかの人
    };
    aims.forEach((aim, player) => {
      const way = travel(aim);
      if (way.distance === 0) return;
      const push = (i, distance) => {
        const speed = Math.sqrt(2 * SLIDE.friction * distance);
        slide.vx[i] = way.x * speed;
        slide.vy[i] = way.y * speed;
      };
      birds.forEach((b, i) => { if (b.player === player && !b.sea) push(i, way.distance); });
      for (const { index, x, y } of swimmers(floe, player, way)) {
        [slide.x[index], slide.y[index], slide.mode[index], slide.air[index]] = [x, y, AIR, LEAP.gap + 1.6];
        push(index, Math.min(LEAP.most, Math.max(LEAP.least, way.distance)));
      }
    });
    return slide;
  }

  /**
   * 少しだけ時間を進める。emit には、起きたことが順に届く
   *   hit（ぶつかった） / fall（海に落ちた） / land（海から飛びのった） / miss（とどかなかった）
   */
  function step(slide, dt, emit = null) {
    const { n, turn, ice, x, y, vx, vy, mode, owner, by, air } = slide;
    const drag = SLIDE.friction * dt;
    let moving = false;
    slide.time += dt;
    for (let i = 0; i < n; i++) {
      if (mode[i] === SEA || (vx[i] === 0 && vy[i] === 0)) continue;
      const speed = Math.hypot(vx[i], vy[i]);
      if (mode[i] === ICE) {
        const keep = speed > drag ? (speed - drag) / speed : 0;
        vx[i] *= keep;
        vy[i] *= keep;
      } else air[i] -= speed * dt;
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
      moving = true;
    }
    for (let i = 0; i < n; i++) {
      if (mode[i] === SEA) continue;
      for (let j = i + 1; j < n; j++) {
        const dx = x[j] - x[i];
        if (dx >= 1 || dx <= -1) continue;
        const dy = y[j] - y[i];
        const square = dx * dx + dy * dy;
        if (square >= 1 || mode[j] === SEA || (mode[i] === AIR && mode[j] === AIR)) continue;
        const d = Math.sqrt(square) || 1e-6;
        const nx = dx / d;
        const ny = dy / d;
        const shift = Math.min((1 - d) / 2, 0.05); // 重なりは、少しずつほどく
        x[i] -= nx * shift;
        y[i] -= ny * shift;
        x[j] += nx * shift;
        y[j] += ny * shift;
        const closing = (vx[i] - vx[j]) * nx + (vy[i] - vy[j]) * ny;
        if (closing > 0) {
          const impulse = (closing * (1 + SLIDE.bounce)) / 2;
          vx[i] -= nx * impulse;
          vy[i] -= ny * impulse;
          vx[j] += nx * impulse;
          vy[j] += ny * impulse;
        }
        if (closing <= 0.05 && shift <= 0.004) continue;
        moving = true;
        if (owner[i] !== owner[j]) {
          by[i] = owner[j];
          by[j] = owner[i];
        }
        if (emit && closing > 0.25) emit({ type: 'hit', i, j, power: closing, x: (x[i] + x[j]) / 2, y: (y[i] + y[j]) / 2 });
      }
    }
    for (let i = 0; i < n; i++) {
      if (mode[i] === SEA) continue;
      const tile = ice.tileAt(x[i], y[i]);
      const solid = tile >= 0 && ice.breaks[tile] >= turn;
      if (mode[i] === AIR) {
        if (solid) {
          mode[i] = ICE;
          if (emit) emit({ type: 'land', i, x: x[i], y: y[i] });
        } else if (air[i] < 0) {
          mode[i] = SEA;
          if (emit) emit({ type: 'miss', i, x: x[i], y: y[i] });
        }
      } else if (!solid) {
        mode[i] = SEA;
        if (emit) emit({ type: 'fall', i, by: by[i], x: x[i], y: y[i], vx: vx[i], vy: vy[i] });
      }
    }
    slide.moving = moving && slide.time < SLIDE.limit;
    return slide.moving;
  }

  /** 止まったあとの場所を盤面に写し、落とした人に点を入れる。落ちたペンギンの [{ index, player, by }] を返す */
  function settle(game, slide, notes = {}) {
    const { floe } = game;
    const falls = [];
    floe.birds.forEach((bird, i) => {
      const wasSea = bird.sea;
      bird.sea = slide.mode[i] === SEA;
      bird.by = slide.by[i];
      if (!bird.sea) [bird.x, bird.y] = [slide.x[i], slide.y[i]];
      else if (!wasSea) falls.push({ index: i, player: bird.player, by: bird.by });
      // 飛びのったあとで、また落ちたときも1回に数える
      else if (slide.by[i] !== null) falls.push({ index: i, player: bird.player, by: bird.by });
    });
    credit(game, falls);
    game.history[game.floeIndex].turns.push({ falls, ...notes });
    return falls;
  }

  function credit(game, falls) {
    for (const { by } of falls) if (by !== null) game.score[by] += POINTS.knock * pointValue(game);
  }

  /** ひびの入った所を割る。のっていたペンギンは落ちる。つぎの回に進む */
  function breakIce(game) {
    const { floe } = game;
    const ice = iceOf(floe);
    const falls = [];
    floe.birds.forEach((bird, index) => {
      if (bird.sea || isIce(ice, floe.turn + 1, bird.x, bird.y)) return;
      bird.sea = true;
      falls.push({ index, player: bird.player, by: bird.by });
    });
    credit(game, falls);
    const { turns } = game.history[game.floeIndex];
    turns[turns.length - 1].falls.push(...falls);
    for (const bird of floe.birds) bird.by = null;
    floe.turn += 1;
    return falls;
  }

  /** さいごの「せーの！」が終わった（breakIce のあと） */
  const isFloeOver = (game) => game.floe.turn > TURNS;

  /** 氷にのこったペンギンの分の点を入れる。人ごとの数を返す */
  function endFloe(game) {
    const left = Array(game.players).fill(0);
    for (const bird of game.floe.birds) if (!bird.sea) left[bird.player] += 1;
    left.forEach((count, i) => { game.score[i] += count * POINTS.stay * pointValue(game); });
    game.history[game.floeIndex].left = left;
    game.floe = null;
    return left;
  }

  const isOver = (game) => game.floe === null && game.floeIndex === game.floes - 1;

  /** 順位。同じ点なら同じ順位。[{ player, score, rank }] */
  function ranking(game) {
    return game.score
      .map((score, player) => ({ player, score, rank: 1 + game.score.filter((s) => s > score).length }))
      .sort((p, q) => p.rank - q.rank || p.player - q.player);
  }

  Penguin.rules = {
    TURNS, SEA, ICE, AIR, STAY,
    iceOf, isIce, heart, createGame, startFloe, travel, leapFrom, swimmers, createSlide, step, settle, breakIce, endFloe,
    isLastFloe, isLastTurn, isFloeOver, isOver, pointValue, ranking,
  };
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
