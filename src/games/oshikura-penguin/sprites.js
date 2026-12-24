// ペンギンや矢印の絵。どれも真上から見た形で、右（+x）を向いている。1羽の胴の幅が 100。
// 色は毛糸の帽子とマフラーで見分ける。
(function (Penguin) {
  'use strict';

  const TAU = Math.PI * 2;
  const INK = '#1d2745';
  const BODY = '#2d3a5f';
  const WING = '#222d4c';
  const BELLY = '#fffaf0';
  const BEAK = '#ff9d2e';
  const ALARM = '#e5432f';

  function ellipse(ctx, x, y, rx, ry, turn, fill) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, turn, 0, TAU);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  const circle = (ctx, x, y, r, fill) => ellipse(ctx, x, y, r, r, 0, fill);

  function poly(ctx, points, fill) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  /** 色を明るく（amount が正）、または暗く（負）する */
  function shade(hex, amount) {
    const to = amount > 0 ? 255 : 0;
    return `rgb(${[1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16);
      return Math.round(v + (to - v) * Math.abs(amount));
    }).join(',')})`;
  }

  /** 毛糸の帽子。真ん中に大きなボンボン */
  function drawHat(ctx, x, color, size = 1) {
    ctx.save();
    ctx.translate(x, 0);
    ctx.scale(size, size);
    circle(ctx, 0, 0, 33, shade(color, -0.3));
    circle(ctx, 0, 0, 30.5, shade(color, 0.42));
    ctx.strokeStyle = shade(color, -0.12);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i < 18; i++) { // 折り返しの編み目
      const a = (i / 18) * TAU;
      ctx.moveTo(Math.cos(a) * 25, Math.sin(a) * 25);
      ctx.lineTo(Math.cos(a) * 30, Math.sin(a) * 30);
    }
    ctx.stroke();
    circle(ctx, 0, 0, 25, color);
    ctx.strokeStyle = shade(color, 0.62); // しま模様
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 18.5, 0, TAU);
    ctx.stroke();
    circle(ctx, 2, 3, 13.5, shade(color, -0.32));
    for (let i = 0; i < 8; i++) circle(ctx, Math.cos((i / 8) * TAU) * 7.5, Math.sin((i / 8) * TAU) * 7.5, 6, '#e9eef6');
    circle(ctx, -1.5, -1.5, 9.5, '#fff');
    ctx.restore();
  }

  function drawFace(ctx, x, { shock }) {
    if (shock) { // くちばしを開けて、目をまん丸に
      poly(ctx, [[x + 30, -11], [x + 54, -9], [x + 34, -1]], BEAK);
      poly(ctx, [[x + 30, 11], [x + 54, 9], [x + 34, 1]], '#f0851a');
    } else {
      ctx.beginPath();
      ctx.moveTo(x + 28, -11);
      ctx.quadraticCurveTo(x + 46, -8, x + 57, 0);
      ctx.quadraticCurveTo(x + 46, 8, x + 28, 11);
      ctx.fillStyle = BEAK;
      ctx.fill();
      ctx.strokeStyle = '#d87612';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 32, 0);
      ctx.lineTo(x + 54, 0);
      ctx.stroke();
    }
    for (const side of [-1, 1]) {
      circle(ctx, x + 27, side * 17, shock ? 9.5 : 8, '#fff');
      circle(ctx, x + 30, side * 17, shock ? 3.4 : 4.6, INK);
    }
  }

  const wing = (ctx, x, side, length, angle) => {
    ctx.save();
    ctx.translate(x, side * 34);
    ctx.rotate(side * angle);
    ellipse(ctx, 0, side * length * 0.5, 12.5, length * 0.62, 0, WING);
    ctx.restore();
  };

  /** pose: stand（立つ） | slide（腹ばいですべる） | up・down（羽をばたつかせる） */
  function drawPenguin(ctx, { color, pose = 'stand' }) {
    const foot = (x, y, turn) => {
      ellipse(ctx, x, y, 15, 9, turn, BEAK);
      ctx.strokeStyle = '#d87612';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.sign(x) * 13, y);
      ctx.stroke();
    };
    if (pose === 'slide') {
      foot(-60, -14, 0);
      foot(-60, 14, 0);
      wing(ctx, -4, -1, 34, 0.95);
      wing(ctx, -4, 1, 34, 0.95);
      ellipse(ctx, -12, 0, 50, 37, 0, BODY);
      ellipse(ctx, 8, 0, 34, 35, 0, shade(color, -0.18)); // マフラー
      poly(ctx, [[-16, 24], [-52, 40], [-58, 27], [-22, 12]], color);
      circle(ctx, 16, 0, 31, BODY);
      drawFace(ctx, 16, {});
      drawHat(ctx, 10, color, 0.94);
      return;
    }
    const shock = pose !== 'stand';
    foot(33, -20, -0.25);
    foot(33, 20, 0.25);
    const spread = { stand: [24, 0.5], up: [38, -0.5], down: [36, 0.35] }[pose];
    wing(ctx, -4, -1, ...spread);
    wing(ctx, -4, 1, ...spread);
    circle(ctx, -3, 0, 45, BODY);
    ellipse(ctx, 14, 0, 30, 35, 0, BELLY);
    circle(ctx, 1, 0, 38, shade(color, -0.18)); // マフラー
    poly(ctx, [[-20, 26], [-46, 44], [-52, 30], [-30, 16]], color);
    circle(ctx, 3, 0, 32, BODY);
    drawFace(ctx, 4, { shock });
    drawHat(ctx, 0, color);
  }

  /** 海から出ている頭だけ */
  function drawSwimmer(ctx, { color }) {
    ellipse(ctx, -16, 0, 34, 26, 0, BODY);
    circle(ctx, 3, 0, 32, BODY);
    drawFace(ctx, 4, {});
    drawHat(ctx, 0, color);
  }

  /** 何度も描く絵を、画面の大きさに合わせて1回だけ描いておく。size は 100 が何画素になるか */
  function createSprites(size) {
    const made = new Map();
    const reach = 90; // 真ん中から、絵のはしまで
    return (color, pose) => {
      const key = color + pose;
      if (!made.has(key)) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = Math.ceil((reach * 2 * size) / 100);
        const ctx = canvas.getContext('2d');
        ctx.setTransform(size / 100, 0, 0, size / 100, canvas.width / 2, canvas.width / 2);
        (pose === 'swim' ? drawSwimmer : drawPenguin)(ctx, { color, pose });
        made.set(key, { canvas, reach: canvas.width / size / 2 });
      }
      return made.get(key);
    };
  }

  /**
   * すべる先を示す矢印。from は胴の外から、length は止まる所（中心）までの長さ。unit は1羽の幅。
   * safe が false なら「そのままだと落ちる」ので、先の輪を赤くする
   */
  function drawArrow(ctx, { length, color, safe = true, unit = 100 }) {
    const start = 0.56 * unit;
    const tip = Math.max(start + 0.42 * unit, length);
    const neck = tip - 0.44 * unit;
    const shape = (grow) => {
      const [w, h] = [0.12 * unit + grow, 0.31 * unit + grow];
      ctx.beginPath();
      ctx.moveTo(start - grow, -w * 0.5);
      ctx.lineTo(neck, -w);
      ctx.lineTo(neck - grow * 0.5, -h);
      ctx.lineTo(tip + grow * 1.3, 0);
      ctx.lineTo(neck - grow * 0.5, h);
      ctx.lineTo(neck, w);
      ctx.lineTo(start - grow, w * 0.5);
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    // 止まる場所の輪
    if (safe) ctx.setLineDash([unit * 0.16, unit * 0.13]);
    else circle(ctx, length, 0, 0.47 * unit, 'rgba(229,67,47,.32)');
    ctx.lineCap = 'round';
    for (const [width, paint] of [[0.14, '#fff'], [0.075, safe ? shade(color, -0.12) : ALARM]]) {
      ctx.lineWidth = width * unit;
      ctx.strokeStyle = paint;
      ctx.beginPath();
      ctx.arc(length, 0, 0.47 * unit, 0, TAU);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    shape(0.065 * unit);
    ctx.fillStyle = '#fff';
    ctx.fill();
    shape(0);
    ctx.fillStyle = color;
    ctx.fill();
  }

  Penguin.sprites = { INK, ALARM, BEAK, ellipse, circle, poly, shade, drawPenguin, drawSwimmer, drawHat, drawArrow, createSprites };
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
