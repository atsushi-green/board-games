// 選択画面のお皿の絵と、「あそびかた」の挿絵。どちらも本編と同じ絵を使って描く。
(function (Ookami) {
  'use strict';
  const {
    drawSheep, drawWolf, drawDisguised, drawButton, drawFlower, drawTuft, drawMoon, drawStar, circle, ellipse, poly, GRASS, INK,
  } = Ookami.sprites;

  const place = (ctx, x, y, scale, angle, paint) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    paint();
    ctx.restore();
  };
  const shadow = (ctx, x, y, scale) => ellipse(ctx, x + 9 * scale, y + 12 * scale, 52 * scale, 36 * scale, 0, 'rgba(40,66,20,.28)');
  const sheep = (ctx, x, y, scale, angle, look) => {
    shadow(ctx, x, y, scale);
    place(ctx, x, y, scale, angle, () => drawSheep(ctx, { fine: true, ...look }));
  };

  function meadow(ctx, width, height, seed, count) {
    const rng = Ookami.rules.seededRng(seed);
    ctx.fillStyle = GRASS.near;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = GRASS.stripe;
    for (let i = 0; i < 8; i += 2) ctx.fillRect((width / 8) * i, 0, width / 8, height);
    for (let i = 0; i < count; i++) {
      const [x, y] = [rng() * width, rng() * height];
      if (i % 4) drawTuft(ctx, x, y, 7 + rng() * 5, GRASS.tufts[i % 2]);
      else drawFlower(ctx, x, y, 2.6 + rng() * 1.6, ['#fff', '#ffe27a', '#ffc1d9'][i % 3], '#ffb52e');
    }
  }

  /** 選択画面のお皿。canvas は正方形で、呼ぶ側が丸く切り抜く */
  function paintCover(canvas) {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(canvas.width / 400, 0, 0, canvas.width / 400, 0, 0);
    meadow(ctx, 400, 400, 5, 46);
    const flock = [
      [70, 108, 2.5, 0], [146, 58, 0.4, 4], [250, 52, 2.9, 1], [334, 104, 1.9, 3], [364, 200, 1.2, 0], [330, 300, 3.9, 2],
      [246, 352, 0.2, 0], [142, 346, 3.4, 3], [62, 292, 5.2, 1], [36, 198, 0.2, 6],
    ];
    for (const [x, y, angle, coat] of flock) sheep(ctx, x, y, 0.82, angle, { coat, time: x });
    ellipse(ctx, 214, 224, 104, 74, -0.35, 'rgba(40,66,20,.32)');
    place(ctx, 192, 206, 1.62, -0.35, () => drawDisguised(ctx, { color: '#ff5a4f', coat: 0, time: 1 }));
  }

  /** ギザギザのふきだし */
  function burst(ctx, x, y, rx, ry, fill, edge) {
    const points = (grow) => Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * Math.PI * 2;
      const d = (i % 2 ? 0.74 : 1) * grow;
      return [x + Math.cos(a) * rx * d, y + Math.sin(a) * ry * d];
    });
    poly(ctx, points(1.13), edge);
    poly(ctx, points(1), fill);
  }

  function word(ctx, text, x, y, size, fill = '#fff') {
    ctx.font = `400 ${size}px "Dela Gothic One", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.24;
    ctx.strokeStyle = INK;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  function steps(ctx, x, y) {
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [dy, length] of [[-14, 20], [0, 30], [14, 20]]) {
      ctx.moveTo(x, y + dy);
      ctx.lineTo(x - length, y + dy);
    }
    ctx.stroke();
  }

  // 「あそびかた」の1コマずつ。幅 360・高さ 200 の絵として描く
  const SCENES = {
    find(ctx) {
      meadow(ctx, 360, 200, 3, 16);
      place(ctx, 52, 148, 0.62, 0, () => drawButton(ctx, { color: '#ff5a4f', held: true }));
      sheep(ctx, 124, 66, 0.72, 0, { coat: 0, walk: 1, beat: 1.4 });
      steps(ctx, 78, 66);
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.fillRect(178, 18, 4, 164);
      place(ctx, 232, 148, 0.62, 0, () => drawButton(ctx, { color: '#ff5a4f', held: false }));
      sheep(ctx, 286, 66, 0.72, 0.2, { coat: 0, graze: 1, time: 1 });
      word(ctx, 'あるく', 128, 150, 23);
      word(ctx, 'とまる', 306, 150, 23, '#ffe98a');
    },
    bite(ctx) {
      meadow(ctx, 360, 200, 8, 16);
      sheep(ctx, 84, 122, 0.98, 0.05, { coat: 3 });
      sheep(ctx, 196, 124, 0.9, 0.3, { coat: 0 });
      sheep(ctx, 322, 58, 0.62, 2.6, { coat: 1, graze: 1 });
      burst(ctx, 138, 52, 66, 36, '#fff', INK);
      word(ctx, 'がぶり', 138, 53, 27, '#ff7a6b');
      ctx.globalAlpha = 0.55;
      for (const [x, y, r] of [[288, 140, 15], [306, 152, 11], [298, 124, 9], [272, 152, 8]]) circle(ctx, x, y, r, '#fff');
      ctx.globalAlpha = 1;
    },
    night(ctx) {
      meadow(ctx, 360, 200, 4, 10);
      ctx.fillStyle = 'rgba(22,24,72,.7)';
      ctx.fillRect(0, 0, 360, 200);
      for (const [x, y, r] of [[40, 34, 6], [112, 20, 4], [196, 40, 5], [330, 104, 5], [30, 118, 4]]) drawStar(ctx, x, y, r, '#fff3bd');
      drawMoon(ctx, 292, 48, 24);
      place(ctx, 128, 118, 1.12, -0.16, () => drawWolf(ctx, { color: '#ffc52e', mood: 'happy', food: 5, time: 0.4 }));
      word(ctx, '5ひき！', 286, 146, 32, '#ffd84a');
    },
    whistle(ctx) {
      meadow(ctx, 360, 200, 9, 14);
      ctx.fillStyle = 'rgba(22,34,30,.42)';
      ctx.fillRect(0, 0, 360, 200);
      sheep(ctx, 48, 48, 0.6, 1, { coat: 1 });
      sheep(ctx, 206, 160, 0.6, 3.5, { coat: 6 });
      sheep(ctx, 116, 104, 0.92, 0.1, { coat: 0 });
      for (const [width, color] of [[11, '#fff'], [6, '#5fd3e8']]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.arc(116, 104, 62, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.lineCap = 'round';
      ctx.setLineDash([11, 15]);
      for (const [width, color] of [[11, '#fff'], [6, '#5fd3e8']]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(190, 98);
        ctx.lineTo(240, 92);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      place(ctx, 296, 84, 0.82, 0, () => drawButton(ctx, { color: '#8fd14f', held: false }));
      word(ctx, 'ギクッ', 296, 156, 27, '#ff9d92');
    },
    again(ctx) {
      meadow(ctx, 360, 200, 6, 14);
      place(ctx, 92, 104, 0.92, 2.9, () => drawWolf(ctx, { color: '#a97bff', mood: 'shock', time: 0.3, run: 1 }));
      for (const [x, y, angle, coat] of [[196, 62, 0.3, 0], [264, 118, 2.8, 4], [326, 56, 1.8, 3], [186, 150, 5.6, 1], [330, 164, 3.6, 0]]) sheep(ctx, x, y, 0.66, angle, { coat });
      word(ctx, '？', 262, 52, 40, '#ffe98a');
    },
  };

  function paintScene(canvas, name) {
    const ctx = canvas.getContext('2d');
    const paint = () => {
      ctx.setTransform(canvas.width / 360, 0, 0, canvas.width / 360, 0, 0);
      SCENES[name](ctx);
    };
    paint();
    // 絵の中の文字は、字体が読みこまれてから描きなおす
    document.fonts?.load('400 20px "Dela Gothic One"').then(paint, () => {});
  }

  Ookami.art = { paintCover, paintScene };
})(globalThis.ShiranpuriOokami = globalThis.ShiranpuriOokami || {});
