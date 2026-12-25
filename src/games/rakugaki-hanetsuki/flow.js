// 進行役。ルール（rules）・舞台（stage）・名札（pads）・字幕（hud）・音（sounds）をつなぎ、
// サーブ → ラリー → だれかが落とす → 顔にらくがき、をくり返す。
(function (Hane) {
  'use strict';
  const { SWING, INK, TEMPO } = Hane.config;
  const { rules, bot, doodles } = Hane;
  const { pickTarget } = Hane.layout;

  function createFlow({ game, players, level, clock, stage, hud, pads, sounds, swings, fanOf, ui, checkpoint }) {
    const rng = Math.random;
    const everyone = players.map((_, i) => i);
    const isBot = (i) => players[i].isBot;
    const rivals = players.map((p) => (p.isBot ? bot.createRival(level, rng) : null));
    const nameOf = (i) => players[i].name;
    const someoneElse = (i) => everyone.filter((j) => j !== i)[Math.floor(rng() * (players.length - 1))];

    let phase = 'idle'; // idle | serve | rally | fallen | draw
    const caught = new Map(); // 羽子板にくっついている羽根。はじく向きが決まるまでの、ほんの少しの間。羽根の番号 → タイミングのずれ
    const plans = new Map(); // CPU の予定。羽根の番号 → { at, error }
    const lessons = everyone.map(() => 2); // はじめの何回かは、いつ打つかを名札で教える
    let art = null; // いまのらくがき { brush, done（紙にのせた点の数）, loser, scorer, begun, tip, squirm }

    const until = (condition) => new Promise((resolve) => {
      const off = clock.onFrame((dt) => {
        if (!condition(dt)) return;
        off();
        resolve();
      });
    });
    const quiet = () => everyone.forEach((i) => pads.say(i, ''));

    // ───────── 打つ ─────────

    const aimedAt = (i, angle) => pickTarget(fanOf(i), angle);
    const wayTo = (i, to) => fanOf(i).find(({ player }) => player === to).angle;

    /** 羽根が来ている人の、顔つきと矢じり */
    function refresh() {
      for (const i of everyone) {
        const coming = phase === 'rally' ? game.play.shuttles.some((s) => s.to === i) : phase === 'serve' && i === game.server;
        stage.setMood(i, coming ? 'ready' : 'plain');
        stage.setAim(i, coming && !isBot(i) && players.length > 2);
      }
    }

    /** 羽根が飛んでくる人の用意 */
    function expect(shuttle) {
      const { id, to } = shuttle;
      if (isBot(to)) plans.set(id, { at: bot.swingAt(game, shuttle, rivals[to], rng), error: null });
      else if (lessons[to] > 0) {
        lessons[to] -= 1;
        pads.say(to, '輪が かさなったら\nはじく！', 'hint');
      }
    }

    function serve(to, power) {
      phase = 'rally';
      const { server } = game;
      const shuttle = rules.serve(game, to, power, clock.now);
      sounds.hit(0);
      sounds.shot(0, shuttle.kind, 'good');
      quiet();
      hud.clearCaption();
      stage.clearFlights();
      stage.swing(server, wayTo(server, to));
      stage.launch(shuttle);
      expect(shuttle);
      refresh();
    }

    /** 羽根が羽子板に当たった。向きが決まるまで、くっつけておく */
    function grab(shuttle, error) {
      if (caught.has(shuttle.id)) return;
      caught.set(shuttle.id, error);
      stage.hold(shuttle.id);
      sounds.hit(game.play.hits + 1);
    }

    function cheer(i, grade, kind) {
      const [text, tone] = grade === 'perfect' ? ['ぴったり！', 'perfect'] : { smash: ['バシッ！', 'smash'], lob: ['ふわ〜', 'lob'], weak: ['へろへろ…', 'weak'], plain: ['', ''] }[kind];
      pads.cheer(i, text, tone);
    }

    let noticed = 0;
    async function notice(main, sub) {
      const mine = ++noticed;
      hud.caption(main, sub, 'split');
      await clock.wait(TEMPO.notice);
      if (mine === noticed && phase === 'rally') hud.clearCaption();
    }

    function strike(shuttle, { to, power, error }) {
      const player = shuttle.to;
      grab(shuttle, error);
      caught.delete(shuttle.id);
      const { extra, grade, kind } = rules.strike(game, shuttle, { to, power, error }, clock.now, rng);
      const { hits } = game.play;
      sounds.shot(hits, kind, grade);
      stage.setHits(hits);
      stage.swing(player, wayTo(player, to));
      stage.spark(player, grade, kind);
      cheer(player, grade, kind);
      stage.launch(shuttle);
      expect(shuttle);
      if (extra) {
        stage.launch(extra);
        stage.splitFlash();
        sounds.split();
        expect(extra);
        notice('羽根が ふえた！', `${hits}回 つづいた`);
      }
      refresh();
    }

    function miss(shuttle, why) {
      phase = 'fallen';
      const { loser, scorer } = rules.fall(game, shuttle, why);
      caught.clear();
      plans.clear();
      stage.drop(shuttle.id);
      stage.hideHits();
      refresh();
      quiet();
      stage.setMood(loser, 'ouch');
      stage.setMood(scorer, 'happy');
      pads.say(loser, why === 'early' ? 'はやすぎ！' : 'おそい！', 'oops');
      sounds.miss();
    }

    /** 指の動きから、ふったとわかった（swings.js） */
    function onSwing(i, { at, angle, power, still }) {
      if (phase === 'serve') {
        if (i === game.server && !still) serve(angle === null ? someoneElse(i) : aimedAt(i, angle), power);
        return;
      }
      if (phase !== 'rally') return;
      const held = game.play.shuttles.find((s) => s.to === i && caught.has(s.id));
      if (still && !held) return;
      const { result, shuttle, error } = held ? { result: 'hit', shuttle: held, error: caught.get(held.id) } : rules.swing(game, i, at - SWING.lag);
      if (result === 'hit') {
        strike(shuttle, { to: angle === null ? shuttle.from : aimedAt(i, angle), power, error });
        return;
      }
      stage.swing(i, angle ?? undefined);
      sounds.whiff();
      if (result === 'early') miss(shuttle, 'early');
    }

    /** 羽子板のまわりに触れた・動いた */
    function onFinger(i, x, y, first, stamp) {
      if (phase === 'draw') {
        if (first && i === art.loser) squirm();
        return;
      }
      if (!first) {
        swings.move(i, x, y, stamp);
        return;
      }
      swings.down(i, x, y, stamp);
      if (phase !== 'rally') return;
      const { result, shuttle, error } = rules.swing(game, i, clock.now - SWING.lag);
      if (result === 'hit') grab(shuttle, error); // 触れた瞬間に音を鳴らす。どこへ打つかは、このあとの動きで決まる
    }

    /** CPU が、見こんだ時刻に打つ */
    function playBots() {
      for (const [id, plan] of [...plans]) {
        if (phase !== 'rally') return;
        if (clock.now < plan.at) continue;
        plans.delete(id);
        const shuttle = game.play.shuttles.find((s) => s.id === id);
        const { to } = shuttle;
        if (plan.error !== null) {
          strike(shuttle, { to: bot.chooseTarget(game, to, rivals[to], rng, shuttle.from), power: bot.choosePower(rivals[to], rng), error: plan.error });
          continue;
        }
        const error = plan.at - shuttle.arrive;
        if (Math.abs(error) <= rules.reachOf(game, to)) {
          grab(shuttle, error);
          plans.set(id, { at: clock.now + TEMPO.stick, error });
        } else if (error < 0) {
          stage.swing(to);
          sounds.whiff();
          miss(shuttle, 'early');
        }
      }
    }

    clock.onFrame(() => {
      swings.tick();
      if (phase !== 'rally') return;
      playBots();
      if (phase !== 'rally') return;
      const late = rules.overdue(game, clock.now, (s) => caught.has(s.id) || (!isBot(s.to) && clock.now - SWING.lag <= s.arrive + rules.reachOf(game, s.to)));
      if (late) miss(late, 'late');
    });

    async function rally() {
      const { server } = game;
      rules.startRally(game);
      quiet();
      stage.setHits(0);
      stage.offer(0, server);
      phase = 'serve';
      refresh();
      sounds.toss();
      hud.caption(`${nameOf(server)}の サーブ`, isBot(server) ? '' : 'ねらう人のほうへ はじく', 'serve');
      if (!isBot(server)) pads.say(server, 'はじいて サーブ！', 'call');
      let waited = 0;
      const patience = isBot(server) ? 1000 + rng() * 700 : TEMPO.serve;
      await until((dt) => {
        waited += dt * 1000;
        if (phase === 'serve' && waited > patience) serve(isBot(server) ? bot.chooseTarget(game, server, rivals[server], rng) : someoneElse(server), 'plain');
        return phase === 'fallen';
      });
    }

    // ───────── らくがき ─────────

    /** 筆が進んだ分を、顔にのせる */
    function soak() {
      const { strokes } = art.brush;
      const stroke = strokes[strokes.length - 1];
      if (!stroke) return;
      if (art.stroke !== stroke) Object.assign(art, { stroke, done: 0 });
      const count = stroke.length / 3;
      if (count === art.done) return;
      stage.paintInk(stroke, art.done);
      if (Math.floor(count / 7) > Math.floor(art.done / 7)) sounds.brush(stroke[stroke.length - 1] / 10);
      art.done = count;
    }

    function onBrush(x, y, first, stamp) {
      const p = phase === 'draw' && !isBot(art.scorer) ? stage.toEasel(x, y) : null;
      if (!p) return;
      if (first) {
        if (!art.begun) pads.say(art.scorer, '');
        art.begun = true;
        art.brush.down(p.x, p.y, stamp);
      } else art.brush.move(p.x, p.y, stamp);
      art.tip = p;
      soak();
    }

    function onBrushUp() {
      if (phase !== 'draw') return;
      art.brush.up();
      soak();
      art.tip = null;
    }

    /** ぬられる人が、じたばたする */
    function squirm() {
      art.squirm += 1;
      stage.squirm();
      sounds.squirm();
      if (!isBot(art.loser)) pads.cheer(art.loser, 'じたばた！', 'squirm');
    }

    /** 道すじ（羽子板の座標の並び）を、筆でなぞる。顔がゆれると、手元がくるう */
    async function trace(path, speed, closed) {
      const { brush } = art;
      const rush = isBot(art.loser) ? TEMPO.rush : 1;
      const hand = ([x, y]) => {
        const { x: dx, y: dy, turn } = stage.wobble;
        const [px, py] = [x - dx, y - dy];
        return { x: px * Math.cos(-turn) - py * Math.sin(-turn), y: px * Math.sin(-turn) + py * Math.cos(-turn) };
      };
      const from = art.tip ?? { x: path[0][0] + 20, y: path[0][1] - 20 };
      await clock.tween(150 / rush, (k) => { art.tip = { x: from.x + (path[0][0] - from.x) * k, y: from.y + (path[0][1] - from.y) * k }; });
      const start = hand(path[0]);
      brush.down(start.x, start.y, clock.now);
      let [i, rest, time] = [1, 0, clock.now];
      await until((dt) => {
        if (phase !== 'draw') return true;
        rest += dt * 1000 * speed * rush;
        while (i < path.length) {
          const far = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
          if (rest < far) break;
          rest -= far;
          time += far / speed;
          art.tip = hand(path[i]);
          brush.move(art.tip.x, art.tip.y, time);
          i += 1;
        }
        soak();
        return i >= path.length;
      });
      if (phase !== 'draw') return;
      brush.up(!closed);
      soak();
    }

    /** CPU のらくがき。描いたものの名前を返す */
    async function sketch(names) {
      for (const name of names) {
        for (const path of doodles.sketch(name, rng)) await trace(path, doodles.speedOf(name), doodles.DOODLES[name].closed);
      }
      return names;
    }

    async function doodle() {
      const record = game.history[game.history.length - 1];
      const { loser, scorer } = record;
      hud.caption(`${nameOf(loser)}が おとした！`, `${record.hits}回 つづいた`, 'oops');
      await clock.wait(TEMPO.fallen);
      hud.clearCaption();
      quiet();
      stage.setMood(loser, 'sad');
      stage.setMood(scorer, 'smug');
      art = { brush: Hane.ink.createBrush(), stroke: null, done: 0, loser, scorer, begun: false, tip: null, squirm: 0 };
      const { brush } = art;
      const marks = game.marks.filter((mark) => mark.on === loser);
      sounds.easel();
      await stage.openEasel(loser, scorer, brush.strokes);
      phase = 'draw';
      if (!isBot(scorer)) pads.say(scorer, 'らくがき どうぞ！', 'call');
      if (!isBot(loser)) pads.say(loser, 'たたいて じたばた！', 'call');

      let what = null;
      let finished = false;
      if (isBot(scorer)) {
        art.begun = true;
        what = doodles.choose(marks, rng);
        sketch(what).then(() => { finished = true; });
      }
      let left = INK.time;
      let idle = 0;
      let nextSquirm = isBot(loser) ? 700 + rng() * 900 : Infinity;
      await until((dt) => {
        const ms = dt * 1000;
        if (!art.begun) idle += ms;
        else if (!isBot(scorer)) left -= ms;
        nextSquirm -= ms;
        if (nextSquirm <= 0 && art.begun) {
          squirm();
          nextSquirm = rng() < 0.7 ? 130 + rng() * 160 : 900 + rng() * 1400;
        }
        const inviting = { x: 24 + Math.sin(idle / 260) * 7, y: 8 + Math.cos(idle / 260) * 4 }; // 描きはじめるまで、筆がゆれて待つ
        stage.setEasel({ tip: art.begun ? art.tip : inviting, left: brush.left, rest: Math.max(0, left / INK.time) });
        return finished || left <= 0 || (!isBot(scorer) && brush.left <= 0) || idle > TEMPO.idle;
      });
      if (!art.begun) { // だれも描かなかったら、×をひとつ
        art.begun = true;
        what = await sketch(['cross']);
      }
      phase = 'idle';
      brush.up(false);
      soak();
      record.squirm = art.squirm;
      rules.addMark(game, { on: loser, by: scorer, strokes: brush.strokes, what });
      quiet();
      sounds.sign();
      pads.setInk(loser, game.ink[loser]);
      pads.setAces(scorer, game.aces[scorer]);
      crownLeaders();
      checkpoint(game);
      await stage.sign(`${nameOf(scorer)} 作`);
      await clock.wait(TEMPO.signed);
      await stage.closeEasel();
      stage.setMood(scorer, 'plain');
    }

    // ───────── 試合 ─────────

    function crownLeaders() {
      const best = game.history.length ? rules.ranking(game).filter((r) => r.rank === 1).map((r) => r.player) : [];
      everyone.forEach((i) => pads.setLeader(i, best.includes(i)));
    }

    async function finale() {
      const ranking = rules.ranking(game);
      const winners = ranking.filter((r) => r.rank === 1).map((r) => r.player);
      checkpoint(null);
      stage.setHits(0);
      stage.setMoods('plain');
      everyone.forEach((i) => pads.setLeader(i, false));
      hud.caption('いちばん きれいな顔は…', '', 'title');
      sounds.drumroll(1.5);
      await clock.wait(1600);
      for (const rank of [...new Set(ranking.map((r) => r.rank))].reverse()) {
        for (const { player, ink } of ranking.filter((r) => r.rank === rank)) {
          pads.say(player, `${rank}位`, rank === 1 ? 'win' : 'rank');
          stage.setMood(player, rank === 1 ? 'happy' : ink === 0 ? 'plain' : 'sad');
        }
        sounds.rank(players.length - rank);
        await clock.wait(rank === 2 ? 900 : 560);
      }
      winners.forEach((i) => pads.setLeader(i, true));
      const { ink: spots } = ranking[0];
      hud.caption(`優勝 ${winners.map(nameOf).join('と')}`, spots === 0 ? 'いちども ぬられなかった！' : `すみは ${spots}回だけ`, 'win');
      sounds.fanfare();
      stage.celebrate();
      await clock.wait(4400);
      ui.showResults(ranking, Hane.awards.giveAwards(game));
    }

    return {
      onSwing, onFinger, onBrush, onBrushUp,
      /** 人がらくがきをしているところか */
      get drawing() { return phase === 'draw' && !isBot(art.scorer); },
      /** ひと休みから戻ったとき。すぐには打てないので、羽根を少し手前にもどす */
      breathe() {
        if (phase !== 'rally') return;
        for (const shuttle of game.play.shuttles) {
          if (caught.has(shuttle.id)) continue;
          shuttle.start += TEMPO.breathe;
          shuttle.arrive += TEMPO.breathe;
        }
        for (const plan of plans.values()) if (plan.error === null) plan.at += TEMPO.breathe;
        stage.delay(TEMPO.breathe);
      },
      async run() {
        everyone.forEach((i) => {
          pads.setInk(i, game.ink[i]);
          pads.setAces(i, game.aces[i]);
          stage.setMarks(i, game.marks.filter((mark) => mark.on === i).map((mark) => mark.strokes));
        });
        crownLeaders();
        checkpoint(game);
        if (game.history.length === 0) {
          stage.setMoods('happy');
          hud.caption('らくがき羽根つき', '落としたら 顔に すみ！', 'title');
          sounds.opening();
          await clock.wait(TEMPO.opening);
          stage.setMoods('plain');
        }
        while (!rules.isOver(game)) {
          await rally();
          await doodle();
        }
        await finale();
      },
    };
  }

  Hane.createFlow = createFlow;
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
