// CPU の考え方。いくつかのねらいを頭の中ですべらせてみて、いちばん得になりそうなものを選ぶ。
// 見えるのは人と同じで、いまの氷と、みんなが見せている矢印だけ。ほんとうのねらいは知らない。
(function (Penguin) {
  'use strict';
  const { FLOE, POINTS } = Penguin.config;
  const { rules } = Penguin;

  const DT = 1 / 32; // 頭の中では、少し粗くすべらせる
  const TAU = Math.PI * 2;

  // ways: くらべる向きの数、scenes: ほかの人の動きを何通り思いうかべるか、
  // blur: 手元のくるい（向きはラジアン、強さはいっぱいを1とする）、
  // late: ふぶきの間に、みんなの矢印を見て考えなおす割合
  const LEVELS = {
    easy: { ways: 10, pulls: [0.55, 0.95], scenes: 1, blur: [0.32, 0.16], late: 0.1 },
    normal: { ways: 16, pulls: [0.4, 0.68, 1], scenes: 3, blur: [0.12, 0.08], late: 0.45 },
    hard: { ways: 24, pulls: [0.36, 0.58, 0.8, 1], scenes: 5, blur: [0.04, 0.03], late: 0.9 },
  };

  /** 性格。nerve＝落としにいく気持ち、fear＝落ちたくない気持ち、liar＝矢印でだます割合、trust＝矢印を信じる割合 */
  function createPersonality(level, rng) {
    return {
      ...LEVELS[level], nerve: 0.8 + rng() * 0.6, fear: 0.7 + rng() * 0.6, liar: 0.15 + rng() * 0.5, trust: 0.5 + rng() * 0.4,
    };
  }

  const polar = (angle, pull) => ({ x: Math.cos(angle) * pull, y: Math.sin(angle) * pull });
  const wobble = (rng) => (rng() + rng() + rng()) * (2 / 3) - 1; // だいたい 0 のまわりの、-1〜1

  /** 手元のくるい */
  function blurred({ x, y }, [turn, pull], rng) {
    const length = Math.hypot(x, y);
    if (length === 0) return rules.STAY;
    return polar(Math.atan2(y, x) + wobble(rng) * turn * 1.7, Math.min(1, Math.max(0.24, length + wobble(rng) * pull * 1.7)));
  }

  /** ほかの人のねらいを想像する。矢印を信じるか、ありそうな動きを考える */
  function imagine(floe, player, shown, trust, rng) {
    if (shown && rng() < trust) return blurred(shown, [0.1, 0.06], rng);
    if (rng() < 0.12) return rules.STAY;
    const mine = floe.birds.filter((b) => b.player === player && !b.sea);
    if (mine.length === 0 || rng() < 0.4) return polar(rng() * TAU, 0.4 + rng() * 0.6);
    // どれか1羽を、真ん中か、ほかの人のペンギンへ向ける
    const from = mine[Math.floor(rng() * mine.length)];
    const rivals = floe.birds.filter((b) => b.player !== player && !b.sea);
    const to = rng() < 0.4 || rivals.length === 0 ? rules.heart(rules.iceOf(floe), floe.turn) : rivals[Math.floor(rng() * rivals.length)];
    return polar(Math.atan2(to.y - from.y, to.x - from.x), 0.4 + rng() * 0.6);
  }

  /** そのねらいですべったあとの、自分にとってのよさ。点の差に、氷の上の居場所のよさを足したもの */
  function appraise(floe, me, aims, players, { nerve, fear }) {
    const slide = rules.createSlide(floe, aims);
    while (rules.step(slide, DT));
    const { ice, turn, mode, x, y, by, owner } = slide;
    const last = turn === rules.TURNS;
    const place = last ? POINTS.stay : 0.35 + 0.1 * turn; // 氷の上にいることの値うち。終わりに近いほど大きい
    const middle = rules.heart(ice, turn);
    const share = 1 / (players - 1);
    let value = 0;
    for (let i = 0; i < slide.n; i++) {
      const own = owner[i] === me;
      const safe = mode[i] !== rules.SEA && rules.isIce(ice, turn + 1, x[i], y[i]);
      if (safe) {
        const far = Math.hypot((x[i] - middle.x) / FLOE.aspect, y[i] - middle.y) / ice.b;
        value += (own ? fear : -share) * (place - (last ? 0 : 0.25 * far));
      } else if (by[i] !== null) value += by[i] === me ? nerve : own ? -fear * share : -share;
    }
    return value;
  }

  /**
   * ねらいを決める。少しずつ計算できるように、くらべるたびに yield する。
   * shown は、みんながいま見せている矢印（見せていない人は null）
   */
  function* plan(floe, me, shown, person, rng) {
    const players = shown.length;
    const scenes = Array.from({ length: person.scenes }, () => shown.map((aim, i) => (i === me ? null : imagine(floe, i, aim, person.trust, rng))));
    const worth = (aim, from, to) => {
      let value = 0;
      for (let k = from; k < to; k++) {
        scenes[k][me] = aim;
        value += appraise(floe, me, scenes[k], players, person);
      }
      return value;
    };
    // まず1通りの場面でざっとくらべ、よさそうなものだけを、すべての場面でくらべなおす
    const start = rng() * TAU;
    const ideas = [{ aim: rules.STAY, value: worth(rules.STAY, 0, 1) }];
    yield;
    for (let i = 0; i < person.ways; i++) {
      for (const pull of person.pulls) {
        const aim = polar(start + (i / person.ways) * TAU, pull);
        ideas.push({ aim, value: worth(aim, 0, 1) });
        yield;
      }
    }
    ideas.sort((p, q) => q.value - p.value);
    const finals = person.scenes > 1 ? ideas.slice(0, 5 + person.scenes) : ideas.slice(0, 1);
    if (person.scenes > 1 && !finals.some(({ aim }) => aim === rules.STAY)) finals.push(ideas.find(({ aim }) => aim === rules.STAY));
    for (const idea of finals) {
      idea.value += worth(idea.aim, 1, person.scenes);
      yield;
    }
    const best = finals.reduce((p, q) => (q.value > p.value ? q : p));
    return blurred(best.aim, person.blur, rng);
  }

  /**
   * 1回の「せーの！」でのふるまい方。lying＝ちがう向きを見せておく、again＝矢印が出そろってきたら考えなおす、
   * late＝ふぶきの間に考えなおす
   */
  function mood({ liar, late }, rng) {
    const lying = rng() < liar;
    return { lying, again: !lying && rng() < 0.3 + late * 0.6, late: rng() < late };
  }

  /** 一気に最後まで考える（検証とテスト用） */
  function decide(...args) {
    const thinking = plan(...args);
    for (;;) {
      const { done, value } = thinking.next();
      if (done) return value;
    }
  }

  /** うその矢印。ほんとうのねらいとは、はっきり違う向きを見せる */
  function decoy(aim, rng) {
    const angle = Math.atan2(aim.y, aim.x) + (rng() < 0.5 ? 1 : -1) * (1.3 + rng() * 1.6);
    return polar(angle, 0.5 + rng() * 0.5);
  }

  Penguin.bot = { LEVELS, createPersonality, mood, plan, decide, decoy, blurred, polar };
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
