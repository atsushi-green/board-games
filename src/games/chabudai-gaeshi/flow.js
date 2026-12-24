// 進行役。ルール（rules）・舞台（stage）・お盆とお膳（trays）・手（moves）・表示（hud）・音（sounds）をつなぎ、
// 「渡す → 置く（か、返す）」を、台がひっくり返るまでくり返す。
(function (Gaeshi) {
  'use strict';
  const { DISHES, TEMPO } = Gaeshi.config;
  const { rules, bot, weightDots } = Gaeshi;

  const IDLE = 9000; // これだけ動きがなければ、運び方の点線を見せる
  const percent = (risk) => `${Math.max(1, Math.round(risk * 100))}%`;

  function createFlow({ game, players, level, clock, stage, trays, moves, hud, sounds, getLayout, setMeal, showResults, checkpoint }) {
    const rng = Math.random;
    const minds = players.map((player) => (player.isBot ? bot.createPersonality(level, rng) : null));
    const spots = () => getLayout().people;

    // 出来事が初めて起きたときだけ、短い説明を添える
    const told = new Set();
    function first(id) {
      if (told.has(id)) return false;
      told.add(id);
      return true;
    }

    /** 台にのっている料理に、絵の向きを足す。置いた人から見て正しい向きにする */
    const withTurn = (dish, i) => ({ ...dish, turn: dish.by === null ? 1.9 * (i + 1) : spots()[dish.by].turn });

    /** 運び方を点線で見せる。初めての人にはすぐ、慣れた人には手が止まったときだけ */
    function teach(id, from, to) {
      let left = first(`guide:${id}`) ? 700 : IDLE;
      let shown = false;
      const off = clock.onFrame((dt) => {
        left -= dt * 1000;
        if (left > 0 || shown) return;
        shown = true;
        stage.setGuide(from, to);
      });
      return {
        again() {
          left = 350;
          shown = false;
        },
        stop() {
          off();
          stage.setGuide(null);
        },
      };
    }

    // ───────── 渡す ─────────

    async function giveTurn() {
      const { table } = game;
      const me = table.turn;
      const rival = rules.other(me);
      checkpoint(game);
      hud.setTurn(me);
      hud.say(rival, minds[me] ? '考え中…' : 'なにが来る？');
      hud.say(me, 'どれを渡す？', first(`give${me}`) ? '相手のお膳へ運ぼう' : '');
      sounds.slide();
      await trays.moveTo(me);

      let choice;
      if (minds[me]) {
        await clock.wait(550 + rng() * 750);
        const index = bot.chooseGift(game, minds[me], rng);
        choice = { index, item: trays.take(index) };
        sounds.pick(choice.item.kind);
      } else {
        const lesson = teach('give', () => trays.slotAt(1), () => spots()[rival].plate);
        choice = await moves.gift(me, lesson.again);
        lesson.stop();
      }
      const kind = rules.give(game, choice.index, rng);
      hud.say(me, '');
      hud.say(rival, '');
      await trays.receive(rival, choice.item, minds[me] ? 640 : 220, minds[me] ? 0.3 : 0);
      sounds.give(kind);
      trays.refill(choice.index, table.choices[choice.index]); // 待たずに、つぎへ進む
    }

    // ───────── 置く ─────────

    async function placeTurn() {
      const { table } = game;
      const me = table.turn;
      const rival = rules.other(me);
      const kind = table.hand;
      const stakes = rules.stakes(table);
      const open = stage.showZones(table, kind);
      const { safest } = bot.outlook(rules.chart(table, 41), kind);
      checkpoint(game);
      hud.setTurn(me);

      const dish = [DISHES[kind].name, weightDots(kind)];
      const losing = game.score[rival] + stakes.flip >= game.target;
      if (!open) hud.say(me, dish, '置く所がない！', '…返すしかない');
      else if (safest === 0 && first(`place${me}`)) hud.say(me, dish, '白い所は 絶対に安全', '赤い所は 返るかも');
      else if (safest > 0 && first(`danger${me}`)) hud.say(me, dish, '安全な所がない！', 'ふちをはじくと 返せる');
      else hud.say(me, dish, losing ? '返すと、負け！' : `返すと 相手に${stakes.flip}点`, `事故なら 相手に${stakes.accident}点`);
      hud.say(rival, '相手の番', `返したら +${stakes.flip}点`, `事故なら +${stakes.accident}点`);

      let answer;
      if (minds[me]) answer = await botServes(me);
      else {
        hud.showGrip(me, stakes.flip, safest > 0.25);
        const goal = easiestSpot(table, kind);
        const lesson = goal && teach('place', () => spots()[me].plate, () => stage.screenOf(goal.x, goal.y));
        answer = await moves.serve(me, table, lesson ? lesson.again : () => {});
        lesson?.stop();
      }
      stage.hideZones();
      hud.hideGrip();
      if (answer.flip) {
        const { x, y } = globalThis.Chabudai.seats.toScreen({ x: 0, y: 0, angle: spots()[me].angle }, 0, -1);
        return { end: rules.flip(game), dir: { x, y } };
      }

      trays.release();
      const { risk, end } = rules.place(game, answer.spot.x, answer.spot.y, rng);
      hud.showRisk(null);
      await stage.drop(answer.item, answer.spot);
      sounds.place(kind);
      if (risk === 0) {
        if (first('safe')) sounds.safe();
        await clock.wait(TEMPO.settle);
        return { end: null };
      }

      // 赤い所に置いた。返るかどうかは、ぐらぐらの最後まで分からない
      hud.say(me, '');
      hud.say(rival, '');
      hud.caption('ぐらぐら…', `きけん度 ${percent(risk)}`, 'teeter');
      const ms = TEMPO.teeterMin + (TEMPO.teeterMax - TEMPO.teeterMin) * Math.min(1, risk * 1.6) + rng() * 250;
      sounds.teeter(ms);
      await stage.teeter(ms, risk);
      if (!end) {
        hud.caption(risk >= 0.4 ? 'たえた！！' : 'セーフ！', '', 'safe');
        sounds.relief();
        await stage.calm();
        await clock.wait(380);
        hud.clearCaption();
      }
      return { end, dir: null };
    }

    /** お手本の点線の先。安全な場所の中で、お皿からいちばん離れている所 */
    function easiestSpot(table, kind) {
      const map = rules.chart(table, 31);
      const risks = rules.risksOn(map, kind);
      let best = null;
      risks.forEach((risk, i) => {
        if (Number.isNaN(risk)) return;
        const score = Math.min(0.4, map.gap[i]) - risk * 4;
        if (!best || score > best.score) best = { x: map.cells.x[i], y: map.cells.y[i], score };
      });
      return best;
    }

    /** CPU が、料理を手にとって置く（か、台を返す）ところを見せる */
    async function botServes(me) {
      const { table } = game;
      await clock.wait(650 + rng() * 700);
      const spot = bot.choosePlace(game, minds[me], rng);
      if (!spot) {
        const { x, y } = globalThis.Chabudai.seats.toScreen({ x: 0, y: 0, angle: spots()[me].angle }, 0, -1);
        hud.showGrip(me, rules.stakes(table).flip, true);
        await clock.wait(350);
        await clock.tween(620, (k) => {
          stage.setHold(x, y, 0.44 * k);
          hud.pullGrip(me, k);
          sounds.creak(k);
        });
        return { flip: true };
      }
      const item = trays.hand;
      sounds.pick(item.kind);
      const to = stage.screenOf(spot.x, spot.y);
      // 少し手前でためらってから、置く場所を決める
      const pause = stage.screenOf(spot.x * 0.82 + (rng() - 0.5) * 0.25, spot.y * 0.82 + (rng() - 0.5) * 0.25);
      await stage.carry(item, { ...pause, z: 0.2 }, 520, { arc: 0.1 });
      stage.setPreview({ kind: item.kind, ...spot });
      await stage.carry(item, { ...to, z: 0.2 }, 380);
      const risk = rules.riskAt(table, item.kind, spot.x, spot.y);
      hud.showRisk({ person: me, item, risk });
      await clock.wait(risk > 0 ? 620 : 260);
      return { item, spot };
    }

    // ───────── 返ったあと ─────────

    async function showEnd({ how, winner, plates, points }, dir) {
      hud.clearCaption();
      hud.setTurn(null);
      hud.say(0, '');
      hud.say(1, '');
      sounds.flip();
      const tumbling = stage.flip(dir, sounds.crash);
      trays.hide();
      await clock.wait(420);
      hud.caption(how === 'flip' ? 'ちゃぶ台返し！' : 'がっしゃーん！', '', 'crash');
      await tumbling;
      sounds.spinDown();
      await clock.wait(500);
      hud.caption(`${players[winner].name}に ${points}点`, how === 'flip' ? `お皿 ${plates}枚` : `お皿 ${plates}枚 ×${points / plates}（事故）`, 'points');
      hud.pop(winner, `+${points}`);
      await hud.countUp(winner, game.score[winner], clock, sounds.point);
      await clock.wait(TEMPO.aftermath);
      hud.clearCaption();
    }

    async function openMeal(quiet) {
      const table = rules.startMeal(game, rng);
      const meal = rules.mealOf(game.round);
      setMeal(meal.id);
      sounds.meal(meal.id);
      hud.caption(meal.name, meal.note, 'title');
      if (quiet) stage.restore([]); // はじめは、部屋のちゃぶ台がそのまま使われる
      else {
        await clock.wait(350);
        await stage.open();
        sounds.tableLand();
      }
      await clock.wait(quiet ? TEMPO.title : TEMPO.title * 0.6);
      hud.clearCaption();
      await stage.serve(table.dishes.map(withTurn), sounds.place);
      await trays.fill(table.choices, table.turn);
    }

    /** 「つづきから」。食卓の途中なら、その場面をそのまま出す */
    async function reopen() {
      const { table } = game;
      setMeal(rules.mealOf(game.round).id);
      stage.restore(table.dishes.map(withTurn));
      await trays.fill(table.choices, table.phase === 'give' ? table.turn : rules.other(table.turn), true);
      if (table.phase !== 'place') return;
      const { plate, turn } = spots()[table.turn];
      trays.receive(table.turn, stage.add(table.hand, { ...plate, turn }), 1);
    }

    async function finale() {
      const winner = game.score[0] >= game.target ? 0 : 1;
      const loser = rules.other(winner);
      checkpoint(null);
      hud.caption('ごちそうさま！', '', 'title');
      sounds.drumroll();
      await clock.wait(1500);
      hud.setWinner(winner);
      hud.caption(`${players[winner].name}の勝ち！`, `${game.score[winner]}点 対 ${game.score[loser]}点`, 'win');
      hud.say(winner, 'おそまつさま！');
      hud.say(loser, 'おかわり、いく？');
      sounds.fanfare();
      stage.celebrate(players[winner].color);
      await clock.wait(3600);
      showResults([winner, loser], Gaeshi.awards.giveAwards(game.history));
    }

    return {
      async run() {
        hud.setGoal(game.target);
        game.score.forEach((score, i) => hud.setScore(i, score));
        if (game.table) await reopen();
        while (!rules.isOver(game)) {
          if (!game.table) {
            checkpoint(game);
            await openMeal(game.round < 0);
          }
          let result = { end: null };
          while (!result.end) {
            if (game.table.phase === 'give') await giveTurn();
            else result = await placeTurn();
          }
          await showEnd(result.end, result.dir);
          if (!rules.isOver(game)) await stage.clear();
        }
        await finale();
      },
    };
  }

  Gaeshi.createFlow = createFlow;
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
