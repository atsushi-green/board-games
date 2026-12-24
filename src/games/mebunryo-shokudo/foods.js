// 台の上の料理の絵。座標は注文（orders.js）と同じで、台の真ん中が (0, 0)、幅300・奥行き130。
// どの絵も、いまの答え（answer）と、場面（look）だけから決まる。
//   look = { t: 時刻, memo: 見本の見えぐあい, reveal: 答えあわせの進みぐあい, held: 触れているか, touched, clock }
(function (Shokudo) {
  'use strict';
  const { LOAF, CUPS, FLOOR, NOODLE, ORDERS, thickness, volume, eggWhite, centerOf, smaller, solve, arc } = Shokudo.orders;

  const TAU = Math.PI * 2;
  const INK = '#3b2419';
  const TRUE = '#e0301e'; // 正解のしるし
  const FONT = '"Dela Gothic One", sans-serif';

  // ───────── 道具 ─────────

  function ellipse(ctx, x, y, rx, ry, fill, turn = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, turn, 0, TAU);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  const circle = (ctx, x, y, r, fill) => ellipse(ctx, x, y, r, r, fill);

  function panel(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    for (const [ax, ay, bx, by] of [[x + w, y, x + w, y + h], [x + w, y + h, x, y + h], [x, y + h, x, y], [x, y, x + w, y]]) ctx.arcTo(ax, ay, bx, by, r);
    ctx.closePath();
  }
  function box(ctx, x, y, w, h, r, fill) {
    panel(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function line(ctx, points, color, width, { dash = [], cap = 'round' } = {}) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = cap;
    ctx.lineJoin = 'round';
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function word(ctx, text, x, y, size, fill = INK, edge = null) {
    ctx.font = `400 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (edge) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = size * 0.24;
      ctx.strokeStyle = edge;
      ctx.strokeText(text, x, y);
    }
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  /** 同じ種からは同じ並びが出る乱数（つぶつぶの模様用） */
  function scatter(seed) {
    let s = (seed % 2147483646) + 1;
    return () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
  }

  const faded = (ctx, alpha, paint) => {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha *= Math.min(1, alpha);
    paint();
    ctx.restore();
  };

  const known = new WeakMap();
  /** 問題ごとに1回だけ計算すればよいものを、覚えておく */
  function once(task, make) {
    if (!known.has(task)) known.set(task, make());
    return known.get(task);
  }

  /** 正解の線。上下に小さな三角がつく */
  function truth(ctx, x, top, bottom, reveal) {
    faded(ctx, reveal * 2 - 0.4, () => {
      line(ctx, [[x, top], [x, bottom]], '#fff', 6, { dash: [7, 6], cap: 'butt' });
      line(ctx, [[x, top], [x, bottom]], TRUE, 3, { dash: [7, 6], cap: 'butt' });
      for (const [y, way] of [[top, -1], [bottom, 1]]) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 5, y + way * 8);
        ctx.lineTo(x + 5, y + way * 8);
        ctx.fillStyle = TRUE;
        ctx.fill();
      }
    });
  }

  function sample(ctx, x, y) {
    box(ctx, x - 20, y - 9, 40, 18, 9, INK);
    word(ctx, '見本', x, y + 0.5, 12, '#fff');
  }

  /** まだ触れていないときに、動かせる向きを教える */
  function nudge(ctx, look, x, y, kind) {
    if (look.touched || look.reveal > 0 || look.memo > 0.1) return;
    const swing = 3 + Math.sin(look.t * 5) * 3;
    const heads = kind === 'y' ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
    for (const [dx, dy] of heads) {
      const [cx, cy] = [x + dx * (13 + swing), y + dy * (11 + swing)];
      ctx.beginPath();
      ctx.moveTo(cx + dx * 9, cy + dy * 9);
      ctx.lineTo(cx + dy * 8, cy + dx * 8);
      ctx.lineTo(cx - dy * 8, cy - dx * 8);
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.fillStyle = TRUE;
      ctx.fill();
    }
  }

  // ───────── 切る ─────────

  function knife(ctx, x, look) {
    const lift = look.held || look.reveal > 0 ? 0 : 2;
    box(ctx, x - 1, -60, 8, 98, 2, 'rgba(60,30,10,.18)');
    ctx.beginPath();
    ctx.moveTo(x - 3.5, 40 - lift);
    ctx.lineTo(x - 3.5, -52 - lift);
    ctx.lineTo(x + 3.5, -61 - lift);
    ctx.lineTo(x + 3.5, 40 - lift);
    ctx.closePath();
    ctx.fillStyle = '#eef3f7';
    ctx.fill();
    ctx.strokeStyle = '#8493a3';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    box(ctx, x - 7, 37 - lift, 14, 34, 5, '#4a2d1c');
    for (const y of [46, 56]) circle(ctx, x, y - lift, 1.8, '#d8c39a');
  }

  /** 包丁の所で2つに分けて描き、答えあわせで少し離す */
  function sliced(ctx, x, gap, paint) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * gap, 0);
      ctx.beginPath();
      ctx.rect(side < 0 ? -200 : x, -80, side < 0 ? x + 200 : 200 - x, 160);
      ctx.clip();
      paint();
      ctx.restore();
    }
  }

  const LOAVES = {
    カステラ(ctx) {
      box(ctx, -125, -38, 250, 66, 9, '#ffd36b');
      const random = scatter(7);
      for (let i = 0; i < 70; i++) ellipse(ctx, -118 + random() * 236, -18 + random() * 34, 1.6 + random() * 2, 1 + random(), 'rgba(214,146,36,.35)');
      box(ctx, -125, -38, 250, 16, 9, '#8d4a1e');
      ctx.fillStyle = '#8d4a1e';
      ctx.fillRect(-125, -30, 250, 8);
      ctx.fillStyle = '#c0762f';
      ctx.fillRect(-125, -22, 250, 3);
      box(ctx, -125, 19, 250, 9, 4, '#b9692a');
      box(ctx, -116, -35, 170, 4, 2, 'rgba(255,255,255,.22)');
    },
    ようかん(ctx) {
      box(ctx, -125, -34, 250, 60, 6, '#4f1d2e');
      box(ctx, -125, -34, 250, 22, 6, '#6d2b42');
      const random = scatter(23);
      for (let i = 0; i < 9; i++) ellipse(ctx, -108 + i * 27 + random() * 8, -2 + random() * 18, 9 + random() * 3, 7 + random() * 2, '#f2c14b', random());
      box(ctx, -114, -29, 200, 5, 2.5, 'rgba(255,255,255,.28)');
    },
    だしまき玉子(ctx) {
      box(ctx, -125, -36, 250, 62, 18, '#ffdf74');
      for (const [y, k] of [[-22, 0.5], [-8, 0.8], [6, 0.7], [17, 0.4]]) {
        line(ctx, Array.from({ length: 26 }, (_, i) => [-118 + i * 9.4, y + Math.sin(i * 0.9 + y) * 1.6]), `rgba(222,160,40,${k})`, 2);
      }
      const random = scatter(41);
      for (let i = 0; i < 14; i++) ellipse(ctx, -115 + random() * 230, -30 + random() * 50, 6 + random() * 9, 2 + random() * 3, 'rgba(196,120,30,.28)');
      box(ctx, -112, -33, 190, 5, 2.5, 'rgba(255,255,255,.45)');
    },
  };

  function vegetable(ctx, task) {
    const { food, flip } = task;
    const top = flip ? 125 : -125; // 葉のある側
    const out = flip ? 1 : -1;
    if (food === 'なす') {
      line(ctx, [[top - out * 4, -4], [top + out * 16, -8]], '#5f8f3a', 7);
    } else {
      for (const [dy, len, color] of [[-13, 21, '#4f9a3c'], [11, 21, '#4f9a3c'], [-3, 25, '#6fbf4e']]) {
        line(ctx, [[top - out * 4, -4], [top + out * len * 0.5, -4 + dy * 0.7], [top + out * len, -4 + dy]], color, 7);
      }
    }
    const shape = () => {
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) ctx.lineTo(-125 + (i / 60) * 250, -4 - thickness(task, i / 60) * 36);
      for (let i = 60; i >= 0; i--) ctx.lineTo(-125 + (i / 60) * 250, -4 + thickness(task, i / 60) * 36);
      ctx.closePath();
    };
    const [body, dark, light] = { にんじん: ['#ff8a33', '#e06a17', '#ffb573'], だいこん: ['#fbfdf4', '#d9e4cb', '#ffffff'], なす: ['#5c3a8c', '#43276a', '#9b7cc9'] }[food];
    shape();
    ctx.fillStyle = body;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ellipse(ctx, 0, 30, 150, 18, dark);
    ellipse(ctx, 0, -26, 130, 6, light);
    if (food === 'だいこん') {
      const green = ctx.createLinearGradient(top, 0, top - out * 90, 0);
      green.addColorStop(0, 'rgba(150,200,90,.75)');
      green.addColorStop(1, 'rgba(150,200,90,0)');
      ctx.fillStyle = green;
      ctx.fillRect(-150, -60, 300, 120);
    }
    if (food === 'なす') {
      ctx.beginPath();
      ctx.moveTo(top + out * 4, -50);
      for (const [dx, y] of [[-26, -26], [-14, -12], [-34, -2], [-14, 8], [-24, 24]]) ctx.lineTo(top + out * dx, y);
      ctx.lineTo(top + out * 4, 50);
      ctx.fillStyle = '#4d7f34';
      ctx.fill();
    } else {
      const random = scatter(food === 'にんじん' ? 5 : 9);
      for (let i = 0; i < 13; i++) {
        const [x, y, w] = [-110 + random() * 220, -30 + random() * 52, 5 + random() * 9];
        line(ctx, [[x, y - w / 2], [x + 1, y + w / 2]], dark, 2);
      }
    }
    ctx.restore();
  }

  // ───────── そそぐ ─────────

  /** 器の、底から k の高さの左右のふち */
  const rim = (name, k) => ({ r: CUPS[name].radius(k), y: FLOOR - k * CUPS[name].height });

  function cup(ctx, x, name, level) {
    const wall = (from, to, grow = 0) => {
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const { r, y } = rim(name, from + ((to - from) * i) / 24);
        ctx.lineTo(x - r - grow, y);
      }
      for (let i = 24; i >= 0; i--) {
        const { r, y } = rim(name, from + ((to - from) * i) / 24);
        ctx.lineTo(x + r + grow, y);
      }
      ctx.closePath();
    };
    ellipse(ctx, x + 4, FLOOR + 4, rim(name, 0).r + 9, 5, 'rgba(60,30,10,.22)');
    wall(0, 1);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.fill();
    if (level > 0.004) {
      wall(0, level);
      ctx.fillStyle = '#d98a2f';
      ctx.fill();
      const { r, y } = rim(name, level);
      ellipse(ctx, x, y, r, Math.min(4, 1 + level * 20), '#f2b45c');
    }
    // 器の壁。上は開いている
    ctx.beginPath();
    for (let i = 24; i >= 0; i--) {
      const { r, y } = rim(name, i / 24);
      ctx.lineTo(x - r - 1.5, y);
    }
    for (let i = 0; i <= 24; i++) {
      const { r, y } = rim(name, i / 24);
      ctx.lineTo(x + r + 1.5, y);
    }
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = '#6f8fa6';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // ───────── たまご ─────────

  function egg(ctx, x, y, size, turn = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(size, size);
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.bezierCurveTo(14, -20, 17, 0, 17, 5);
    ctx.bezierCurveTo(17, 16, 9, 20, 0, 20);
    ctx.bezierCurveTo(-9, 20, -17, 16, -17, 5);
    ctx.bezierCurveTo(-17, 0, -14, -20, 0, -20);
    ctx.fillStyle = '#fff6e8';
    ctx.fill();
    ctx.strokeStyle = '#d9c3a4';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // ───────── お茶 ─────────

  const TEA = [[0, [247, 247, 214]], [0.35, [211, 218, 122]], [0.65, [146, 160, 48]], [1, [72, 80, 16]]];
  function teaColor(v) {
    const n = Math.max(1, TEA.findIndex(([at]) => at >= v));
    const [[a, from], [b, to]] = [TEA[n - 1], TEA[n]];
    return `rgb(${from.map((c, i) => Math.round(c + ((to[i] - c) * (v - a)) / (b - a))).join(',')})`;
  }
  function teacup(ctx, x, y, dark, other = null, k = 0) {
    ellipse(ctx, x + 5, y + 7, 44, 43, 'rgba(60,30,10,.22)');
    circle(ctx, x, y, 43, '#dfe9ee');
    circle(ctx, x, y, 41, '#ffffff');
    circle(ctx, x, y, 34, teaColor(dark));
    if (other !== null && k > 0) { // 見本を半分だけ重ねて、色をくらべる
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y - 40, 40 * k, 80);
      ctx.clip();
      circle(ctx, x, y, 34, teaColor(other));
      ctx.restore();
      faded(ctx, k, () => line(ctx, [[x, y - 34], [x, y + 34]], '#fff', 2.5, { dash: [5, 5] }));
    }
    ellipse(ctx, x - 12, y - 14, 9, 4.5, 'rgba(255,255,255,.4)', -0.7);
  }

  // ───────── べんとう ─────────

  function umeboshi(ctx, x, y) {
    ellipse(ctx, x + 2, y + 3, 13, 12, 'rgba(60,20,10,.22)');
    circle(ctx, x, y, 12.5, '#c9243f');
    circle(ctx, x - 1, y - 1, 10, '#df3f55');
    for (const [a, r] of [[0.4, 6], [2.2, 5], [3.9, 7], [5.3, 4]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, a, a + 0.9);
      ctx.strokeStyle = 'rgba(140,14,38,.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ellipse(ctx, x - 4, y - 5, 3.4, 2, 'rgba(255,255,255,.6)', -0.6);
  }
  const DISHES = [
    (ctx, y) => { box(ctx, 62, y - 14, 25, 28, 5, '#ffd65c'); box(ctx, 91, y - 14, 25, 28, 5, '#ffd65c'); for (const x of [74, 103]) { ctx.beginPath(); ctx.arc(x, y, 7, 0, 5); ctx.strokeStyle = '#d99a24'; ctx.lineWidth = 2.4; ctx.stroke(); } },
    (ctx, y) => { for (const x of [76, 102]) { for (let i = -1.5; i <= 1.5; i++) line(ctx, [[x + i * 3, y + 4], [x + i * 6, y + 14]], '#d9432e', 4); ellipse(ctx, x, y - 3, 10, 11, '#ef5a3f'); circle(ctx, x - 3.5, y - 4, 1.6, INK); circle(ctx, x + 3.5, y - 4, 1.6, INK); } },
    (ctx, y) => { box(ctx, 86, y, 7, 13, 3, '#9ccf6a'); for (const [dx, dy, r] of [[-9, -2, 9], [9, -2, 9], [0, -8, 10], [0, 2, 8]]) circle(ctx, 89 + dx, y + dy, r, dx ? '#3f8f3c' : '#4ea34a'); circle(ctx, 112, y + 3, 9, '#e8402c'); circle(ctx, 109, y, 2.6, 'rgba(255,255,255,.6)'); },
  ];

  // ───────── 注文ごとの台 ─────────

  const PAINT = {
    cut(ctx, task, a, look) {
      const x = LOAF.left + a * LOAF.length;
      sliced(ctx, x, look.reveal * 9, () => LOAVES[task.food](ctx));
      const right = task.num / task.den;
      truth(ctx, LOAF.left + (a < 0.5 ? right : 1 - right) * LOAF.length, -46, 36, look.reveal);
      faded(ctx, 1 - look.reveal * 2, () => knife(ctx, x, look));
      nudge(ctx, look, x, 52, 'x');
    },
    half(ctx, task, a, look) {
      const x = LOAF.left + a * LOAF.length;
      sliced(ctx, x, look.reveal * 9, () => vegetable(ctx, task));
      truth(ctx, LOAF.left + once(task, () => ORDERS.half.guess(task, 0)) * LOAF.length, -48, 40, look.reveal);
      faded(ctx, 1 - look.reveal * 2, () => knife(ctx, x, look));
      nudge(ctx, look, x, 52, 'x');
    },
    pour(ctx, task, a, look) {
      cup(ctx, -78, task.from, task.level);
      sample(ctx, -78, -56);
      const { y } = rim(task.to, a);
      if (look.held && a < 1 && look.reveal === 0) {
        box(ctx, 61, -66, 6, y + 68, 3, '#d98a2f');
        ellipse(ctx, 64, y, 9 + Math.sin(look.t * 40) * 2, 3, '#ffd08a');
      }
      cup(ctx, 64, task.to, a);
      if (look.reveal > 0) {
        const right = rim(task.to, once(task, () => solve((k) => volume(task.to, k), volume(task.from, task.level))));
        faded(ctx, look.reveal * 2 - 0.4, () => {
          for (const [color, width] of [['#fff', 6], [TRUE, 3]]) line(ctx, [[64 - right.r - 12, right.y], [64 + right.r + 12, right.y]], color, width, { dash: [7, 6], cap: 'butt' });
        });
      }
      nudge(ctx, look, 64, 14, 'y');
    },
    boil(ctx, { seconds }, a, look) {
      const done = a !== null;
      const heat = look.clock === null ? 0 : 1;
      box(ctx, -78, -6, 156, 12, 6, '#8d2a22'); // 取っ手
      box(ctx, -60, -20, 120, 74, 16, '#d8432f');
      box(ctx, -52, 30, 70, 8, 4, 'rgba(255,255,255,.25)');
      ellipse(ctx, 0, -20, 60, 15, '#f3f0ea');
      ellipse(ctx, 0, -19, 53, 11.5, '#8fd0e6');
      if (!done) egg(ctx, 0, -27 + Math.sin(look.t * 6) * 2 * heat, 0.95, Math.sin(look.t * 3) * 0.12 * heat);
      for (let i = 0; i < 9; i++) { // 泡
        const k = (look.t * (0.9 + (i % 3) * 0.3) + i * 0.37) % 1;
        faded(ctx, heat * (1 - k), () => circle(ctx, -44 + i * 11 + Math.sin(i * 5) * 5, -17 + Math.sin(i * 7) * 6, 2 + k * 4, '#e6f6fc'));
      }
      for (let i = 0; i < 3; i++) { // 湯気
        const k = (look.t * 0.4 + i / 3) % 1;
        faded(ctx, heat * 0.5 * Math.sin(k * Math.PI), () => line(ctx, Array.from({ length: 6 }, (_, n) => [-26 + i * 26 + Math.sin(n + look.t * 3 + i) * 4, -34 - k * 14 - n * 4]), '#fff', 7));
      }
      // 時計。3秒をすぎると見えなくなる
      circle(ctx, -112, -22, 31, INK);
      circle(ctx, -112, -22, 26, '#fffaf0');
      const shown = look.reveal > 0.3 && done ? a.toFixed(1) : look.clock === null ? '0.0' : look.clock < 3 && !done ? look.clock.toFixed(1) : '？';
      word(ctx, shown, -112, -21, shown === '？' ? 32 : 22, look.reveal > 0.3 ? TRUE : INK);
      // お皿の上のたまご
      ellipse(ctx, 114, 30, 32, 17, '#ffffff');
      ellipse(ctx, 114, 28, 25, 12, '#e6eef2');
      if (!done) return;
      if (look.reveal < 0.3) {
        egg(ctx, 114, 12, 1);
        return;
      }
      // 半分に割って、ゆでかげんを見せる。早いととろとろ、おそいとぱさぱさ
      const late = Math.max(-1, Math.min(1, (a - seconds) / (seconds * 0.3)));
      for (const side of [-1, 1]) {
        ellipse(ctx, 114 + side * 15, 18, 13, 17, '#fffdf6', side * 0.15);
        ellipse(ctx, 114 + side * 15, 20, 7.5, 8.5, late < -0.25 ? '#ff8a1f' : late > 0.25 ? '#e8d27a' : '#ffb31a');
        if (late > 0.25) {
          ctx.strokeStyle = '#a9b48a';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
      }
      if (late < -0.25) ellipse(ctx, 112, 36, 10, 5, '#ff9a2e');
    },
    count(ctx, task, a, look) {
      ellipse(ctx, 4, 4, 142, 58, 'rgba(60,30,10,.2)');
      ellipse(ctx, 0, -3, 142, 59, '#ffffff');
      ellipse(ctx, 0, -3, 134, 54, '#3f78b5');
      ellipse(ctx, 0, -3, 130, 51, '#f6fbff');
      const beans = once(task, () => {
        const random = scatter(task.seed);
        const list = [];
        while (list.length < task.beans) { // なるべく離れた場所をえらぶ
          let best = null;
          for (let n = 0; n < 9; n++) {
            const [r, turn] = [Math.sqrt(random()), random() * TAU];
            const p = { x: Math.cos(turn) * r * 116, y: -3 + Math.sin(turn) * r * 41, turn: random() * TAU };
            p.far = Math.min(99, ...list.map((q) => Math.hypot(p.x - q.x, (p.y - q.y) * 1.2)));
            if (!best || p.far > best.far) best = p;
          }
          list.push(best);
        }
        return list.sort((p, q) => p.x - q.x);
      });
      const open = Math.max(look.memo, Math.min(1, look.reveal * 4));
      const counted = look.reveal > 0.25 ? Math.floor(((look.reveal - 0.25) / 0.75) * beans.length + 1e-6) : 0;
      if (open > 0.02) {
        beans.forEach(({ x, y, turn }, i) => {
          ellipse(ctx, x + 1.2, y + 1.8, 7, 5.4, 'rgba(40,60,30,.25)', turn);
          ellipse(ctx, x, y, 7, 5.4, i < counted ? '#ffb31a' : '#7cb342', turn);
          ellipse(ctx, x - 1.6, y - 1.6, 2.4, 1.4, 'rgba(255,255,255,.65)', turn);
        });
      }
      if (counted > 0) word(ctx, String(counted), 0, -2, 46, '#fff', INK);
      faded(ctx, 1 - open, () => { // 木のふた
        ctx.save();
        ctx.translate(0, -open * 30);
        ellipse(ctx, 0, 0, 136, 55, '#a8683a');
        ellipse(ctx, 0, -4, 136, 55, '#d49a5c');
        for (const y of [-34, -14, 8, 28]) line(ctx, [[-120 * Math.sqrt(1 - (y / 56) ** 2), y - 4], [120 * Math.sqrt(1 - (y / 56) ** 2), y - 4]], 'rgba(150,92,44,.35)', 2);
        if (look.reveal === 0) {
          word(ctx, `${a}`, -12, -4, 58, '#fff', INK);
          word(ctx, 'こ', 10 + ctx.measureText(`${a}`).width / 2, 9, 26, '#fff', INK);
          nudge(ctx, look, 0, 42, 'x');
        }
        ctx.restore();
      });
    },
    pizza(ctx, { den }, a, look) {
      const R = 58;
      const pie = () => {
        circle(ctx, 0, 0, R, '#cf8733');
        circle(ctx, 0, 0, R - 3, '#e7a64c');
        circle(ctx, 0, 0, R - 8, '#d8432b');
        circle(ctx, 0, 0, R - 10, '#ffd869');
        const random = scatter(17);
        for (let i = 0; i < 26; i++) {
          const [r, t] = [Math.sqrt(random()) * 42, random() * TAU];
          ellipse(ctx, Math.cos(t) * r, Math.sin(t) * r, 3 + random() * 5, 2 + random() * 3, i % 2 ? 'rgba(255,240,170,.8)' : 'rgba(232,140,40,.4)', t);
        }
        for (let i = 0; i < 9; i++) {
          const [r, t] = [i < 6 ? 34 : 13, i * (TAU / (i < 6 ? 6 : 3)) + (i < 6 ? 0.35 : 0.9)];
          circle(ctx, Math.cos(t) * r, Math.sin(t) * r, 8, '#b92f23');
          circle(ctx, Math.cos(t) * r - 1, Math.sin(t) * r - 1, 6.4, '#d6503c');
        }
        for (let i = 0; i < 5; i++) ellipse(ctx, Math.cos(i * 1.3 + 0.2) * 24, Math.sin(i * 1.3 + 0.2) * 24, 6, 3, '#4f9a3c', i);
      };
      const at = (k, r) => [Math.sin(k * TAU) * r, -Math.cos(k * TAU) * r];
      const wedge = (from, to) => {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 90, from * TAU - TAU / 4, to * TAU - TAU / 4);
        ctx.closePath();
        ctx.clip();
      };
      ellipse(ctx, 4, 6, R + 3, R + 2, 'rgba(60,30,10,.22)');
      circle(ctx, 0, 0, R + 5, '#fffaf0');
      const small = a <= 0.5 ? [0, a] : [a, 1];
      const big = a <= 0.5 ? [a, 1] : [0, a];
      ctx.save();
      wedge(...big);
      ctx.globalAlpha *= 1 - look.reveal * 0.45;
      pie();
      ctx.restore();
      ctx.save();
      const [ox, oy] = at((small[0] + small[1]) / 2, 3 + look.reveal * 7);
      ctx.translate(ox, oy);
      wedge(...small);
      pie();
      ctx.restore();
      line(ctx, [[0, 0], at(0, R)], '#fff', 3);
      line(ctx, [[0, 0], at(a, R + 8)], '#fff', 3);
      const right = a <= 0.5 ? 1 / den : 1 - 1 / den;
      faded(ctx, look.reveal * 2 - 0.4, () => {
        line(ctx, [[0, 0], at(right, R + 12)], '#fff', 6, { dash: [7, 6], cap: 'butt' });
        line(ctx, [[0, 0], at(right, R + 12)], TRUE, 3, { dash: [7, 6], cap: 'butt' });
      });
      // ピザカッター
      const [x, y] = at(a, R + 9);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a * TAU);
      box(ctx, -5, -38, 10, 28, 5, '#4a2d1c');
      circle(ctx, 0, 0, 11, '#8493a3');
      circle(ctx, 0, 0, 9.5, '#eef3f7');
      circle(ctx, 0, 0, 2.6, '#8493a3');
      ctx.restore();
      nudge(ctx, look, x, y + 4, 'x');
    },
    noodle(ctx, { length, waves, span, tall }, a, look) {
      const strand = (points) => {
        line(ctx, points.map(([x, y]) => [x + 2, y + 4]), 'rgba(60,30,10,.2)', 11);
        line(ctx, points, '#d59a3d', 11);
        line(ctx, points, '#ffe6a3', 7.5);
      };
      // 見本は、答えあわせのときに、まっすぐのびる
      const k = Math.min(1, look.reveal * 1.5);
      const e = k * k * (3 - 2 * k);
      const high = tall * (1 - e);
      const wide = e === 0 ? span : solve((v) => arc(v * length, waves, high), length) * length;
      const left = -wide / 2 + (NOODLE.left + wide / 2) * e;
      const [y, mine] = [-22 + 16 * e, 38 - 14 * e]; // 2本を近づけて、くらべやすくする
      strand(Array.from({ length: 73 }, (_, i) => [left + (i / 72) * wide, y + Math.sin((i / 72) * waves * TAU) * high]));
      if (look.reveal === 0) sample(ctx, 126, -52);
      strand([[NOODLE.left, mine], [NOODLE.left + a, mine]]);
      truth(ctx, NOODLE.left + length, -18, 37, look.reveal * 1.2 - 0.5);
      ellipse(ctx, NOODLE.left - 3, mine, 11, 15, '#f3cf7c');
      ellipse(ctx, NOODLE.left - 5, mine - 4, 6, 8, '#ffe6a3');
      const x = NOODLE.left + a; // はし
      for (const d of [-5, 4]) line(ctx, [[x + d * 0.4, mine + d], [x + 34, mine + 24 + d * 2.4]], '#a63a28', 5);
      nudge(ctx, look, x + 6, 16, 'x');
    },
    yolk(ctx, task, a, look) {
      line(ctx, [[-88, 0], [-146, 0]], '#2e2a2c', 17); // フライパン
      ellipse(ctx, -14, 3, 92, 62, 'rgba(60,30,10,.25)');
      ellipse(ctx, -18, -1, 92, 62, '#3a3638');
      ellipse(ctx, -18, -1, 84, 55, '#4b4649');
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= 80; i++) {
        const p = eggWhite(task, (i / 80) * TAU);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.fillStyle = '#fffdf7';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ecd3a0';
      ctx.stroke();
      ctx.restore();
      const away = !look.touched;
      if (away) {
        ellipse(ctx, a.x, a.y + 9, 21, 15, '#e9d6b8');
        ellipse(ctx, a.x, a.y + 4, 21, 9, '#fff6e8');
      }
      ellipse(ctx, a.x + 2, a.y + 3, 17, 16, 'rgba(120,70,0,.2)');
      circle(ctx, a.x, a.y, 16, '#ff9d14');
      circle(ctx, a.x - 1, a.y - 1, 13.5, '#ffb52b');
      ellipse(ctx, a.x - 5, a.y - 6, 4.6, 2.8, 'rgba(255,255,255,.8)', -0.6);
      if (look.reveal > 0) {
        const c = once(task, () => centerOf(task));
        faded(ctx, look.reveal * 2 - 0.4, () => {
          for (const [color, width] of [['#fff', 5.5], [TRUE, 3]]) {
            line(ctx, [[c.x - 10, c.y], [c.x + 10, c.y]], color, width);
            line(ctx, [[c.x, c.y - 10], [c.x, c.y + 10]], color, width);
          }
        });
      }
      if (away) nudge(ctx, look, a.x - 6, a.y - 26, 'x');
    },
    tea(ctx, { dark }, a, look) {
      teacup(ctx, -76, -12, dark);
      sample(ctx, -76, -56);
      teacup(ctx, 62, -12, a, dark, Math.min(1, look.reveal * 1.6));
      const track = ctx.createLinearGradient(-130, 0, 130, 0);
      for (let i = 0; i <= 4; i++) track.addColorStop(i / 4, teaColor(i / 4));
      line(ctx, [[-130, 50], [130, 50]], '#fff', 14);
      line(ctx, [[-130, 50], [130, 50]], track, 9);
      const x = -130 + 260 * a;
      circle(ctx, x + 1, 52, 13, 'rgba(60,30,10,.25)');
      circle(ctx, x, 50, 13, '#fff');
      circle(ctx, x, 50, 9.5, teaColor(a));
      nudge(ctx, look, x, 50, 'x');
    },
    bento(ctx, task, a, look) {
      box(ctx, -130, -58, 268, 124, 15, 'rgba(60,30,10,.22)');
      box(ctx, -134, -62, 268, 122, 15, '#a3221b');
      box(ctx, -128, -56, 256, 110, 11, '#2a1714');
      box(ctx, -122, -51, 166, 100, 8, '#fffdf5');
      const random = scatter(77);
      for (let i = 0; i < 90; i++) ellipse(ctx, -116 + random() * 154, -46 + random() * 90, 4, 1.7, 'rgba(216,206,180,.55)', random() * 3);
      line(ctx, Array.from({ length: 12 }, (_, i) => [i % 2 ? 53 : 47, -50 + i * 9]), '#4ea34a', 4);
      [0, 1, 2].forEach((n) => DISHES[(n + task.side) % 3](ctx, -32 + n * 32));
      faded(ctx, look.memo, () => umeboshi(ctx, task.x, task.y - (1 - look.memo) * 24));
      if (look.memo > 0.5) return;
      if (look.reveal > 0) {
        faded(ctx, Math.min(1, look.reveal * 2 - 0.4) * 0.9, () => {
          line(ctx, [[a.x, a.y], [task.x, task.y]], TRUE, 3, { dash: [5, 6] });
          ctx.beginPath();
          ctx.arc(task.x, task.y, 13, 0, TAU);
          ctx.fillStyle = 'rgba(255,120,120,.35)';
          ctx.fill();
          ctx.setLineDash([6, 5]);
          ctx.lineWidth = 3;
          ctx.strokeStyle = TRUE;
          ctx.stroke();
          ctx.setLineDash([]);
        });
      }
      if (!look.touched) { // まだ小皿の上
        ellipse(ctx, a.x + 2, a.y + 6, 19, 15, 'rgba(60,20,10,.25)');
        ellipse(ctx, a.x, a.y + 3, 19, 15, '#ffffff');
        ellipse(ctx, a.x, a.y + 3, 14, 10.5, '#dbe8ee');
      }
      umeboshi(ctx, a.x, a.y);
      nudge(ctx, look, a.x - 14, a.y - 22, 'x');
    },
  };

  /** はちまきをしめた台のふち。紅白がねじれながら回る */
  function paintBand(ctx, t) {
    for (const [color, dash] of [['#fff', []], [TRUE, [13, 13]]]) {
      panel(ctx, -147, -62, 294, 140, 13);
      ctx.setLineDash(dash);
      ctx.lineDashOffset = -t * 26;
      ctx.lineCap = 'butt';
      ctx.lineWidth = 9;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
  }

  /** 1人分の台。answer がまだなければ、はじめの場所で描く */
  function paintBoard(ctx, id, task, answer, look, color) {
    box(ctx, -146, -60, 300, 132, 15, 'rgba(70,35,10,.28)');
    box(ctx, -150, -65, 300, 134, 15, color);
    box(ctx, -145, -60, 290, 134, 11, '#e9bd83');
    ctx.save();
    panel(ctx, -145, -60, 290, 134, 11);
    ctx.clip();
    for (let i = 0; i < 6; i++) line(ctx, [[-150, -50 + i * 22], [-40, -47 + i * 22], [60, -52 + i * 22], [150, -48 + i * 22]], 'rgba(178,118,60,.28)', 2.4);
    ctx.restore();
    if (id) PAINT[id](ctx, task, answer ?? ORDERS[id].rest, look);
  }

  // ───────── お客さん ─────────

  const CUSTOMERS = ['neko', 'kuma', 'usagi', 'tanuki', 'buta', 'kaeru'];
  /** 正面から見た顔。半径およそ50。mood: wait（待っている） | happy（うれしい） | hmm（考えている） */
  function paintCustomer(ctx, kind, mood, t) {
    const [fur, dark, pale] = { neko: ['#ffb24d', '#e07f1f', '#fff3dd'], kuma: ['#a9744a', '#7d5130', '#f3dcbf'], usagi: ['#fffaf5', '#e6d5cf', '#ffffff'], tanuki: ['#c39a6b', '#6b4a30', '#f6e6cc'], buta: ['#ffb7c4', '#ef8aa0', '#ffd6de'], kaeru: ['#8fcf52', '#5f9f2e', '#eaf7cf'] }[kind];
    const ear = (side) => {
      if (kind === 'neko') {
        for (const [grow, fill] of [[1, dark], [0.62, '#ffd3c2']]) {
          ctx.beginPath();
          ctx.moveTo(side * (30 - 17 * grow), -36);
          ctx.lineTo(side * 40, -38 - 24 * grow);
          ctx.lineTo(side * (32 + 16 * grow), -20);
          ctx.fillStyle = fill;
          ctx.fill();
        }
      } else if (kind === 'usagi') {
        ellipse(ctx, side * 18, -66, 11, 30, dark, side * 0.12);
        ellipse(ctx, side * 18, -65, 9.5, 28, fur, side * 0.12);
        ellipse(ctx, side * 18, -62, 5, 20, '#ffc4cf', side * 0.12);
      } else if (kind === 'kaeru') {
        circle(ctx, side * 24, -38, 17, dark);
        circle(ctx, side * 24, -39, 15.5, fur);
      } else if (kind === 'buta') {
        ellipse(ctx, side * 32, -38, 13, 17, dark, side * 0.6);
      } else {
        circle(ctx, side * 34, -36, 15, dark);
        circle(ctx, side * 34, -35, 9, kind === 'kuma' ? pale : fur);
      }
    };
    ellipse(ctx, 5, 9, 54, 48, 'rgba(70,35,10,.22)');
    ear(-1);
    ear(1);
    ellipse(ctx, 0, 0, 53, 47, dark);
    ellipse(ctx, 0, -1, 51, 45.5, fur);
    if (kind === 'neko') for (const x of [-11, 0, 11]) line(ctx, [[x, -44], [x * 0.8, -31]], dark, 5);
    if (kind === 'tanuki') for (const side of [-1, 1]) ellipse(ctx, side * 21, 0, 16, 12, dark, side * 0.5);
    ellipse(ctx, 0, 17, kind === 'buta' ? 17 : 23, kind === 'buta' ? 12 : 16, kind === 'buta' ? dark : pale);
    for (const side of [-1, 1]) {
      const [x, y] = kind === 'kaeru' ? [side * 24, -39] : [side * 20, -4];
      circle(ctx, side * 34, 12, 7.5, 'rgba(255,110,100,.38)');
      if (kind === 'kaeru' || kind === 'tanuki') circle(ctx, x, y, 9, '#fff');
      if (mood === 'happy') {
        ctx.beginPath();
        ctx.arc(x, y + 3, 7, Math.PI * 1.1, Math.PI * 1.9);
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.strokeStyle = INK;
        ctx.stroke();
      } else {
        const blink = t % 3.7 < 0.13 ? 0.15 : 1;
        ellipse(ctx, x + (mood === 'hmm' ? Math.sin(t * 2.2) * 3 : 0), y, 5, 6.5 * blink, INK);
        circle(ctx, x + 1.6 + (mood === 'hmm' ? Math.sin(t * 2.2) * 3 : 0), y - 2.4, 1.7 * blink, '#fff');
      }
    }
    if (kind === 'buta') for (const side of [-1, 1]) ellipse(ctx, side * 6, 16, 3, 5, '#c9566e');
    else if (kind !== 'kaeru') ellipse(ctx, 0, 9, 6, 4.4, INK);
    if (mood === 'happy') {
      ctx.beginPath();
      ctx.arc(0, 17, 12, 0, Math.PI);
      ctx.closePath();
      ctx.fillStyle = '#8f2020';
      ctx.fill();
      ellipse(ctx, 0, 26, 7, 4, '#ff8b86');
    } else if (kind !== 'buta') {
      ctx.beginPath();
      ctx.arc(-5, 18, 5, 0.2, Math.PI - 0.2);
      ctx.moveTo(9.8, 19);
      ctx.arc(5, 18, 5, 0.2, Math.PI - 0.2);
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
    // ナプキン
    ctx.beginPath();
    ctx.moveTo(-27, 38);
    ctx.quadraticCurveTo(0, 50, 27, 38);
    ctx.lineTo(0, 66);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = '#e4d5c5';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  /** ギンガムチェックのテーブルクロス */
  function paintCloth(ctx, width, height, size) {
    ctx.fillStyle = '#fff6e4';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(232,92,60,.17)';
    for (let x = ((width / 2) % (size * 2)) - size * 2.5; x < width; x += size * 2) ctx.fillRect(x, 0, size, height);
    for (let y = ((height / 2) % (size * 2)) - size * 2.5; y < height; y += size * 2) ctx.fillRect(0, y, width, size);
  }

  Shokudo.foods = { INK, TRUE, FONT, PAINT, CUSTOMERS, ellipse, circle, box, panel, line, word, smaller, paintBoard, paintBand, paintCustomer, paintCloth };
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
