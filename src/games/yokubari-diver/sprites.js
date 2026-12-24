// 切り紙ふうの絵。すべて原点中心に描く（位置・大きさ・向きは呼ぶ側が ctx で決める）。
// 光は左上から。ぼかしは毎フレーム使うと重いので、影は「ずらした平らな形」で表す。
(function (Diver) {
  'use strict';
  const TAU = Math.PI * 2;
  const BRASS = '#e8b04b';
  const BRASS_DARK = '#a8702a';

  function circle(ctx, x, y, r, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  function ellipse(ctx, x, y, rx, ry, rotation, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rotation, 0, TAU);
    ctx.fill();
  }

  function poly(ctx, points, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }

  /** 角丸の四角。radii は左上から時計回り（iPadOS 15 には ctx.roundRect がないので自前で描く） */
  function roundRect(ctx, x, y, w, h, [a, b, c, d], fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x + a, y);
    ctx.arcTo(x + w, y, x + w, y + h, b);
    ctx.arcTo(x + w, y + h, x, y + h, c);
    ctx.arcTo(x, y + h, x, y, d);
    ctx.arcTo(x, y, x + w, y, a);
    ctx.fill();
  }

  /** 明るさを変えた色（amount が正なら白へ、負なら黒へ） */
  const shadeCache = new Map();
  function shade(hex, amount) {
    const key = hex + amount;
    if (!shadeCache.has(key)) {
      const to = amount > 0 ? 255 : 0;
      const k = Math.abs(amount);
      const parts = [1, 3, 5].map((i) => {
        const v = parseInt(hex.slice(i, i + 2), 16);
        return Math.round(v + (to - v) * k);
      });
      shadeCache.set(key, `rgb(${parts.join(',')})`);
    }
    return shadeCache.get(key);
  }

  // ───────────────────────── ダイバー ─────────────────────────
  // 昔ながらの潜水服。上が「席の人から見た奥」。高さはおよそ 80。
  // mood: calm | happy | worry | shock | dizzy
  function drawDiver(ctx, { color, mood = 'calm', time = 0, bag = 0, lamp = 0 }) {
    const kick = Math.sin(time * 5) * 3;
    const dark = shade(color, -0.32);
    const light = shade(color, 0.28);

    if (lamp > 0) {
      const beam = ctx.createLinearGradient(0, -30, 0, -150);
      beam.addColorStop(0, `rgba(255,240,170,${0.42 * lamp})`);
      beam.addColorStop(1, 'rgba(255,240,170,0)');
      poly(ctx, [[-7, -34], [7, -34], [46, -150], [-46, -150]], beam);
    }

    // 宝を入れる網袋。持っているほどふくらむ
    if (bag > 0) {
      const r = 8 + Math.min(17, Math.sqrt(bag) * 2.6);
      circle(ctx, 25 + r * 0.35, 21, r, BRASS_DARK);
      circle(ctx, 24 + r * 0.35, 19.5, r - 1.5, BRASS);
      ctx.save();
      ctx.beginPath();
      ctx.arc(24 + r * 0.35, 19.5, r - 1.5, 0, TAU);
      ctx.clip();
      ctx.strokeStyle = 'rgba(90,50,10,.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = -30; i < 60; i += 7) {
        ctx.moveTo(i, -10); ctx.lineTo(i + 50, 50);
        ctx.moveTo(i + 50, -10); ctx.lineTo(i, 50);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 足ひれ・足・腕
    for (const side of [-1, 1]) {
      ellipse(ctx, side * 9, 39 + side * kick, 7, 10, side * -0.25, dark);
      ellipse(ctx, side * 8, 29 + side * kick * 0.5, 6.5, 9, 0, color);
      ellipse(ctx, side * 21, 13 - side * kick * 0.4, 6, 11, side * -0.6, dark);
      circle(ctx, side * 25, 20 - side * kick * 0.5, 5, '#f4e6c8');
    }
    // 胴
    roundRect(ctx, -17, 2, 34, 28, [11, 11, 11, 11], color);
    roundRect(ctx, -17, 2, 10, 28, [11, 0, 0, 11], light);
    ctx.fillStyle = '#4a3222';
    ctx.fillRect(-17, 21, 34, 5);
    ctx.fillStyle = BRASS;
    ctx.fillRect(-4.5, 19.5, 9, 8);

    // えり・ヘルメット
    ellipse(ctx, 0, 6, 20, 7, 0, BRASS_DARK);
    ellipse(ctx, 0, 4, 20, 7, 0, BRASS);
    circle(ctx, 0, -11, 23, dark);
    circle(ctx, -1.2, -12, 21.6, color);
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.ellipse(-9, -21, 9, 5, -0.7, 0, TAU);
    ctx.fill();
    circle(ctx, 0, -35, 5, BRASS_DARK);
    circle(ctx, -0.6, -35.6, 4, lamp > 0 ? '#fff3b0' : BRASS);

    // のぞき窓
    circle(ctx, 0, -9.5, 16.5, BRASS_DARK);
    circle(ctx, 0, -10.2, 15.4, BRASS);
    circle(ctx, 0, -10, 12.6, '#12303f');
    drawFace(ctx, mood, time);
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    ctx.beginPath();
    ctx.ellipse(-5.5, -16, 4, 2, -0.7, 0, TAU);
    ctx.fill();
  }

  function drawFace(ctx, mood, time) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.2;
    const y = -10;
    if (mood === 'happy') {
      for (const x of [-5, 5]) {
        ctx.beginPath();
        ctx.arc(x, y + 1.5, 3.1, Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, y + 3, 3, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      return;
    }
    if (mood === 'dizzy') {
      ctx.beginPath();
      for (const x of [-5, 5]) {
        ctx.moveTo(x - 2.4, y - 2.8); ctx.lineTo(x + 2.4, y + 2);
        ctx.moveTo(x + 2.4, y - 2.8); ctx.lineTo(x - 2.4, y + 2);
      }
      ctx.stroke();
      ellipse(ctx, 0, y + 6.5, 2.6, 1.8, 0, '#fff');
      return;
    }
    const blink = mood === 'calm' && time % 3.7 < 0.13;
    const size = mood === 'shock' ? 4.6 : 3.6;
    for (const x of [-5, 5]) {
      if (blink) {
        ctx.beginPath();
        ctx.moveTo(x - 2.6, y); ctx.lineTo(x + 2.6, y);
        ctx.stroke();
        continue;
      }
      circle(ctx, x, y, size, '#fff');
      const look = mood === 'calm' ? Math.sin(time * 0.9) * 0.8 : 0;
      circle(ctx, x + look, y - (mood === 'shock' ? 0 : 1), mood === 'shock' ? 1.3 : 1.9, '#12303f');
    }
    if (mood === 'worry' || mood === 'shock') {
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      if (mood === 'worry') {
        ctx.moveTo(-3, y + 7); ctx.quadraticCurveTo(-1.5, y + 5, 0, y + 7); ctx.quadraticCurveTo(1.5, y + 9, 3, y + 7);
      } else {
        ctx.arc(0, y + 7.3, 1.8, 0, TAU);
      }
      ctx.stroke();
    }
  }

  // ───────────────────────── 宝 ─────────────────────────
  const GEM_COLORS = ['#ff4f6d', '#ffb52e', '#3fd08a', '#b06bff', '#ff7ac2'];
  const GOLD = '#ffd23f';

  /** 1個だけ大きめに描いた絵を作っておき、あとは drawImage で並べる */
  const gemCache = new Map();
  function gemSprite(color) {
    if (!gemCache.has(color)) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 72;
      const ctx = canvas.getContext('2d');
      ctx.translate(36, 36);
      ctx.scale(1.7, 1.7);
      const outer = [[-11, -5], [-6, -11], [6, -11], [11, -5], [0, 13]];
      ctx.save();
      ctx.translate(1.4, 2);
      poly(ctx, outer, 'rgba(0,10,30,.35)');
      ctx.restore();
      poly(ctx, outer, color);
      poly(ctx, [[-11, -5], [-6, -11], [-5, -5]], shade(color, 0.45));
      poly(ctx, [[-6, -11], [6, -11], [5, -5], [-5, -5]], shade(color, 0.62));
      poly(ctx, [[6, -11], [11, -5], [5, -5]], shade(color, 0.25));
      poly(ctx, [[-11, -5], [-5, -5], [0, 13]], shade(color, 0.16));
      poly(ctx, [[5, -5], [11, -5], [0, 13]], shade(color, -0.28));
      gemCache.set(color, canvas);
    }
    return gemCache.get(color);
  }

  function drawGem(ctx, { color, size = 24, twinkle = 0 }) {
    ctx.drawImage(gemSprite(color), -size * 0.75, -size * 0.75, size * 1.5, size * 1.5);
    if (twinkle > 0) drawSparkle(ctx, -size * 0.18, -size * 0.28, size * 0.42 * twinkle);
  }

  function drawSparkle(ctx, x, y, r, fill = '#fff') {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const d = i % 2 ? r * 0.26 : r;
      ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    ctx.fill();
  }

  /** 貝に入った人魚の真珠。直径およそ 60 */
  function drawPearl(ctx, time = 0) {
    const fan = (r, fill) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(-r * 0.32, 14);
      for (let i = 0; i <= 6; i++) {
        const a = Math.PI + (i / 6) * Math.PI;
        const b = a - Math.PI / 12;
        if (i) ctx.quadraticCurveTo(Math.cos(b) * r * 1.13, 6 + Math.sin(b) * r * 1.13, Math.cos(a) * r, 6 + Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, 6 + Math.sin(a) * r);
      }
      ctx.lineTo(r * 0.32, 14);
      ctx.closePath();
      ctx.fill();
    };
    ctx.save();
    ctx.translate(2, 3);
    fan(34, 'rgba(0,10,30,.35)');
    ctx.restore();
    fan(34, '#d9668f');
    fan(29, '#ff9dbb');
    ctx.strokeStyle = '#d9668f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 1; i < 6; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      ctx.moveTo(Math.cos(a) * 6, 10 + Math.sin(a) * 4);
      ctx.lineTo(Math.cos(a) * 27, 6 + Math.sin(a) * 27);
    }
    ctx.stroke();
    ellipse(ctx, 0, 15, 26, 9, 0, '#b84a74');
    ellipse(ctx, 0, 13, 26, 8, 0, '#ff9dbb');
    circle(ctx, 1.5, 2.5, 14, '#a9a3cf');
    circle(ctx, 0, 1, 13.5, '#fdf6ff');
    ctx.fillStyle = 'rgba(160,215,255,.55)';
    ctx.beginPath();
    ctx.arc(0, 1, 13.5, 0.1, Math.PI * 0.75);
    ctx.fill();
    circle(ctx, -4.5, -4, 4, '#fff');
    drawSparkle(ctx, 9, -10, 8 + Math.sin(time * 4) * 3);
  }

  // ───────────────────────── 怪物 ─────────────────────────
  // 右（+x）を向いた姿。体長はおよそ 200。dim が 1 に近いほど闇にまぎれた影になる。
  const INK = '#030a18';
  const mixInk = (hex, dim) => {
    if (dim <= 0) return hex;
    const key = `${hex}|${dim.toFixed(2)}`;
    if (!shadeCache.has(key)) {
      const parts = [1, 3, 5].map((i) => {
        const v = parseInt(hex.slice(i, i + 2), 16);
        return Math.round(v + (parseInt(INK.slice(i, i + 2), 16) - v) * dim);
      });
      shadeCache.set(key, `rgb(${parts.join(',')})`);
    }
    return shadeCache.get(key);
  };

  /** 背骨に沿って幅を持たせた、くねる体の輪郭。width(s) は半分の幅、sway(s) は横ずれ */
  function body(ctx, length, width, sway, fill, steps = 26) {
    const spine = Array.from({ length: steps + 1 }, (_, i) => {
      const s = i / steps;
      return [length * (0.5 - s), sway(s), width(s)];
    });
    ctx.fillStyle = fill;
    ctx.beginPath();
    spine.forEach(([x, y, w], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y - w));
    for (const [x, y, w] of spine.slice().reverse()) ctx.lineTo(x, y + w);
    ctx.closePath();
    ctx.fill();
  }

  const glowEye = (ctx, x, y, r, color) => {
    circle(ctx, x, y, r * 1.9, 'rgba(255,255,255,.12)');
    circle(ctx, x, y, r, color);
    circle(ctx, x + r * 0.25, y, r * 0.45, INK);
  };

  const MONSTER_ART = {
    // 真上から見たサメ
    shark(ctx, time, dim) {
      const c = (hex) => mixInk(hex, dim);
      const sway = (s) => Math.sin(s * 5 - time * 4) * 15 * s * s;
      const width = (s) => (s < 0.34 ? 27 * Math.sin((s / 0.34) * Math.PI * 0.5) ** 0.72
        : 27 * (1 - (s - 0.34) / 0.7) ** 1.05 + 2);
      const at = (s) => [210 * (0.5 - s), sway(s)];
      const [fx, fy] = at(0.36);
      for (const side of [-1, 1]) {
        poly(ctx, [[fx + 16, fy + side * 18], [fx - 34, fy + side * 78], [fx - 44, fy + side * 74], [fx - 26, fy + side * 20]], c('#2f5468'));
        const [gx, gy] = at(0.68);
        poly(ctx, [[gx + 10, gy + side * 9], [gx - 14, gy + side * 30], [gx - 12, gy + side * 7]], c('#2f5468'));
      }
      const [tx, ty] = at(0.97);
      const tail = Math.sin(5 - time * 4 + 0.6) * 10;
      poly(ctx, [[tx + 10, ty], [tx - 30, ty - 34 + tail], [tx - 20, ty + tail * 0.4], [tx - 26, ty + 26 + tail]], c('#2f5468'));
      body(ctx, 210, width, sway, c('#4f7f94'));
      body(ctx, 190, (s) => width(s) * 0.55, (s) => sway(s) - 3, c('#6b9db0'));
      const [dx, dy] = at(0.46);
      poly(ctx, [[dx + 18, dy], [dx - 20, dy - 5], [dx - 28, dy], [dx - 20, dy + 5]], c('#2f5468'));
      ctx.strokeStyle = c('#2f5468');
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (const side of [-1, 1]) {
        for (const s of [0.22, 0.255, 0.29]) {
          const [gx, gy] = at(s);
          ctx.moveTo(gx, gy + side * 13);
          ctx.lineTo(gx - 3, gy + side * 23);
        }
      }
      ctx.stroke();
      const [ex, ey] = at(0.12);
      for (const side of [-1, 1]) glowEye(ctx, ex, ey + side * 14, 4, '#ffe65a');
    },

    octopus(ctx, time, dim) {
      const c = (hex) => mixInk(hex, dim);
      for (let i = 0; i < 8; i++) {
        const a = Math.PI * (0.62 + (i / 7) * 0.76);
        const wave = time * 2.4 + i * 1.3;
        tentacle(ctx, {
          x: -14 + Math.cos(a) * 26, y: Math.sin(a) * 30, angle: a, length: 104, width: 13,
          curl: Math.sin(wave) * 0.9 + (a > Math.PI ? -0.8 : 0.8), fill: c(i % 2 ? '#b23a5e' : '#9c2f52'), sucker: c('#f0a0b4'),
        });
      }
      ellipse(ctx, 26, 0, 56, 43, 0, c('#8f294b'));
      ellipse(ctx, 27, -2, 53, 40, 0, c('#c9476b'));
      ellipse(ctx, 40, -16, 24, 11, -0.35, c('#e0708d'));
      for (const [x, y, r] of [[58, 14, 5], [44, 24, 4], [62, -2, 3.5]]) circle(ctx, x, y, r, c('#a83558'));
      for (const side of [-1, 1]) {
        circle(ctx, -6, side * 19, 12, c('#8f294b'));
        circle(ctx, -7, side * 19, 9, '#ffe9a8');
        roundRect(ctx, -9.5, side * 19 - 6.5, 5, 13, [2.5, 2.5, 2.5, 2.5], INK);
      }
    },

    moray(ctx, time, dim) {
      const c = (hex) => mixInk(hex, dim);
      const sway = (s) => Math.sin(s * 9 - time * 3.4) * (6 + 20 * s);
      const width = (s) => (s < 0.08 ? 15 + s * 60 : 20 * (1 - (s - 0.08) ** 2.4));
      body(ctx, 270, (s) => width(s) + (s > 0.12 ? 8 : 0), sway, c('#4d5c1d'), 34);
      body(ctx, 270, width, sway, c('#93a334'), 34);
      for (let i = 0; i < 15; i++) {
        const s = 0.16 + i * 0.052;
        const [x, y] = [270 * (0.5 - s), sway(s)];
        circle(ctx, x, y + (i % 2 ? 6 : -7), 4.2 - i * 0.12, c('#4d5c1d'));
      }
      // 開いた口
      const y0 = sway(0);
      poly(ctx, [[112, y0 - 15], [160, y0 - 21], [166, y0 - 14], [122, y0 + 1]], c('#93a334'));
      poly(ctx, [[112, y0 + 15], [152, y0 + 24], [158, y0 + 17], [122, y0 - 1]], c('#7c8b29'));
      poly(ctx, [[118, y0 - 8], [158, y0 - 14], [150, y0 + 17], [118, y0 + 8]], c('#8d2338'));
      for (let i = 0; i < 4; i++) {
        poly(ctx, [[128 + i * 9, y0 - 12 - i * 0.9], [135 + i * 9, y0 - 13 - i * 0.9], [132 + i * 9, y0 - 2 - i]], '#fff8e0');
        poly(ctx, [[126 + i * 8, y0 + 12 + i * 1.6], [132 + i * 8, y0 + 13 + i * 1.6], [130 + i * 8, y0 + 3 + i]], '#fff8e0');
      }
      glowEye(ctx, 121, y0 - 14, 5, '#ff9d3b');
    },

    // 真上から見たクラゲ。向きはない
    jelly(ctx, time, dim) {
      const pulse = 1 + Math.sin(time * 3) * 0.07;
      ctx.lineCap = 'round';
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + 0.2;
        const l = 96 + (i % 3) * 16;
        const bend = Math.sin(time * 2.2 + i * 1.7) * 0.35;
        ctx.strokeStyle = i % 2 ? `rgba(150,235,255,${0.75 - dim * 0.45})` : `rgba(214,160,255,${0.7 - dim * 0.45})`;
        ctx.lineWidth = i % 2 ? 3.2 : 5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 40, Math.sin(a) * 40);
        ctx.quadraticCurveTo(Math.cos(a + bend) * l * 0.72, Math.sin(a + bend) * l * 0.72, Math.cos(a - bend * 0.7) * l, Math.sin(a - bend * 0.7) * l);
        ctx.stroke();
      }
      const lobes = (r, fill) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        for (let i = 0; i <= 48; i++) {
          const a = (i / 48) * TAU;
          const d = r * pulse * (1 + Math.abs(Math.sin(a * 6)) * 0.09);
          ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * d, Math.sin(a) * d);
        }
        ctx.fill();
      };
      lobes(58, `rgba(66,120,205,${0.95 - dim * 0.45})`);
      lobes(50, `rgba(120,205,245,${0.9 - dim * 0.5})`);
      lobes(37, `rgba(190,240,255,${0.75 - dim * 0.45})`);
      ctx.lineWidth = 6;
      ctx.strokeStyle = `rgba(255,120,205,${0.95 - dim * 0.4})`;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.78;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 17, Math.sin(a) * 17, 8.5, a - 2.1, a + 2.1);
        ctx.stroke();
      }
    },

    angler(ctx, time, dim) {
      const c = (hex) => mixInk(hex, dim);
      const flap = Math.sin(time * 4) * 6;
      poly(ctx, [[-62, 0], [-112, -38 + flap], [-98, 0], [-108, 36 + flap]], c('#45254f'));
      poly(ctx, [[-20, -50], [-58, -82], [-62, -46]], c('#45254f'));
      ellipse(ctx, -6, 0, 72, 58, 0, c('#4e2b5a'));
      ellipse(ctx, -9, -6, 64, 48, 0, c('#6d3f7c'));
      poly(ctx, [[-26, 20], [-60, 44 + flap], [-52, 14]], c('#45254f'));
      for (const [x, y, r] of [[-40, -22, 6], [-22, -36, 4.5], [-48, 6, 4]]) circle(ctx, x, y, r, c('#8a5a99'));
      // 受け口の大きな口
      ctx.fillStyle = '#1c0713';
      ctx.beginPath();
      ctx.moveTo(8, -8);
      ctx.quadraticCurveTo(48, -16, 74, -4);
      ctx.quadraticCurveTo(82, 30, 48, 46);
      ctx.quadraticCurveTo(16, 42, 8, -8);
      ctx.fill();
      ctx.fillStyle = c('#4e2b5a');
      ctx.beginPath();
      ctx.moveTo(10, 14);
      ctx.quadraticCurveTo(30, 44, 76, 6);
      ctx.quadraticCurveTo(82, 50, 38, 58);
      ctx.quadraticCurveTo(6, 54, 10, 14);
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        poly(ctx, [[20 + i * 11, -11 + i], [28 + i * 11, -10 + i], [25 + i * 11, 10 + (i % 2) * 6]], '#fff5d6');
        poly(ctx, [[22 + i * 11, 30 - i * 3.4], [30 + i * 11, 28 - i * 3.8], [25 + i * 11, 6 - i * 2 + (i % 2) * 5]], '#fff5d6');
      }
      glowEye(ctx, 26, -28, 8, '#d9ff6b');
      // ちょうちん
      const bob = Math.sin(time * 2) * 5;
      ctx.strokeStyle = c('#8a5a99');
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(4, -50);
      ctx.quadraticCurveTo(28, -104, 92, -66 + bob);
      ctx.stroke();
      circle(ctx, 96, -58 + bob, 26, 'rgba(255,226,120,.20)');
      circle(ctx, 96, -58 + bob, 17, 'rgba(255,226,120,.35)');
      circle(ctx, 96, -58 + bob, 10.5, '#ffe98a');
      circle(ctx, 93, -61 + bob, 4, '#fff');
    },
  };

  /** 根元から先へ細くなり、curl の方向へ巻いていく足 */
  function tentacle(ctx, { x, y, angle, length, width, curl, fill, sucker }) {
    const steps = 14;
    const left = [];
    const right = [];
    const mid = [];
    let a = angle;
    let px = x;
    let py = y;
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const w = width * (1 - k * 0.86);
      left.push([px + Math.cos(a + Math.PI / 2) * w, py + Math.sin(a + Math.PI / 2) * w]);
      right.push([px + Math.cos(a - Math.PI / 2) * w, py + Math.sin(a - Math.PI / 2) * w]);
      mid.push([px, py, w, a]);
      px += (Math.cos(a) * length) / steps;
      py += (Math.sin(a) * length) / steps;
      a += (curl / steps) * (0.6 + k * 2.2);
    }
    poly(ctx, [...left, ...right.reverse()], fill);
    const side = curl > 0 ? 1 : -1;
    for (let i = 2; i < steps; i += 2) {
      const [mx, my, w, ma] = mid[i];
      circle(ctx, mx + Math.cos(ma + side * 1.57) * w * 0.4, my + Math.sin(ma + side * 1.57) * w * 0.4, w * 0.36, sucker);
    }
  }

  function drawMonster(ctx, id, time, dim = 0) {
    MONSTER_ART[id](ctx, time, dim);
  }

  Diver.sprites = {
    drawDiver, drawGem, drawPearl, drawMonster, drawSparkle, tentacle, circle, ellipse, poly, shade,
    GEM_COLORS, GOLD,
  };
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
