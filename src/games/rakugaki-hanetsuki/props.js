// 和紙・墨の円・羽根・筆・しぶきなど、羽子板のまわりの絵。
(function (Hane) {
  'use strict';
  const { shape, oval, line, shade, LINE } = Hane.faces;

  const TAU = Math.PI * 2;
  const INK = Hane.ink.COLOR;
  const FONT = '"Dela Gothic One", sans-serif';
  const RED = '#d8342a';
  const GOLD = '#c8951a';

  /** 同じ種からは同じ並びが出る乱数（紙のすじや、しぶきの形用） */
  function scatter(seed) {
    let s = (seed % 2147483646) + 1;
    return () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
  }
  const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width: Math.ceil(width), height: Math.ceil(height) });
  /** もう使わない絵の置き場を、すぐに空ける（iPad の Safari は、作り直すたびにためこんで足りなくなる） */
  const release = (canvas) => { if (canvas) canvas.width = canvas.height = 0; };

  // ───────── 紙 ─────────

  /** 梅の花。真ん中が (0, 0)、半径 1 */
  function blossom(ctx, x, y, r, color, tilt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(r, r);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      oval(ctx, Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.47, 0.47, color);
    }
    for (let i = 0; i < 5; i++) {
      const a = ((i + 0.5) / 5) * TAU;
      line(ctx, [[0, 0], [Math.cos(a) * 0.5, Math.sin(a) * 0.5]], '#fff3c4', 0.07);
      oval(ctx, Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0.08, 0.08, '#fff3c4');
    }
    oval(ctx, 0, 0, 0.13, 0.13, '#fff3c4');
    ctx.restore();
  }

  /** 金の雲（すやり霞）。左右どちらへものびる、角のまるい帯の重なり */
  function cloud(ctx, x, y, size, tilt, random) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(size, size);
    const bars = [[-1.5, -0.32, 2.5], [-0.9, 0, 3.1], [-1.9, 0.32, 2.7]].map(([bx, by, w]) => [bx + (random() - 0.5) * 0.7, by, w * (0.85 + random() * 0.3)]);
    for (const [fill, grow] of [['rgba(190,140,40,.55)', 0.02], ['#e9c869', 0]]) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      for (const [bx, by, w] of bars) {
        ctx.moveTo(bx + 0.18, by - 0.18 - grow);
        ctx.lineTo(bx + w - 0.18, by - 0.18 - grow);
        ctx.arc(bx + w - 0.18, by, 0.18 + grow, -Math.PI / 2, Math.PI / 2);
        ctx.lineTo(bx + 0.18, by + 0.18 + grow);
        ctx.arc(bx + 0.18, by, 0.18 + grow, Math.PI / 2, Math.PI * 1.5);
      }
      ctx.fill();
    }
    ctx.restore();
  }

  /** 和紙。ふちに金の雲と梅を散らす。px は 1px が何画素か */
  function paintPaper(ctx, width, height, px = 1) {
    const random = scatter(23);
    const short = Math.min(width, height);
    ctx.fillStyle = '#f5ecd8';
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 90; i++) { // すきムラ
      const [x, y, r] = [random() * width, random() * height, short * (0.05 + random() * 0.16)];
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
      const tone = random() < 0.5 ? '255,252,240' : '222,204,168';
      glow.addColorStop(0, `rgba(${tone},.2)`);
      glow.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const fibers = Math.round((width * height) / (px * px) / 2600);
    for (let i = 0; i < fibers; i++) { // 紙のすじ
      const [x, y, a, long] = [random() * width, random() * height, random() * TAU, (8 + random() * 26) * px];
      line(ctx, [[x, y], [x + Math.cos(a) * long * 0.5 + (random() - 0.5) * 8 * px, y + Math.sin(a) * long * 0.5, x + Math.cos(a) * long, y + Math.sin(a) * long]],
        random() < 0.55 ? 'rgba(255,253,244,.75)' : 'rgba(150,116,64,.2)', (0.6 + random() * 0.8) * px);
    }
    // ふちに沿って、金の雲を置く
    const size = short * 0.085;
    for (const [u, v, tilt] of [[0.2, 0.01, 0], [0.72, 0.03, 0], [0.98, 0.26, Math.PI / 2], [0.995, 0.74, Math.PI / 2], [0.8, 0.99, 0], [0.3, 0.975, 0], [0.01, 0.72, Math.PI / 2], [0.02, 0.24, Math.PI / 2]]) {
      cloud(ctx, u * width, v * height, size, tilt, random);
    }
    for (let i = 0; i < 260; i++) { // 金の砂子
      const side = Math.floor(random() * 4);
      const deep = random() ** 2.4 * short * 0.24;
      const along = random();
      const [x, y] = [[along * width, deep], [along * width, height - deep], [deep, along * height], [width - deep, along * height]][side];
      const s = (1 + random() * 3.4) * px;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(random() * TAU);
      ctx.fillStyle = `rgba(206,158,44,${0.35 + random() * 0.5})`;
      ctx.fillRect(-s / 2, -s / 2, s, s * (0.5 + random() * 0.5));
      ctx.restore();
    }
    for (const [u, v, r, color] of [[0.36, 0.045, 0.024, '#e2504a'], [0.41, 0.085, 0.017, '#f29a97'], [0.6, 0.95, 0.024, '#e2504a'], [0.645, 0.915, 0.015, '#f29a97'], [0.045, 0.5, 0.022, '#e2504a'], [0.955, 0.5, 0.022, '#f29a97'], [0.93, 0.455, 0.014, '#e2504a']]) {
      blossom(ctx, u * width, v * height, r * short, color, random() * TAU);
    }
  }

  // ───────── 墨の円 ─────────

  /** ひと筆で描いた円。さいごの方ほど、すみがかすれる。半径 radius 画素の絵にして返す */
  function createRing(radius, color, seed) {
    const random = scatter(seed);
    const wide = radius * 0.17;
    const canvas = canvasOf((radius + wide) * 2, (radius + wide) * 2);
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width / 2, canvas.height / 2);
    const mid = (k) => radius * (1 + Math.sin(k * TAU + 0.6) * 0.014);
    const thick = (k) => wide * (0.5 + 0.5 * Math.min(1, k * 7)) * (1 - 0.5 * k ** 2.4); // 入りは細く、さいごへ向けてまた細く
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const side of [1, -1]) {
      for (let i = 0; i <= 120; i++) {
        const k = side > 0 ? i / 120 : 1 - i / 120;
        const r = mid(k) + side * thick(k) * (0.5 + Math.sin(k * 61 + side) * 0.012);
        ctx.lineTo(Math.cos(k * TAU) * r, Math.sin(k * TAU) * r);
      }
    }
    ctx.fill();
    oval(ctx, mid(0.01), wide * 0.1, wide * 0.31, wide * 0.42, color); // 筆をおろした所
    ctx.globalCompositeOperation = 'destination-out'; // かすれは、毛の跡を細く抜く
    ctx.lineCap = 'round';
    for (let i = 0; i < 150; i++) {
      const start = 0.3 + 0.7 * random() ** 0.62;
      const long = (0.02 + random() * 0.13) * (0.4 + start);
      const across = random() - 0.5;
      ctx.lineWidth = wide * (0.012 + random() * 0.05 * start);
      ctx.beginPath();
      for (let n = 0; n <= 8; n++) {
        const k = start + (long * n) / 8;
        const r = mid(k) + across * thick(Math.min(1, k));
        ctx.lineTo(Math.cos(k * TAU) * r, Math.sin(k * TAU) * r);
      }
      ctx.stroke();
    }
    return canvas;
  }

  /** ring の from 〜 to（1 で1周）だけを、いまの座標の (0, 0) を真ん中に描く。上から時計まわり */
  function drawRing(ctx, ring, radius, from, to) {
    if (to <= from) return;
    ctx.save();
    ctx.rotate(-Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius * 1.4, from * TAU - 0.06, to * TAU);
    ctx.closePath();
    ctx.clip();
    const size = radius * 2.34;
    ctx.drawImage(ring, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  // ───────── 羽根 ─────────

  const FEATHERS = [['#ff6a5c', -0.62], ['#58b85c', 0.62], ['#ffd04a', -0.31], ['#5cb8f0', 0.31], ['#fff', 0]];

  /** 羽根。右（+x）へ飛んでいて、黒い玉が先頭。長さは 48 くらい */
  function paintShuttle(ctx, t) {
    for (const [color, angle] of FEATHERS) {
      ctx.save();
      ctx.rotate(angle * (1 + Math.sin(t * 17) * 0.13));
      shape(ctx, [[-2, 0], [-16, -10, -33, -6], [-39, 0, -33, 6], [-16, 10, -2, 0]], { fill: color, stroke: LINE, width: 2 });
      line(ctx, [[-10, 0], [-31, 0]], color === '#fff' ? '#d8c8b0' : shade(color, -0.22), 1.5);
      ctx.restore();
    }
    oval(ctx, 4, 0, 8.5, 8.5, '#2b1a12', LINE, 1.6);
    oval(ctx, 6, -3, 2.6, 1.9, 'rgba(255,255,255,.75)', null, 0, -0.5);
    oval(ctx, -4.5, 0, 2.6, 5, '#e8b93c', LINE, 1.6);
  }

  // ───────── しるしと、しぶき ─────────

  /** ねらう人のほうを指す矢じり。右（+x）を向く */
  function paintArrow(ctx, color) {
    const points = [[17, 0], [-9, -14], [-4, 0], [-9, 14]];
    shape(ctx, points, { stroke: LINE, width: 11 });
    shape(ctx, points, { stroke: '#fff', width: 6 });
    shape(ctx, points, { fill: color, stroke: color, width: 1.5 });
  }

  /** 墨のしぶき。k は広がりぐあい（0〜1） */
  function paintSplat(ctx, seed, k) {
    const random = scatter(seed);
    const spikes = 15;
    const radii = Array.from({ length: spikes }, () => (random() < 0.34 ? 40 + random() * 24 : 22 + random() * 10) * k);
    ctx.fillStyle = INK;
    ctx.beginPath();
    for (let i = 0; i < spikes; i++) {
      const [a, b] = [(i / spikes) * TAU, ((i + 0.5) / spikes) * TAU];
      const [r, next] = [radii[i], (radii[i] + radii[(i + 1) % spikes]) * 0.27];
      if (i === 0) ctx.moveTo(Math.cos(a - 0.12) * r, Math.sin(a - 0.12) * r);
      ctx.lineTo(Math.cos(a - 0.1) * r, Math.sin(a - 0.1) * r);
      ctx.quadraticCurveTo(Math.cos(a) * r * 1.14, Math.sin(a) * r * 1.14, Math.cos(a + 0.1) * r, Math.sin(a + 0.1) * r);
      ctx.quadraticCurveTo(Math.cos(b) * next, Math.sin(b) * next, Math.cos(b + 0.1) * next * 1.2, Math.sin(b + 0.1) * next * 1.2);
    }
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < 13; i++) {
      const [a, far, r] = [random() * TAU, (44 + random() * 46) * k, 1.4 + random() * 4.6];
      oval(ctx, Math.cos(a) * far, Math.sin(a) * far, r, r, INK);
    }
  }

  /** 筆。穂先が (0, 0) で、柄は右上へのびる */
  function paintBrush(ctx) {
    ctx.save();
    ctx.rotate(0.62);
    shape(ctx, [[0, 0], [-7, -13, -5, -27], [5, -27], [7, -13, 0, 0]], { fill: INK, stroke: INK, width: 1 });
    shape(ctx, [[-5.4, -26], [5.4, -26], [4.6, -35], [-4.6, -35]], { fill: '#f3e6cc', stroke: LINE, width: 1.6 });
    shape(ctx, [[-4.4, -35], [4.4, -35], [3.4, -112], [-3.4, -112]], { fill: '#c98f45', stroke: LINE, width: 1.8 });
    shape(ctx, [[-3.4, -103], [3.4, -103], [3.2, -112], [-3.2, -112]], { fill: RED, stroke: LINE, width: 1.6 });
    line(ctx, [[-1.4, -40], [-1, -98]], 'rgba(255,240,200,.6)', 1.4);
    ctx.restore();
  }

  function word(ctx, text, x, y, size, fill = INK, edge = null, thick = 0.24) {
    ctx.font = `400 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (edge) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = size * thick;
      ctx.strokeStyle = edge;
      ctx.strokeText(text, x, y);
    }
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  /** 朱のはんこ */
  function paintSeal(ctx, text, size) {
    ctx.save();
    ctx.rotate(-0.06);
    const wide = size * (0.7 + text.length * 0.92);
    ctx.fillStyle = RED;
    ctx.beginPath();
    ctx.rect(-wide / 2, -size * 0.75, wide, size * 1.5);
    ctx.fill();
    ctx.strokeStyle = '#fff3dc';
    ctx.lineWidth = size * 0.07;
    ctx.strokeRect(-wide / 2 + size * 0.13, -size * 0.62, wide - size * 0.26, size * 1.24);
    word(ctx, text, 0, size * 0.03, size * 0.86, '#fff3dc');
    ctx.restore();
  }

  Hane.props = {
    INK, RED, GOLD, FONT, scatter, canvasOf, release, blossom, cloud, paintPaper, createRing, drawRing, paintShuttle, paintArrow, paintSplat, paintBrush, paintSeal, word,
  };
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
