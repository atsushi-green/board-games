// 選択画面のお皿の絵と、「あそびかた」の挿絵。どちらも本編と同じ絵を使って描く。
(function (Penguin) {
  'use strict';
  const { INK, circle, ellipse, poly, drawPenguin, drawSwimmer, drawArrow } = Penguin.sprites;

  const TAU = Math.PI * 2;
  const place = (ctx, x, y, scale, angle, paint) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    paint();
    ctx.restore();
  };

  /** でこぼこの丸 */
  function blob(ctx, x, y, rx, ry, seed, fill, rough = 0.05) {
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * TAU;
      const r = 1 + rough * (Math.sin(a * 3 + seed) + Math.sin(a * 5 + seed * 2.3) * 0.7 + Math.sin(a * 8 + seed * 4) * 0.35);
      ctx.lineTo(x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  /** 沖へ向かって、紙を重ねたように深くなる海と氷 */
  function floe(ctx, x, y, rx, ry, { seed = 1, steps = [[1.75, '#2f96bd'], [1.44, '#52bcd4'], [1.2, '#8edbe3']], crack = 0 } = {}) {
    for (const [size, color] of steps) {
      blob(ctx, x + 3, y + 5, rx * size, ry * size, seed + size, 'rgba(12,50,90,.22)', 0.06);
      blob(ctx, x, y, rx * size, ry * size, seed + size, color, 0.06);
    }
    blob(ctx, x + 7, y + 15, rx, ry, seed, 'rgba(60,140,180,.7)');
    blob(ctx, x + 3, y + 8, rx, ry, seed, '#a4cfe4');
    blob(ctx, x, y, rx, ry, seed, '#fff');
    blob(ctx, x, y, rx * 0.965, ry * 0.95, seed, '#f1f9fe');
    if (!crack) return;
    // ひびの入った、右のはし
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + rx * crack, 0, 999, 999);
    ctx.clip();
    blob(ctx, x, y, rx * 0.965, ry * 0.95, seed, '#b7dcee');
    ctx.strokeStyle = '#4c93b8';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const [sx, sy, points] of [[crack, -0.95, [[0.04, 0.4], [-0.02, 0.8], [0.05, 1.2], [0, 1.9]]], [crack + 0.03, -0.3, [[0.14, 0.1], [0.24, 0]]], [crack + 0.03, 0.35, [[0.12, -0.08], [0.22, 0.06]]]]) {
      ctx.moveTo(x + rx * sx, y + ry * sy);
      for (const [dx, dy] of points) ctx.lineTo(x + rx * (sx + dx), y + ry * (sy + dy));
    }
    ctx.stroke();
    ctx.restore();
  }

  const penguin = (ctx, x, y, scale, angle, look) => {
    ellipse(ctx, x + 6 * scale, y + 14 * scale, 48 * scale, 44 * scale, 0, 'rgba(30,60,100,.26)');
    place(ctx, x, y, scale, angle, () => drawPenguin(ctx, look));
  };

  function splash(ctx, x, y, size) {
    ctx.strokeStyle = '#fff';
    for (const [r, w] of [[1, 0.12], [0.62, 0.17]]) {
      ctx.lineWidth = size * w;
      ctx.beginPath();
      ctx.arc(x, y, size * r, 0, TAU);
      ctx.stroke();
    }
    for (let i = 0; i < 9; i++) circle(ctx, x + Math.cos(i * 0.7 + 0.2) * size * 1.35, y + Math.sin(i * 0.7 + 0.2) * size * 1.25, size * (0.1 + (i % 3) * 0.04), '#fff');
  }

  function word(ctx, text, x, y, size, fill = '#fff', angle = 0) {
    place(ctx, x, y, 1, angle, () => {
      ctx.font = `400 ${size}px "Dela Gothic One", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = size * 0.24;
      ctx.strokeStyle = INK;
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = fill;
      ctx.fillText(text, 0, 0);
    });
  }

  function burst(ctx, x, y, size) {
    for (const [grow, fill] of [[1.25, '#ff8a3c'], [1, '#fff3a8']]) {
      poly(ctx, Array.from({ length: 16 }, (_, i) => {
        const r = size * grow * (i % 2 ? 0.5 : 1);
        return [x + Math.cos((i / 16) * TAU) * r, y + Math.sin((i / 16) * TAU) * r];
      }), fill);
    }
  }

  function dial(ctx, x, y, scale, color, angle, { hidden = false } = {}) {
    place(ctx, x, y, scale, 0, () => {
      circle(ctx, 4, 8, 52, 'rgba(12,40,74,.3)');
      circle(ctx, 0, 0, 51, color);
      circle(ctx, 0, 0, 44, hidden ? '#f6fbff' : '#e8f5fc');
      if (hidden) {
        ctx.strokeStyle = '#b9d9ea';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const [cx, cy] = [Math.cos((i / 3) * Math.PI) * 33, Math.sin((i / 3) * Math.PI) * 33];
          ctx.moveTo(-cx, -cy);
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
        return;
      }
      place(ctx, 0, 0, 0.55, angle, () => drawPenguin(ctx, { color }));
      const [kx, ky] = [Math.cos(angle) * 41, Math.sin(angle) * 41];
      ctx.lineCap = 'round';
      for (const [width, paint] of [[15, '#fff'], [9, color]]) {
        ctx.lineWidth = width;
        ctx.strokeStyle = paint;
        ctx.beginPath();
        ctx.moveTo(kx * 0.45, ky * 0.45);
        ctx.lineTo(kx, ky);
        ctx.stroke();
      }
      circle(ctx, kx, ky, 15, '#fff');
      circle(ctx, kx, ky, 11, color);
    });
  }

  function snow(ctx, width, height, count) {
    ctx.fillStyle = 'rgba(226,240,250,.5)';
    ctx.fillRect(0, 0, width, height);
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const [a, b, c] = [(i * 0.618034) % 1, (i * 0.754878) % 1, (i * 0.56984) % 1];
      ctx.strokeStyle = `rgba(255,255,255,${0.5 + b * 0.5})`;
      ctx.lineWidth = 1.5 + c * 3;
      ctx.beginPath();
      ctx.moveTo(a * width, c * height);
      ctx.lineTo(a * width + 8 + b * 16, c * height - 4 - b * 7);
      ctx.stroke();
    }
  }

  /** 選択画面のお皿。canvas は正方形で、呼ぶ側が丸く切り抜く */
  function paintCover(canvas) {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(canvas.width / 400, 0, 0, canvas.width / 400, 0, 0);
    ctx.fillStyle = '#1f719f';
    ctx.fillRect(0, 0, 400, 400);
    floe(ctx, 190, 208, 128, 116, { seed: 2, crack: 0.62, steps: [[1.62, '#2f96bd'], [1.36, '#52bcd4'], [1.16, '#8edbe3']] });
    penguin(ctx, 118, 138, 0.62, 0.7, { color: '#8fd14f' });
    penguin(ctx, 216, 122, 0.62, 2.3, { color: '#5fd3e8' });
    penguin(ctx, 100, 236, 0.62, -0.3, { color: '#ffc52e' });
    penguin(ctx, 198, 296, 0.62, -1.4, { color: '#a97bff' });
    ctx.strokeStyle = 'rgba(120,175,210,.45)';
    ctx.lineWidth = 34;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(126, 196);
    ctx.lineTo(196, 205);
    ctx.stroke();
    penguin(ctx, 212, 208, 0.84, 0.1, { color: '#ff5a4f', pose: 'slide' });
    burst(ctx, 278, 214, 24);
    splash(ctx, 340, 222, 40);
    penguin(ctx, 334, 218, 0.72, 2.9, { color: '#ff86c0', pose: 'up' });
  }

  const SEA = '#2f96bd';
  // 「あそびかた」の1コマずつ。幅 360・高さ 200 の絵として描く
  const SCENES = {
    aim(ctx) {
      floe(ctx, 236, 96, 122, 84, { seed: 3 });
      for (const [x, y] of [[168, 74], [216, 138]]) {
        place(ctx, x, y, 0.46, -0.25, () => drawArrow(ctx, { length: 190, color: '#ff5a4f' }));
        penguin(ctx, x, y, 0.46, -0.25, { color: '#ff5a4f' });
      }
      penguin(ctx, 296, 134, 0.42, 3.6, { color: '#8fd14f' });
      dial(ctx, 58, 134, 0.95, '#ff5a4f', -0.25);
    },
    storm(ctx) {
      floe(ctx, 236, 100, 122, 84, { seed: 5 });
      penguin(ctx, 190, 88, 0.52, 0.2, { color: '#ff5a4f' });
      penguin(ctx, 282, 116, 0.52, 3, { color: '#ffc52e' });
      snow(ctx, 360, 200, 90);
      dial(ctx, 58, 134, 0.95, '#ff5a4f', 0, { hidden: true });
      word(ctx, '？', 58, 136, 38);
      word(ctx, '？', 236, 60, 46, '#d7f1ff');
    },
    knock(ctx) {
      floe(ctx, 130, 104, 128, 92, { seed: 7 });
      ctx.strokeStyle = 'rgba(120,175,210,.45)';
      ctx.lineWidth = 26;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(60, 88);
      ctx.lineTo(160, 98);
      ctx.stroke();
      penguin(ctx, 182, 102, 0.62, 0.1, { color: '#ff5a4f', pose: 'slide' });
      burst(ctx, 232, 106, 19);
      splash(ctx, 292, 112, 32);
      penguin(ctx, 288, 110, 0.56, 2.8, { color: '#5fd3e8', pose: 'up' });
      word(ctx, '+1', 306, 44, 38, '#ffd84a', 0.1);
    },
    leap(ctx) {
      floe(ctx, 240, 96, 118, 82, { seed: 4 });
      splash(ctx, 66, 146, 28);
      ctx.setLineDash([3, 13]);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(78, 128);
      ctx.quadraticCurveTo(112, 64, 164, 82);
      ctx.stroke();
      ctx.setLineDash([]);
      place(ctx, 66, 146, 0.5, -0.4, () => drawSwimmer(ctx, { color: '#a97bff' }));
      penguin(ctx, 204, 92, 0.62, 0.1, { color: '#a97bff', pose: 'slide' });
      penguin(ctx, 292, 120, 0.46, 3.3, { color: '#8fd14f' });
    },
    stay(ctx) {
      floe(ctx, 168, 100, 128, 82, { seed: 6, crack: 0.42 });
      penguin(ctx, 98, 82, 0.5, 0.4, { color: '#ffc52e' });
      penguin(ctx, 158, 124, 0.5, -0.5, { color: '#ff86c0' });
      penguin(ctx, 254, 100, 0.5, 2.9, { color: '#5fd3e8', pose: 'up' });
      word(ctx, '+2', 98, 34, 28, '#ffd84a', -0.08);
      word(ctx, '+2', 158, 172, 28, '#ffd84a', 0.06);
      word(ctx, 'ピキッ', 304, 40, 24, '#d7f1ff', 0.12);
    },
  };

  function paintScene(canvas, name) {
    const ctx = canvas.getContext('2d');
    const paint = () => {
      ctx.setTransform(canvas.width / 360, 0, 0, canvas.width / 360, 0, 0);
      ctx.fillStyle = SEA;
      ctx.fillRect(0, 0, 360, 200);
      SCENES[name](ctx);
    };
    paint();
    // 絵の中の文字は、字体が読みこまれてから描きなおす
    document.fonts?.load('400 20px "Dela Gothic One"').then(paint, () => {});
  }

  Penguin.art = { paintCover, paintScene };
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
