// 料理の絵。どの料理も「円盤の積み重ね」として持ち、傾いても、ひっくり返っても描ける。
//
//   wall … 器の外側。下から上へ [高さ, 半径] を並べた形と、その色
//   face … 器の口の高さに描く、中身の絵
//   heap … 口より上に盛り上がっている分。[高さ, 半径, 色か絵]
//   bits … ひっくり返ったときに飛びちる中身の色
//
// 長さはすべて、お皿の半径を 1 とした値。光は左上から当たっている。
(function (Gaeshi) {
  'use strict';
  const { DISHES } = Gaeshi.config;
  const { plane } = Gaeshi.space;
  const TAU = Math.PI * 2;
  const REACH = 1.22; // 絵の端。取っ手のように、器の口より外に出るものがある

  // ───────── 描くための小さな部品 ─────────

  /** 毎回同じ散らばりになる乱数 */
  function dice(seed) {
    let a = seed;
    return () => {
      a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
      return a / 4294967296;
    };
  }

  function disc(ctx, x, y, r, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  function oval(ctx, x, y, rx, ry, turn, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, turn, 0, TAU);
    ctx.fill();
  }

  function ring(ctx, r, width, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
  }

  function line(ctx, points, width, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y));
    ctx.stroke();
  }

  /** 点をなめらかにつないだ、閉じた形 */
  function blob(ctx, points, fill) {
    const middle = ([ax, ay], [bx, by]) => [(ax + bx) / 2, (ay + by) / 2];
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(...middle(points[points.length - 1], points[0]));
    points.forEach((p, i) => ctx.quadraticCurveTo(...p, ...middle(p, points[(i + 1) % points.length])));
    ctx.closePath();
    ctx.fill();
  }

  /** (x, y) に、angle だけまわして描く */
  function at(ctx, x, y, angle, paint) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    paint();
    ctx.restore();
  }

  /** 半径 r の円の中に描く */
  function inside(ctx, r, paint) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.clip();
    paint();
    ctx.restore();
  }

  /** 左上が明るく、右下が暗い円 */
  function lit(ctx, r, light, dark) {
    const shade = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    shade.addColorStop(0, light);
    shade.addColorStop(1, dark);
    disc(ctx, 0, 0, r, shade);
  }

  /** 器の内側。ふちの影が左上から落ちる */
  function hollow(ctx, r, paint) {
    inside(ctx, r, () => {
      paint();
      const shade = ctx.createRadialGradient(r * 0.16, r * 0.2, r * 0.72, 0, 0, r * 1.02);
      shade.addColorStop(0, 'rgba(30,10,0,0)');
      shade.addColorStop(1, 'rgba(30,10,0,.42)');
      ctx.fillStyle = shade;
      ctx.fillRect(-r, -r, r * 2, r * 2);
    });
  }

  /** 汁のつや */
  const gloss = (ctx, r) => {
    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = r * 0.07;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.83, Math.PI * 1.08, Math.PI * 1.36);
    ctx.stroke();
  };

  function grains(ctx, r, count, seed = 3) {
    const random = dice(seed);
    for (let i = 0; i < count; i++) {
      const far = Math.sqrt(random()) * r * 0.94;
      const a = random() * TAU;
      oval(ctx, Math.cos(a) * far, Math.sin(a) * far, 0.055, 0.03, random() * TAU, random() < 0.6 ? '#ffffff' : '#e2dac4');
    }
  }

  const rice = (ctx, r, seed) => {
    lit(ctx, r, '#fffef8', '#f0ead8');
    grains(ctx, r, Math.round(r * r * 150), seed);
  };

  /** 小口切りのねぎ */
  function negi(ctx, x, y, r = 0.06) {
    disc(ctx, x, y, r, '#8cc152');
    disc(ctx, x, y, r * 0.55, '#e6f4c8');
  }

  /** 散らして描く。spots は [x, y] の並び */
  const scatter = (spots, paint) => spots.forEach(([x, y], i) => paint(x, y, i));

  // ───────── 器の形 ─────────

  const SHAPES = {
    bowl: [[0, 0.46], [0.12, 0.6], [0.32, 0.8], [0.62, 0.94], [1, 1]],
    plate: [[0, 0.62], [0.55, 0.9], [1, 1]],
    cup: [[0, 0.78], [0.3, 0.88], [1, 1]],
    pot: [[0, 0.7], [0.25, 0.9], [0.6, 0.99], [1, 1]],
    tub: [[0, 0.93], [1, 1]],
    dome: [[0, 0.5], [0.3, 0.82], [0.62, 0.96], [1, 1]],
  };

  /** 色を混ぜる。#rrggbb どうし */
  function mix(a, b, k) {
    const channel = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    return `rgb(${[0, 1, 2].map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * k)).join(',')})`;
  }

  /** 器の外側を、下から上への円盤にする。bands は [高さの割合, 幅, 色] の帯 */
  function wall(shape, height, dark, light, bands = []) {
    const points = SHAPES[shape];
    const steps = Math.max(4, Math.round(height * 9));
    return Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      const n = points.findIndex(([h]) => h >= t);
      const [h1, r1] = points[n];
      const [h0, r0] = points[Math.max(0, n - 1)];
      const radius = h1 === h0 ? r1 : r0 + ((r1 - r0) * (t - h0)) / (h1 - h0);
      const band = bands.find(([where, width]) => Math.abs(t - where) <= width);
      return [t * height, radius, band ? band[2] : mix(dark, light, t)];
    });
  }

  // ───────── 料理 ─────────

  const ART = {
    gohan: {
      wall: wall('bowl', 0.72, '#1f466e', '#4d84b6', [[0.72, 0.08, '#f2f6f8']]),
      face(ctx) {
        lit(ctx, 1, '#ffffff', '#d3dfe6');
        ring(ctx, 0.95, 0.045, '#3f74a8');
        hollow(ctx, 0.88, () => rice(ctx, 0.9, 3));
      },
      heap: [[0.8, 0.78, '#ded6c0'], [0.86, 0.72, '#ebe5d3'], [0.92, 0.62, '#f6f1e4'], [0.97, 0.5, (ctx) => rice(ctx, 0.5, 8)]],
      bits: ['#fffdf5', '#fffdf5', '#f0ead8'],
      hot: true,
    },
    miso: {
      wall: wall('bowl', 0.66, '#1c0c0a', '#46201a', [[0.9, 0.06, '#c9973f']]),
      face(ctx) {
        lit(ctx, 1, '#5a2a22', '#241009');
        hollow(ctx, 0.9, () => {
          disc(ctx, 0, 0, 0.9, '#b8252b');
          disc(ctx, 0, 0, 0.82, '#b57434');
          for (const [x, y, r] of [[-0.3, -0.25, 0.42], [0.35, 0.2, 0.4], [0.1, -0.5, 0.25], [-0.35, 0.42, 0.26]]) disc(ctx, x, y, r, 'rgba(226,172,102,.55)');
          scatter([[-0.42, 0.1], [-0.02, 0.38], [0.34, -0.28], [-0.1, -0.24]], (x, y, i) => at(ctx, x, y, i * 0.7 + 0.2, () => {
            ctx.fillStyle = '#d9cfb6';
            ctx.fillRect(-0.13, -0.11, 0.27, 0.27);
            ctx.fillStyle = '#fffdf4';
            ctx.fillRect(-0.14, -0.14, 0.26, 0.26);
          }));
          scatter([[0.42, 0.2], [-0.42, -0.36], [0.14, 0.04]], (x, y, i) => at(ctx, x, y, i * 1.3, () => blob(ctx, [[-0.2, -0.06], [-0.05, -0.13], [0.18, -0.08], [0.1, 0.03], [0.2, 0.12], [-0.06, 0.09], [-0.22, 0.08]], '#24482c')));
          scatter([[0.16, 0.56], [0.56, -0.08], [-0.2, 0.62], [0.06, -0.56]], (x, y) => negi(ctx, x, y));
          gloss(ctx, 0.86);
        });
      },
      bits: ['#b57434', '#c98a48', '#fffdf4', '#24482c'],
      hot: true,
    },
    shake: {
      wall: wall('plate', 0.2, '#5f7b7f', '#a9bfc0'),
      face(ctx) {
        lit(ctx, 1, '#f1f5f2', '#c3d0cf');
        ring(ctx, 0.96, 0.07, '#5f868c');
        ring(ctx, 0.74, 0.02, 'rgba(95,134,140,.5)');
        at(ctx, -0.06, 0.06, -0.32, () => {
          blob(ctx, [[-0.66, -0.12], [-0.5, -0.4], [0.1, -0.4], [0.62, -0.2], [0.66, 0.1], [0.2, 0.32], [-0.5, 0.36]], 'rgba(70,50,40,.28)');
          blob(ctx, [[-0.7, -0.2], [-0.52, -0.46], [0.1, -0.46], [0.6, -0.28], [0.64, 0.02], [0.2, 0.24], [-0.52, 0.28]], '#6e4a35');
          blob(ctx, [[-0.62, -0.18], [-0.48, -0.42], [0.1, -0.43], [0.58, -0.26], [0.6, 0], [0.18, 0.13], [-0.5, 0.16]], '#ee7f4f');
          for (const x of [-0.4, -0.18, 0.04, 0.26, 0.44]) line(ctx, [[x - 0.05, -0.32], [x + 0.05, -0.14], [x, 0.04]], 0.035, '#ffc49e');
          for (const x of [-0.3, 0.12]) line(ctx, [[x, -0.36], [x + 0.16, 0.06]], 0.05, 'rgba(120,56,20,.45)');
        });
        blob(ctx, [[0.3, 0.34], [0.46, 0.2], [0.64, 0.3], [0.66, 0.48], [0.46, 0.58], [0.3, 0.5]], '#c9d2cf');
        blob(ctx, [[0.29, 0.31], [0.45, 0.17], [0.62, 0.27], [0.63, 0.44], [0.45, 0.53], [0.29, 0.46]], '#ffffff');
        disc(ctx, 0.46, 0.35, 0.06, '#d98f3a');
        at(ctx, -0.4, 0.5, 0.5, () => {
          blob(ctx, [[0, -0.2], [0.16, -0.04], [0.12, 0.16], [0, 0.24], [-0.12, 0.16], [-0.16, -0.04]], '#4f8a3a');
          line(ctx, [[0, -0.12], [0, 0.18]], 0.025, '#8fbf6a');
        });
      },
      bits: ['#ee7f4f', '#ffc49e', '#6e4a35', '#ffffff'],
    },
    natto: {
      wall: wall('bowl', 0.74, '#33404a', '#6c808c'),
      face(ctx) {
        lit(ctx, 1, '#9fb0ba', '#51626d');
        hollow(ctx, 0.86, () => {
          disc(ctx, 0, 0, 0.88, '#8a5a24');
          const random = dice(21);
          for (let i = 0; i < 58; i++) {
            const far = Math.sqrt(random()) * 0.78;
            const a = random() * TAU;
            const [x, y, turn] = [Math.cos(a) * far, Math.sin(a) * far, random() * TAU];
            oval(ctx, x + 0.015, y + 0.03, 0.12, 0.09, turn, '#6b4217');
            oval(ctx, x, y, 0.115, 0.085, turn, random() < 0.5 ? '#c08a3e' : '#b07630');
            oval(ctx, x - 0.03, y - 0.03, 0.035, 0.02, turn, 'rgba(255,240,205,.8)');
          }
          for (const [a, b, c] of [[-0.6, -0.2, 0.3], [-0.2, 0.5, 0.1], [0.1, -0.55, 0.5]]) line(ctx, [[a, b], [a + 0.3, b + c * 0.5], [a + 0.7, b + c]], 0.018, 'rgba(255,250,232,.8)');
          scatter([[-0.3, -0.3], [0.32, 0.3], [0.4, -0.2], [-0.2, 0.36], [0, 0.1], [0.12, -0.44]], (x, y) => negi(ctx, x, y, 0.085));
          disc(ctx, -0.42, 0.14, 0.14, '#e9b520');
        });
      },
      bits: ['#b07630', '#c08a3e', '#8a5a24', '#8cc152'],
    },
    ocha: {
      wall: wall('cup', 1.35, '#26485a', '#3f7088', [[0.8, 0.1, '#e5dcc6']]),
      face(ctx) {
        lit(ctx, 1, '#f6f0df', '#cfc5ab');
        hollow(ctx, 0.82, () => {
          lit(ctx, 0.84, '#a9b647', '#7d8d2b');
          gloss(ctx, 0.8);
          line(ctx, [[0.14, 0.06], [0.2, 0.3]], 0.07, '#5d6b1f');
        });
      },
      bits: ['#9cab3e', '#9cab3e', '#b9c65c'],
      hot: true,
    },
    ohitsu: {
      wall: wall('tub', 0.56, '#a06f36', '#dcae6c', [[0.25, 0.09, '#a85a24'], [0.72, 0.09, '#a85a24']]),
      face(ctx) {
        lit(ctx, 1, '#edc98d', '#c08c4a');
        for (let i = 0; i < 20; i++) at(ctx, 0, 0, (i / 20) * TAU, () => line(ctx, [[0.87, 0], [0.99, 0]], 0.012, 'rgba(110,66,24,.6)'));
        hollow(ctx, 0.86, () => rice(ctx, 0.88, 5));
        at(ctx, 0.16, 0.14, -0.72, () => {
          ctx.fillStyle = 'rgba(80,50,20,.28)';
          ctx.fillRect(-0.02, -0.03, 1.02, 0.18);
          oval(ctx, -0.18, 0.07, 0.33, 0.24, 0, 'rgba(80,50,20,.28)');
          ctx.fillStyle = '#c98f4b';
          ctx.fillRect(0, -0.08, 1, 0.16);
          oval(ctx, -0.18, 0, 0.32, 0.23, 0, '#d9a25d');
          oval(ctx, -0.2, -0.03, 0.22, 0.13, 0, '#e8bb7c');
          grains(ctx, 0.16, 7, 12);
        });
      },
      bits: ['#fffdf5', '#fffdf5', '#fffdf5', '#f0ead8'],
      hot: true,
    },
    ramen: {
      wall: wall('bowl', 0.66, '#7d160e', '#d13a26', [[0.8, 0.07, '#f7e9cf']]),
      face(ctx) {
        lit(ctx, 1, '#fffaf0', '#e6d6bd');
        // 雷文のふち飾り
        for (let i = 0; i < 26; i++) {
          at(ctx, 0, 0, (i / 26) * TAU, () => line(ctx, [[0.9, -0.075], [0.9, 0.06], [0.98, 0.06], [0.98, -0.035], [0.94, -0.035], [0.94, 0.015]], 0.02, '#c62f1c'));
        }
        hollow(ctx, 0.85, () => {
          lit(ctx, 0.88, '#dd9238', '#b8691f');
          for (let i = 0; i < 11; i++) {
            ctx.strokeStyle = i % 2 ? '#f6d271' : '#eec052';
            ctx.lineWidth = 0.05;
            ctx.beginPath();
            ctx.arc(-0.25 + (i % 3) * 0.12, 0.2, 0.2 + i * 0.045, 0.3 + i * 0.12, 2.9 + i * 0.1);
            ctx.stroke();
          }
          ctx.fillStyle = '#1d2a22'; // のり
          at(ctx, 0.5, -0.44, 0.75, () => ctx.fillRect(-0.3, -0.24, 0.6, 0.42));
          for (const [x, y] of [[-0.34, -0.36], [0.06, -0.44]]) { // チャーシュー
            disc(ctx, x + 0.02, y + 0.04, 0.27, 'rgba(70,30,8,.4)');
            disc(ctx, x, y, 0.27, '#8b4a26');
            disc(ctx, x, y, 0.235, '#d99a72');
            ctx.strokeStyle = '#f5d3b5';
            ctx.lineWidth = 0.035;
            ctx.beginPath();
            for (let a = 0; a < 9; a += 0.4) ctx.lineTo(x + Math.cos(a) * a * 0.022, y + Math.sin(a) * a * 0.022);
            ctx.stroke();
          }
          at(ctx, 0.44, 0.2, 0.5, () => { // 味玉
            oval(ctx, 0.02, 0.04, 0.2, 0.25, 0, 'rgba(70,30,8,.4)');
            oval(ctx, 0, 0, 0.2, 0.25, 0, '#f6ead6');
            disc(ctx, 0, 0.03, 0.13, '#f09a1f');
            oval(ctx, -0.04, -0.02, 0.04, 0.03, 0, '#ffd27a');
          });
          at(ctx, -0.5, 0.26, 0.2, () => { // なると
            for (let i = 0; i < 12; i++) disc(ctx, Math.cos((i / 12) * TAU) * 0.15, Math.sin((i / 12) * TAU) * 0.15, 0.05, '#ffffff');
            disc(ctx, 0, 0, 0.16, '#ffffff');
            ctx.strokeStyle = '#ee6f9b';
            ctx.lineWidth = 0.04;
            ctx.beginPath();
            for (let a = 1; a < 8.5; a += 0.4) ctx.lineTo(Math.cos(a) * a * 0.014, Math.sin(a) * a * 0.014);
            ctx.stroke();
          });
          for (const y of [0.36, 0.45, 0.54]) line(ctx, [[-0.16, y], [0.2, y + 0.06]], 0.06, '#c48a3c');
          scatter([[0.02, 0.1], [-0.12, 0], [0.12, -0.04], [0.6, 0.02], [-0.02, 0.24]], (x, y) => negi(ctx, x, y, 0.055));
          gloss(ctx, 0.84);
        });
      },
      bits: ['#f6d271', '#eec052', '#dd9238', '#d99a72', '#ffffff'],
      hot: true,
    },
    gyoza: {
      wall: wall('plate', 0.2, '#7e8f9e', '#d6e0e7'),
      face(ctx) {
        lit(ctx, 1, '#ffffff', '#d9e2e8');
        ring(ctx, 0.95, 0.05, '#2f659c');
        ring(ctx, 0.87, 0.018, '#2f659c');
        for (let i = 0; i < 5; i++) {
          at(ctx, -0.5 + i * 0.25, 0.02 + Math.abs(i - 2) * 0.03, 0.12, () => {
            blob(ctx, [[-0.06, -0.52], [0.16, -0.3], [0.2, 0], [0.16, 0.34], [-0.04, 0.54], [-0.12, 0.3], [-0.13, -0.3]], 'rgba(60,50,40,.25)');
            blob(ctx, [[-0.08, -0.56], [0.13, -0.32], [0.17, 0], [0.13, 0.3], [-0.07, 0.5], [-0.14, 0.26], [-0.15, -0.3]], '#f4e2b8');
            blob(ctx, [[-0.1, -0.44], [0, -0.28], [0.02, 0], [0, 0.26], [-0.09, 0.4], [-0.14, 0.2], [-0.15, -0.26]], '#c67c2c');
            for (const y of [-0.28, -0.12, 0.05, 0.21]) line(ctx, [[0.06, y], [0.15, y - 0.03]], 0.025, '#d3b67c');
          });
        }
        scatter([[0.62, 0.42], [0.5, 0.58], [0.7, 0.24]], (x, y) => negi(ctx, x, y, 0.05));
      },
      bits: ['#f4e2b8', '#c67c2c', '#f4e2b8', '#8cc152'],
    },
    curry: {
      wall: wall('plate', 0.3, '#8b98a0', '#e3e9ec'),
      face(ctx) {
        lit(ctx, 1, '#ffffff', '#d6dde1');
        ring(ctx, 0.96, 0.03, '#c9a24a');
        hollow(ctx, 0.8, () => {
          disc(ctx, 0, 0, 0.82, '#8c4c14');
          blob(ctx, [[-0.2, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.1, 0.9], [0.06, 0.3], [-0.14, -0.1], [0.1, -0.5]], '#a45e1c');
          blob(ctx, [[-0.95, -0.9], [-0.16, -0.86], [-0.02, -0.42], [-0.2, -0.02], [-0.02, 0.36], [-0.18, 0.9], [-0.95, 0.9]], '#d9d0b8');
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(-0.95, -0.9);
          ctx.quadraticCurveTo(-0.1, -0.9, -0.08, -0.42);
          ctx.quadraticCurveTo(-0.3, 0, -0.08, 0.36);
          ctx.quadraticCurveTo(-0.16, 0.9, -0.95, 0.9);
          ctx.clip();
          rice(ctx, 0.84, 9);
          ctx.restore();
          scatter([[0.3, -0.34], [0.52, 0.2], [0.16, 0.5]], (x, y, i) => at(ctx, x, y, i, () => { // にんじん
            blob(ctx, [[-0.13, -0.1], [0.12, -0.12], [0.15, 0.08], [-0.08, 0.13]], '#c95a12');
            blob(ctx, [[-0.13, -0.13], [0.11, -0.14], [0.13, 0.04], [-0.09, 0.09]], '#f08a2c');
          }));
          scatter([[0.5, -0.12], [0.24, 0.12], [0.44, 0.5]], (x, y, i) => at(ctx, x, y, i * 2, () => { // じゃがいも
            blob(ctx, [[-0.15, -0.09], [0.08, -0.15], [0.16, 0.05], [-0.04, 0.14]], '#b98a35');
            blob(ctx, [[-0.15, -0.12], [0.07, -0.17], [0.14, 0], [-0.05, 0.1]], '#f0d07c');
          }));
          scatter([[0.1, -0.12], [0.62, -0.36], [0.34, 0.34], [0.12, 0.24]], (x, y) => disc(ctx, x, y, 0.05, '#6fa838'));
          scatter([[-0.5, 0.32], [-0.42, 0.42], [-0.56, 0.44], [-0.46, 0.54]], (x, y) => blob(ctx, [[x - 0.07, y - 0.04], [x + 0.05, y - 0.06], [x + 0.07, y + 0.04], [x - 0.04, y + 0.06]], '#d8342c'));
          gloss(ctx, 0.78);
        });
      },
      bits: ['#a45e1c', '#a45e1c', '#f08a2c', '#fffdf5', '#d8342c'],
      hot: true,
    },
    onigiri: {
      wall: wall('plate', 0.26, '#2c3a41', '#5d727c'),
      face(ctx) {
        lit(ctx, 1, '#74909c', '#3a4d56');
        ring(ctx, 0.93, 0.04, 'rgba(215,232,238,.55)');
        for (const [x, y] of [[0.44, 0.46], [0.62, 0.24]]) { // たくあん
          at(ctx, x, y, -0.7, () => {
            ctx.fillStyle = '#c99a12';
            ctx.beginPath();
            ctx.arc(0, 0.02, 0.2, 0, Math.PI);
            ctx.fill();
            ctx.fillStyle = '#ffd83a';
            ctx.beginPath();
            ctx.arc(0, -0.02, 0.2, 0, Math.PI);
            ctx.fill();
          });
        }
      },
      heap: [[0.3, 0, (ctx) => {
        at(ctx, -0.12, -0.06, -0.12, () => {
          const triangle = (s) => [[0, -0.98 * s], [0.4 * s, -0.5 * s], [0.86 * s, 0.38 * s], [0.62 * s, 0.68 * s], [0, 0.7 * s], [-0.62 * s, 0.68 * s], [-0.86 * s, 0.38 * s], [-0.4 * s, -0.5 * s]];
          ctx.translate(0.05, 0.07);
          blob(ctx, triangle(0.8), 'rgba(15,25,30,.4)');
          ctx.translate(-0.05, -0.07);
          blob(ctx, triangle(0.8), '#dfd8c4');
          ctx.translate(-0.02, -0.03);
          blob(ctx, triangle(0.75), '#fffef8');
          grains(ctx, 0.42, 34, 6);
          blob(ctx, [[-0.2, 0.02], [0.2, 0.02], [0.23, 0.5], [0.2, 0.62], [-0.2, 0.62], [-0.23, 0.5]], '#1c2b24');
          line(ctx, [[-0.15, 0.12], [-0.15, 0.5]], 0.02, 'rgba(150,190,165,.35)');
        });
      }]],
      bits: ['#fffdf5', '#fffdf5', '#1c2b24', '#ffd83a'],
    },
    mugicha: {
      wall: wall('cup', 1.5, '#7a3e12', '#c98a4e', [[0.9, 0.1, '#d5e6ea']]),
      face(ctx) {
        lit(ctx, 1, '#f2fbfd', '#b4ced5');
        hollow(ctx, 0.87, () => {
          lit(ctx, 0.88, '#c57a34', '#8a4513');
          scatter([[-0.26, -0.2], [0.3, 0.05], [-0.1, 0.4]], (x, y, i) => at(ctx, x, y, i * 0.9 + 0.3, () => {
            ctx.fillStyle = 'rgba(255,255,255,.4)';
            ctx.fillRect(-0.22, -0.22, 0.44, 0.44);
            ctx.strokeStyle = 'rgba(255,255,255,.9)';
            ctx.lineWidth = 0.05;
            ctx.strokeRect(-0.22, -0.22, 0.44, 0.44);
          }));
          gloss(ctx, 0.84);
        });
      },
      bits: ['#b0642a', '#b0642a', '#e4f3f7', '#e4f3f7'],
    },
    suika: {
      wall: wall('dome', 0.78, '#17491f', '#3f9147', [[0.35, 0.06, '#123a19'], [0.7, 0.06, '#123a19']]),
      face(ctx) {
        disc(ctx, 0, 0, 1, '#2c7a35');
        for (let i = 0; i < 16; i++) at(ctx, 0, 0, (i / 16) * TAU, () => line(ctx, [[0.95, 0], [1, 0]], 0.09, '#143f1b'));
        disc(ctx, 0, 0, 0.93, '#dff0c4');
        disc(ctx, 0, 0, 0.88, '#f8b9a8');
        lit(ctx, 0.85, '#f8635a', '#dc2f33');
        for (let i = 0; i < 6; i++) at(ctx, 0, 0, (i / 6) * TAU + 0.2, () => oval(ctx, 0.4, 0, 0.26, 0.05, 0, 'rgba(255,170,150,.35)'));
        for (const [r, n, shift] of [[0.62, 14, 0], [0.36, 8, 0.3]]) {
          for (let i = 0; i < n; i++) {
            at(ctx, 0, 0, (i / n) * TAU + shift, () => {
              oval(ctx, r, 0, 0.055, 0.032, 0, '#2a1512');
              oval(ctx, r - 0.015, -0.01, 0.015, 0.008, 0, 'rgba(255,255,255,.7)');
            });
          }
        }
        ctx.strokeStyle = 'rgba(255,255,255,.4)';
        ctx.lineWidth = 0.05;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, 0.74, Math.PI * 1.1, Math.PI * 1.36);
        ctx.stroke();
      },
      bits: ['#e8413c', '#e8413c', '#f8635a', '#2a1512', '#2c7a35'],
    },
    nabe: {
      wall: wall('pot', 0.46, '#3d2a20', '#80604c', [[0.8, 0.1, '#5d7c78']]),
      face(ctx) {
        for (const side of [-1, 1]) { // 取っ手
          at(ctx, side * 1.04, 0, 0, () => {
            blob(ctx, [[-0.12, -0.26], [0.12, -0.2], [0.14, 0], [0.12, 0.2], [-0.12, 0.26]], '#4c3528');
            blob(ctx, [[-0.12, -0.21], [0.07, -0.16], [0.09, 0], [0.07, 0.16], [-0.12, 0.21]], '#8a6852');
          });
        }
        lit(ctx, 1, '#a78770', '#5f4435');
        ring(ctx, 0.93, 0.05, '#6f918c');
        hollow(ctx, 0.87, () => {
          lit(ctx, 0.9, '#f0d79c', '#cfa861');
          scatter([[-0.5, -0.38], [-0.62, -0.12], [-0.3, -0.58]], (x, y, i) => at(ctx, x, y, i * 0.8, () => { // 白菜
            blob(ctx, [[-0.24, -0.16], [0, -0.24], [0.26, -0.12], [0.2, 0.1], [0, 0.2], [-0.24, 0.12]], '#9cc466');
            blob(ctx, [[-0.12, -0.14], [0.04, -0.17], [0.12, 0], [0.04, 0.16], [-0.12, 0.1]], '#f6f7dc');
          }));
          scatter([[0.36, -0.52], [0.6, -0.34], [0.4, -0.24]], (x, y, i) => at(ctx, x, y, 0.3 + i * 0.12, () => { // 豆腐
            ctx.fillStyle = '#d3c6a5';
            ctx.fillRect(-0.12, -0.09, 0.26, 0.26);
            ctx.fillStyle = '#fffdf4';
            ctx.fillRect(-0.13, -0.13, 0.25, 0.25);
          }));
          scatter([[-0.02, -0.3], [0.2, 0.62]], (x, y) => { // しいたけ
            disc(ctx, x + 0.015, y + 0.03, 0.18, 'rgba(60,34,10,.4)');
            disc(ctx, x, y, 0.18, '#7c4a26');
            for (const a of [0, TAU / 6, TAU / 3]) at(ctx, x, y, a, () => line(ctx, [[-0.12, 0], [0.12, 0]], 0.04, '#f1dfc0'));
          });
          scatter([[0.52, 0.08], [0.5, 0.32]], (x, y, i) => at(ctx, x, y, i * 0.5, () => { // えび
            ctx.strokeStyle = '#e2562c';
            ctx.lineWidth = 0.13;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(0, 0, 0.13, 0.4, 4.6);
            ctx.stroke();
            ctx.strokeStyle = '#ffd9c2';
            ctx.lineWidth = 0.03;
            for (let a = 0.7; a < 4.4; a += 0.7) {
              ctx.beginPath();
              ctx.moveTo(Math.cos(a) * 0.08, Math.sin(a) * 0.08);
              ctx.lineTo(Math.cos(a) * 0.185, Math.sin(a) * 0.185);
              ctx.stroke();
            }
          }));
          for (let i = 0; i < 5; i++) { // 春菊
            const y = 0.2 + i * 0.09;
            line(ctx, [[-0.66 + i * 0.05, y], [-0.4, y + 0.05], [-0.16 + i * 0.03, y - 0.02]], 0.07, i % 2 ? '#3f7d34' : '#5a9a45');
          }
          scatter([[0.1, 0.14], [-0.08, 0.5]], (x, y) => { // にんじんの花
            for (let i = 0; i < 5; i++) disc(ctx, x + Math.cos((i / 5) * TAU) * 0.075, y + Math.sin((i / 5) * TAU) * 0.075, 0.065, '#f08432');
            disc(ctx, x, y, 0.045, '#ffc07a');
          });
          for (const [x, y] of [[-0.2, 0.04], [-0.12, -0.06], [0.24, 0.36]]) { // 長ねぎ
            at(ctx, x, y, 0.7, () => {
              ctx.fillStyle = '#f7faea';
              ctx.fillRect(-0.12, -0.05, 0.24, 0.1);
              line(ctx, [[-0.12, 0], [0.12, 0]], 0.012, '#bcd29a');
            });
          }
          gloss(ctx, 0.86);
        });
      },
      bits: ['#f0d79c', '#9cc466', '#fffdf4', '#e2562c', '#7c4a26', '#f08432'],
      hot: true,
    },
    sashimi: {
      wall: wall('plate', 0.18, '#142a3c', '#3c617f'),
      face(ctx) {
        lit(ctx, 1, '#4d7896', '#1d3a52');
        ring(ctx, 0.95, 0.035, 'rgba(220,236,244,.6)');
        const random = dice(4);
        for (let i = 0; i < 60; i++) { // つま
          const x = -0.55 + random() * 1.1;
          const y = -0.62 + random() * 0.42;
          line(ctx, [[x, y], [x + 0.1, y + (random() - 0.5) * 0.18], [x + 0.2, y + (random() - 0.5) * 0.16]], 0.018, '#f3f7f5');
        }
        for (const [x, turn] of [[-0.36, -0.4], [0.34, 0.5]]) {
          at(ctx, x, -0.28, turn, () => {
            blob(ctx, [[0, -0.32], [0.24, -0.08], [0.2, 0.18], [0, 0.34], [-0.2, 0.18], [-0.24, -0.08]], '#3f7d38');
            line(ctx, [[0, -0.22], [0, 0.26]], 0.02, '#8dbb70');
          });
        }
        const slice = (x, y, dark, light) => at(ctx, x, y, 0.24, () => {
          blob(ctx, [[-0.13, -0.26], [0.13, -0.26], [0.16, 0.22], [0.1, 0.3], [-0.14, 0.26]], 'rgba(5,16,26,.4)');
          blob(ctx, [[-0.15, -0.3], [0.11, -0.3], [0.14, 0.18], [0.08, 0.26], [-0.16, 0.22]], dark);
          for (const l of [-0.16, -0.02, 0.12]) line(ctx, [[-0.09, l], [0.07, l - 0.07]], 0.028, light);
        });
        for (let i = 0; i < 4; i++) slice(-0.54 + i * 0.17, 0.02 + i * 0.02, '#c2263a', '#ea7580');
        for (let i = 0; i < 3; i++) slice(0.22 + i * 0.17, 0.08 - i * 0.03, '#f58a55', '#ffd2b4');
        for (let i = 0; i < 3; i++) slice(-0.26 + i * 0.17, 0.46 + i * 0.01, '#eef1ee', '#ffffff');
        blob(ctx, [[0.36, 0.5], [0.48, 0.42], [0.58, 0.5], [0.56, 0.62], [0.42, 0.64]], '#9ac24d');
      },
      bits: ['#c2263a', '#f58a55', '#eef1ee', '#3f7d38'],
    },
    edamame: {
      wall: wall('bowl', 0.5, '#7b5a26', '#d2ad65'),
      face(ctx) {
        lit(ctx, 1, '#ecd092', '#b98f45');
        for (let i = 0; i < 40; i++) at(ctx, 0, 0, (i / 40) * TAU, () => line(ctx, [[0.86, 0.02], [0.99, -0.04]], 0.02, 'rgba(105,70,20,.55)'));
        hollow(ctx, 0.84, () => {
          disc(ctx, 0, 0, 0.86, '#3f6b22');
          const pods = [[-0.4, -0.36, 0.5], [0.3, -0.46, -0.3], [0.52, 0.04, 1.3], [-0.52, 0.16, 1.9], [0.14, 0.52, 0.1], [-0.28, 0.5, -0.5], [0, -0.1, 0.7], [0.28, 0.2, -0.6], [-0.14, 0.18, 2.6]];
          scatter(pods, (x, y, i) => at(ctx, x, y, pods[i][2], () => {
            for (const [dy, color] of [[0.04, 'rgba(25,50,10,.55)'], [0, i % 2 ? '#86bd43' : '#74ab38']]) {
              blob(ctx, [[-0.4, dy], [-0.26, dy - 0.13], [-0.08, dy - 0.11], [0.08, dy - 0.14], [0.26, dy - 0.12], [0.4, dy + 0.02], [0.24, dy + 0.12], [0.08, dy + 0.1], [-0.08, dy + 0.13], [-0.26, dy + 0.11]], color);
            }
            for (const bx of [-0.2, 0, 0.2]) oval(ctx, bx, -0.01, 0.08, 0.075, 0, '#a5d65f');
            for (const bx of [-0.22, -0.02, 0.18]) disc(ctx, bx, -0.04, 0.022, '#d6f2a4');
          }));
        });
      },
      bits: ['#86bd43', '#74ab38', '#a5d65f', '#a5d65f'],
    },
    umeboshi: {
      wall: wall('pot', 1, '#3a2316', '#8f5a36', [[0.75, 0.12, '#d8c49b']]),
      face(ctx) {
        lit(ctx, 1, '#e8d8b4', '#ab8b5a');
        hollow(ctx, 0.84, () => {
          disc(ctx, 0, 0, 0.86, '#6b1326');
          blob(ctx, [[-0.6, -0.5], [0.1, -0.7], [0.3, -0.3], [-0.2, -0.1], [-0.7, 0]], '#4d0f2a');
          scatter([[-0.34, 0.22], [0.36, 0.26], [0.02, -0.34]], (x, y, i) => at(ctx, x, y, i, () => {
            disc(ctx, 0.03, 0.05, 0.38, 'rgba(50,4,14,.5)');
            const shade = ctx.createRadialGradient(-0.12, -0.14, 0.03, 0, 0, 0.38);
            shade.addColorStop(0, '#f58a86');
            shade.addColorStop(0.5, '#d83a49');
            shade.addColorStop(1, '#a81c34');
            disc(ctx, 0, 0, 0.37, shade);
            for (const [a, b] of [[-0.2, 0.08], [0, 0.16], [0.16, 0.02]]) line(ctx, [[a, b], [a + 0.07, b + 0.07], [a + 0.06, b + 0.15]], 0.025, 'rgba(120,10,34,.55)');
          }));
        });
      },
      bits: ['#d83a49', '#d83a49', '#a81c34'],
    },
    ishi: {
      wall: [[0, 0.8, '#3f3d3a'], [0.12, 0.92, '#4b4946'], [0.26, 0.99, '#5a5854'], [0.42, 1, '#686662'], [0.58, 0.96, '#74726d']],
      face(ctx) { disc(ctx, 0, 0, 0.95, '#7b7974'); },
      heap: [[0.72, 0.88, '#84827c'], [0.84, 0.78, '#8d8b85'], [0.94, 0.66, '#97958e'], [1, 0.95, (ctx) => {
        const random = dice(31);
        const glow = ctx.createRadialGradient(-0.2, -0.24, 0.05, 0, 0, 0.72);
        glow.addColorStop(0, '#c9c7bf');
        glow.addColorStop(0.6, 'rgba(160,158,150,.75)');
        glow.addColorStop(1, 'rgba(140,138,130,0)');
        disc(ctx, 0, 0, 0.72, glow);
        for (let i = 0; i < 70; i++) {
          const far = Math.sqrt(random()) * 0.86;
          const a = random() * TAU;
          disc(ctx, Math.cos(a) * far, Math.sin(a) * far, 0.012 + random() * 0.03, random() < 0.6 ? 'rgba(50,48,44,.45)' : 'rgba(255,255,250,.4)');
        }
        line(ctx, [[-0.42, 0.3], [-0.12, 0.42], [0.14, 0.36], [0.44, 0.46]], 0.022, 'rgba(40,38,34,.5)');
      }]],
      bits: ['#8d8b85', '#74726d', '#9cc466', '#f6f7dc'],
    },
  };

  // ───────── 描く ─────────

  /**
   * 絵を作りおきして描く道具。detail は、ちゃぶ台の半径が画面で何画素になるか
   * （大きさが変わったら setDetail で作り直す）。
   */
  function createDishes(detail) {
    let sprites = new Map();

    function sprite(kind, layer, paint) {
      const key = `${kind}:${layer}`;
      if (!sprites.has(key)) {
        const canvas = document.createElement('canvas');
        const pixels = Math.min(1024, Math.ceil(DISHES[kind].size * detail * REACH * 2 * 1.15));
        canvas.width = canvas.height = Math.max(8, pixels);
        const ctx = canvas.getContext('2d');
        const zoom = canvas.width / (REACH * 2);
        ctx.setTransform(zoom, 0, 0, zoom, canvas.width / 2, canvas.width / 2);
        paint(ctx);
        sprites.set(key, canvas);
      }
      return sprites.get(key);
    }

    /**
     * 料理をひとつ描く。
     *   view … { x, y, r, ratio }。ちゃぶ台の真ん中の画面位置と半径（px）、画素の倍率
     *   pose … space.js の { turn, x, y, z }
     *   turn … 中身の絵の向き。scale … 大きさの倍率
     */
    function draw(ctx, kind, view, pose, { turn = 0, scale = 1 } = {}) {
      const art = ART[kind];
      const size = DISHES[kind].size * scale;
      const up = pose.turn[8]; // 1＝表が上、-1＝裏が上
      const zoom = view.r * view.ratio;
      const [ox, oy] = [view.x * view.ratio, view.y * view.ratio];
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);

      /** 高さ h の面に、お皿の半径が 1 になる座標を張る */
      function lay(h, turned) {
        const [a, b, c, d, e, f] = plane(pose, h * size);
        const k = zoom * size;
        if (turned) ctx.setTransform((a * cos + c * sin) * k, (b * cos + d * sin) * k, (c * cos - a * sin) * k, (d * cos - b * sin) * k, ox + e * zoom, oy + f * zoom);
        else ctx.setTransform(a * k, b * k, c * k, d * k, ox + e * zoom, oy + f * zoom);
      }

      function slab([h, r, paint], layer) {
        if (typeof paint === 'function') {
          lay(h, true);
          ctx.drawImage(sprite(kind, layer, paint), -REACH, -REACH, REACH * 2, REACH * 2);
          return;
        }
        lay(h, false);
        ctx.fillStyle = paint;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fill();
        if (Math.abs(up) < 0.8) { // 真横に近いと円盤が線になるので、すき間を埋める
          ctx.strokeStyle = paint;
          ctx.lineWidth = size * zoom * 0.14;
          ctx.stroke();
        }
      }

      const rim = topOf(art);
      const slabs = [...art.wall, [rim, 1, art.face], ...(art.heap ?? [])];
      if (up >= 0) slabs.forEach(slab);
      else {
        for (let i = slabs.length - 1; i >= 0; i--) slab(slabs[i], i);
        // 裏から見た高台
        const [, r, color] = art.wall[0];
        lay(-0.02, false);
        ctx.fillStyle = 'rgba(0,0,0,.22)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.82, 0, TAU);
        ctx.arc(0, 0, r * 0.62, 0, TAU, true);
        ctx.fill();
        ctx.fillStyle = color;
      }
    }

    return {
      draw,
      setDetail(value) {
        if (value === detail) return;
        detail = value;
        sprites = new Map();
      },
    };
  }

  /** 器のふちの高さ（器の半径を 1 とする） */
  function topOf({ wall }) { return wall[wall.length - 1][0]; }

  /** 器の高さ（ちゃぶ台の半径を 1 とする） */
  const heightOf = (kind) => topOf(ART[kind]) * DISHES[kind].size;

  Gaeshi.dishes = { createDishes, heightOf, bitsOf: (kind) => ART[kind].bits, isHot: (kind) => Boolean(ART[kind].hot), disc, dice };
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
