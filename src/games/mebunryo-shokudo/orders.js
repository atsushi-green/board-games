// 注文の種類。それぞれ「何を作るか・どう動かすか・正解からのずれ」を決める。DOM も乱数も直接触らない。
//
// どれも、1人分の台の上での位置で考える。台は幅300・奥行き130で、真ん中が (0, 0)、
// 右が +x、手前（座っている人の側）が +y。指は台の下の名札にのっていてもよい。
//
//   make(rng)            問題を作る（JSON にできる形）
//   text(task)           注文の文
//   how                  動かし方
//   memo                 おぼえてから作る注文なら true（作る間、見本はかくれる）
//   fresh                見本の上に指をおいたまま待つと有利になるので、かくれてからさわりなおす注文なら true
//   tap                  引いて動かすのではなく、一度さわって決める注文なら true
//   rest                 まだ触れていないときに見せておく答え
//   move(task, x, y)     指の位置を、答えに直す
//   miss(task, answer)   正解からのずれ
//   typical(task)        ふつうの人のずれ。CPU の手元と、称号に使う
//   exact(task)          これより小さいずれなら「ぴったり賞」
//   guess(task, off, rng) 正解から off だけずれた答え（CPU 用）
//   show / goal          できばえと、それにそえる文（正解など）
(function (Shokudo) {
  'use strict';

  const BOARD = { width: 300, height: 130 };
  const LIFT = 30; // 手で運ぶものは、指で隠れないように、指より少し奥に出す
  const TAU = Math.PI * 2;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pick = (list, rng) => list[Math.floor(rng() * list.length)];
  const between = (lo, hi, rng) => lo + rng() * (hi - lo);
  const percent = (v) => `${(v * 100).toFixed(1)}%`;
  const smaller = (a) => Math.min(a, 1 - a); // 切り分けた、小さい方

  /** f(0)〜f(1) が増えていくとき、f(x) が value になる x をさがす */
  function solve(f, value) {
    let [lo, hi] = [0, 1];
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (f(mid) < value) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /** f を a から b まで足しあわせる */
  function sumUp(f, a, b, steps = 120) {
    let total = 0;
    for (let i = 0; i < steps; i++) total += f(a + ((i + 0.5) / steps) * (b - a));
    return (total * (b - a)) / steps;
  }

  // ───────── 切る ─────────

  const LOAF = { left: -125, length: 250 }; // まな板の上の、食べものの左はしと長さ
  const along = (x) => clamp((x - LOAF.left) / LOAF.length, 0.01, 0.99);

  // はしから k（0〜1）の所の太さ（いちばん太い所を1とする）
  const VEGETABLES = {
    にんじん: (k) => 0.24 + 0.76 * (1 - k) ** 0.75 * (0.82 + 0.18 * Math.min(1, k * 12)),
    だいこん: (k) => (k < 0.72 ? 0.86 + 0.14 * Math.sin((k / 0.72) * Math.PI) : 0.86 * Math.cos(((k - 0.72) / 0.28) * 1.42)),
    なす: (k) => (0.4 + 0.6 * Math.sin(Math.min(1, k * 1.08) * Math.PI * 0.56)) * Math.min(1, ((1 - k) * 7) ** 0.5),
  };
  const thickness = ({ food, flip }, k) => VEGETABLES[food](flip ? 1 - k : k);
  const weightLeft = (task, k) => sumUp((t) => thickness(task, t) ** 2, 0, k) / sumUp((t) => thickness(task, t) ** 2, 0, 1);

  // ───────── そそぐ ─────────

  // 高さと、底から k（0〜1）の所の半径
  const CUPS = {
    コップ: { height: 84, radius: () => 25 },
    ゆのみ: { height: 62, radius: (k) => 30 + 4 * k },
    グラス: { height: 96, radius: (k) => 9 + 33 * k },
    どんぶり: { height: 54, radius: (k) => 16 + 36 * Math.sqrt(k) },
    とっくり: { height: 100, radius: (k) => (k < 0.55 ? 24 + 6 * Math.sin((k / 0.55) * Math.PI) : 11 + 13 * Math.cos(((k - 0.55) / 0.45) * Math.PI * 0.5)) },
    ますざけ: { height: 46, radius: () => 38 },
  };
  const FLOOR = 50; // 器の底の高さ
  /** 器に k（0〜1）の高さまで入れたときの量（ml） */
  const volume = (cup, k) => sumUp((t) => Math.PI * CUPS[cup].radius(t) ** 2, 0, k) * CUPS[cup].height * 0.0011;

  // ───────── めん ─────────

  const NOODLE = { left: -135, longest: 270 };
  /** 波うっためんの、まっすぐのばしたときの長さ */
  const arc = (span, waves, tall) => sumUp((t) => Math.hypot(span, tall * waves * TAU * Math.cos(t * waves * TAU)), 0, 1, 240);

  // ───────── 目玉焼き ─────────

  /** 白身のふち。真ん中からの向き a での、ふちの位置 */
  const eggWhite = ({ bumps }, a) => {
    const r = 47 * bumps.reduce((sum, [n, size, turn]) => sum + size * Math.cos(n * a + turn), 1);
    return { x: Math.cos(a) * r * 1.35, y: Math.sin(a) * r };
  };
  /** 白身の、重さの真ん中 */
  function centerOf(task) {
    let [area, x, y] = [0, 0, 0];
    for (let i = 0; i < 90; i++) {
      const [p, q] = [eggWhite(task, (i / 90) * TAU), eggWhite(task, ((i + 1) / 90) * TAU)];
      const cross = p.x * q.y - q.x * p.y;
      area += cross / 2;
      x += (p.x + q.x) * cross;
      y += (p.y + q.y) * cross;
    }
    return { x: x / (6 * area), y: y / (6 * area) };
  }

  const carried = (x, y) => ({ x: clamp(x, -140, 140), y: clamp(y - LIFT, -58, 58) });
  const apart = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const nudge = (p, off, rng) => {
    const a = rng() * TAU;
    return { x: p.x + Math.cos(a) * off, y: p.y + Math.sin(a) * off };
  };

  const ORDERS = {
    cut: {
      how: '包丁を 左右に うごかす',
      rest: 0.5,
      make(rng) {
        const [num, den] = pick([[1, 3], [1, 4], [1, 5], [2, 5], [1, 6], [3, 8]], rng);
        return { food: pick(['カステラ', 'ようかん', 'だしまき玉子'], rng), num, den };
      },
      text: ({ food, num, den }) => `${food}を ${den}分の${num}に 切って`,
      move: (_, x) => along(x),
      miss: ({ num, den }, a) => Math.abs(smaller(a) - num / den),
      typical: () => 0.022,
      exact: () => 0.006,
      guess: ({ num, den }, off, rng) => (rng() < 0.5 ? clamp(num / den + off, 0.02, 0.5) : 1 - clamp(num / den + off, 0.02, 0.5)),
      show: (_, a) => percent(smaller(a)),
      goal: ({ num, den }) => `正解 ${percent(num / den)}`,
    },
    half: {
      how: '包丁を 左右に うごかす',
      rest: 0.5,
      make: (rng) => ({ food: pick(Object.keys(VEGETABLES), rng), flip: rng() < 0.5 }),
      text: ({ food }) => `${food}を 同じ重さに 切って`,
      move: (_, x) => along(x),
      miss: (task, a) => Math.abs(weightLeft(task, a) - 0.5),
      typical: () => 0.05,
      exact: () => 0.012,
      guess: (task, off) => solve((k) => weightLeft(task, k), clamp(0.5 + off, 0.03, 0.97)),
      show(task, a) {
        const left = Math.round(weightLeft(task, a) * 100);
        return `${left}対${100 - left}`;
      },
      goal: () => '正解 50対50',
    },
    pour: {
      how: '上下に うごかして そそぐ',
      rest: 0,
      make(rng) {
        for (;;) {
          const [from, to] = [pick(Object.keys(CUPS), rng), pick(Object.keys(CUPS), rng)];
          const level = between(0.35, 0.88, rng);
          const full = volume(to, 1);
          const share = volume(from, level) / full;
          if (from !== to && share > 0.25 && share < 0.88) return { from, to, level };
        }
      },
      text: () => '見本と 同じ量を そそいで',
      move: (_, x, y) => clamp((98 - y) / 150, 0, 1), // 浅い器でも細かく注げるように、台の奥行きいっぱいを使う
      miss: ({ from, to, level }, a) => Math.abs(volume(to, a) / volume(from, level) - 1),
      typical: () => 0.11,
      exact: () => 0.025,
      guess: ({ from, to, level }, off) => solve((k) => volume(to, k), volume(from, level) * Math.max(0.05, 1 + off)),
      show: ({ to }, a) => `${volume(to, a).toFixed(0)}ml`,
      goal: ({ from, level }) => `正解 ${volume(from, level).toFixed(0)}ml`,
    },
    boil: {
      how: 'その時が きたら、さわる',
      tap: true,
      rest: null,
      make: (rng) => ({ seconds: 5 + Math.floor(rng() * 5) }),
      text: ({ seconds }) => `たまごを ${seconds}秒で 上げて`,
      miss: ({ seconds }, a) => Math.abs(a - seconds),
      typical: ({ seconds }) => seconds * 0.1,
      exact: () => 0.12,
      guess: ({ seconds }, off) => Math.max(1, seconds + off),
      show: (_, a) => `${a.toFixed(2)}秒`,
      goal: ({ seconds }) => `正解 ${seconds}秒`,
    },
    count: {
      how: '左右に うごかして 数をきめる',
      memo: true,
      rest: 1,
      make: (rng) => ({ beans: 16 + Math.floor(rng() ** 1.3 * 46), seed: Math.floor(rng() * 1e9) }),
      text: () => 'お豆は いくつ あった？',
      move: (_, x) => clamp(Math.round(1 + ((x + 130) / 260) * 79), 1, 80),
      miss: ({ beans }, a) => Math.abs(a - beans),
      typical: ({ beans }) => beans * 0.13,
      exact: () => 0.5,
      guess: ({ beans }, off) => clamp(Math.round(beans + off), 1, 80),
      show: (_, a) => `${a}こ`,
      goal: ({ beans }) => `正解 ${beans}こ`,
    },
    pizza: {
      how: 'ピザの まわりを なぞる',
      rest: 0.25,
      make: (rng) => ({ den: pick([3, 5, 6, 7, 8, 9, 10, 12], rng) }),
      text: ({ den }) => `ピザを ${den}分の1だけ 切って`,
      move(_, x, y) {
        const a = Math.atan2(x, -y) / TAU; // 上から時計まわりに、1周で1
        return a < 0 ? a + 1 : a;
      },
      miss: ({ den }, a) => Math.abs(smaller(a) - 1 / den),
      typical: () => 0.014,
      exact: () => 0.0042,
      guess: ({ den }, off, rng) => (rng() < 0.5 ? clamp(1 / den + off, 0.01, 0.5) : 1 - clamp(1 / den + off, 0.01, 0.5)),
      show: (_, a) => `${(smaller(a) * 360).toFixed(0)}度`,
      goal: ({ den }) => `正解 ${(360 / den).toFixed(0)}度`,
    },
    noodle: {
      how: '右へ のばす',
      rest: 14,
      make(rng) {
        const [length, waves] = [between(130, 250, rng), 2 + Math.floor(rng() * 4)];
        const span = length * between(0.5, 0.8, rng);
        return { length, waves, span, tall: solve((k) => arc(span, waves, k * 60), length) * 60 };
      },
      text: () => 'めんを 見本と 同じ長さに',
      move: (_, x) => clamp(x - NOODLE.left, 8, NOODLE.longest),
      miss: ({ length }, a) => Math.abs(a / length - 1),
      typical: () => 0.08,
      exact: () => 0.018,
      guess: ({ length }, off) => clamp(length * (1 + off), 8, NOODLE.longest),
      show: (_, a) => `${(a / 10).toFixed(1)}cm`,
      goal: ({ length }) => `正解 ${(length / 10).toFixed(1)}cm`,
    },
    yolk: {
      how: 'きみは 指の 少し上に 出る',
      rest: { x: 112, y: 30 },
      make: (rng) => ({ bumps: [[2, between(0.08, 0.2, rng), rng() * TAU], [3, between(0.1, 0.2, rng), rng() * TAU], [5, between(0.02, 0.07, rng), rng() * TAU]] }),
      text: () => 'きみを 白身の 真ん中に',
      move: (_, x, y) => carried(x, y),
      miss: (task, a) => apart(a, centerOf(task)),
      typical: () => 5,
      exact: () => 1.6,
      guess: (task, off, rng) => nudge(centerOf(task), off, rng),
      show: (task, a) => `${(apart(a, centerOf(task)) / 4).toFixed(1)}mm`,
      goal: () => '真ん中からの ずれ',
    },
    tea: {
      how: '左右に うごかすと こさが 変わる',
      rest: 0.04,
      make: (rng) => ({ dark: between(0.25, 0.85, rng) }),
      text: () => 'お茶を 見本と 同じ こさに',
      move: (_, x) => clamp((x + 130) / 260, 0, 1),
      miss: ({ dark }, a) => Math.abs(a - dark),
      typical: () => 0.06,
      exact: () => 0.016,
      guess: ({ dark }, off) => clamp(dark + off, 0, 1),
      show: (_, a) => `こさ ${(a * 100).toFixed(0)}`,
      goal: ({ dark }) => `正解 ${(dark * 100).toFixed(0)}`,
    },
    bento: {
      how: 'うめぼしは 指の 少し上に 出る',
      memo: true,
      fresh: true,
      rest: { x: 126, y: 40 },
      make: (rng) => ({ x: between(-100, 18, rng), y: between(-36, 36, rng), side: Math.floor(rng() * 3) }),
      text: () => 'うめぼしを もとの場所に',
      move: (_, x, y) => carried(x, y),
      miss: (task, a) => apart(a, task),
      typical: () => 7,
      exact: () => 2.2,
      guess: (task, off, rng) => nudge(task, off, rng),
      show: (task, a) => `${(apart(a, task) / 4).toFixed(1)}mm`,
      goal: () => 'もとの場所からの ずれ',
    },
  };

  Shokudo.orders = {
    BOARD, LIFT, LOAF, CUPS, FLOOR, NOODLE, ORDERS, thickness, weightLeft, volume, eggWhite, centerOf, smaller, solve, arc,
  };
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
