// 選択画面のお皿の絵と、「あそびかた」の挿絵。どちらも本編と同じ海と絵を使って描く。
(function (Diver) {
  'use strict';
  const { drawDiver, drawGem, drawPearl, drawMonster, drawSparkle, GEM_COLORS } = Diver.sprites;
  const GOLDEN = 2.39996;

  /** 穴のある海を1枚だけ描いて、2D の canvas に写す */
  function paintSea(ctx, size, { area = 'calm', depth = 0, radius = 0.74 }) {
    const sheet = document.createElement('canvas');
    const water = Diver.createWater(sheet);
    if (!water.ok) {
      ctx.fillStyle = '#1f9db2';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#0d3a62';
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, (size / 2) * radius, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    water.resize(size, size, 1);
    water.setArea(area, true);
    water.draw({ dt: 0, time: 3, hole: { x: size / 2, y: size / 2, r: (size / 2) * radius }, depth, dim: 0, alarm: 0 });
    ctx.drawImage(sheet, 0, 0);
    water.dispose();
  }

  const place = (ctx, x, y, scale, angle, paint) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    paint();
    ctx.restore();
  };

  /** 選択画面のお皿。canvas は正方形で、呼ぶ側が丸く切り抜く */
  function paintCover(canvas) {
    const size = canvas.width;
    const ctx = canvas.getContext('2d');
    paintSea(ctx, size, { depth: 0.6, radius: 0.8 });
    const u = size / 400;
    const at = (x, y) => [size / 2 + x * u, size / 2 + y * u];
    place(ctx, ...at(-52, -78), 0.62 * u, 2.75, () => drawMonster(ctx, 'shark', 0.4, 0.62));
    place(ctx, ...at(66, 72), 0.4 * u, 0.5, () => drawMonster(ctx, 'moray', 1.2, 0.68));
    for (let i = 0; i < 13; i++) {
      const r = 13 * Math.sqrt(i + 0.4);
      place(ctx, ...at(58 + Math.cos(i * GOLDEN) * r, -46 + Math.sin(i * GOLDEN) * r), u, 0, () => drawGem(ctx, { color: GEM_COLORS[i % 5], size: 25, twinkle: i % 6 === 0 ? 1 : 0 }));
    }
    ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round';
    for (const [width, color] of [[9, '#fff'], [5, '#ff5a4f']]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width * u;
      ctx.beginPath();
      ctx.moveTo(...at(-190, 128));
      ctx.quadraticCurveTo(...at(-128, 44), ...at(-42, 62));
      ctx.stroke();
    }
    place(ctx, ...at(-26, 36), 1.62 * u, 0.22, () => drawDiver(ctx, { color: '#ff5a4f', mood: 'happy', time: 0.5, bag: 12, lamp: 0 }));
    for (const [x, y, r] of [[34, 8, 6], [44, -6, 4], [27, -12, 3]]) {
      ctx.strokeStyle = 'rgba(255,255,255,.7)';
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.arc(...at(x, y), r * u, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 「あそびかた」の1コマずつ。幅 360・高さ 200 の絵として描く
  const SCENES = {
    dive(ctx) {
      [['#ff5a4f', 78], ['#ffc52e', 180], ['#8fd14f', 282]].forEach(([color, x], i) => {
        place(ctx, x, 124, 1.15, 0, () => drawDiver(ctx, { color, mood: 'happy', time: 1 + i, bag: 5 }));
        for (let g = 0; g < 3; g++) place(ctx, x - 26 + g * 26, 34 + (g % 2) * 8, 1, 0, () => drawGem(ctx, { color: GEM_COLORS[(g + i) % 5], size: 25, twinkle: g === 1 ? 1 : 0 }));
      });
    },
    surface(ctx) {
      place(ctx, 96, 132, 1.15, 0, () => drawDiver(ctx, { color: '#a97bff', mood: 'worry', time: 2, bag: 8 }));
      place(ctx, 258, 74, 1.3, 0.12, () => drawDiver(ctx, { color: '#ffc52e', mood: 'happy', time: 1, bag: 14 }));
      ctx.strokeStyle = '#fff';
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(258, 188);
      ctx.lineTo(258, 148);
      ctx.moveTo(241, 163);
      ctx.lineTo(258, 145);
      ctx.lineTo(275, 163);
      ctx.stroke();
      place(ctx, 204, 50, 1, 0, () => drawGem(ctx, { color: GEM_COLORS[1], size: 27 }));
      place(ctx, 318, 66, 1, 0, () => drawGem(ctx, { color: GEM_COLORS[2], size: 27, twinkle: 1 }));
    },
    monster(ctx) {
      place(ctx, 84, 100, 0.66, -0.35, () => drawMonster(ctx, 'shark', 0.4, 0.66));
      place(ctx, 206, 104, 0.92, -0.12, () => drawMonster(ctx, 'shark', 1.1, 0));
      place(ctx, 326, 104, 0.9, 0.4, () => drawDiver(ctx, { color: '#ff86c0', mood: 'shock', time: 1 }));
    },
    pearl(ctx) {
      place(ctx, 118, 104, 1.75, 0, () => drawPearl(ctx, 0.4));
      place(ctx, 252, 112, 1.3, -0.1, () => drawDiver(ctx, { color: '#8fd14f', mood: 'happy', time: 1 }));
      drawSparkle(ctx, 190, 44, 12);
      drawSparkle(ctx, 316, 60, 9);
    },
    bait(ctx) {
      place(ctx, 262, 122, 0.86, 0, () => {
        ctx.scale(-1, 1);
        drawMonster(ctx, 'angler', 0.4, 0.25);
      });
      place(ctx, 78, 92, 1.25, 0, () => drawDiver(ctx, { color: '#ff9640', mood: 'happy', time: 1 }));
      place(ctx, 142, 54, 1.3, 0.5, () => {
        Diver.sprites.poly(ctx, [[-14, 0], [-28, -10], [-28, 10]], '#c9d6dd');
        Diver.sprites.ellipse(ctx, 0, 0, 18, 9, 0, '#8fa9b5');
        Diver.sprites.ellipse(ctx, 0, 2, 16, 6, 0, '#dfe9ed');
        Diver.sprites.circle(ctx, 10, -2, 2.4, '#12303f');
      });
    },
  };

  function paintScene(canvas, name) {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(canvas.width / 360, 0, 0, canvas.width / 360, 0, 0);
    SCENES[name](ctx);
  }

  Diver.art = { paintCover, paintScene };
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
