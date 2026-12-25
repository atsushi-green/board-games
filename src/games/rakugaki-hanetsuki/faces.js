// 羽子板と、そこに描かれた縁起物の顔。座標は板の真ん中が (0, 0) で、幅124・高さ146（layout.js の BOARD）。
// 目と口の場所はどの顔も同じなので、CPU のらくがき（doodles.js）がどの顔にも合う。
//   look = { mood, gaze: [x, y]（見ている方。-1〜1）, blink（目をつぶっているか） }
//   mood = plain | ready（羽根が来た） | ouch（落とした） | sad（ぬられた） | happy | smug（らくがき中）
(function (Hane) {
  'use strict';

  const TAU = Math.PI * 2;
  const LINE = '#40210f'; // 顔の線
  const EYE = { x: 19, y: -5 };
  const MOUTH = 24;
  const DOWN = [0, 0.15];

  // ───────── 道具 ─────────

  function shape(ctx, points, { fill = null, stroke = null, width = 3, close = true, dash = [] } = {}) {
    ctx.beginPath();
    for (const p of points) {
      if (p.length === 2) ctx[p === points[0] ? 'moveTo' : 'lineTo'](p[0], p[1]);
      else if (p.length === 4) ctx.quadraticCurveTo(...p);
      else ctx.bezierCurveTo(...p);
    }
    if (close) ctx.closePath();
    paint(ctx, fill, stroke, width, dash);
  }
  function paint(ctx, fill, stroke, width = 3, dash = []) {
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (!stroke) return;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function oval(ctx, x, y, rx, ry, fill, stroke = null, width = 3, tilt = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, tilt, 0, TAU);
    paint(ctx, fill, stroke, width);
  }
  const line = (ctx, points, color = LINE, width = 3) => shape(ctx, points, { stroke: color, width, close: false });
  function arc(ctx, x, y, r, from, to, color = LINE, width = 3) {
    ctx.beginPath();
    ctx.arc(x, y, r, from, to);
    paint(ctx, null, color, width);
  }
  /** 左右おなじものを描く */
  function both(ctx, draw) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      draw(side);
      ctx.restore();
    }
  }
  /** 色を明るく（amount が正）、または暗く（負）する */
  function shade(hex, amount) {
    const to = amount > 0 ? 255 : 0;
    return `rgb(${[1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16);
      return Math.round(v + (to - v) * Math.abs(amount));
    }).join(',')})`;
  }

  // ───────── 目と口 ─────────

  function eye(ctx, x, { mood, gaze = DOWN, blink }, { size = 1, lid, blank = false }) {
    const side = Math.sign(x);
    ctx.save();
    ctx.translate(x, EYE.y);
    ctx.scale(size, size);
    if (mood === 'ouch') { // ＞＜
      line(ctx, [[side * 7, -7], [-side * 6, 0], [side * 7, 7]], LINE, 4);
    } else if (mood === 'happy' && !blank) {
      arc(ctx, 0, 4, 9, Math.PI * 1.12, Math.PI * 1.88, LINE, 4);
    } else if (blink) {
      arc(ctx, 0, -4, 9, Math.PI * 0.16, Math.PI * 0.84, LINE, 3.6);
    } else {
      const wide = mood === 'ready' ? 11.5 : 10;
      oval(ctx, 0, 0, wide, wide, '#fff', LINE, 2.4);
      const reach = wide - 6.2;
      if (!blank) {
        oval(ctx, gaze[0] * reach, gaze[1] * reach, mood === 'ready' ? 4.6 : 5.6, mood === 'ready' ? 4.6 : 5.6, '#1c110c');
        oval(ctx, gaze[0] * reach - 1.8, gaze[1] * reach - 2, 1.7, 1.7, '#fff');
      }
      if (mood === 'sad' || mood === 'smug') { // まぶた
        const drop = mood === 'sad' ? [side * 13, -1, -side * 13, -9] : [side * 13, -3, -side * 13, -1.5];
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, wide + 1.4, 0, TAU);
        ctx.clip();
        shape(ctx, [[drop[0], drop[1]], [drop[2], drop[3]], [drop[2], -20], [drop[0], -20]], { fill: lid, stroke: LINE, width: 2.6 });
        ctx.restore();
      }
    }
    ctx.restore();
  }

  const MOUTHS = {
    plain: (ctx) => arc(ctx, 0, MOUTH - 8, 10, Math.PI * 0.2, Math.PI * 0.8, LINE, 3.6),
    ready: (ctx) => oval(ctx, 0, MOUTH, 5, 6, '#7c2018', LINE, 2.8),
    ouch: (ctx) => line(ctx, [[-15, MOUTH + 3], [-11, MOUTH - 6, -7, MOUTH + 1], [-3, MOUTH + 8, 1, MOUTH], [5, MOUTH - 7, 9, MOUTH + 1], [12, MOUTH + 6, 15, MOUTH - 2]], LINE, 3.8),
    sad: (ctx) => arc(ctx, 0, MOUTH + 9, 10, Math.PI * 1.2, Math.PI * 1.8, LINE, 3.6),
    happy(ctx) {
      shape(ctx, [[-14, MOUTH - 5], [0, MOUTH - 1, 14, MOUTH - 5], [13, MOUTH + 13, 0, MOUTH + 13], [-13, MOUTH + 13, -14, MOUTH - 5]], { fill: '#7c2018', stroke: LINE, width: 3 });
      oval(ctx, 0, MOUTH + 8, 6.5, 3.6, '#ff8f86');
    },
    smug: (ctx) => line(ctx, [[-12, MOUTH - 2], [2, MOUTH + 10, 13, MOUTH - 7]], LINE, 3.8),
  };

  /** 目・口・ほほ・涙。lid はまぶたの色、cheek はほほの色 */
  function features(ctx, look, { lid, cheek = 'rgba(255,90,80,.42)', size = 1, brows = true, blank = false, mouth = true }) {
    if (cheek) both(ctx, () => oval(ctx, 34, 13, 8.5, 5.5, cheek));
    eye(ctx, -EYE.x, look, { size, lid });
    eye(ctx, EYE.x, look, { size, lid, blank: blank && look.mood !== 'happy' });
    if (brows && (look.mood === 'ready' || look.mood === 'sad')) {
      both(ctx, () => line(ctx, look.mood === 'ready' ? [[11, EYE.y - 17], [19, EYE.y - 22, 27, EYE.y - 17]] : [[11, EYE.y - 18], [20, EYE.y - 15, 28, EYE.y - 10]], LINE, 3.6));
    }
    if (mouth) MOUTHS[look.mood](ctx);
    if (look.mood === 'sad') both(ctx, () => shape(ctx, [[26, 4], [33, 14, 27.5, 17], [20, 15, 26, 4]], { fill: '#8fd8ff', stroke: '#3b8fc0', width: 1.6 }));
  }

  // ───────── 縁起物の顔 ─────────

  const FACES = {
    daruma(ctx, look) {
      shape(ctx, [[0, -56], [42, -56, 53, -20, 52, 8], [51, 42, 28, 58, 0, 58], [-28, 58, -51, 42, -52, 8], [-53, -20, -42, -56, 0, -56]], { fill: '#e2382c', stroke: LINE });
      both(ctx, () => { // 金の模様
        line(ctx, [[17, 52], [40, 46, 43, 24]], '#ffd86b', 3);
        line(ctx, [[10, 46], [30, 43, 34, 32]], '#ffd86b', 2.4);
      });
      shape(ctx, [[0, -35], [16, -44, 38, -38, 39, -10], [40, 14, 28, 36, 0, 36], [-28, 36, -40, 14, -39, -10], [-38, -38, -16, -44, 0, -35]], { fill: '#ffe3c2', stroke: LINE, width: 2.6 });
      features(ctx, look, { lid: '#ffe3c2', brows: false, blank: true });
      const lift = look.mood === 'ready' ? -4 : look.mood === 'sad' ? 3 : 0;
      both(ctx, () => { // まゆは鶴、ひげは亀
        shape(ctx, [[5, -20 + lift], [16, -34 + lift, 34, -26 + lift], [31, -18 + lift, 17, -23 + lift, 5, -20 + lift]], { fill: '#2a1710', stroke: '#2a1710', width: 3 });
        line(ctx, [[17, 18], [27, 16, 31, 6]], '#2a1710', 3);
        line(ctx, [[18, 25], [29, 25, 34, 14]], '#2a1710', 2.4);
      });
    },
    neko(ctx, look) {
      both(ctx, () => {
        shape(ctx, [[14, -42], [36, -64], [46, -66, 48, -56], [51, -18]], { fill: '#ffc93c', stroke: LINE });
        shape(ctx, [[27, -40], [39, -54], [42, -28]], { fill: '#ff7a6b' });
      });
      shape(ctx, [[0, -44], [34, -46, 56, -24, 56, 4], [56, 32, 34, 46, 0, 46], [-34, 46, -56, 32, -56, 4], [-56, -24, -34, -46, 0, -44]], { fill: '#ffd24d', stroke: LINE });
      for (const [x, y, r] of [[-26, -33, 0.5], [0, -36, 0], [26, -33, -0.5]]) oval(ctx, x, y, 5, 9, '#e08a1e', null, 0, r); // おでこのしま
      oval(ctx, 0, 23, 24, 15, '#fff6df');
      features(ctx, look, { lid: '#ffd24d', mouth: look.mood !== 'plain' });
      shape(ctx, [[-5, 9], [5, 9], [0, 15]], { fill: '#e8453a', stroke: LINE, width: 2 });
      if (look.mood === 'plain') line(ctx, [[-11, 21], [-10, 29, -2, 28, 0, 18], [2, 28, 10, 29, 11, 21]], LINE, 3.2);
      both(ctx, () => { for (const [y, to] of [[12, 7], [19, 19]]) line(ctx, [[37, y], [62, to]], LINE, 2.2); });
      shape(ctx, [[-36, 44], [0, 56, 36, 44], [37, 53], [0, 67, -37, 53]], { fill: '#d8342a', stroke: LINE, width: 2.6 }); // 首輪と鈴
      oval(ctx, 0, 59, 8.5, 8.5, '#ffe28a', LINE, 2.6);
      line(ctx, [[-8, 58], [8, 58]], LINE, 2);
      oval(ctx, 0, 62.5, 1.8, 1.8, LINE);
    },
    kame(ctx, look) {
      const hexagon = (x, y, r, fill) => shape(ctx, Array.from({ length: 6 }, (_, i) => [x + Math.cos((i / 6) * TAU) * r, y + Math.sin((i / 6) * TAU) * r]), { fill, stroke: '#2f5d2a', width: 2.4 });
      oval(ctx, 0, -8, 57, 55, '#4f8f3d', LINE);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, -8, 55, 53, 0, 0, TAU);
      ctx.clip();
      for (const [x, y] of [[0, -44], [-30, -30], [30, -30], [-54, -12], [54, -12], [-30, -64], [30, -64], [-58, 20], [58, 20]]) hexagon(x, y, 17, '#74b356');
      ctx.restore();
      both(ctx, () => oval(ctx, 44, 44, 13, 10, '#b7e07c', LINE, 2.6, -0.5)); // 手
      shape(ctx, [[0, -30], [30, -31, 45, -12, 45, 12], [45, 40, 26, 56, 0, 56], [-26, 56, -45, 40, -45, 12], [-45, -12, -30, -31, 0, -30]], { fill: '#bfe684', stroke: LINE });
      features(ctx, look, { lid: '#bfe684', brows: false });
      const lift = look.mood === 'ready' ? -5 : look.mood === 'sad' ? 2 : 0;
      both(ctx, () => shape(ctx, [[6, -19 + lift], [14, -30 + lift, 32, -27 + lift], [42, -20 + lift, 39, -8 + lift], [31, -18 + lift, 6, -19 + lift]], { fill: '#fff', stroke: LINE, width: 2.2 })); // 長生きのまゆ
      shape(ctx, [[-9, 39], [0, 43, 9, 39], [8, 52, 1, 66], [-7, 53, -9, 39]], { fill: '#fff', stroke: LINE, width: 2.2 }); // ひげ
    },
    tai(ctx, look) {
      shape(ctx, [[-26, -40], [-23, -58], [-13, -50], [-7, -67], [1, -53], [11, -66], [15, -50], [25, -57], [27, -40]], { fill: '#e0457f', stroke: LINE }); // 背びれ
      both(ctx, () => shape(ctx, [[45, 6], [66, -6, 64, 14], [69, 26, 58, 32], [52, 34, 42, 28]], { fill: '#ff9ccb', stroke: LINE, width: 2.6 })); // 胸びれ
      shape(ctx, [[0, -48], [34, -48, 53, -22, 53, 6], [53, 38, 30, 57, 0, 57], [-30, 57, -53, 38, -53, 6], [-53, -22, -34, -48, 0, -48]], { fill: '#ff86b4', stroke: LINE });
      for (const [y, count] of [[-37, 3], [-27, 4]]) for (let i = 0; i < count; i++) arc(ctx, (i - (count - 1) / 2) * 13, y, 6.5, Math.PI * 0.1, Math.PI * 0.9, '#d9508a', 2.4); // うろこ
      shape(ctx, [[0, 14], [32, 14, 41, 32], [27, 57, 0, 57], [-27, 57, -41, 32], [-32, 14, 0, 14]], { fill: '#ffe9ee' });
      both(ctx, () => { // 目の上の青い点は、たいの目じるし
        for (const [x, y] of [[33, -29], [40, -21], [44, -11]]) oval(ctx, x, y, 2.6, 2.6, '#49b6ea');
      });
      features(ctx, look, { lid: '#ff86b4', cheek: 'rgba(230,60,90,.4)', size: 1.08, mouth: look.mood !== 'plain' });
      if (look.mood === 'plain') {
        oval(ctx, 0, MOUTH + 2, 12, 8, '#f0568a', LINE, 2.8);
        line(ctx, [[-10, MOUTH + 2], [0, MOUTH + 6, 10, MOUTH + 2]], LINE, 2.6);
      }
    },
    nasu(ctx, look) {
      shape(ctx, [[0, -40], [27, -44, 33, -24, 42, -4], [56, 26, 38, 60, 0, 60], [-38, 60, -56, 26, -42, -4], [-33, -24, -27, -44, 0, -40]], { fill: '#9b6cf0', stroke: LINE });
      shape(ctx, [[-37, 8], [-45, 26, -33, 44], [-42, 24, -37, 8]], { fill: 'rgba(255,255,255,.6)', stroke: 'rgba(255,255,255,.6)', width: 4 });
      features(ctx, look, { lid: '#9b6cf0', cheek: 'rgba(255,110,170,.55)' });
      shape(ctx, [[0, -56], [26, -57, 37, -36], [40, -24], [26, -33], [15, -21], [0, -34], [-15, -21], [-26, -33], [-40, -24], [-37, -36], [-26, -57, 0, -56]], { fill: '#4c9a4a', stroke: LINE }); // へた
      shape(ctx, [[-6, -53], [-9, -66], [1, -71], [7, -54]], { fill: '#6cb865', stroke: LINE, width: 2.6 });
    },
    mikan(ctx, look) {
      oval(ctx, 0, 53, 55, 17, '#fffaf0', LINE); // 鏡もち
      oval(ctx, 0, 45, 45, 12, '#fff');
      shape(ctx, [[0, -46], [32, -48, 51, -26, 51, 4], [51, 34, 30, 49, 0, 49], [-30, 49, -51, 34, -51, 4], [-51, -26, -32, -48, 0, -46]], { fill: '#ff9a3c', stroke: LINE });
      for (const [x, y] of [[-30, -28], [-17, -36], [29, -27], [17, -35], [-41, -2], [42, 1], [-36, 30], [35, 31], [-13, 41], [15, 41]]) oval(ctx, x, y, 1.7, 1.7, '#d96f12');
      features(ctx, look, { lid: '#ff9a3c', cheek: 'rgba(240,70,40,.45)' });
      shape(ctx, [[2, -45], [12, -66, 44, -62], [38, -42, 2, -45]], { fill: '#5bab4e', stroke: LINE, width: 2.8 }); // 葉
      line(ctx, [[7, -48], [20, -56, 34, -58]], '#2f6b2b', 2.2);
      oval(ctx, 0, -46, 6, 4, '#3f7d38', LINE, 2.4);
    },
    fuji(ctx, look) {
      shape(ctx, [[-17, -56], [-8, -52, 0, -56], [8, -52, 17, -56], [26, -20, 40, 14, 60, 57], [0, 63, -60, 57], [-40, 14, -26, -20, -17, -56]], { fill: '#6fd0ea', stroke: LINE });
      shape(ctx, [[-17, -56], [-8, -52, 0, -56], [8, -52, 17, -56], [21, -38, 27, -23], [18, -29], [10, -20], [0, -30], [-10, -20], [-18, -29], [-27, -23], [-21, -38, -17, -56]], { fill: '#fff', stroke: LINE, width: 2.6 });
      features(ctx, look, { lid: '#6fd0ea', cheek: 'rgba(255,110,110,.5)', size: 0.94, brows: false });
      both(ctx, (side) => { // すその雲
        for (const [x, y, rx] of [[42, 53, 20], [22, 59, 16]]) oval(ctx, x + side * 2, y, rx, 7.5, '#fff', LINE, 2.4);
        for (const [x, y, rx] of [[42, 53, 18.6], [22, 59, 14.6]]) oval(ctx, x + side * 2, y, rx, 6.2, '#fff');
      });
    },
  };

  // 席の色（app.js）ごとの顔
  const KINDS = {
    '#ff5a4f': 'daruma', '#ffc52e': 'neko', '#8fd14f': 'kame', '#ff86c0': 'tai', '#a97bff': 'nasu', '#ff9640': 'mikan', '#5fd3e8': 'fuji',
  };
  const kindOf = (color) => KINDS[color] ?? 'daruma';
  const paintFace = (ctx, kind, look) => FACES[kind](ctx, { mood: 'plain', ...look });

  // ───────── 羽子板 ─────────

  /** 板のかたち。grow だけ外へ広げる */
  function boardPath(ctx, grow = 0) {
    const [top, foot, high] = [62 + grow, 51 + grow, 73 + grow];
    ctx.beginPath();
    ctx.moveTo(-top + 9, -high + 2);
    ctx.quadraticCurveTo(0, -high - 4, top - 9, -high + 2);
    ctx.quadraticCurveTo(top, -high + 3, top - 0.5, -high + 13);
    ctx.lineTo(foot + 1.5, high - 14);
    ctx.quadraticCurveTo(foot, high, foot - 14, high);
    ctx.lineTo(-foot + 14, high);
    ctx.quadraticCurveTo(-foot, high, -foot - 1.5, high - 14);
    ctx.lineTo(-top + 0.5, -high + 13);
    ctx.quadraticCurveTo(-top, -high + 3, -top + 9, -high + 2);
    ctx.closePath();
  }

  /** 柄から板まで。顔は描かない */
  function paintBoard(ctx, color) {
    shape(ctx, [[-13, 66], [-11, 118], [-10, 126, 0, 126], [10, 126, 11, 118], [13, 66]], { fill: '#d9a868', stroke: LINE });
    line(ctx, [[0, 76], [0, 118]], 'rgba(110,60,20,.35)', 2);
    boardPath(ctx, 1);
    paint(ctx, '#e6bd82', LINE, 3.4);
    boardPath(ctx, -4);
    paint(ctx, color);
    ctx.save();
    boardPath(ctx, -9);
    ctx.clip();
    ctx.fillStyle = '#f6d889'; // 金ぱく。つぎ目が、うすく見える
    ctx.fillRect(-70, -80, 140, 160);
    ctx.fillStyle = 'rgba(255,244,196,.55)';
    for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) if ((i * 3 + j * 5) % 4 < 2) ctx.fillRect(-65 + i * 26, -78 + j * 26, 26, 26);
    ctx.strokeStyle = 'rgba(170,110,20,.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) {
      ctx.moveTo(i * 26 - 13, -80);
      ctx.lineTo(i * 26 - 13, 80);
      ctx.moveTo(-70, i * 26);
      ctx.lineTo(70, i * 26);
    }
    ctx.stroke();
    ctx.restore();
    boardPath(ctx, -9);
    paint(ctx, null, 'rgba(110,55,10,.55)', 1.6);
  }

  Hane.faces = { LINE, EYE, MOUTH, KINDS, kindOf, paintFace, paintBoard, boardPath, shape, oval, line, arc, both, paint, shade };
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
