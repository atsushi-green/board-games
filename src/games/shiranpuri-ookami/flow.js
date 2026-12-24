// 進行役。ルール（rules）・演出（stage）・表示（hud / pads）・音（sounds）・指（touch）をつなぎ、
// 朝 → 点呼 → 群れを動かす ⇄ 笛で指さす → 日ぐれの種あかし → … を最後まで回す。
//
// だれがどの羊かが分かることは、声にも字にも出さないこと。
(function (Ookami) {
  'use strict';
  const { WHISTLE, TEMPO } = Ookami.config;
  const { rules, bot } = Ookami;

  function createFlow({ game, players, touch, clock, stage, hud, pads, sounds, ui, checkpoint }) {
    const rng = Math.random;
    const everyone = players.map((_, i) => i);
    const bots = everyone.filter((i) => players[i].isBot);
    const people = players.map((p) => (p.isBot ? bot.createPersonality(rng) : null));
    const tapping = () => touch.mode === 'tap';
    const nameOf = (i) => players[i].name;
    const names = (list) => list.map(nameOf).join('と');
    const held = (i) => touch.isHeld(players[i].seat);
    const lost = (i) => touch.isLost(players[i].seat);
    const setHeld = (i, down) => touch.set(players[i].seat, down);

    let phase = 'idle'; // idle | call（点呼） | graze（群れが動いている） | court（笛）
    let called = new Set();
    let minds = []; // CPU の頭の中。人の席は null
    let away = players.map(() => false); // 席を外している人。指をおくまで、羊まかせにする
    let endGrazing = null; // 群れを止める。止めた理由を渡す
    let picking = null; // 笛をふいた人が、羊と人を選んでいるところ
    let regroup = false; // 一時停止から戻ったので、指をおきなおしてもらう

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

    /** しばらくしたら自分で消える字幕 */
    let captionId = 0;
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

    // ───────── 各席の表示 ─────────
    function refresh(i) {
      const down = held(i);
      const gone = lost(i) && (phase === 'call' || phase === 'graze');
      pads.setHeld(i, down);
      pads.setLost(i, gone);
      if (phase === 'call') {
        if (gone) pads.say(i, 'おきなおして', 'lost');
        else if (down) pads.say(i, 'OK！', 'ok');
        else pads.say(i, called.has(i) ? (tapping() ? 'タップ！' : '指をおいて') : '', 'call');
      }
      if (phase === 'graze') pads.say(i, gone ? 'おきなおして' : away[i] ? 'おやすみ中' : '', gone ? 'lost' : 'away');
    }
    const refreshAll = () => everyone.forEach(refresh);
    const setPhase = (next) => {
      phase = next;
      refreshAll();
    };

    function onTouchChange(seat, isDown, cause) {
      const i = players.findIndex((p) => p.seat === seat);
      if (i < 0) return;
      if (isDown && cause === 'press') away[i] = false;
      refresh(i);
    }

    /** 途中で「タップ」操作に変わったとき。途切れた指の代わりに、全員が歩いているところから仕切りなおす */
    function onModeChange() {
      for (const { seat, isBot } of players) if (!isBot) touch.preset(seat, true);
      refreshAll();
    }

    /** 一時停止から戻ったとき。止めている間に指をはなした人がいるので、もう一度そろってから動かす */
    function onResume() {
      regroup = phase === 'graze' && !tapping();
    }

    const paintWhistles = (ready) => everyone.forEach((i) => pads.setWhistle(i, game.day.whistles[i], ready));
    const paintPlate = () => hud.setPlate(rules.isLastDay(game) ? 'さいごの日' : `${game.dayIndex + 1}日目`, game.day.flock.length);

    function crownLeader() {
      const best = Math.max(...game.score);
      everyone.forEach((i) => pads.setLeader(i, best > 0 && game.score[i] === best));
    }

    // ───────── 点呼 ─────────
    /** 全員が指をおくまで待つ。笛のあとは、もうおいている人はそのままでよい */
    async function gather(first) {
      regroup = false;
      called = new Set();
      if (first) away = players.map(() => false);
      for (const { seat, isBot } of players) if (!isBot) touch.preset(seat, !first);
      if (first) bots.forEach((i) => setHeld(i, false));
      setPhase('call');
      if (first) hud.caption(tapping() ? '羊の顔を タップ' : '羊の顔に 指をおこう', hint('hold', tapping() ? 'タップで 歩く・止まる' : 'おいている間、自分の羊が歩く'));
      else if (everyone.some((i) => !held(i) && !away[i] && !players[i].isBot)) hud.caption('指を もどして');

      // 1席ずつ順に呼ぶ。全員が同時に触れると iPadOS が入力を打ち切ることがあるので、時間差を作る
      const order = everyone.filter((i) => !held(i) && !away[i]).sort((a, b) => players[a].seat - players[b].seat);
      const calling = (async () => {
        for (const [n, i] of order.entries()) {
          called.add(i);
          pads.setState(i, 'call');
          if (first) sounds.seat(n);
          refresh(i);
          if (players[i].isBot) clock.wait(120 + rng() * 300).then(() => setHeld(i, true));
          await clock.wait(first ? TEMPO.call : TEMPO.call / 2);
        }
      })();

      let waited = 0;
      await until((dt) => {
        waited += dt * 1000;
        const missing = everyone.filter((i) => !held(i) && !away[i]);
        if (missing.length === 0) return true;
        if (waited > TEMPO.skipAfter && missing.length < players.length) {
          ui.offerSkip(names(missing), () => { away = everyone.map((i) => away[i] || !held(i)); });
        }
        return false;
      });
      ui.offerSkip(null);
      await calling;
      setPhase('idle');
      everyone.forEach((i) => pads.setState(i, away[i] ? 'rest' : 'play'));
      clearCaption();
      await clock.wait(first ? 350 : 180);
      rules.settle(game.day, rng);
      sounds.go();
    }

    // ───────── 群れを動かす ─────────
    /** CPU が見て、考えて、指を動かす。笛をふくことにしたら { by, id, target } を返す */
    function think(dt, news) {
      const { day } = game;
      const hands = everyone.map(held);
      for (const i of bots) bot.watch(minds[i], day, hands, news, dt, rng);
      for (const i of bots.slice().sort(() => rng() - 0.5)) {
        const call = bot.chooseWhistle(minds[i], day, dt, rng);
        if (call) return { by: i, ...call };
      }
      for (const i of bots) setHeld(i, bot.chooseFinger(minds[i], day, dt, rng));
      return null;
    }

    /** 起きたことを知らせる。だれのしわざかは、だれにも言わない */
    function report(event) {
      if (event.type === 'bite') {
        sounds.nip();
        const lesson = hint('nip', 'だれかが 羊に かみついた');
        if (lesson) caption('メェッ！', lesson, 'hint', 2600);
      }
      if (event.type === 'gone') {
        stage.vanish(event);
        sounds.vanish();
        paintPlate();
        const lesson = hint('gone', 'オオカミは まだ そばにいる');
        if (lesson) caption('1ひき 消えた！', lesson, 'hint', 2800);
      }
      if (event.type === 'slip') {
        sounds.yelp();
        const lesson = hint('slip', '耳が出た羊は、だれかの オオカミ');
        if (lesson) caption('キャン！', lesson, 'hint', 2800);
      }
      if (event.type === 'burp') {
        sounds.burp();
        stage.belch(event);
        const lesson = hint('burp', '食べすぎると、耳が 出てしまう');
        if (lesson) caption('ゲフッ！', lesson, 'hint', 2800);
      }
    }

    function openHunt() {
      sounds.open();
      paintWhistles(true);
      const lesson = hint('hunt', tapping() ? '目の前に羊がいるとき 止まると、のみこむ' : '目の前に羊がいるとき はなすと、のみこむ');
      caption('がぶり かいきん！', lesson, 'hint', lesson ? 3600 : 1300);
    }

    /** 笛が鳴るか、日がくれるか、指が途切れるまで、群れを動かし続ける */
    function graze() {
      const { day } = game;
      setPhase('graze');
      stage.view.frozen = false;
      if (rules.canBite(day)) paintWhistles(true);
      return new Promise((resolve) => {
        let thinking = 0;
        let news = [];
        const off = clock.onFrame((dt) => {
          const hunting = rules.canBite(day);
          for (let left = dt; left > 1e-6;) {
            const part = Math.min(left, 1 / 30);
            left -= part;
            const steering = everyone.map((i) => (away[i] || lost(i) ? null : held(i)));
            const events = rules.step(game, part, steering, rng);
            news.push(...events);
            events.forEach(report);
          }
          stage.follow();
          if (!hunting && rules.canBite(day)) openHunt();
          if (hunting && day.time > day.search + 16) {
            const lesson = hint('whistle', 'ふえをふいて、羊と人を 指さそう');
            if (lesson) caption('あやしい羊を 見つけたら', lesson, 'hint', 3800);
          }
          if (rules.isDusk(day)) return endGrazing({ type: 'dusk' });
          // ひとりだけ途切れたときは、羊まかせにして続ける。まとめて途切れたら、そろうまで待つ
          if (regroup || everyone.filter(lost).length >= 2) return endGrazing({ type: 'lost' });
          // CPU は、指の動きが羊に伝わったあとの画面を見て考える
          thinking += dt;
          if (thinking * 1000 < TEMPO.think) return undefined;
          const call = think(thinking, news);
          thinking = 0;
          news = [];
          return call && endGrazing({ type: 'whistle', by: call.by, call });
        });
        endGrazing = (why) => {
          off();
          endGrazing = null;
          stage.view.frozen = true;
          paintWhistles(false);
          setPhase('idle');
          resolve(why);
        };
      });
    }

    function onWhistle(i) {
      if (phase === 'graze' && rules.canWhistle(game.day, i)) endGrazing({ type: 'whistle', by: i });
    }

    // ───────── 笛 ─────────
    /** 牧場に触れた。笛の場面なら、いちばん近い羊を選ぶ */
    function onFieldTouch(x, y) {
      if (!picking) return;
      const id = stage.sheepAt(x, y);
      if (id === null || id === picking.id) return;
      picking.id = id;
      stage.select(id);
      sounds.select();
      caption('だれの オオカミ？', 'その人の 顔を さわろう', 'whistle', 2200);
      pads.say(picking.by, 'だれの？', 'whistle');
      pads.askWho(picking.by, (target) => { if (picking) picking.target = target; });
    }

    async function humanPoints(by) {
      picking = { by, id: null, target: null };
      pads.say(by, '羊を えらんで', 'whistle');
      let left = WHISTLE.limit;
      let shown = Infinity;
      await until((dt) => {
        left -= dt;
        const second = Math.ceil(left);
        if (second <= 5 && second > 0 && second !== shown) {
          shown = second;
          sounds.tick();
          pads.say(by, `あと${second}`, 'whistle');
        }
        return picking.target !== null || left <= 0;
      });
      const { id, target } = picking;
      picking = null;
      pads.askWho(by);
      return target === null ? null : { id, target };
    }

    /** CPU は、指をさまよわせてから決める */
    async function botPoints({ id, target }) {
      await clock.wait(700);
      const { flock } = game.day;
      for (let i = 0; i < 2; i++) {
        stage.select(flock[Math.floor(rng() * flock.length)].id);
        sounds.select();
        await clock.wait(320);
      }
      stage.select(id);
      sounds.select();
      await clock.wait(550);
      return { id, target };
    }

    async function judge(by, { id, target }) {
      const who = nameOf(target);
      sounds.aim();
      caption('この羊は…', `${who}？`, 'whistle');
      pads.say(by, '');
      pads.setState(target, 'accused');
      pads.say(target, 'ギクッ', 'accused');
      await stage.aimAt(target);
      await clock.wait(260);
      await stage.bringForward();
      sounds.drumroll(1.1);
      await stage.tremble(1150);

      const result = rules.accuse(game, by, id, target, rng);
      if (result.correct) {
        stage.conceal(result.back);
        sounds.caught();
        caption('見やぶった！', `${who}の オオカミ`, 'good');
        pads.setState(target, 'caught');
        pads.say(target, 'バレた…', 'bad');
        await stage.unmaskHero();
        await stage.release(result.back, (n) => sounds.rescue(n));
        paintPlate();
        pads.setScore(by, game.score[by]);
        pads.pop(by, `+${result.gain}`, 'good');
        await clock.wait(350);
        await stage.scurry();
        caption(`${who}は べつの羊に`, 'ばけなおした…', '');
        await clock.wait(1100);
      } else {
        if (result.wolf) {
          sounds.almost();
          caption('おしい！', `オオカミだけど、${who}じゃない`, 'bad');
        } else {
          sounds.miss();
          caption('はずれ！', 'ただの 羊でした', 'bad');
        }
        pads.say(target, 'ほっ', 'ok');
        await stage.shrug(result.wolf);
        pads.setScore(by, game.score[by]);
        if (result.loss > 0) pads.pop(by, `−${result.loss}`, 'bad');
        await clock.wait(750);
        await stage.stepBack();
      }
      for (const i of bots) bot.learn(minds[i], game.day, result);
      crownLeader();
    }

    async function court(by, call) {
      rules.whistle(game.day, by);
      setPhase('court');
      sounds.whistle();
      paintWhistles(false);
      everyone.forEach((i) => pads.say(i, ''));
      pads.setState(by, 'court');
      pads.say(by, 'ピーッ！', 'whistle');
      // 選んでいる間は羊が見えるように、字幕はすぐに引く
      caption(`${nameOf(by)}の ふえ！`, call ? '' : 'あやしい羊に さわろう', 'whistle', call ? 0 : 2000);
      await stage.openCourt(players[by].color);
      const choice = call ? await botPoints(call) : await humanPoints(by);
      if (choice) await judge(by, choice);
      else {
        caption('時間ぎれ', '', 'bad');
        for (const i of bots) bot.learn(minds[i], game.day, null);
        await clock.wait(1000);
      }
      clearCaption();
      await stage.closeCourt();
      setPhase('idle');
      everyone.forEach((i) => {
        pads.say(i, '');
        pads.setState(i, away[i] ? 'rest' : 'play');
      });
    }

    // ───────── 日ぐれの種あかし ─────────
    async function night() {
      const { day } = game;
      everyone.forEach((i) => {
        pads.say(i, '');
        pads.setState(i, 'idle');
      });
      caption('日が くれた…', '', 'night');
      sounds.dusk();
      sounds.fieldNight(true);
      await Promise.all([stage.nightfall(), clock.wait(1900)]);
      clearCaption();

      const before = game.score.slice();
      const value = rules.pointValue(game);
      const { kept, gains } = rules.endDay(game);
      // 食べた数の少ない人から順に、正体をあらわす
      const order = everyone.slice().sort((a, b) => kept[a] - kept[b] || players[a].seat - players[b].seat);
      await Promise.all(order.map(async (i, n) => {
        await clock.wait(order.slice(0, n).reduce((ms, j) => ms + 780 + Math.min(700, kept[j] * 120), 0));
        sounds.unmask();
        pads.say(i, kept[i] ? `${kept[i]}ひき！` : 'はらぺこ…', kept[i] ? 'good' : 'bad');
        if (kept[i] === 0) sounds.hungry();
        await stage.unmask(i, day.wolves[i], kept[i], (count) => {
          sounds.count(count);
          pads.setScore(i, before[i] + (count + 1) * value);
        });
        pads.setScore(i, game.score[i]);
        if (gains[i] > 0) pads.pop(i, `+${gains[i]}`, 'good');
      }));
      await clock.wait(300);
      sounds.howl();
      crownLeader();
      const top = Math.max(...kept);
      const kings = everyone.filter((i) => kept[i] === top);
      caption(top > 0 ? `${kings.length > 2 ? `${kings.length}人` : names(kings)}が ${top}ひき！` : 'みんな はらぺこ',
        value > 1 && top > 0 ? `最後の日は 1ひき${value}点` : '', 'night');
      await clock.wait(2500);
      clearCaption();
    }

    // ───────── 1日 ─────────
    async function playDay() {
      game.day = null;
      checkpoint(game);
      const day = rules.startDay(game, rng);
      const last = rules.isLastDay(game);
      minds = players.map((_, i) => (people[i] ? bot.createMind(players.length, i, people[i], rng) : null));
      everyone.forEach((i) => {
        pads.setState(i, 'idle');
        pads.say(i, '');
        pads.setScore(i, game.score[i]);
      });
      crownLeader();
      paintWhistles(false);
      sounds.fieldNight(false);
      const opening = stage.dawn(day);
      paintPlate();
      sounds.morning();
      caption(last ? 'さいごの日' : `${game.dayIndex + 1}日目`, last ? '点が ぜんぶ 2倍' : '', last ? 'title last' : 'title');
      await Promise.all([opening, clock.wait(last ? 2600 : 2000)]);
      stage.follow();

      await gather(true);
      const lesson = hint('search', tapping() ? 'タップで止まる。動きが合うのが 自分' : 'はなすと止まる。動きが合うのが 自分');
      caption('自分の羊を さがせ！', lesson, 'search', lesson ? 7000 : 2600);
      for (;;) {
        const why = await graze();
        if (why.type === 'dusk') break;
        clearCaption();
        if (why.type === 'whistle') await court(why.by, why.call);
        await gather(false);
      }
      clearCaption();
      await night();
    }

    // ───────── 結果発表 ─────────
    async function finale() {
      const ranking = rules.ranking(game);
      const winners = ranking.filter((r) => r.rank === 1).map((r) => r.player);
      checkpoint(null);
      everyone.forEach((i) => {
        pads.setState(i, 'idle');
        pads.say(i, '');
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
      caption(`優勝 ${names(winners)}`, `${ranking[0].score}点`, 'win');
      sounds.fanfare();
      await stage.celebrate(winners);
      await clock.wait(2600);
      ui.showResults(ranking, Ookami.awards.giveAwards(game.history, players.map((p) => p.name)));
    }

    return {
      onTouchChange,
      onModeChange,
      onResume,
      onWhistle,
      onFieldTouch,
      async run() {
        while (game.dayIndex < game.days - 1) await playDay();
        await finale();
      },
    };
  }

  Ookami.createFlow = createFlow;
})(globalThis.ShiranpuriOokami = globalThis.ShiranpuriOokami || {});
