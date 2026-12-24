// CPU の判断。人数が足りないときの相手役と、バランス検証（tools/simulate-shiranpuri-ookami.mjs）で同じものを使う。
// ずるはしない：ほかの人がどの羊かは見ず、人と同じ「画面に見えるもの」だけから推理する。
//   ・席のボタン（指をおいているか）と、羊が歩く／止まるのが同時かどうか
//   ・羊が消えた場所のそばにいたか  ・悲鳴をあげて耳が出たか  ・太っていないか
(function (Ookami) {
  'use strict';
  const { WALK, BITE, WHISTLE, DAY } = Ookami.config;
  const { find, wolfOf, girth, ahead, canBite, canWhistle, isBitten, isChewing, timeLeft } = Ookami.rules;

  // 手がかりひとつの重み（対数。足し合わせて「その羊らしさ」にする）
  const CLUE = {
    nearGone: 0.7, // 羊が消えた場所のそばにいた
    liftedThen: 2, // しかも、かみつく音がしたとき、ちょうど指をはなした人がいた
    yelp: 2.6, // 悲鳴をあげたか、ゲップをして、耳が見えた
    denied: -20, // 指さしてはずれた
  };

  // 笛を、日ぐれ近くまで取っておこうとする強さ。みんなが早くに使いきると、そのあとは食べ放題になってしまう
  const PATIENCE = 11;

  // 「指と同時に動きが変わったか」を見たとき
  const GLANCE = {
    muddled: 0.35, // 見まちがえた人が「同時だった」と思いこむ割合
    chance: 0.05, // ただの羊が、たまたま同時に動く割合
  };

  /** 見まちがえる割合（slack）を差し引いた、手がかりの重み。よく見まちがえる人ほど、1回見ただけでは信じない */
  function trust(slack) {
    const ifWolf = slack * GLANCE.muddled + (1 - slack) * 0.97;
    const ifSheep = slack * GLANCE.muddled + (1 - slack) * GLANCE.chance;
    return { together: Math.log(ifWolf / ifSheep), apart: Math.log((1 - ifWolf) / (1 - ifSheep)) };
  }

  const between = ([lo, hi], rng) => lo + (hi - lo) * rng();
  const distance = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
  const add = (table, key, value) => { table[key] = (table[key] ?? 0) + value; };

  /**
   * greed：かみつきたがり、eye：見はりのするどさ（0〜1）、
   * nerve：大きいほど、よく確かめてから笛をふく、slack：動きを見まちがえる割合、
   * blur：羊の大きさの見まちがい（この幅だけ、大きくも小さくも見える）、whim：勘で笛をふいてしまう割合
   */
  function createPersonality(rng) {
    return { greed: 0.6 + rng() * 0.8, eye: 0.3 + rng() * 0.4, nerve: 0.5 + rng() * 0.8, slack: 0.5, blur: 0.2, whim: 0.012 };
  }

  function createMind(players, me, person, rng) {
    return {
      me, person,
      hold: true,
      next: 0.5 + rng(), // 次に指を動かすまで
      lostUntil: 0, // ばけなおした直後は、自分の羊をさがしている
      clues: Array.from({ length: players }, () => ({})), // clues[人][羊] ＝ その人の羊らしさ
      shady: {}, // 羊ごとの「だれかのオオカミらしさ」
      looks: Array.from({ length: 64 }, () => (rng() * 2 - 1) * person.blur), // 羊ごとの、大きさの見まちがい
      watching: (me + 1) % players, // いま指を見はっている人
      watchFor: 0,
      lifted: Array(players).fill(-9), // その人が最後に指をはなした時刻
      seen: null, // ひとつ前の、席のボタンの様子
      plan: null, // 笛をふこうとしているところ
    };
  }

  /** 太っていて、だれかのオオカミらしく見える度合い */
  const plump = (mind, a) => Math.min(5, Math.max(0, girth(a) + mind.looks[a.id % mind.looks.length] - 1.1) * 12);

  /** player の羊がどれか、の見込み。{ id, p } */
  function bestGuess(mind, day, player) {
    const others = day.flock.filter((a) => a.id !== day.wolves[mind.me] && !isBitten(day, a.id));
    const chances = mind.clues.map((clues, i) => {
      if (i === mind.me) return null;
      const weights = others.map((a) => Math.exp((clues[a.id] ?? 0) + (mind.shady[a.id] ?? 0) + plump(mind, a)));
      const total = weights.reduce((x, y) => x + y, 0);
      return weights.map((w) => w / total);
    });
    let best = { id: null, p: 0 };
    others.forEach((a, n) => {
      // オオカミだと分かっても、だれのものかは別の話。ほかの人の羊らしくもあるなら、そのぶん割り引く
      const anyone = chances.reduce((sum, list) => sum + (list ? list[n] : 0), 0);
      const p = chances[player][n] ** 2 / anyone;
      if (p > best.p) best = { id: a.id, p };
    });
    return best;
  }

  /** 見えたことから推理を進める。held は席のボタンの様子、events は step が返した出来事 */
  function watch(mind, day, held, events, dt, rng) {
    const { me, person } = mind;
    const now = day.time;
    held.forEach((down, i) => {
      if (!mind.seen || i === me || mind.seen[i] === down) return;
      if (!down) mind.lifted[i] = now;
      if (i === mind.watching && rng() < person.eye) compare(mind, day, i, Boolean(down), rng);
    });
    mind.seen = held.slice();

    for (const event of events) {
      if (event.type === 'bite' || rng() > 0.4 + person.eye * 0.6) continue; // よそ見をしていた
      if (event.type === 'slip' || event.type === 'burp') add(mind.shady, event.id, CLUE.yelp);
      // ゲップが出るのは、指をはなしてのみこんだ、その瞬間
      if (event.type === 'burp') mind.lifted.forEach((at, i) => { if (i !== me && now - at < 0.3) add(mind.clues[i], event.id, CLUE.liftedThen); });
      if (event.type !== 'gone') continue;
      for (const a of day.flock) {
        if (distance(a, event) > 2.6) continue;
        add(mind.shady, a.id, CLUE.nearGone);
        mind.lifted.forEach((at, i) => { if (i !== me && Math.abs(now - at - BITE.gulp) < 0.3) add(mind.clues[i], a.id, CLUE.liftedThen); });
      }
    }

    mind.watchFor -= dt;
    if (mind.watchFor <= 0) {
      const next = Math.floor(rng() * (held.length - 1));
      mind.watching = next + (next >= me ? 1 : 0);
      mind.watchFor = 5 + rng() * 6;
    }
  }

  /** 見はっている人の指が動いた。目で追っている羊のまわりで、同時に動きが変わったものはいるか */
  function compare(mind, day, player, down, rng) {
    const guess = bestGuess(mind, day, player);
    const center = guess.p > 0.22 ? find(day, guess.id) : day.flock[Math.floor(rng() * day.flock.length)];
    const weight = trust(mind.person.slack);
    const inSight = day.flock.slice().sort((a, b) => distance(a, center) - distance(b, center)).slice(0, 4); // 一度に目で追えるのは4匹くらい
    for (const a of inSight) {
      const together = a.walking === down && day.time - a.since < 0.2;
      const looked = rng() < mind.person.slack ? rng() < GLANCE.muddled : together; // ときどき見まちがえる
      add(mind.clues[player], a.id, looked ? weight.together : weight.apart);
    }
  }

  /** 指をどうするか。自分の羊は、はじめのさがす時間で見つけたものとする */
  function chooseFinger(mind, day, dt, rng) {
    const { person } = mind;
    const searching = !canBite(day) || day.time < mind.lostUntil;
    const wolf = wolfOf(day, mind.me);
    mind.next -= dt;
    if (!mind.hold) {
      if (mind.next <= 0) {
        mind.hold = true;
        mind.next = between(WALK.walkFor, rng);
      }
      return mind.hold;
    }
    const prey = !searching && !isChewing(day, mind.me) ? ahead(day, wolf) : null;
    if (prey) {
      // まわりに仲間が多いほど、かみつきやすい。太ってきたら用心し、ゲップが出る数からはもっと用心する
      const cover = Math.min(1, day.flock.filter((a) => distance(a, wolf) < 3).length / 5);
      const careful = wolf.full + 1 >= BITE.burp ? 0.35 : 1 - wolf.full * 0.09;
      const urge = 0.6 * person.greed * cover * careful;
      if (rng() < urge * dt) {
        mind.hold = false;
        mind.next = 0.3 + rng() * 0.9;
      } else mind.next = Math.max(mind.next, 0.25);
    } else if (mind.next <= 0) {
      mind.hold = false;
      mind.next = searching ? 0.3 + rng() * 0.8 : between(WALK.grazeFor, rng); // さがしている間は、せわしない
    }
    return mind.hold;
  }

  /** いま target を指さしたときの損得の見込み。太っているほど、当てたときの点が大きい */
  function prospect(mind, day, target) {
    const { id, p } = bestGuess(mind, day, target);
    if (id === null) return { target, id, worth: -Infinity };
    const swallowed = Math.max(0, (girth(find(day, id)) - 1) / BITE.fat);
    const robbed = swallowed / (mind.clues.length - 1); // 相手の点をへらすのも、少しは得
    return { target, id, worth: p * (WHISTLE.bonus + swallowed + robbed) - (1 - p) * WHISTLE.lie };
  }

  /**
   * 笛をふくなら { id, target }。早いうちは太るのを待ち、日ぐれが近づくほど思いきる。
   * ときどき、勘だけでふいてしまうこともある。思いついてから少し迷う
   */
  function chooseWhistle(mind, day, dt, rng) {
    const { me, person, plan } = mind;
    if (plan) {
      plan.wait -= dt;
      if (plan.wait > 0) return null;
      mind.plan = null;
      const { id, worth } = prospect(mind, day, plan.target);
      return canWhistle(day, me) && worth > plan.need ? { id, target: plan.target } : null;
    }
    if (!canWhistle(day, me) || day.time % 0.5 > dt) return null; // 考えるのは 0.5 秒ごと
    const need = rng() < person.whim ? -1.5 : person.nerve * (0.4 + PATIENCE * (timeLeft(day) / DAY.length));
    const [first] = [...mind.clues.keys()].filter((target) => target !== me)
      .map((target) => prospect(mind, day, target)).sort((x, y) => y.worth - x.worth);
    if (first.worth > need) mind.plan = { target: first.target, need, wait: 0.5 + rng() * 1.8 };
    return null;
  }

  /** だれかの指さしの結果を見て、推理を直す。笛のあとは全員が歩きだすところから */
  function learn(mind, day, court) {
    if (court) {
      const { target, id, correct, wolf } = court;
      if (correct && target === mind.me) mind.lostUntil = day.time + 6;
      if (correct) mind.clues[target] = {};
      else {
        add(mind.clues[target], id, CLUE.denied);
        add(mind.shady, id, wolf ? CLUE.yelp : CLUE.denied);
      }
    }
    mind.plan = null;
    mind.seen = null;
    mind.hold = true;
    mind.next = 0.5 + Math.abs(mind.next);
  }

  Ookami.bot = { createPersonality, createMind, watch, chooseFinger, chooseWhistle, learn, bestGuess };
})(globalThis.ShiranpuriOokami = globalThis.ShiranpuriOokami || {});
