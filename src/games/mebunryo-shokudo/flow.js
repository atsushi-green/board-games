// 進行役。ルール（rules）・舞台（stage）・名札（pads）・字幕（hud）・音（sounds）をつなぎ、
// 注文を読む → 目分量で作る → そこまで！ → 正解とくらべる → 順位と点、をくり返す。
(function (Shokudo) {
  'use strict';
  const { TEMPO } = Shokudo.config;
  const { rules, bot } = Shokudo;

  function createFlow({ game, players, think, level, clock, stage, hud, pads, sounds, ui, checkpoint }) {
    const rng = Math.random;
    const everyone = players.map((_, i) => i);
    const people = everyone.filter((i) => !players[i].isBot);
    const cooks = players.map((p) => (p.isBot ? bot.createCook(level, rng) : null));
    const nameOf = (i) => players[i].name;

    let phase = 'idle'; // idle | work（手を動かせる） | boil（たまごをゆでている） | judge
    let order = null;
    let answers = players.map(() => null);
    let bands = players.map(() => false);
    let bandOpen = false; // はちまきをしめられる間か
    let elapsed = 0; // たまごをゆでた時間
    const touched = new Set(); // この試合で、いちどでも台に触れた人
    const shown = game.score.slice(); // 名札に出ている点

    const until = (condition) => new Promise((resolve) => {
      const off = clock.onFrame((dt) => {
        if (!condition(dt)) return;
        off();
        resolve();
      });
    });

    // ───────── 手を動かす ─────────

    const ticks = players.map(() => ({ x: 0, y: 0 })); // さいごに「コツ」と鳴らした場所
    const early = players.map(() => false); // いまの指は、作りはじめる前からおいてあったか
    function setAnswer(i, answer) {
      answers[i] = answer;
      stage.setAnswer(i, answer);
    }

    /** 台の上の (x, y) に触れた。first は触れた瞬間 */
    function onTouch(i, x, y, first) {
      if (first && !touched.has(i) && phase !== 'judge') {
        touched.add(i);
        sounds.touch(i);
        pads.say(i, '');
      }
      if (first) early[i] = phase !== 'work';
      if (phase === 'boil') {
        if (first && answers[i] === null && elapsed > 0.4) liftEgg(i, elapsed);
        return;
      }
      if (phase !== 'work' || order.tap) return;
      if (order.fresh && (first || early[i])) pads.say(i, early[i] ? 'いちど はなしてね' : '', 'call');
      if (order.fresh && early[i]) return;
      if (Math.hypot(x - ticks[i].x, y - ticks[i].y) > 9) {
        ticks[i] = { x, y };
        sounds.tick(Math.min(1, Math.max(0, 0.5 + (x - y) / 420)));
      }
      setAnswer(i, order.move(game.task, x, y));
    }

    function liftEgg(i, seconds) {
      setAnswer(i, seconds);
      sounds.lift(i);
      pads.say(i, 'あげた！', 'done');
    }

    function refreshBands() {
      for (const i of everyone) {
        pads.setBand(i, bands[i] ? 'on' : !game.band[i] ? 'gone' : bandOpen && rules.canBand(game, i) ? 'ready' : 'off');
        stage.setBand(i, bands[i]);
      }
    }

    /** はちまきを、しめる・はずす */
    async function onBand(i) {
      if (!bandOpen || !rules.canBand(game, i)) return;
      touched.add(i);
      bands[i] = !bands[i];
      refreshBands();
      if (!bands[i]) return;
      sounds.band();
      pads.say(i, 'はちまき！ 2倍', 'band');
      await clock.wait(1100);
      if (bandOpen) pads.say(i, ''); // 台の見本をかくさないように、すぐ引っこめる
    }

    // ───────── CPU ─────────

    const mix = (from, to, k) => (typeof to === 'number' ? from + (to - from) * k : { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k });

    /** 少し迷いながら、2〜3回に分けて動かす */
    async function cook(i) {
      const goal = bot.answer(game, cooks[i], rng);
      const mine = order;
      if (order.tap) {
        await until(() => phase !== 'boil' || order !== mine || elapsed >= goal);
        if (phase === 'boil' && order === mine) liftEgg(i, goal);
        return;
      }
      const whole = Number.isInteger(order.rest) && order.memo; // 数をきめる注文は、1こずつ
      let at = order.rest;
      await clock.wait(500 + rng() * 900);
      for (const [far, ms] of [[0.75 + rng() * 0.5, 500 + rng() * 500], [0.94 + rng() * 0.12, 350 + rng() * 300], [1, 250 + rng() * 250]]) {
        const [from, to] = [at, mix(order.rest, goal, far)];
        stage.setHeld(i, true);
        await clock.tween(ms, (k) => {
          if (phase !== 'work' || order !== mine) return;
          at = mix(from, to, k);
          setAnswer(i, whole ? Math.max(1, Math.round(at)) : at);
        });
        stage.setHeld(i, false);
        await clock.wait(120 + rng() * 350);
        if (phase !== 'work' || order !== mine) return;
      }
      setAnswer(i, goal);
    }

    // ───────── 注文ひとつ ─────────

    /** はじめの注文だけ、全員が台に触れるまで待つ */
    async function waitForTouch() {
      const missing = () => people.filter((i) => !touched.has(i));
      if (missing().length === 0) return;
      for (const i of missing()) pads.say(i, 'さわって！', 'call');
      let waited = 0;
      let skipped = false;
      await until((dt) => {
        waited += dt * 1000;
        const rest = missing();
        if (waited > TEMPO.skipAfter && rest.length > 0 && rest.length < players.length) ui.offerSkip(rest.map(nameOf).join('と'), () => { skipped = true; });
        return skipped || rest.length === 0;
      });
      ui.offerSkip(null);
      for (const i of missing()) pads.say(i, '');
    }

    function work() {
      phase = 'work';
      for (const i of everyone) if (cooks[i]) cook(i);
    }

    async function countdown() {
      let left = think;
      let last = 4;
      await until((dt) => {
        left -= dt;
        pads.setTimer(Math.max(0, left / think));
        const second = Math.ceil(left);
        if (second < last && second > 0) {
          last = second;
          sounds.hurry();
        }
        return left <= 0;
      });
    }

    async function boil() {
      phase = 'boil';
      elapsed = 0;
      sounds.drop();
      for (const i of everyone) if (cooks[i]) cook(i);
      let beat = 0;
      await until((dt) => {
        elapsed += dt;
        stage.setClock(elapsed);
        if (Math.floor(elapsed) > beat && beat < 3) {
          beat += 1;
          sounds.second(); // はじめの3秒だけ、いっしょに数える
        }
        return answers.every((a) => a !== null) || elapsed > game.task.seconds + 3.5;
      });
    }

    async function playOrder() {
      const task = rules.nextOrder(game, rng);
      order = rules.kindOf(game);
      const last = rules.isLast(game);
      answers = players.map(() => null);
      bands = players.map(() => false);
      phase = 'idle';
      pads.setTimer(null);
      for (const i of everyone) {
        pads.wipe(i);
        pads.say(i, '');
      }
      if (last) {
        hud.caption('しめの一品！', 'みんなの点が 2倍', 'title');
        sounds.last();
        refreshBands();
        await clock.wait(1700);
      }
      const tag = last ? 'しめの一品 2倍' : `のこり ${game.menu.length - game.index}品`;
      const showOrder = () => hud.caption(order.text(task), order.how, 'order', tag);
      sounds.order();
      showOrder();
      await stage.serve(game.menu[game.index], task, game.index);
      bandOpen = true;
      refreshBands();
      for (const i of everyone) if (cooks[i] && bot.wantsBand(game, i, cooks[i])) clock.wait(500 + rng() * 1200).then(() => onBand(i));

      if (!order.memo && !order.tap) work(); // 読みながら、もう手を動かせる
      await waitForTouch();
      await clock.wait(TEMPO.ticket);
      if (order.memo) {
        hud.caption('よく見て！', '', 'memo');
        sounds.open();
        await stage.memo(true);
        await clock.wait(TEMPO.memo);
        sounds.close();
        await stage.memo(false);
        showOrder();
        work();
      }
      if (order.tap) await boil();
      else await countdown();
      await judge();
    }

    async function judge() {
      phase = 'judge';
      bandOpen = false;
      const { task } = game;
      const { show, goal } = order;
      pads.setTimer(null);
      hud.caption('そこまで！', '', 'stop');
      sounds.stop();
      stage.setMood('hmm');
      const results = rules.judge(game, answers, bands);
      checkpoint(game);
      refreshBands();
      await clock.wait(TEMPO.stop);
      hud.caption('できばえは？', '', 'memo');
      sounds.measure(TEMPO.measure / 1000);
      await stage.reveal(TEMPO.measure);
      everyone.forEach((i) => {
        pads.say(i, '');
        if (answers[i] === null) pads.setVerdict(i, 'てつかず', '');
        else pads.setVerdict(i, show(task, answers[i]), goal(task));
      });
      await clock.wait(500);
      // 遠かった人から順に、はんこを押す
      for (const rank of [...new Set(results.map((r) => r.rank))].sort((a, b) => b - a)) {
        everyone.filter((i) => results[i].rank === rank).forEach((i) => {
          const { exact, points, band } = results[i];
          if (answers[i] !== null) pads.stamp(i, rank, exact); // 手つかずの人には、はんこを押さない
          if (exact) {
            stage.sparkle(i);
            sounds.exact();
          }
          if (points === 0) return;
          shown[i] += points;
          pads.setScore(i, shown[i]);
          pads.pop(i, `+${points}`);
          if (band) pads.say(i, 'はちまき 2倍！', 'band');
        });
        sounds.stamp(rank);
        if (rank === 1) break;
        await clock.wait(TEMPO.stamp);
      }
      const best = answers.findIndex((answer, i) => answer !== null && results[i].rank === 1);
      hud.clearCaption();
      if (best >= 0) {
        stage.lookAt(best);
        stage.setMood('happy');
      }
      crownLeader();
      await clock.wait(TEMPO.rest);
    }

    function crownLeader() {
      const best = Math.max(...game.score);
      everyone.forEach((i) => pads.setLeader(i, best > 0 && game.score[i] === best));
    }

    async function finale() {
      const ranking = rules.ranking(game);
      const winners = ranking.filter((r) => r.rank === 1).map((r) => r.player);
      checkpoint(null);
      bands = players.map(() => false);
      everyone.forEach((i) => {
        pads.wipe(i);
        pads.say(i, '');
        pads.setBand(i, 'gone');
        pads.setLeader(i, false);
        stage.setBand(i, false);
      });
      await stage.clear();
      hud.caption('ごちそうさまでした', '', 'title');
      sounds.drumroll(1.4);
      await clock.wait(1500);
      for (const rank of [...new Set(ranking.map((r) => r.rank))].reverse()) {
        for (const { player } of ranking.filter((r) => r.rank === rank)) pads.say(player, `${rank}位`, rank === 1 ? 'win' : 'rank');
        sounds.rank(players.length - rank);
        await clock.wait(rank === 2 ? 900 : 560);
      }
      winners.forEach((i) => pads.setLeader(i, true));
      hud.caption(`優勝 ${winners.map(nameOf).join('と')}`, `${ranking[0].score}点`, 'win');
      sounds.fanfare();
      stage.greet();
      stage.celebrate();
      await clock.wait(4200);
      ui.showResults(ranking, Shokudo.awards.giveAwards(game.history, players.length));
    }

    return {
      onTouch, onBand,
      async run() {
        everyone.forEach((i) => pads.setScore(i, game.score[i]));
        pads.setTimer(null);
        refreshBands();
        crownLeader();
        checkpoint(game);
        if (game.index < 0) {
          hud.caption('いらっしゃい！', '目分量で いちばん近い人が 勝ち', 'title');
          sounds.welcome();
          stage.setMood('happy');
          await clock.wait(TEMPO.welcome);
        }
        while (!rules.isOver(game)) await playOrder();
        await finale();
      },
    };
  }

  Shokudo.createFlow = createFlow;
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
