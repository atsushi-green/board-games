// 選択画面のお皿の絵と、「あそびかた」の挿絵。どちらも本編と同じ絵を使って描く。
(function (Hane) {
  'use strict';
  const { faces, ink, doodles, props } = Hane;
  const { INK, RED, GOLD } = props;

  const TAU = Math.PI * 2;
  const place = (ctx, x, y, scale, angle, paint) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    paint();
    ctx.restore();
  };

  /** 道すじの並びを、筆の線に直す */
  function strokesOf(names, seed) {
    const rng = props.scatter(seed);
    const brush = ink.createBrush();
    let at = 0;
    for (const name of names) {
      const speed = doodles.speedOf(name);
      for (const path of doodles.sketch(name, rng)) {
        brush.down(...path[0], at);
        path.slice(1).forEach(([x, y], i) => {
          at += Math.hypot(x - path[i][0], y - path[i][1]) / speed;
          brush.move(x, y, at);
        });
        brush.up(!doodles.DOODLES[name].closed);
      }
    }
    return brush.strokes;
  }

  /** らくがきつきの羽子板を1枚。marks は [strokes, …]。scale は、いまの座標の1が何画素か */
  function paintPortrait(ctx, { color, marks = [], mood = 'plain', gaze, scale = 4 }) {
    faces.paintBoard(ctx, color);
    faces.paintFace(ctx, faces.kindOf(color), { mood, gaze });
    const sheet = ink.createSheet(scale);
    for (const strokes of marks) for (const stroke of strokes) sheet.paint(stroke, 0);
    sheet.stamp(ctx);
  }

  /** 選択画面のお皿。canvas は正方形で、呼ぶ側が丸く切り抜く */
  function paintCover(canvas) {
    const ctx = canvas.getContext('2d');
    const px = canvas.width / 400;
    ctx.setTransform(px, 0, 0, px, 0, 0);
    ctx.fillStyle = '#c8322b';
    ctx.fillRect(0, 0, 400, 400);
    ctx.strokeStyle = 'rgba(255,214,140,.2)'; // 青海波
    ctx.lineWidth = 2.4;
    for (let j = 0; j < 14; j++) {
      for (let i = 0; i < 9; i++) {
        for (const r of [27, 18, 9]) {
          ctx.beginPath();
          ctx.arc(i * 54 + (j % 2 ? 27 : 0) - 14, j * 32 + 14, r, Math.PI, TAU);
          ctx.stroke();
        }
      }
    }
    const random = props.scatter(4);
    props.cloud(ctx, 96, 312, 54, 0, random);
    props.cloud(ctx, 330, 66, 50, 0, random);
    props.blossom(ctx, 72, 116, 25, '#fff', 0.3);
    props.blossom(ctx, 330, 330, 23, '#ffd9dc', 0.8);
    place(ctx, 268, 226, 1.36, 0.26, () => paintPortrait(ctx, { color: '#ffc52e', marks: [strokesOf(['swirls'], 5)], mood: 'happy', scale: 1.36 * px }));
    place(ctx, 158, 214, 1.72, -0.16, () => paintPortrait(ctx, { color: '#ff5a4f', marks: [strokesOf(['glasses', 'stache'], 8)], mood: 'sad', gaze: [0.5, -0.5], scale: 1.72 * px }));
    place(ctx, 292, 88, 1.75, -0.7, () => props.paintShuttle(ctx, 0.1));
  }

  /** 打つ瞬間を知らせる、2つの輪 */
  function target(ctx, size, best) {
    for (const [r, wide, color] of [[52, 9, '#fff'], [52, 4.5, best ? RED : 'rgba(64,33,15,.55)'], [size, 12, '#fff'], [size, 7, best ? RED : INK]]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.strokeStyle = color;
      ctx.lineWidth = wide;
      ctx.stroke();
    }
  }
  const trail = (ctx, points, color, wide) => points.slice(1).forEach(([x, y], i) => {
    ctx.globalAlpha = ((i + 1) / points.length) * 0.5;
    faces.line(ctx, [points[i], [x, y]], color, wide * ((i + 1) / points.length));
    ctx.globalAlpha = 1;
  });
  const path = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n));

  // 「あそびかた」の1コマずつ。幅 360・高さ 200 の絵として描く
  const SCENES = {
    ring(ctx, px) {
      place(ctx, 92, 112, 1.02, 0, () => {
        paintPortrait(ctx, { color: '#ffc52e', mood: 'ready', gaze: [0.8, -0.5], scale: px });
        target(ctx, 78, false);
      });
      place(ctx, 176, 40, 0.92, 2.45, () => props.paintShuttle(ctx, 0));
      place(ctx, 268, 112, 1.02, 0, () => {
        paintPortrait(ctx, { color: '#ffc52e', mood: 'ready', gaze: [0, 0], scale: px });
        target(ctx, 52, true);
        props.paintShuttle(ctx, 0);
      });
      place(ctx, 336, 34, 1, -0.75, () => props.paintArrow(ctx, '#ff5a4f'));
      props.word(ctx, 'いま！', 268, 178, 25, RED, '#fff');
    },
    power(ctx) {
      const fast = path(12, (k) => [26 + k * 268, 62]);
      trail(ctx, fast, RED, 26);
      place(ctx, 300, 62, 1.15, 0, () => props.paintShuttle(ctx, 0));
      props.word(ctx, '強く はじく', 104, 32, 22, RED, '#fff');
      const slow = path(14, (k) => [40 + k * 250, 168 - Math.sin(k * Math.PI) * 48]);
      trail(ctx, slow, '#6d90bd', 12);
      place(ctx, 300, 166, 1.15, 0.5, () => props.paintShuttle(ctx, 0.2));
      props.word(ctx, 'そっと はじく', 172, 156, 22, '#3d6a9c', '#fff');
    },
    doodle(ctx, px) {
      place(ctx, 164, 104, 1.3, 0.05, () => {
        paintPortrait(ctx, { color: '#8fd14f', marks: [strokesOf(['glasses', 'swirls'], 3)], mood: 'sad', scale: 1.3 * px });
        place(ctx, 44, 26, 0.72, 0, () => props.paintBrush(ctx));
      });
      for (const [x, y, a] of [[66, 62, 3.6], [54, 104, 3.1], [66, 146, 2.7]]) place(ctx, x, y, 1, a, () => faces.line(ctx, [[0, -5], [9, 5], [18, -5], [27, 5]], INK, 4.5));
      props.word(ctx, 'じたばた', 45, 176, 18, INK, '#fff');
    },
    split(ctx) {
      const ring = props.createRing(210, INK, 5);
      const red = props.createRing(210, RED, 12);
      place(ctx, 118, 102, 1, 0, () => {
        props.drawRing(ctx, ring, 72, 0, 1);
        props.drawRing(ctx, red, 72, 0, 0.09);
        props.word(ctx, '12', 0, 4, 58, INK, '#f5ecd8', 0.12);
      });
      for (const [x, y, a] of [[264, 58, -0.5], [286, 142, 0.45]]) {
        trail(ctx, path(8, (k) => [204 + (x - 204) * k, 102 + (y - 102) * k]), RED, 15);
        place(ctx, x + 22, y + (a < 0 ? -12 : 10), 1.2, a, () => props.paintShuttle(ctx, a));
      }
    },
    end(ctx, px) {
      const row = [[70, '#ff86c0', ['panda', 'kaiser', 'goatee'], 'ouch', 0.82], [290, '#a97bff', ['whiskers'], 'plain', 0.82], [180, '#5fd3e8', [], 'happy', 1.02]];
      for (const [x, color, marks, mood, size] of row) place(ctx, x, size > 1 ? 110 : 122, size, 0, () => paintPortrait(ctx, { color, marks: marks.length ? [strokesOf(marks, 6)] : [], mood, scale: px }));
      ctx.beginPath(); // かんむり
      [[-24, 4], [-27, -18], [-11, -6], [0, -24], [11, -6], [27, -18], [24, 4]].forEach(([x, y]) => ctx.lineTo(180 + x, 30 + y));
      ctx.closePath();
      faces.paint(ctx, '#ffd23f', INK, 3.4);
      for (const [x, n] of [[70, 3], [180, 0], [290, 1]]) {
        for (let i = 0; i < 3; i++) faces.oval(ctx, x + (i - 1) * 19, 190, 6.6, 6.6, i < n ? INK : '#fff', INK, 2.4);
      }
    },
  };

  function paintScene(canvas, name) {
    const ctx = canvas.getContext('2d');
    const px = canvas.width / 360;
    const paint = () => {
      ctx.setTransform(px, 0, 0, px, 0, 0);
      props.paintPaper(ctx, 360, 200, 0.6);
      SCENES[name](ctx, px);
    };
    paint();
    // 絵の中の文字は、字体が読みこまれてから描きなおす
    document.fonts?.load(`400 20px ${props.FONT}`).then(paint, () => {});
  }

  Hane.art = { paintCover, paintScene, paintPortrait, strokesOf, GOLD };
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
