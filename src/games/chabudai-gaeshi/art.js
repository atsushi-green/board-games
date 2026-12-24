// 選択画面のお皿の絵と、「あそびかた」の挿絵。どちらも本編と同じ料理と立体で描く。
(function (Gaeshi) {
  'use strict';
  const { FLAT, lean, apply, project, plane } = Gaeshi.space;
  const { createDishes, dice, disc } = Gaeshi.dishes;
  const { DISHES } = Gaeshi.config;
  const { HAND } = Gaeshi;
  const TAU = Math.PI * 2;
  const THICK = 0.055;

  /** 台の上の点を画面に写す。view は { x, y, r } */
  function spotOn(view, pose, x, y, h = 0) {
    const [dx, dy, dz] = apply(pose.turn, x, y, h);
    const p = project(pose.x + dx, pose.y + dy, pose.z + dz);
    return [view.x + p.x * view.r, view.y + p.y * view.r];
  }

  function outline(ctx, view, pose, r, h, cx = 0, cy = 0) {
    ctx.beginPath();
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU;
      ctx[i ? 'lineTo' : 'moveTo'](...spotOn(view, pose, cx + Math.cos(a) * r, cy + Math.sin(a) * r, h));
    }
    ctx.closePath();
  }

  let wood = null; // 天板の絵は1回だけ作る

  /** ちゃぶ台を描く。天板の絵は、傾く向きに直角な細い帯に分けて、遠近をつける */
  function paintTable(ctx, view, pose) {
    if (!wood) {
      wood = document.createElement('canvas');
      globalThis.Chabudai.room.drawTableTop(wood, 700, { shadow: false });
    }
    const { turn } = pose;
    const face = turn[8] > 0;
    const legs = () => {
      for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
        for (let i = 0; i <= 14; i++) {
          outline(ctx, view, pose, 0.06, -THICK - 0.34 * (i / 14), x, y);
          ctx.fillStyle = i === 14 ? '#a5663a' : '#7a4322';
          ctx.fill();
        }
      }
    };
    if (face) legs();
    for (let i = 5; i >= 0; i--) {
      outline(ctx, view, pose, 1, -THICK * (face ? i : 5 - i) / 5);
      ctx.fillStyle = i ? '#4c2110' : '#6d3419';
      ctx.fill();
    }
    if (!face) {
      outline(ctx, view, pose, 1, -THICK);
      ctx.fillStyle = '#8a4f2a';
      ctx.fill();
      legs();
      return;
    }
    const heading = Math.atan2(turn[5], turn[2] || 1e-9); // 低くなる向き
    const [c, s] = [Math.cos(heading), Math.sin(heading)];
    ctx.save();
    outline(ctx, view, pose, 1, 0);
    ctx.clip();
    const strips = Math.round(Math.max(40, view.r * ctx.getTransform().a * 0.4));
    for (let i = 0; i < strips; i++) {
      const [from, to] = [-1 + (2 * i) / strips, -1 + (2 * (i + 1)) / strips + 0.012];
      const middle = (from + to) / 2;
      const [dx, dy, dz] = apply(turn, c * middle, s * middle);
      const [a, b, cc, d, e, f] = plane({ turn, x: pose.x + dx, y: pose.y + dy, z: pose.z + dz }, 0);
      ctx.save();
      ctx.beginPath();
      for (const [u, v] of [[from, -1.02], [to, -1.02], [to, 1.02], [from, 1.02]]) ctx.lineTo(...spotOn(view, pose, c * u - s * v, s * u + c * v));
      ctx.closePath();
      ctx.clip();
      ctx.transform(a * view.r, b * view.r, cc * view.r, d * view.r, view.x + e * view.r, view.y + f * view.r);
      ctx.translate(-c * middle, -s * middle);
      ctx.drawImage(wood, -1 / 0.92, -1 / 0.92, 2 / 0.92, 2 / 0.92);
      ctx.restore();
    }
    const [x0, y0] = spotOn(view, pose, -c, -s);
    const [x1, y1] = spotOn(view, pose, c, s);
    const shade = ctx.createLinearGradient(x0, y0, x1, y1);
    const deep = Math.min(1, Math.acos(turn[8]) / 0.34);
    shade.addColorStop(0, `rgba(255,232,190,${0.34 * deep})`);
    shade.addColorStop(0.42, 'rgba(255,232,190,0)');
    shade.addColorStop(1, `rgba(38,10,0,${0.5 * deep})`);
    ctx.fillStyle = shade;
    ctx.fill();
    outline(ctx, view, pose, 1, 0);
    ctx.fill();
    ctx.restore();
  }

  function shadowAt(ctx, x, y, r, alpha = 0.4) {
    const fade = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 1.15);
    fade.addColorStop(0, `rgba(40,16,4,${alpha})`);
    fade.addColorStop(1, 'rgba(40,16,4,0)');
    disc(ctx, x, y, r * 1.15, fade);
  }

  function paintTatami(ctx, width, height) {
    ctx.fillStyle = '#bdb781';
    ctx.fillRect(0, 0, width, height);
    const step = width / 90;
    for (let x = 0; x < width; x += step) {
      ctx.fillStyle = Math.round(x / step) % 2 ? 'rgba(84,78,36,.12)' : 'rgba(255,252,214,.14)';
      ctx.fillRect(x, 0, step * 0.4, height);
    }
    ctx.fillStyle = '#22443f';
    ctx.fillRect(0, height * 0.1, width, height * 0.07);
    ctx.fillStyle = 'rgba(214,186,110,.6)';
    for (let x = step; x < width; x += step * 3.4) {
      ctx.save();
      ctx.translate(x, height * 0.135);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-step * 0.45, -step * 0.45, step * 0.9, step * 0.9);
      ctx.restore();
    }
  }

  /** 台にのっている料理。list は [種類, x, y] */
  function paintServed(ctx, dishes, view, pose, list, scale = 1) {
    for (const [kind, x, y] of list) {
      const [sx, sy] = spotOn(view, pose, x + 0.025, y + 0.035);
      shadowAt(ctx, sx, sy, DISHES[kind].size * view.r * scale);
    }
    for (const [kind, x, y] of list.slice().sort((a, b) => Math.hypot(b[1], b[2]) - Math.hypot(a[1], a[2]))) {
      const [dx, dy, dz] = apply(pose.turn, x, y);
      paintDish(ctx, dishes, view, kind, { turn: pose.turn, x: pose.x + dx, y: pose.y + dy, z: pose.z + dz }, { scale });
    }
  }

  /** 空を飛ぶ料理。list は [種類, 横, 縦, 傾く向き, 傾き, 大きさ]。横と縦は絵の上の位置 */
  function paintFlying(ctx, dishes, view, list, seed) {
    const random = dice(seed);
    const z = 0.3;
    const { size } = project(0, 0, z);
    for (const [kind, px, py, heading, tilt, scale] of list) {
      const splash = Gaeshi.dishes.bitsOf(kind);
      for (let i = 0; i < 9; i++) {
        const [angle, far] = [random() * TAU, view.r * scale * DISHES[kind].size * (1 + random() * 0.9)];
        disc(ctx, px + Math.cos(angle) * far, py + Math.sin(angle) * far * 0.8, view.r * (0.013 + random() * 0.021), splash[Math.floor(random() * splash.length)]);
      }
      const at = { turn: lean(Math.cos(heading), Math.sin(heading), tilt), x: (px - view.x) / view.r / size, y: (py - view.y) / view.r / size, z };
      paintDish(ctx, dishes, view, kind, at, { scale });
    }
  }

  /** 台の手前のふちを、はね上げる両手 */
  function paintHands(ctx, view, pose) {
    const [fingers, palm] = [new Path2D(HAND.fingers), new Path2D(HAND.palm)];
    for (const side of [-1, 1]) {
      const [x, y] = spotOn(view, pose, side * 0.42, 0.93);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(side * -0.16);
      const size = view.r / 200;
      ctx.scale(size * -side, size);
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const [color, edge] of [['#2b1a10', 8], ['#ffdfbd', 0]]) {
        ctx.strokeStyle = ctx.fillStyle = color;
        ctx.lineWidth = HAND.width + edge;
        ctx.stroke(fingers);
        ctx.fill(palm);
        ctx.lineWidth = edge;
        if (edge) ctx.stroke(palm);
      }
      ctx.restore();
    }
  }

  /** dishes.draw は画素で描くので、いまの拡大率を渡して、終わったら元に戻す */
  function paintDish(ctx, dishes, view, kind, pose, options) {
    const { a: ratio } = ctx.getTransform();
    ctx.save();
    dishes.draw(ctx, kind, { ...view, ratio }, pose, options);
    ctx.restore();
  }

  /** まんがの集中線。(x, y) へ向かう */
  function paintRays(ctx, x, y, inner, outer, seed) {
    const random = dice(seed);
    ctx.fillStyle = 'rgba(255,248,222,.62)';
    for (let i = 0; i < 46; i++) {
      const angle = ((i + random() * 0.8) / 46) * TAU;
      const half = 0.012 + random() * 0.03;
      const from = inner * (0.86 + random() * 0.4);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * from, y + Math.sin(angle) * from);
      ctx.lineTo(x + Math.cos(angle - half) * outer, y + Math.sin(angle - half) * outer);
      ctx.lineTo(x + Math.cos(angle + half) * outer, y + Math.sin(angle + half) * outer);
      ctx.fill();
    }
  }

  /** 選択画面のお皿。canvas は正方形で、呼ぶ側が丸く切り抜く。台を返した瞬間 */
  function paintCover(canvas) {
    const zoom = canvas.width / 720;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(zoom, 0, 0, zoom, 0, 0);
    paintTatami(ctx, 720, 720);
    const view = { x: 360, y: 418, r: 246 };
    const dishes = createDishes(view.r * 1.7 * zoom);
    const pose = { turn: lean(0.16, -0.99, 0.86), x: 0, y: 0, z: 0 };
    paintRays(ctx, 360, 330, 250, 560, 3);
    shadowAt(ctx, 372, 440, 236, 0.5);
    paintTable(ctx, view, pose);
    paintFlying(ctx, dishes, view, [
      ['umeboshi', 214, 118, 2.2, 0.6, 1.25], ['ocha', 548, 146, -0.5, 0.8, 1.45], ['shake', 372, 96, -1.5, 0.7, 1.25],
      ['suika', 118, 268, 2.7, 0.8, 1.2], ['miso', 608, 296, -2.9, 0.75, 1.35], ['gohan', 262, 214, -2.1, 0.9, 1.5], ['ramen', 452, 226, -0.9, 0.7, 1.5],
    ], 12);
    paintHands(ctx, view, pose);
  }

  // ───────── 「あそびかた」の挿絵。幅 360・高さ 200 の絵として描く ─────────

  const FLAT_POSE = { turn: FLAT, x: 0, y: 0, z: 0 };

  function arrow(ctx, points, color = '#fff6dc') {
    const [[x0, y0], [cx, cy], [x1, y1]] = points;
    const angle = Math.atan2(y1 - cy, x1 - cx);
    for (const [width, tone] of [[13, 'rgba(43,26,16,.75)'], [7, color]]) {
      ctx.strokeStyle = tone;
      ctx.lineWidth = width;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.moveTo(x1 + Math.cos(angle + 2.5) * 15, y1 + Math.sin(angle + 2.5) * 15);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1 + Math.cos(angle - 2.5) * 15, y1 + Math.sin(angle - 2.5) * 15);
      ctx.stroke();
    }
  }

  /** 角丸の四角（iPadOS 15 には ctx.roundRect がないので自前で描く） */
  function slab(ctx, x, y, w, h, r, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.fill();
  }

  /** お盆やお膳。edge はふちの色 */
  function board(ctx, x, y, w, h, fill, edge) {
    slab(ctx, x + 3, y + 5, w, h, 10, 'rgba(43,26,16,.3)');
    slab(ctx, x, y, w, h, 10, edge);
    slab(ctx, x + 5, y + 5, w - 10, h - 10, 6, fill);
  }

  function dots(ctx, x, y, count) {
    for (let i = 0; i < 5; i++) disc(ctx, x + (i - 2) * 9, y, 3.6, i < count ? '#2b1a10' : 'rgba(43,26,16,.25)');
  }

  function label(ctx, text, x, y, fill, size = 26) {
    ctx.font = `400 ${size}px "Dela Gothic One", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.28;
    ctx.strokeStyle = '#2b1a10';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  const SCENES = {
    give(ctx, dishes) {
      board(ctx, 16, 96, 208, 88, '#c98f55', '#8a5528');
      board(ctx, 252, 18, 92, 92, '#8e2a20', '#241009');
      const view = { x: 180, y: 100, r: 170 };
      const at = (x, y) => ({ turn: FLAT, x: (x - view.x) / view.r, y: (y - view.y) / view.r, z: 0 });
      for (const [kind, x, weight] of [['natto', 52, 1], ['shake', 120, 2], ['ohitsu', 188, 4]]) {
        paintDish(ctx, dishes, view, kind, at(x, 132), { scale: kind === 'ohitsu' ? 0.72 : 0.86 });
        dots(ctx, x, 172, weight);
      }
      paintDish(ctx, dishes, view, 'ohitsu', at(298, 64), { scale: 0.98 });
      arrow(ctx, [[196, 92], [204, 48], [244, 52]]);
      label(ctx, '相手', 298, 130, '#fff6dc', 22);
    },
    place(ctx, dishes) {
      const view = { x: 180, y: 104, r: 124 };
      const pose = { turn: lean(0.9, 0.3, 0.16), x: 0, y: 0, z: 0 };
      shadowAt(ctx, 188, 118, 124, 0.45);
      paintTable(ctx, view, pose);
      ctx.save();
      outline(ctx, view, pose, 0.92, 0);
      ctx.clip();
      ctx.fillStyle = 'rgba(200,40,28,.62)';
      ctx.fillRect(0, 0, 360, 200);
      outline(ctx, view, pose, 0.62, 0, -0.46, -0.16);
      ctx.fillStyle = '#fbeed2';
      ctx.fill();
      ctx.restore();
      paintServed(ctx, dishes, view, pose, [['ohitsu', 0.5, 0.32], ['ocha', 0.5, -0.36], ['gohan', -0.46, -0.12]]);
      arrow(ctx, [[34, 164], [52, 124], [92, 104]]);
    },
    risk(ctx, dishes) {
      const view = { x: 180, y: 104, r: 122 };
      const pose = { turn: lean(0.96, 0.28, 0.34), x: 0, y: 0, z: 0 };
      shadowAt(ctx, 194, 120, 118, 0.45);
      paintTable(ctx, view, pose);
      paintServed(ctx, dishes, view, pose, [['nabe', 0.5, 0.18], ['sashimi', -0.1, -0.5], ['gohan', -0.22, 0.42], ['ishi', 0.72, -0.4]]);
      ctx.strokeStyle = '#ee4034';
      ctx.lineCap = 'round';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(180, 104, 138, -0.42, 1);
      ctx.stroke();
      label(ctx, '32%', 72, 60, '#ff8f7a', 38);
    },
    flip(ctx, dishes) {
      const view = { x: 180, y: 104, r: 74 };
      const pose = { turn: lean(0.12, -0.99, 0.8), x: 0, y: 0, z: 0 };
      paintRays(ctx, 180, 100, 100, 260, 5);
      shadowAt(ctx, 186, 112, 71, 0.45);
      paintTable(ctx, view, pose);
      paintFlying(ctx, dishes, view, [['gyoza', 128, 40, -1.9, 0.8, 1.3], ['ramen', 212, 34, -1.1, 0.8, 1.5], ['mugicha', 286, 56, -0.3, 0.8, 1.8], ['onigiri', 66, 70, 2.8, 0.7, 1.5]], 4);
      paintHands(ctx, view, pose);
      arrow(ctx, [[76, 176], [62, 146], [72, 114]]);
      arrow(ctx, [[284, 176], [298, 146], [288, 114]]);
    },
    goal(ctx, dishes) {
      const meals = [['#f7e3a4', [['gohan', -0.4, 0.2], ['miso', 0.42, 0.18], ['shake', 0, -0.44]]], ['#a9d8ea', [['ramen', -0.36, 0.1], ['suika', 0.42, -0.2], ['mugicha', 0.2, 0.58]]], ['#2c2f58', [['nabe', 0.02, 0.02], ['sashimi', -0.4, -0.56], ['ishi', 0.6, 0.48]]]];
      meals.forEach(([sky, list], i) => {
        ctx.fillStyle = sky;
        ctx.fillRect(i * 120, 0, 120, 200);
        if (i === 2) {
          disc(ctx, 334, 26, 13, '#ffe9a0');
          disc(ctx, 328, 22, 12, sky);
        } else disc(ctx, i * 120 + 24, 26, i ? 15 : 12, i ? '#fff3b0' : '#ff9d5c');
        const view = { x: i * 120 + 60, y: 112, r: 52 };
        shadowAt(ctx, view.x + 4, view.y + 7, 52, 0.4);
        paintTable(ctx, view, FLAT_POSE);
        paintServed(ctx, dishes, view, FLAT_POSE, list, 1.45);
      });
    },
  };

  function paintScene(canvas, name) {
    const ctx = canvas.getContext('2d');
    const zoom = canvas.width / 360;
    ctx.setTransform(zoom, 0, 0, zoom, 0, 0);
    paintTatami(ctx, 360, 200);
    SCENES[name](ctx, createDishes(170 * zoom));
  }

  Gaeshi.art = { paintCover, paintScene };
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
