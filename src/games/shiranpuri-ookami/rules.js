// しらんぷりオオカミのルール。画面にも時計にも触らない純粋なロジックだけを置く。
// 状態はそのまま JSON にできる（途中保存に使う）。乱数は外から渡す。
//
//   startDay → step を細かく繰り返す →（笛が鳴ったら accuse）→ 日がくれたら endDay
//
// 羊もオオカミも同じ flock に入っていて、見分けは wolves（だれが何番の羊か）だけが知っている。
(function (Ookami) {
  'use strict';
  const { FIELD, flockSize, COATS, WALK, BITE, WHISTLE, DAY } = Ookami.config;
  const TAU = Math.PI * 2;

  const between = ([lo, hi], rng) => lo + (hi - lo) * rng();
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pick = (list, rng) => list[Math.floor(rng() * list.length)];
  const distance = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2); // Math.hypot より、ずっと速い
  /** 角度の差を -π〜π で返す */
  const turnTo = (from, to) => {
    const d = (to - from) % TAU;
    return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d;
  };
  const heading = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

  function createGame({ players, days, flock = 1 }) {
    return {
      players, days, flock,
      dayIndex: -1,
      score: Array(players).fill(0),
      day: null,
      history: [], // 終わった日の記録。称号の計算に使う
    };
  }

  // ───────── 1日のはじまり ─────────

  /**
   * 全員がいっせいに歩きだしたあと、次に止まるまでの時間。0 に近い羊もまぜる。
   * そうしないと、歩きだしてすぐ止まった羊は、かならずだれかのオオカミだと分かってしまう。
   */
  const firstStop = (rng) => rng() * between(WALK.walkFor, rng);

  function makeSheep(id, x, y, dir, rng) {
    return {
      id, x, y, dir,
      goal: dir, // 向かっている方角
      walking: true,
      since: 0, // 最後に歩きだした／止まった時刻
      timer: firstStop(rng), // 次に歩く／止まるを切りかえるまで（人が動かしている間は使わない）
      full: 0, // のみこんだ羊の数
      size: 1 + (rng() * 2 - 1) * WALK.sizes,
      coat: Math.floor(rng() * COATS),
    };
  }

  /** 重ならないように散らして置く */
  function scatter(count, rng) {
    const spots = [];
    let gap = 1.7;
    while (spots.length < count) {
      const spot = { x: 0.8 + rng() * (FIELD.width - 1.6), y: 0.8 + rng() * (FIELD.height - 1.6) };
      if (spots.every((s) => distance(s, spot) > gap)) spots.push(spot);
      else gap *= 0.998;
    }
    return spots;
  }

  function startDay(game, rng) {
    game.dayIndex += 1;
    const { players } = game;
    const flock = scatter(flockSize(players, game.flock), rng)
      .map(({ x, y }, id) => makeSheep(id, x, y, rng() * TAU, rng));
    const order = flock.map((a) => a.id);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    game.day = {
      time: 0,
      search: game.dayIndex === 0 ? DAY.firstSearch : DAY.search,
      flock,
      nextId: flock.length,
      wolves: order.slice(0, players), // 席順に、だれがどの羊か
      whistles: Array(players).fill(WHISTLE.perDay),
      bitten: [], // かみつかれて、もうすぐ消える羊
      slips: [], // 耳が出ているオオカミ
      // 記録
      eaten: Array(players).fill(0),
      caught: Array(players).fill(0),
      burps: Array(players).fill(0),
      yelps: [], // だれが、だれにかまれて鳴いたか
      courts: [],
    };
    return game.day;
  }

  const canBite = (day) => day.time >= day.search;
  const timeLeft = (day) => Math.max(0, day.search + DAY.length - day.time);
  const isDusk = (day) => timeLeft(day) === 0 || day.flock.length <= day.wolves.length;
  const isLastDay = (game) => game.dayIndex === game.days - 1;
  /** 最後の日は、点がすべて2倍 */
  const pointValue = (game) => (isLastDay(game) ? DAY.lastValue : 1);
  const find = (day, id) => day.flock.find((a) => a.id === id);
  const wolfOf = (day, player) => find(day, day.wolves[player]);
  const ownerOf = (day, id) => day.wolves.indexOf(id);
  /** 見た目の大きさ。のみこむほど太る */
  const girth = (a) => a.size * (1 + a.full * BITE.fat);
  const isBitten = (day, id) => day.bitten.some((b) => b.id === id);
  /** 口がいっぱいで、まだ次を食べられないか */
  const isChewing = (day, player) => day.bitten.some((b) => b.by === player);

  /** 目の前にいる、いちばん近い相手（かみつける範囲） */
  function ahead(day, a, reach = BITE.reach) {
    let best = null;
    let near = reach;
    for (const b of day.flock) {
      if (b === a) continue;
      const d = distance(a, b);
      if (d >= near || Math.abs(turnTo(a.dir, heading(a, b))) > BITE.angle || isBitten(day, b.id)) continue;
      best = b;
      near = d;
    }
    return best;
  }

  // ───────── 群れの動き ─────────

  /** 歩きだすときの行き先。だいたいは近くの仲間のそばへ、ときどき気まぐれな方へ */
  function chooseGoal(day, a, rng) {
    if (rng() < WALK.visit) {
      const near = day.flock.filter((b) => b !== a && !isBitten(day, b.id))
        .sort((p, q) => distance(a, p) - distance(a, q)).slice(0, 6);
      if (near.length) return heading(a, pick(near, rng));
    }
    return a.dir + (rng() * 2 - 1) * 2;
  }

  function move(day, a, dt, rng) {
    a.goal += (rng() - 0.5) * 3 * dt;
    // さくに近づいたら、内側へ向きなおる
    const nx = a.x + Math.cos(a.dir) * 1.1;
    const ny = a.y + Math.sin(a.dir) * 1.1;
    if (nx < 0.4 || ny < 0.4 || nx > FIELD.width - 0.4 || ny > FIELD.height - 0.4) {
      a.goal = Math.atan2(FIELD.height / 2 - a.y + (rng() - 0.5) * 2, FIELD.width / 2 - a.x + (rng() - 0.5) * 2);
    }
    const front = ahead(day, a, 1.05);
    // 前がつかえたら、歩みをゆるめて横へよける
    if (front) a.goal += (turnTo(a.dir, heading(a, front)) > 0 ? -1 : 1) * WALK.dodge * dt;
    a.dir += clamp(turnTo(a.dir, a.goal), -WALK.turn * dt, WALK.turn * dt);
    const speed = WALK.speed * (front ? 0.22 : 1) * Math.max(0.5, 1 - a.full * BITE.heavy) * dt;
    a.x += Math.cos(a.dir) * speed;
    a.y += Math.sin(a.dir) * speed;
  }

  /** 重なった羊を押しはなす。かみつかれて固まった羊は動かない */
  function separate(day) {
    const { flock } = day;
    for (let i = 0; i < flock.length; i++) {
      for (let j = i + 1; j < flock.length; j++) {
        const [a, b] = [flock[i], flock[j]];
        const d = distance(a, b) || 0.01;
        const overlap = 0.86 - d;
        if (overlap <= 0) continue;
        const [stuckA, stuckB] = [isBitten(day, a.id), isBitten(day, b.id)];
        if (stuckA && stuckB) continue;
        const [nx, ny] = [((b.x - a.x) / d) * overlap, ((b.y - a.y) / d) * overlap];
        const share = stuckA ? 0 : stuckB ? 1 : 0.5;
        a.x -= nx * share;
        a.y -= ny * share;
        b.x += nx * (1 - share);
        b.y += ny * (1 - share);
      }
    }
    for (const a of flock) {
      a.x = clamp(a.x, 0.45, FIELD.width - 0.45);
      a.y = clamp(a.y, 0.45, FIELD.height - 0.45);
    }
  }

  /**
   * dt 秒だけ進める。held[i] は、その人が指をおいているか。null の人（席を外している）は羊まかせにする。
   * 返り値は起きたこと。gone（羊が消えた）・slip（オオカミがかまれて鳴いた）・
   * burp（食べすぎてゲップが出た）は全員に見える。
   * bite は秘密をふくむので、画面には「鳴き声がした」ことだけを出す（だれが、どの羊に、は出さない）。
   */
  function step(game, dt, held, rng) {
    const { day } = game;
    const events = [];
    day.time += dt;
    for (const a of day.flock) {
      if (isBitten(day, a.id)) continue; // かまれた羊は、その場で固まっている
      const player = ownerOf(day, a.id);
      const steered = player >= 0 && held[player] !== null;
      const before = a.walking;
      if (steered) a.walking = held[player];
      else {
        a.timer -= dt;
        if (a.timer <= 0) {
          a.walking = !a.walking;
          a.timer = between(a.walking ? WALK.walkFor : WALK.grazeFor, rng);
        }
      }
      if (a.walking !== before) a.since = day.time;
      if (a.walking && !before) a.goal = chooseGoal(day, a, rng);
      if (a.walking) move(day, a, dt, rng);
      else if (before && steered && canBite(day) && !isChewing(day, player)) {
        const prey = ahead(day, a);
        if (prey) events.push(...bite(day, player, a, prey));
      }
    }
    separate(day);
    for (const b of day.bitten) b.left -= dt;
    for (const { id } of day.bitten.filter((b) => b.left <= 0)) {
      const { x, y, coat } = find(day, id);
      day.flock = day.flock.filter((a) => a.id !== id);
      events.push({ type: 'gone', id, x, y, coat });
    }
    day.bitten = day.bitten.filter((b) => b.left > 0);
    for (const s of day.slips) s.left -= dt;
    day.slips = day.slips.filter((s) => s.left > 0);
    return events;
  }

  /** 耳としっぽが出てしまう。オオカミだとは分かるが、だれのオオカミかまでは分からない */
  function showEars(day, { id }) {
    day.slips = [...day.slips.filter((s) => s.id !== id), { id, left: BITE.slip }];
  }

  function bite(day, player, wolf, prey) {
    const victim = ownerOf(day, prey.id);
    if (victim >= 0) {
      // 中身がオオカミだった。悲鳴をあげて耳が出る
      showEars(day, prey);
      day.yelps.push({ player: victim, by: player });
      return [{ type: 'slip', id: prey.id, x: prey.x, y: prey.y }];
    }
    day.bitten.push({ id: prey.id, by: player, left: BITE.gulp });
    wolf.full += 1;
    day.eaten[player] += 1;
    const events = [{ type: 'bite', id: prey.id, by: player }];
    if (wolf.full >= BITE.burp) {
      showEars(day, wolf);
      day.burps[player] += 1;
      events.push({ type: 'burp', id: wolf.id, x: wolf.x, y: wolf.y });
    }
    return events;
  }

  // ───────── 笛をふいて、指さす ─────────

  /** まだ笛をふけるか */
  const canWhistle = (day, player) => canBite(day) && day.whistles[player] > 0;

  /** 笛をふいた。このあと指さすのをやめても、時間が切れても、ふいた1回は戻らない */
  function whistle(day, player) {
    day.whistles[player] -= 1;
  }

  /**
   * by が「羊 id は target だ」と言った。当たれば、のみこんでいた羊が全部とびだして、by の点になる。
   * 見やぶられた人は、別の羊にばけなおす。
   */
  function accuse(game, by, id, target, rng) {
    const { day } = game;
    const value = pointValue(game);
    const animal = find(day, id);
    const correct = day.wolves[target] === id;
    const court = { by, target, id, correct, wolf: ownerOf(day, id) >= 0, x: animal.x, y: animal.y, rescued: 0, gain: 0, loss: 0, back: [] };
    if (correct) {
      court.rescued = animal.full;
      court.gain = (court.rescued + WHISTLE.bonus) * value;
      game.score[by] += court.gain;
      day.caught[target] += 1;
      // のみこまれていた羊と、皮をかぶられていた羊が、そのまわりに帰ってくる
      day.flock = day.flock.filter((a) => a !== animal);
      for (let i = 0; i <= court.rescued; i++) {
        const angle = (i / (court.rescued + 1)) * TAU + rng();
        const x = clamp(animal.x + Math.cos(angle) * 1.3, 0.6, FIELD.width - 0.6);
        const y = clamp(animal.y + Math.sin(angle) * 1.3, 0.6, FIELD.height - 0.6);
        const sheep = makeSheep(day.nextId++, x, y, angle, rng);
        day.flock.push(sheep);
        court.back.push(sheep.id);
      }
      const free = day.flock.filter((a) => ownerOf(day, a.id) < 0 && !isBitten(day, a.id));
      day.wolves[target] = pick(free, rng).id;
    } else {
      court.loss = Math.min(WHISTLE.lie * value, game.score[by]);
      game.score[by] -= court.loss;
    }
    const { rescued, gain, loss } = court;
    day.courts.push({ by, target, correct, rescued, gain, loss });
    return court;
  }

  /** 笛のあとは、全員がまた歩きだすところから。だれが指をはなしていたかは手がかりにならない */
  function settle(day, rng) {
    for (const a of day.flock) {
      if (isBitten(day, a.id)) continue;
      a.walking = true;
      a.since = day.time;
      a.goal = chooseGoal(day, a, rng);
      a.timer = firstStop(rng);
    }
  }

  /** 日がくれた。のみこんでいた羊が、その人の点になる */
  function endDay(game) {
    const { day } = game;
    const kept = day.wolves.map((_, i) => wolfOf(day, i).full);
    const gains = kept.map((n) => n * pointValue(game));
    gains.forEach((gain, i) => { game.score[i] += gain; });
    const { eaten, caught, burps, yelps, courts } = day;
    game.history.push({ eaten, kept, gains, caught, burps, yelps, courts });
    return { kept, gains };
  }

  /** 点の多い順。同点は同じ順位 */
  function ranking(game) {
    const order = game.score.map((score, player) => ({ player, score }))
      .sort((a, b) => b.score - a.score || a.player - b.player);
    return order.map((row) => ({ ...row, rank: 1 + order.filter((o) => o.score > row.score).length }));
  }

  /** テストとシミュレーション用の、種を決められる乱数 */
  function seededRng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  Ookami.rules = {
    createGame, startDay, step, whistle, accuse, settle, endDay, ranking, seededRng,
    canBite, canWhistle, timeLeft, isDusk, isLastDay, pointValue, find, wolfOf, ownerOf, girth, ahead, isBitten, isChewing,
  };
})(globalThis.ShiranpuriOokami = globalThis.ShiranpuriOokami || {});
