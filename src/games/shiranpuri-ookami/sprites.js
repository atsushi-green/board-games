// 切り紙ふうの絵。真上から見た羊とオオカミ、牧場、席のボタンの顔。
// 動物は右（+x）を向いた姿を、原点中心・体長およそ 100 で描く（位置・大きさ・向きは呼ぶ側が ctx で決める）。
// 向きがくるくる変わるので光の向きは描きこまず、影だけを地面に落とす（stage.js）。
(function (Ookami) {
  'use strict';
  const TAU = Math.PI * 2;
  const INK = '#2c2430';

  // 羊の毛と顔の色。組み合わせの番号（coat）は rules.js がくじで決める
  const WOOL = [['#fffaf0', '#d5c8ae'], ['#f7dfb0', '#c69f62'], ['#cfcad0', '#918a97']];
  const FACE = ['#3b2b2a', '#a56a3c', '#f0c6a4'];
  const FUR = { base: '#7d8aa3', dark: '#57637c', light: '#d5dbe7', inner: '#f2a9a6' };

  function ellipse(ctx, x, y, rx, ry, rotation, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rotation, 0, TAU);
    ctx.fill();
  }
  const circle = (ctx, x, y, r, fill) => ellipse(ctx, x, y, r, r, 0, fill);

  function poly(ctx, points, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }

  /** ふちが もこもこした楕円 */
  function cloud(ctx, x, y, rx, ry, bumps, fill, puff = 1.34) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i <= bumps; i++) {
      const a = (i / bumps) * TAU;
      const mid = a - Math.PI / bumps;
      const [px, py] = [x + Math.cos(a) * rx, y + Math.sin(a) * ry];
      if (i) ctx.quadraticCurveTo(x + Math.cos(mid) * rx * puff, y + Math.sin(mid) * ry * puff, px, py);
      else ctx.moveTo(px, py);
    }
    ctx.fill();
  }

  // ───────────────────────── 羊 ─────────────────────────

  function drawFleece(ctx, coat) {
    const [wool, shade] = WOOL[coat % 3];
    ellipse(ctx, -47, 0, 11, 8, 0, shade);
    ellipse(ctx, -46, 0, 9, 6.5, 0, wool);
    cloud(ctx, -6, 0, 39, 29, 11, shade);
    cloud(ctx, -6, 0, 35.5, 25.5, 11, wool);
    ctx.strokeStyle = shade;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [x, y, turn] of [[-24, -11, 0.4], [-6, 13, 0], [9, -12, -0.3], [-28, 10, 0.2], [-7, -3, -0.2]]) {
      ctx.moveTo(x + Math.cos(turn) * 6, y + Math.sin(turn) * 6);
      ctx.arc(x, y, 6, turn, turn + 3.6);
    }
    ctx.stroke();
  }

  function drawSheepHead(ctx, coat) {
    const [wool, shade] = WOOL[coat % 3];
    const face = FACE[Math.floor(coat / 3) % 3];
    for (const side of [-1, 1]) ellipse(ctx, 34, side * 15, 5, 10.5, side * -0.55, face);
    ellipse(ctx, 45, 0, 17, 12, 0, 'rgba(44,36,48,.28)');
    ellipse(ctx, 44.5, 0, 16, 11, 0, face);
    for (const side of [-1, 1]) {
      circle(ctx, 47, side * 6.2, 3.7, '#fff');
      circle(ctx, 48.2, side * 6.4, 2, INK);
    }
    cloud(ctx, 31, 0, 9.5, 10.5, 7, shade);
    cloud(ctx, 30, 0, 8.5, 9.5, 7, wool);
  }

  function drawLegs(ctx, color, swing) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [x, side, beat] of [[20, -1, 1], [20, 1, -1], [-27, -1, -1], [-27, 1, 1]]) {
      const lx = x + beat * swing;
      ctx.moveTo(lx + 8, side * 27);
      ctx.ellipse(lx, side * 27, 8, 5.4, 0, 0, TAU);
    }
    ctx.fill();
  }

  /** 毛と頭は動かないので、一度だけ大きめに描いておいて、あとは drawImage で並べる */
  const cache = new Map();
  let cacheScale = 0;
  function setSpriteScale(scale) {
    if (Math.abs(scale - cacheScale) < 0.01) return;
    cacheScale = scale;
    cache.clear();
  }
  const FLEECE_BOX = [-64, -44, 112, 88];
  const HEAD_BOX = [16, -28, 48, 56];
  function sprite(name, coat, [x, y, w, h], paint) {
    const key = `${name}${coat}`;
    if (!cache.has(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(w * cacheScale);
      canvas.height = Math.ceil(h * cacheScale);
      const ctx = canvas.getContext('2d');
      ctx.scale(cacheScale, cacheScale);
      ctx.translate(-x, -y);
      paint(ctx, coat);
      cache.set(key, canvas);
    }
    return cache.get(key);
  }

  /**
   * walk：歩いている度合い 0〜1、beat：足の運び（ラジアン）、graze：草を食べている度合い 0〜1、
   * peek：オオカミの耳としっぽが出ている度合い 0〜1、fine：拡大して見せるときは絵を直接描く
   */
  function drawSheep(ctx, { coat = 0, walk = 0, beat = 0, graze = 0, time = 0, peek = 0, fine = false }) {
    if (peek > 0) drawTail(ctx, peek, Math.sin(time * 16) * 6);
    drawLegs(ctx, FACE[Math.floor(coat / 3) % 3], Math.sin(beat) * 10 * walk);
    const box = (name, area, paint) => {
      if (fine || !cacheScale) paint(ctx, coat);
      else ctx.drawImage(sprite(name, coat, area, paint), ...area);
    };
    box('fleece', FLEECE_BOX, drawFleece);
    ctx.save();
    ctx.translate(graze * (7 + Math.sin(time * 9) * 1.6) + Math.cos(beat) * 1.2 * walk, Math.sin(beat) * 1.6 * walk);
    box('head', HEAD_BOX, drawSheepHead);
    if (peek > 0) drawEars(ctx, 31, peek);
    ctx.restore();
  }

  // ───────────────────────── オオカミ ─────────────────────────

  function drawEars(ctx, x, k) {
    for (const side of [-1, 1]) {
      poly(ctx, [[x + 9, side * 5], [x - 9, side * 5], [x - 7 * k, side * (6 + 25 * k)]], FUR.dark);
      poly(ctx, [[x + 5, side * 8], [x - 5, side * 8], [x - 5 * k, side * (8 + 16 * k)]], FUR.inner);
    }
  }

  function drawTail(ctx, k, sway = 0) {
    ctx.save();
    ctx.translate(-40, 0);
    ctx.rotate((sway * Math.PI) / 180);
    ctx.scale(k, k);
    poly(ctx, [[4, -7], [-24, -13], [-48, -6], [-60, 3], [-44, 9], [-22, 13], [4, 7]], FUR.dark);
    poly(ctx, [[4, -5], [-23, -10], [-40, -5], [-44, 6], [-22, 9], [4, 5]], FUR.base);
    poly(ctx, [[-42, -6.5], [-48, -6], [-61, 3], [-45, 8.5]], '#fff');
    ctx.restore();
  }

  function drawWolfHead(ctx, mood, time) {
    drawEars(ctx, 38, 1);
    ellipse(ctx, 47, 0, 21, 18, 0, FUR.dark);
    ellipse(ctx, 46.5, 0, 19.5, 16.5, 0, FUR.base);
    for (const side of [-1, 1]) poly(ctx, [[40, side * 16], [58, side * 13], [47, side * 5]], FUR.light);
    ellipse(ctx, 66, 0, 14, 8.6, 0, FUR.dark);
    ellipse(ctx, 65, 0, 13, 7.4, 0, FUR.light);
    ellipse(ctx, 76.5, 0, 4.6, 5.2, 0, INK);
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    const blink = mood === 'calm' && time % 3.1 < 0.14;
    for (const side of [-1, 1]) {
      if (mood === 'happy' || blink) {
        ctx.beginPath();
        ctx.arc(50, side * 8.5, 4.2, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
        continue;
      }
      const shock = mood === 'shock';
      circle(ctx, 52, side * 8.5, shock ? 7 : 5.4, shock ? '#fff' : '#ffe071');
      circle(ctx, shock ? 52.5 : 53.6, side * 8.3, shock ? 2 : 2.7, INK);
    }
  }

  /** 首のスカーフは席の色。food はのみこんだ羊の数で、おなかがふくらむ */
  function drawScarf(ctx, color, flutter) {
    ctx.fillStyle = color;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(20, side * 3);
      ctx.quadraticCurveTo(4, side * (12 + flutter), -12, side * (9 + flutter * 1.6));
      ctx.lineTo(-7, side * (19 + flutter));
      ctx.quadraticCurveTo(10, side * 21, 24, side * 10);
      ctx.fill();
    }
    ellipse(ctx, 25, 0, 9.5, 19, 0, INK);
    ellipse(ctx, 25, 0, 8, 17.5, 0, color);
    ellipse(ctx, 27, 0, 2.4, 13, 0, 'rgba(255,255,255,.4)');
  }

  function drawWolf(ctx, { color, mood = 'calm', time = 0, food = 0, run = 0 }) {
    const belly = Math.min(13, food * 2.2);
    drawTail(ctx, 1, Math.sin(time * (mood === 'happy' ? 11 : 4)) * 14);
    drawLegs(ctx, FUR.dark, Math.sin(time * 18) * 12 * run);
    ellipse(ctx, -8, 0, 42, 24 + belly, 0, FUR.dark);
    ellipse(ctx, -8, 0, 40, 22 + belly, 0, FUR.base);
    poly(ctx, [[22, -5], [-2, -9], [-40, -3], [-40, 3], [-2, 9], [22, 5]], FUR.dark);
    drawScarf(ctx, color, Math.sin(time * 6) * 2);
    drawWolfHead(ctx, mood, time);
  }

  /** 羊の皮をかぶったオオカミ（お皿の絵と、あそびかた用） */
  function drawDisguised(ctx, { color, coat = 0, mood = 'calm', time = 0 }) {
    drawTail(ctx, 1, Math.sin(time * 4) * 14);
    drawLegs(ctx, FUR.dark, 0);
    drawFleece(ctx, coat);
    drawScarf(ctx, color, 0);
    drawWolfHead(ctx, mood, time);
  }

  // ───────────────────────── 席のボタンの顔 ─────────────────────────
  // 正面から見た「羊の皮をかぶったオオカミ」。SVG（席）と canvas（あそびかた）で同じ形を使う。

  const round = (cx, cy, rx, ry = rx) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;
  const hood = (r, puff, bumps) => {
    const p = (a, d) => `${(Math.cos(a) * d).toFixed(1)} ${(Math.sin(a) * d).toFixed(1)}`;
    let d = `M${p(0, r)}`;
    for (let i = 1; i <= bumps; i++) d += `Q${p(((i - 0.5) / bumps) * TAU, r * puff)} ${p((i / bumps) * TAU, r)}`;
    return `${d}Z`;
  };
  const both = (path) => [path, path.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${-x} ${y}`)].join('');

  // [形, 塗り, 線, いつ見せるか（held＝指をおいている間、free＝はなしている間、なし＝いつも）]
  const FACE_SHAPES = [
    [hood(36, 1.3, 12), '#d5c8ae'],
    [hood(33.5, 1.3, 12), '#fffaf0'],
    [both('M-37 -19L-34 -46L-13 -34Z'), FUR.dark],
    [both('M-33 -25L-31 -39L-20 -32Z'), FUR.inner],
    [round(0, 3, 27, 26), FUR.dark],
    [round(0, 2.5, 25.5, 24.5), FUR.base],
    [both('M-25 4L-13 -4L-11 16L-19 17Z'), FUR.light],
    [round(0, 13, 14, 11), FUR.light],
    [round(0, 6.5, 6, 4.4), INK],
    // しらんぷり（目をつむって、口笛）
    [both('M-17 -4Q-11.5 1 -6 -4'), null, INK, 'held'],
    [round(0, 18, 3.6, 4), INK, null, 'held'],
    // にやり
    [round(-11, -4.5, 6, 7) + round(11, -4.5, 6, 7), '#fff', null, 'free'],
    [round(-9, -4, 3, 3.6) + round(13, -4, 3, 3.6), INK, null, 'free'],
    [both('M-18 -15L-6 -11'), null, INK, 'free'],
    ['M-9 15Q-4 21 0 16Q4 21 9 15', null, INK, 'free'],
    ['M-7.5 17.5L-5.5 23L-3 18.8Z', '#fff', null, 'free'],
  ];

  const faceSvg = () => FACE_SHAPES.map(([d, fill, stroke, when]) => (
    `<path d="${d}" fill="${fill ?? 'none'}"${stroke ? ` stroke="${stroke}" stroke-width="3.4" stroke-linecap="round"` : ''}${when ? ` class="${when}"` : ''}/>`
  )).join('');

  /** ボタンを canvas に描く（半径 50） */
  function drawButton(ctx, { color, held }) {
    circle(ctx, 4, 6, 50, 'rgba(30,50,15,.3)');
    if (held) circle(ctx, 0, 0, 57, '#fff');
    circle(ctx, 0, 0, 50, color);
    circle(ctx, 0, 0, 43, '#4d7a35');
    ctx.save();
    ctx.scale(held ? 0.92 : 1, held ? 0.92 : 1);
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.4;
    for (const [d, fill, stroke, when] of FACE_SHAPES) {
      if (when && (when === 'held') !== held) continue;
      const path = new Path2D(d);
      if (fill) { ctx.fillStyle = fill; ctx.fill(path); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(path); }
    }
    ctx.restore();
  }

  // ───────────────────────── 牧場 ─────────────────────────

  function drawFlower(ctx, x, y, r, petal, heart = '#ffd23f') {
    for (let i = 0; i < 5; i++) circle(ctx, x + Math.cos(i * 1.257) * r, y + Math.sin(i * 1.257) * r, r * 0.72, petal);
    circle(ctx, x, y, r * 0.62, heart);
  }

  function drawTuft(ctx, x, y, size, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = size * 0.28;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const lean of [-0.9, 0, 0.9]) {
      ctx.moveTo(x + lean * size * 0.35, y);
      ctx.quadraticCurveTo(x + lean * size * 0.5, y - size * 0.6, x + lean * size, y - size * (1.2 - Math.abs(lean) * 0.3));
    }
    ctx.stroke();
  }

  /** 草の上に散らす模様。rng は毎回同じ並びになるように、種を決めた乱数を渡す */
  function strewMeadow(ctx, { x, y, width, height }, scale, count, rng, tufts) {
    for (let i = 0; i < count; i++) {
      const px = x + (0.03 + rng() * 0.94) * width;
      const py = y + (0.03 + rng() * 0.94) * height;
      const kind = rng();
      if (kind < 0.76) drawTuft(ctx, px, py, scale * (0.14 + rng() * 0.12), tufts[i % tufts.length]);
      else drawFlower(ctx, px, py, scale * (0.05 + rng() * 0.03), ['#fff', '#ffe27a', '#ffc1d9'][i % 3], kind < 0.9 ? '#ffb52e' : '#fff3c4');
    }
  }

  const GRASS = { near: '#9fd05c', stripe: '#93c652', tufts: ['#7fb443', '#b6de7d'], far: '#6fa747', farTufts: ['#5d9239', '#82b859'] };

  /** 画面いっぱいの草地と、さくの中の牧場。動かないので、画面の大きさが変わったときだけ描く */
  function drawPasture(ctx, { width, height, field, unit }, rng) {
    ctx.fillStyle = GRASS.far;
    ctx.fillRect(0, 0, width, height);
    strewMeadow(ctx, { x: 0, y: 0, width, height }, field.scale, Math.round((width * height) / (field.scale ** 2) * 0.55), rng, GRASS.farTufts);
    const { x, y, fence, portrait } = field;
    const [w, h] = [field.width, field.height];
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - fence * 0.5, y - fence * 0.5, w + fence, h + fence);
    ctx.clip();
    ctx.fillStyle = GRASS.near;
    ctx.fillRect(x - fence, y - fence, w + fence * 2, h + fence * 2);
    // 刈りあとのしま模様
    ctx.fillStyle = GRASS.stripe;
    for (let i = 0; i < 8; i += 2) {
      if (portrait) ctx.fillRect(x - fence, y + (h / 8) * i, w + fence * 2, h / 8);
      else ctx.fillRect(x + (w / 8) * i, y - fence, w / 8, h + fence * 2);
    }
    strewMeadow(ctx, { x, y, width: w, height: h }, field.scale, 90, rng, GRASS.tufts);
    ctx.restore();
    drawFence(ctx, field, unit);
  }

  function drawFence(ctx, { x, y, width, height, fence }, unit) {
    const frame = (inset, thickness, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = thickness;
      ctx.lineJoin = 'round';
      ctx.strokeRect(x - fence / 2 - inset, y - fence / 2 - inset, width + fence + inset * 2, height + fence + inset * 2);
    };
    ctx.save();
    ctx.translate(3 * unit, 5 * unit);
    frame(0, fence * 0.62, 'rgba(38,58,18,.34)');
    ctx.restore();
    frame(0, fence * 0.62, '#8a5529');
    frame(0, fence * 0.62 - 3.5 * unit, '#d79a5b');
    // くい
    const step = fence * 3.1;
    const post = (px, py) => {
      circle(ctx, px + 2 * unit, py + 3 * unit, fence * 0.42, 'rgba(38,58,18,.3)');
      circle(ctx, px, py, fence * 0.42, '#8a5529');
      circle(ctx, px, py, fence * 0.42 - 1.8 * unit, '#efc08a');
      circle(ctx, px, py, fence * 0.16, '#d79a5b');
    };
    const [x0, y0, x1, y1] = [x - fence / 2, y - fence / 2, x + width + fence / 2, y + height + fence / 2];
    const across = Math.round((x1 - x0) / step);
    const down = Math.round((y1 - y0) / step);
    for (let i = 0; i <= across; i++) for (const py of [y0, y1]) post(x0 + ((x1 - x0) / across) * i, py);
    for (let i = 1; i < down; i++) for (const px of [x0, x1]) post(px, y0 + ((y1 - y0) / down) * i);
  }

  function drawMoon(ctx, x, y, r) {
    circle(ctx, x, y, r * 1.5, 'rgba(255,244,190,.14)');
    circle(ctx, x, y, r * 1.22, 'rgba(255,244,190,.2)');
    circle(ctx, x, y, r, '#fff3bd');
    for (const [dx, dy, s] of [[-0.35, -0.2, 0.2], [0.3, 0.25, 0.26], [0.12, -0.45, 0.13]]) circle(ctx, x + dx * r, y + dy * r, s * r, '#f1dc93');
  }

  function drawStar(ctx, x, y, r, fill = '#fff') {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const d = i % 2 ? r * 0.28 : r;
      ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    ctx.fill();
  }

  Ookami.sprites = {
    drawSheep, drawFleece, drawWolf, drawDisguised, drawButton, drawPasture, drawFlower, drawTuft, drawMoon, drawStar,
    setSpriteScale, faceSvg, circle, ellipse, poly, cloud, INK, GRASS, WOOL,
  };
})(globalThis.ShiranpuriOokami = globalThis.ShiranpuriOokami || {});
