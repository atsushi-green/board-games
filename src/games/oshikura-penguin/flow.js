// 進行役。ルール（rules）・舞台（stage）・ダイヤル（pads）・字幕（hud）・音（sounds）をつなぎ、
// 氷がうかぶ →（ねらう → ふぶき → せーの！ → 氷が割れる）× 6 → のこった数を数える、をくり返す。
(function (Penguin) {
  'use strict';
  const { SLIDE, POINTS, TEMPO } = Penguin.config;
  const { rules, bot } = Penguin;

  const DT = 1 / 120; // すべる計算の細かさ
  const THEMES = { 1: ['night'], 2: ['morning', 'night'], 3: ['morning', 'sunset', 'night'] };

  function createFlow({ game, players, think, level, clock, stage, hud, pads, sounds, ui, wayToScreen, checkpoint }) {
    const rng = Math.random;
    const everyone = players.map((_, i) => i);
    const bots = everyone.filter((i) => players[i].isBot);
    const people = everyone.filter((i) => !players[i].isBot);
    const minds = players.map((p) => (p.isBot ? { person: bot.createPersonality(level, rng), job: null, real: null } : null));
    const none = () => players.map(() => null);
    const nameOf = (i) => players[i].name;

    let phase = 'idle'; // idle | open（ねらう） | storm（矢印が見えない） | go（すべる）
    let aims = none(); // いまのねらい（氷の上での向き）。まだなら null
    let touched = new Set(); // この試合で、いちどでもダイヤルに触れた人

    // 出来事が初めて起きたときだけ、短い説明を添える
    const told = new Set();
    function hint(id, text) {
      if (told.has(id)) return '';
      told.add(id);
      return text;
    }

    const until = (condition) => new Promise((resolve) => {
      const off = clock.onFrame((dt) => {
        if (!condition(dt)) return;
        off();
        resolve();
      });
    });

    let captionId = 0;
    /** ms を渡すと、しばらくして自分で消える */
    function caption(main, sub, tone, ms) {
      hud.caption(main, sub, tone);
      captionId += 1;
      const mine = captionId;
      if (ms) clock.wait(ms).then(() => { if (mine === captionId) hud.clearCaption(); });
    }
    function clearCaption() {
      captionId += 1;
      hud.clearCaption();
    }

    // ───────── ねらい ─────────

    const paintAim = (i) => pads.setAim(i, aims[i] && wayToScreen(aims[i]));
    const refreshAims = () => everyone.forEach(paintAim);

    function setAim(i, aim) {
      aims[i] = aim;
      paintAim(i);
      if (phase === 'open') stage.setAims(aims);
    }

    /** ダイヤルが動いた。ねらいを変えられるのは、「せーの！」の前まで */
    function onAim(i, way) {
      if (phase !== 'open' && phase !== 'storm') return;
      if (!touched.has(i)) {
        touched.add(i);
        sounds.touch(i);
        pads.setState(i, 'open');
        pads.say(i, '');
      }
      setAim(i, way);
    }

    /** CPU の手が、ダイヤルをゆっくり動かす */
    async function glide(i, to, ms) {
      const mine = {};
      minds[i].move = mine;
      const from = aims[i] ?? rules.STAY;
      const bend = (rng() - 0.5) * 0.5;
      await clock.tween(ms, (k) => {
        if (minds[i].move !== mine || phase !== 'open') return;
        const side = Math.sin(k * Math.PI) * bend;
        setAim(i, { x: from.x + (to.x - from.x) * k - to.y * side, y: from.y + (to.y - from.y) * k + to.x * side });
      });
      if (minds[i].move === mine && phase === 'open') setAim(i, to);
    }

    /** 1フレームに使う時間を決めて、CPU が少しずつ考える */
    function ponder() {
      const deadline = performance.now() + TEMPO.think;
      for (const i of bots) {
        while (minds[i].job && performance.now() < deadline) {
          const { steps, done: finish } = minds[i].job;
          const { done, value } = steps.next();
          if (!done) continue;
          minds[i].job = null;
          finish(value);
        }
      }
    }
    clock.onFrame(ponder);

    const consider = (i, shown, done) => { minds[i].job = { steps: bot.plan(game.floe, i, shown, minds[i].person, rng), done }; };

    /** CPU がねらいをつける。うそをつくときは、ちがう向きを見せておく */
    async function botAims(i) {
      const mind = minds[i];
      const lying = rng() < mind.person.liar;
      mind.real = null;
      const show = (aim) => {
        mind.real = aim;
        glide(i, lying && (aim.x || aim.y) ? bot.decoy(aim, rng) : aim, 380 + rng() * 420);
      };
      await clock.wait(think * (0.06 + rng() * 0.22) * 1000);
      if (phase !== 'open') return;
      consider(i, aims.slice(), show);
      await clock.wait(think * (0.4 + rng() * 0.22) * 1000);
      // みんなの矢印が出そろってきたら、考えなおす
      if (phase === 'open' && !lying && rng() < 0.3 + mind.person.late * 0.6) consider(i, aims.slice(), show);
    }

    // ───────── 1回の「せーの！」 ─────────

    /** はじめの1回だけ、全員がダイヤルに触れるまで待つ */
    async function waitForTouch() {
      const missing = () => people.filter((i) => !touched.has(i));
      if (missing().length === 0) return;
      for (const i of missing()) {
        pads.setState(i, 'call');
        pads.say(i, 'さわって！', 'call');
      }
      let waited = 0;
      let skipped = false;
      await until((dt) => {
        waited += dt * 1000;
        const rest = missing();
        if (waited > TEMPO.skipAfter && rest.length > 0 && rest.length < players.length) ui.offerSkip(rest.map(nameOf).join('と'), () => { skipped = true; });
        return skipped || rest.length === 0;
      });
      ui.offerSkip(null);
      for (const i of missing()) {
        pads.setState(i, 'open');
        pads.say(i, '');
      }
    }

    /** ねらいをつける時間。ふぶきの前に見せていた矢印を返す */
    async function takeAim() {
      phase = 'open';
      aims = none();
      refreshAims();
      stage.setAims(aims);
      everyone.forEach((i) => {
        pads.setState(i, 'open');
        pads.say(i, '');
      });
      bots.forEach(botAims);
      const last = rules.isLastTurn(game);
      if (last) caption('さいごの せーの！', `氷に のこれば 1羽 ${POINTS.stay * rules.pointValue(game)}点`, 'hint', 3600);
      else if (hint('aim', 'x')) caption('ダイヤルを 引いてみて', '自分の色が みんな そっちへすべる', 'hint', 7000);
      else if (hint('crack', 'x')) caption('ひびの所は つぎに割れる', '矢印の輪が 赤いと 落ちる', 'hint', 4200);
      else if (game.floe.birds.some((b) => b.sea) && hint('leap', 'x')) caption('落ちても だいじょうぶ', '海から 氷に 飛びのれる', 'hint', 4200);
      await waitForTouch();
      let left = think;
      await until((dt) => {
        left -= dt;
        pads.setTimer(Math.max(0, left / think));
        return left <= 0;
      });
      return aims.slice();
    }

    /** ふぶきで矢印が見えない間に、こっそり変えられる */
    async function hide(shown) {
      phase = 'storm';
      stage.setStorm(true);
      pads.setStorm(true);
      sounds.storm(TEMPO.storm / 1000);
      caption('ふぶき！', hint('storm', 'いまなら こっそり 変えられる') || hint('storm2', '変えても 変えなくても いい'), 'storm');
      for (const i of bots) {
        const mind = minds[i];
        if (rng() < mind.person.late) consider(i, shown, (aim) => { mind.real = aim; });
      }
      let left = TEMPO.storm;
      let count = 4;
      await until((dt) => {
        left -= dt * 1000;
        pads.setTimer(Math.max(0, left / TEMPO.storm));
        const second = Math.ceil(left / 1000);
        if (second < count && second > 0) {
          count = second;
          sounds.count(second);
          caption(String(second), '', 'count');
        }
        return left <= 0;
      });
      phase = 'go';
      pads.setTimer(null);
      for (const i of bots) {
        minds[i].job = null; // 間に合わなければ、いま決まっているねらいで
        aims[i] = minds[i].real ?? aims[i] ?? rules.STAY;
      }
      aims = aims.map((aim) => aim ?? rules.STAY);
    }

    /** 見せていた矢印と、はっきりちがうねらいにしたか */
    function isLie(shown, real) {
      const [p, q] = [rules.travel(shown ?? rules.STAY), rules.travel(real)];
      if (!shown || p.distance === 0) return false;
      if (q.distance === 0) return true;
      return p.x * q.x + p.y * q.y < 0.6 || Math.abs(p.distance - q.distance) > SLIDE.reach * 0.55;
    }

    let shownScore = game.score.slice(); // 名札に出ている点。飛んでいる途中の点は、まだ入っていない
    /** 点が、落ちた所から席まで飛んでいって入る */
    function score(by, from, combo = 0) {
      const value = POINTS.knock * rules.pointValue(game);
      stage.deliver(from.x, from.y, by, `+${value}`).then(() => {
        shownScore[by] += value;
        pads.setScore(by, shownScore[by]);
        pads.pop(by, `+${value}`);
        sounds.point(combo);
      });
    }

    /** ふちの近くを、いまにも落ちそうにゆっくり動いているペンギンがいるか */
    function isTense(slide) {
      let slow = false;
      for (let i = 0; i < slide.n; i++) {
        if (slide.mode[i] !== rules.ICE) continue;
        const speed = Math.hypot(slide.vx[i], slide.vy[i]);
        if (speed > 2.2) return false; // まだ大きく動いているものがある
        if (speed < 0.3) continue;
        const ahead = (speed * speed) / (2 * SLIDE.friction) + 0.22;
        if (!rules.isIce(slide.ice, slide.turn, slide.x[i] + (slide.vx[i] / speed) * ahead, slide.y[i] + (slide.vy[i] / speed) * ahead)) slow = true;
      }
      return slow;
    }

    async function slideAll() {
      const slide = rules.createSlide(game.floe, aims);
      const falls = Array(players.length).fill(0);
      stage.launch(slide);
      if (aims.some((aim) => rules.travel(aim).distance > 0)) sounds.slide();
      let rest = 0;
      let slowed = 0;
      let lastHit = -1;
      await until((dt) => {
        // はらはらする所は、少しだけゆっくり見せる
        const tense = slowed < 1.1 && isTense(slide);
        if (tense) slowed += dt;
        rest += dt * (tense ? 0.42 : 1);
        while (rest >= DT && slide.moving) {
          rest -= DT;
          rules.step(slide, DT, (event) => {
            if (event.type === 'hit') {
              stage.onHit(event);
              if (slide.time - lastHit > 0.035) sounds.hit(event.power);
              lastHit = slide.time;
            } else if (event.type === 'land') {
              stage.onLand(event);
              sounds.land(slide.owner[event.i]);
            } else {
              stage.onFall(event);
              sounds.splash();
              if (event.type === 'miss') return;
              cry(slide.owner[event.i]);
              if (event.by !== null) score(event.by, event, falls[event.by]++);
            }
          });
        }
        return !slide.moving;
      });
      if (stage.settle().length > 0) sounds.wobble();
      return slide;
    }

    const cries = none();
    function cry(i) {
      pads.say(i, 'ドボン！', 'bad');
      const mine = {};
      cries[i] = mine;
      clock.wait(1300).then(() => { if (cries[i] === mine && phase === 'go') pads.say(i, ''); });
    }

    async function playTurn() {
      checkpoint(game);
      const shown = await takeAim();
      await hide(shown);
      const lies = aims.map((aim, i) => isLie(shown[i], aim));
      stage.reveal(aims);
      pads.setStorm(false);
      refreshAims();
      caption('せーの！', '', 'go');
      sounds.go();
      lies.forEach((lie, i) => { if (lie) pads.say(i, 'うそだよ〜ん', 'lie'); });
      if (lies.some(Boolean)) clock.wait(200).then(sounds.lie);
      await clock.wait(TEMPO.reveal);
      clearCaption();

      const distances = aims.map((aim) => rules.travel(aim).distance);
      const notes = {
        lies,
        stays: distances.map((d) => d === 0),
        full: distances.map((d) => d > SLIDE.reach * 0.93),
        leaps: distances.map((d, i) => (d > 0 ? game.floe.birds.filter((b) => b.sea && b.player === i).length : 0)),
      };
      const slide = await slideAll();
      stage.setAims(none());
      aims = none();
      rules.settle(game, slide, notes);
      await clock.wait(420);

      const spots = game.floe.birds.map(({ x, y }) => ({ x, y }));
      const falls = rules.breakIce(game);
      sounds.breakIce();
      const breaking = stage.breakIce(falls);
      falls.forEach(({ index, player, by }, n) => {
        clock.wait(n * 60).then(sounds.splash);
        cry(player);
        if (by !== null) score(by, spots[index], n);
      });
      await breaking;
      refreshAims();
      await clock.wait(falls.length > 0 ? 900 : 350);
      crownLeader();
      if (rules.isFloeOver(game)) return;
      sounds.crack();
      await stage.crack();
    }

    function crownLeader() {
      const best = Math.max(...game.score);
      everyone.forEach((i) => pads.setLeader(i, best > 0 && game.score[i] === best));
    }

    // ───────── 氷1枚 ─────────

    const themeOf = (index) => THEMES[game.floes][index];

    async function openFloe() {
      const floe = rules.startFloe(game, rng);
      const last = rules.isLastFloe(game);
      phase = 'idle';
      sounds.rise();
      if (last) caption('さいごの氷', game.floes > 1 ? '点が ぜんぶ 2倍' : '', 'title last');
      else caption(`${game.floeIndex + 1}まいめの氷`, '', 'title');
      await stage.openFloe(floe, themeOf(game.floeIndex), (i) => sounds.land(floe.birds[i].player));
      await clock.wait(500);
      clearCaption();
      sounds.crack();
      await stage.crack();
    }

    async function closeFloe() {
      phase = 'idle';
      const worth = POINTS.stay * rules.pointValue(game);
      const left = rules.endFloe(game);
      const total = left.reduce((a, b) => a + b, 0);
      caption(total > 0 ? `${total}羽 のこった！` : 'だれも のこらなかった', total > 0 ? `1羽 ${worth}点` : '', 'good');
      if (total === 0) sounds.nobody();
      let n = 0;
      await stage.cheer((bird) => {
        sounds.hop(n++);
        shownScore[bird.player] += worth;
        pads.setScore(bird.player, shownScore[bird.player]);
        pads.pop(bird.player, `+${worth}`);
      });
      await clock.wait(1300);
      shownScore = game.score.slice();
      everyone.forEach((i) => {
        pads.setScore(i, game.score[i]);
        pads.say(i, '');
      });
      crownLeader();
      clearCaption();
      sounds.sink();
      await stage.closeFloe();
    }

    async function finale() {
      const ranking = rules.ranking(game);
      const winners = ranking.filter((r) => r.rank === 1).map((r) => r.player);
      checkpoint(null);
      everyone.forEach((i) => {
        pads.setState(i, 'idle');
        pads.setLeader(i, false);
      });
      caption('結果はっぴょう', '', 'title');
      sounds.drumroll(1.4);
      await clock.wait(1500);
      for (const rank of [...new Set(ranking.map((r) => r.rank))].reverse()) {
        for (const { player } of ranking.filter((r) => r.rank === rank)) {
          pads.say(player, `${rank}位`, rank === 1 ? 'win' : 'rank');
          pads.setState(player, rank === 1 ? 'win' : 'rest');
        }
        sounds.rank(players.length - rank);
        await clock.wait(rank === 2 ? 900 : 560);
      }
      winners.forEach((i) => pads.setLeader(i, true));
      caption(`優勝 ${winners.map(nameOf).join('と')}`, `${ranking[0].score}点`, 'win');
      sounds.fanfare();
      stage.celebrate(winners);
      await clock.wait(4200);
      ui.showResults(ranking, Penguin.awards.giveAwards(game.history, players.length));
    }

    return {
      onAim,
      refreshAims,
      async run() {
        everyone.forEach((i) => pads.setScore(i, game.score[i]));
        refreshAims();
        pads.setTimer(null);
        crownLeader();
        if (game.floe) stage.restore(game.floe, themeOf(game.floeIndex));
        while (!rules.isOver(game)) {
          if (!game.floe) {
            checkpoint(game);
            await openFloe();
          }
          while (!rules.isFloeOver(game)) await playTurn();
          await closeFloe();
        }
        await finale();
      },
    };
  }

  Penguin.createFlow = createFlow;
  Penguin.THEME_ORDER = THEMES;
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
