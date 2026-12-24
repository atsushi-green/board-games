// 進行役。ルール（rules）・演出（stage）・表示（hud / pads）・音（sounds）・指（touch）をつなぎ、
// 点呼 → 1段もぐる → カウント → 浮上やエサの処理 → … を最後まで回す。
(function (Diver) {
  'use strict';
  const { AREAS, MONSTERS, PEARL_VALUE, TEMPO } = Diver.config;
  const { rules, bot } = Diver;

  const MONSTER_NAME = Object.fromEntries(MONSTERS.map((m) => [m.id, m.name]));
  const SKIP_AFTER = 8000; // 点呼でこれだけ待っても来ない人がいたら、抜きで始めるボタンを出す
  const percent = (risk) => `${Math.round(risk * 100)}%`;

  function createFlow({ game, players, countdownSeconds, touch, clock, stage, setArea, hud, pads, sounds, ui, checkpoint }) {
    const rng = Math.random;
    const everyone = players.map((_, i) => i);
    const personalities = players.map((p) => (p.isBot ? bot.createPersonality(rng) : null));
    const tapping = () => touch.mode === 'tap';
    const names = (list) => list.map((i) => players[i].name).join('と');
    const held = (i) => touch.isHeld(players[i].seat);
    const lost = (i) => touch.isLost(players[i].seat);

    let phase = 'idle'; // idle | call（点呼） | decide（カウント中）
    let called = new Set();
    let coins = 0;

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

    // ───────── 各席の表示 ─────────
    function refresh(i) {
      const down = held(i);
      const gone = lost(i) && phase !== 'idle';
      pads.setHeld(i, down);
      pads.setLost(i, gone);
      if (phase === 'call') {
        if (!called.has(i)) pads.say(i, '');
        else if (gone) pads.say(i, 'おきなおして', 'lost');
        else pads.say(i, down ? 'OK！' : tapping() ? 'タップ！' : '指をおいて', down ? 'dive' : 'call');
      }
      if (phase === 'decide') {
        if (gone) pads.say(i, 'おきなおして', 'lost');
        else if (game.dive.diving[i]) pads.say(i, down ? 'もぐる' : 'あがる', down ? 'dive' : 'up');
        else if (rules.canBait(game, i)) pads.say(i, down ? 'エサ用意！' : 'エサをまく？', down ? 'bait' : 'offer');
        else pads.say(i, '');
        const baiting = everyone.filter((j) => held(j) && rules.canBait(game, j)).length;
        hud.update({ ghost: baiting ? rules.risk(game, baiting) : 0 });
      }
    }
    const refreshAll = () => everyone.forEach(refresh);
    const setPhase = (next) => { phase = next; refreshAll(); };

    function onTouchChange(seat, isDown, cause) {
      const i = players.findIndex((p) => p.seat === seat);
      if (i < 0) return;
      if (isDown && cause === 'press') stage.ripple(...ui.floatPosition(i));
      refresh(i);
    }

    /** 途中で「タップ」操作に変わったとき。途切れた指の代わりに、その場面のはじめの状態から仕切りなおす */
    function onModeChange() {
      for (const i of everyone) {
        if (!players[i].isBot) touch.preset(players[i].seat, phase === 'decide' && game.dive.diving[i]);
      }
      if (phase === 'call') hud.caption('うき輪をタップ', '準備ができた人から');
      refreshAll();
    }

    function syncHud() {
      const { dive } = game;
      hud.update({
        depth: dive.depth, risk: rules.risk(game), leftover: dive.leftover,
        hidden: Boolean(rules.currentArea(game).hideRisk), ghost: 0,
      });
    }

    function crownLeader() {
      const best = Math.max(...game.bank);
      everyone.forEach((i) => pads.setLeader(i, best > 0 && game.bank[i] === best));
    }

    // ───────── CPU ─────────
    async function botPresses(i, delay, down) {
      await clock.wait(delay);
      if (phase !== 'idle') touch.set(players[i].seat, down);
    }

    /** カウントの終わりぎわに決める。ときどき、離すふりのフェイントも入れる */
    function planBots(ms) {
      for (const i of everyone) {
        if (!players[i].isBot) continue;
        const { seat } = players[i];
        const person = personalities[i];
        const last = Math.max(200, ms - 90 - rng() * 380);
        if (game.dive.diving[i]) {
          touch.set(seat, true);
          if (rng() < 0.18) {
            const feint = ms * (0.25 + rng() * 0.3);
            botPresses(i, feint, false);
            botPresses(i, feint + 500, true);
          }
          clock.wait(last).then(() => {
            if (phase === 'decide') touch.set(seat, bot.wantsToDive(game, i, person, rng));
          });
        } else {
          touch.set(seat, false);
          clock.wait(last).then(() => {
            if (phase === 'decide') touch.set(seat, bot.wantsToBait(game, i, person, rng));
          });
        }
      }
    }

    // ───────── 点呼 ─────────
    /** 全員が指を置くまで待つ。返り値は、席ごとに「参加しているか」 */
    async function rollCall() {
      called = new Set();
      for (const p of players) touch.preset(p.seat, false);
      for (const i of everyone) if (players[i].isBot) touch.set(players[i].seat, false);
      setPhase('call');
      hud.caption(tapping() ? 'うき輪をタップ' : 'うき輪に指をおこう', hint('hold', tapping() ? '準備ができた人から' : 'おいている間、もぐり続ける'));

      // 1席ずつ順に呼ぶ。全員が同時に触れると iPadOS が入力を打ち切ることがあるので、時間差を作る
      const order = everyone.slice().sort((a, b) => players[a].seat - players[b].seat);
      (async () => {
        for (const [n, i] of order.entries()) {
          if (phase !== 'call') return;
          called.add(i);
          pads.setState(i, 'call');
          sounds.seat(n);
          refresh(i);
          if (players[i].isBot) botPresses(i, 150 + rng() * 350, true);
          await clock.wait(330);
        }
      })();

      let waited = 0;
      let skipped = false;
      await until((dt) => {
        waited += dt * 1000;
        const missing = everyone.filter((i) => !held(i));
        if (called.size === players.length && missing.length === 0) return true;
        if (waited > SKIP_AFTER && missing.length > 0 && missing.length < players.length) {
          ui.offerSkip(names(missing), () => { skipped = true; });
        }
        return skipped;
      });
      ui.offerSkip(null);
      const present = everyone.map((i) => held(i));
      if (!present.some(Boolean)) return rollCall();
      setPhase('idle');
      return present;
    }

    // ───────── カウント ─────────
    /** 0 になった瞬間に、押していたかどうかを席ごとに返す */
    async function countdown() {
      const area = rules.currentArea(game);
      let seconds = Math.min(countdownSeconds, area.countdown ?? Infinity);
      const lesson = hint('decide', tapping() ? '0までにタップした人は浮上' : '0のとき指をはなしていた人は浮上');
      if (lesson) seconds = Math.max(seconds, TEMPO.firstCountdown);
      const total = seconds * 1000;

      for (const i of everyone) touch.preset(players[i].seat, game.dive.diving[i]);
      setPhase('decide');
      planBots(total);
      const baitLesson = everyone.some((i) => rules.canBait(game, i))
        ? hint('bait', '船の上の人は、0で押しているとエサをまける') : '';
      hud.caption(lesson || baitLesson ? 'どうする？' : '', lesson || baitLesson);

      let left = total;
      let patience = TEMPO.refingerLimit;
      let shown = Infinity;
      await until((dt) => {
        // OS に指の入力を打ち切られた人がいたら、置きなおすまで時計を止めて待つ
        if (everyone.some(lost) && patience > 0) {
          patience -= dt * 1000;
          return false;
        }
        left -= dt * 1000;
        stage.view.countdown = { left: Math.max(0, left / total), urgent: left <= 2000 };
        const second = Math.ceil(left / 1000);
        if (second !== shown && second > 0 && second <= Math.max(5, seconds)) {
          shown = second;
          sounds.tick(second);
          if (second <= 3) hud.caption(String(second), '', 'count');
        }
        return left <= 0;
      });
      const answer = everyone.map(held);
      setPhase('idle');
      stage.view.countdown = null;
      hud.caption('せーの！', '', 'count');
      sounds.lock();
      for (const i of everyone) {
        if (game.dive.diving[i]) pads.say(i, answer[i] ? 'もぐる！' : 'あがる！', answer[i] ? 'dive' : 'up');
        else pads.say(i, '');
      }
      await clock.wait(TEMPO.lockHold);
      return answer;
    }

    // ───────── 出てきたもの ─────────
    const reveal = {
      async treasure({ amount, share, rest, who }) {
        const { gemValue } = game.dive;
        const golden = gemValue > 1;
        const parts = [];
        if (golden) parts.push(`1こ${gemValue}点`);
        if (who.length === 1) parts.push('ぜんぶ ひとりじめ');
        else if (share === 0) parts.push('割り切れず、海に残る');
        else parts.push(`${who.length}人で${share}こずつ${rest ? `、${rest}こ残る` : ''}`);
        hud.caption(`${golden ? '金の宝石' : 'お宝'} ${amount}こ`, parts.join('・'));
        sounds.treasure(amount);
        for (const i of who) stage.setBag(i, game.dive.carry[i] - share);
        await stage.showTreasure(amount, golden);
        await stage.split(who, share, rest, (i, value) => {
          pads.setCarry(i, (game.dive.carry[i] - share + value) * gemValue);
          sounds.coin(coins++);
        });
        for (const i of who) pads.setCarry(i, game.dive.carry[i] * gemValue);
      },
      async pearl() {
        hud.caption('人魚の真珠！', `ひとりだけで浮上すると ${PEARL_VALUE * game.dive.gemValue}点`);
        sounds.pearl();
        await stage.showPearl();
      },
      async shadow({ monster }) {
        hud.caption(`${MONSTER_NAME[monster]}の影…`, 'もう一度出たら、おそわれる', 'eerie');
        sounds.shadow();
        await stage.showShadow(monster);
      },
    };

    async function showAttack({ monster, victims, lost: losses }) {
      hud.clearCaption();
      sounds.hush();
      const { baiters, depth } = game.dive;
      const culprits = baiters.filter((b) => b.depth === depth - 1).flatMap((b) => b.who);
      await stage.attackBy(monster, victims, {
        onHit() {
          sounds.bite(monster);
          const all = victims.length === players.length;
          hud.caption(all ? '全滅！' : `${MONSTER_NAME[monster]}だ！`, culprits.length
            ? `${names(culprits)}のエサにつられてきた`
            : `${victims.length === 1 ? names(victims) : `${victims.length}人`}は宝を落とした`, 'danger');
          victims.forEach((i, n) => {
            pads.setState(i, 'down');
            pads.say(i, 'やられた…', 'lost');
            pads.setCarry(i, 0);
            pads.pop(i, losses[n] > 0 ? `−${losses[n]}` : '', 'bad');
          });
        },
      });
      sounds.sink();
      hud.update({ risk: 0, ghost: 0 });
      await clock.wait(900);
    }

    async function showDecision({ surfaced, staying, gains, share, solo, pearls, baiters }) {
      if (surfaced.length > 0) {
        hud.caption(solo ? `${names(surfaced)}、ひとりで浮上！` : `${surfaced.length}人 浮上！`,
          share > 0 ? `のこり宝も ${share}こ${solo ? '' : 'ずつ'}` : '', 'up');
        sounds.surface(solo);
        surfaced.forEach((i) => pads.setState(i, 'rise'));
        hud.update({ leftover: game.dive.leftover });
        await stage.surface(surfaced, { share, pearls, solo }, (i) => {
          pads.setState(i, 'boat');
          pads.say(i, '');
          pads.setCarry(i, 0);
          pads.setBank(i, game.bank[i]);
          pads.pop(i, `+${gains[surfaced.indexOf(i)]}`, 'good');
        });
        await clock.wait(250);
      } else {
        hud.caption(staying.length > 1 ? '全員もぐる！' : 'まだ、もぐる！');
        await clock.wait(550);
      }
      for (const i of staying) pads.say(i, '');

      if (baiters.length > 0) {
        const area = rules.currentArea(game);
        hud.caption(`${names(baiters)}、エサ投入！`, area.hideRisk
          ? 'つぎの1段だけ、きけん度アップ'
          : `きけん度 ${percent(rules.risk(game, 0))} → ${percent(rules.risk(game))}`, 'danger');
        sounds.bait();
        await stage.throwBait(baiters, () => hud.update({ risk: rules.risk(game) }));
        await clock.wait(850);
      }
    }

    // ───────── 1回の潜水 ─────────
    async function playDive() {
      const index = game.diveIndex + 1;
      const area = AREAS[game.areas[index]];
      const last = index === game.areas.length - 1;
      checkpoint(game);
      stage.reset();
      setArea(game.areas[index]);
      hud.update({ depth: 0, risk: 0, leftover: 0, hidden: Boolean(area.hideRisk), ghost: 0 });
      everyone.forEach((i) => {
        pads.setState(i, 'wait');
        pads.setCarry(i, 0);
        pads.setBank(i, game.bank[i]);
        pads.say(i, '');
      });
      crownLeader();
      sounds.seaDepth(0);
      hud.caption(last ? area.name : `${index + 1}回目　${area.name}`, area.note, last ? 'title last' : 'title');
      await Promise.all([stage.toSurface(), clock.wait(last ? 2600 : 2100)]);

      const present = await rollCall();
      rules.startDive(game, present);
      everyone.forEach((i) => {
        pads.setState(i, present[i] ? 'dive' : 'boat');
        pads.say(i, '');
      });
      hud.caption('どぼん！');
      await stage.jumpIn(rules.divers(game), (n) => sounds.splash(0, n ? 0.12 : 0.24));

      for (;;) {
        hud.clearCaption();
        sounds.descend();
        sounds.seaDepth(game.dive.depth + 1);
        for (const i of rules.divers(game)) stage.setMood(i, 'calm');
        await stage.descend();
        const riskBefore = rules.risk(game);
        const baited = game.dive.baited > 0;
        const event = rules.descend(game, rng);
        hud.update({ depth: game.dive.depth });
        if (event.type === 'attack') {
          await showAttack(event);
          break;
        }
        await reveal[event.type](event);
        if (baited || riskBefore >= 0.4) sounds.phew();
        syncHud();
        const answer = await countdown();
        const result = rules.decide(game, answer);
        await showDecision(result);
        if (rules.isDiveOver(game)) break;
      }

      rules.finishDive(game);
      crownLeader();
      const safe = everyone.filter((i) => present[i] && game.dive.exitWith[i] !== null);
      if (safe.length === present.filter(Boolean).length) hud.caption('全員ぶじに帰還');
      else if (safe.length > 0) hud.caption(`${names(safe)}は、ぶじ`);
      await clock.wait(1500);
    }

    // ───────── 結果発表 ─────────
    async function finale() {
      const ranking = rules.ranking(game);
      const winners = ranking.filter((r) => r.rank === 1).map((r) => r.player);
      checkpoint(null);
      everyone.forEach((i) => {
        pads.setState(i, 'wait');
        pads.setLeader(i, false);
      });
      hud.caption('結果はっぴょう', '', 'title');
      hud.update({ depth: 0, risk: 0, leftover: 0, hidden: false, ghost: 0 });
      await stage.toSurface();
      sounds.drumroll();
      await clock.wait(1500);
      for (const rank of [...new Set(ranking.map((r) => r.rank))].reverse()) {
        const group = ranking.filter((r) => r.rank === rank);
        for (const { player } of group) {
          pads.say(player, `${rank}位`, rank === 1 ? 'win' : 'rank');
          pads.setState(player, rank === 1 ? 'win' : 'rest');
        }
        sounds.rank(players.length - rank);
        await clock.wait(rank === 2 ? 900 : 560);
      }
      winners.forEach((i) => pads.setLeader(i, true));
      hud.caption(`優勝 ${names(winners)}`, `${ranking[0].score}点`, 'win');
      sounds.fanfare();
      await stage.celebrate(winners);
      await clock.wait(2600);
      ui.showResults(ranking, Diver.awards.giveAwards(game.history, players.map((p) => p.name)));
    }

    return {
      onTouchChange,
      onModeChange,
      async run() {
        while (game.diveIndex < game.areas.length - 1) await playDive();
        await finale();
      },
    };
  }

  Diver.createFlow = createFlow;
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
