// 選択画面のお皿の絵と、「あそびかた」の挿絵。どちらも本編と同じ絵を使って描く。
(function (Shokudo) {
  'use strict';
  const { INK, TRUE, PAINT, circle, box, line, word, paintBoard, paintCustomer, paintCloth } = Shokudo.foods;

  const TAU = Math.PI * 2;
  const LOOK = { t: 1.3, memo: 0, reveal: 0, held: true, touched: true, clock: null };
  const EGG = { bumps: [[2, 0.12, 0.6], [3, 0.13, 2], [5, 0.04, 1]] };

  const place = (ctx, x, y, scale, angle, paint) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    paint();
    ctx.restore();
  };

  /** 赤いはんこの、はなまる */
  function hanamaru(ctx, x, y, size, color = TRUE) {
    place(ctx, x, y, size / 40, 0, () => {
      const points = [];
      for (let i = 0; i <= 90; i++) points.push([Math.cos((i / 90) * Math.PI * 5) * (3 + (i / 90) * 25), Math.sin((i / 90) * Math.PI * 5) * (3 + (i / 90) * 25)]);
      for (let i = 0; i <= 96; i++) {
        const [a, r] = [Math.PI * 5 + (i / 96) * TAU, 31 + 9 * Math.abs(Math.sin((i / 96) * Math.PI * 8))];
        points.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      line(ctx, points, '#fff', 9);
      line(ctx, points, color, 5);
    });
  }

  /** お店の壁の、お品書きのような紙 */
  function slip(ctx, text, x, y, size, angle = 0) {
    place(ctx, x, y, 1, angle, () => {
      ctx.font = `400 ${size}px ${Shokudo.foods.FONT}`;
      const w = ctx.measureText(text).width + size * 1.2;
      const h = size * 1.75;
      box(ctx, -w / 2 + 3, -h / 2 + 4, w, h, 3, 'rgba(70,35,10,.25)');
      box(ctx, -w / 2, -h / 2, w, h, 3, '#d8342a');
      box(ctx, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 2, '#fffbe8');
      word(ctx, text, 0, size * 0.05, size, INK);
    });
  }

  function headband(ctx, x, y, size) {
    place(ctx, x, y, size, 0, () => {
      const arc = Array.from({ length: 21 }, (_, i) => [-52 + i * 5.2, -18 - Math.sin((i / 20) * Math.PI) * 14]);
      line(ctx, arc, '#d8d0c6', 17);
      line(ctx, arc, '#fff', 14);
      line(ctx, arc, '#e23b2e', 14, { dash: [7, 9], cap: 'butt' });
      for (const [dx, dy] of [[15, -14], [18, 6]]) line(ctx, [[50, -18], [50 + dx, -18 + dy]], '#fff', 9);
      circle(ctx, 51, -18, 7, '#e23b2e');
    });
  }

  /** 選択画面のお皿。canvas は正方形で、呼ぶ側が丸く切り抜く */
  function paintCover(canvas) {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(canvas.width / 400, 0, 0, canvas.width / 400, 0, 0);
    paintCloth(ctx, 400, 400, 34);
    place(ctx, 118, 116, 0.92, -0.2, () => PAINT.yolk(ctx, EGG, { x: -2, y: 1 }, LOOK));
    place(ctx, 306, 128, 1, 0.25, () => PAINT.pizza(ctx, { den: 6 }, 0.17, LOOK));
    place(ctx, 172, 262, 1.02, -0.09, () => {
      box(ctx, -150, -54, 308, 108, 14, 'rgba(70,35,10,.28)');
      box(ctx, -154, -59, 308, 108, 14, '#e9bd83');
      PAINT.cut(ctx, { food: 'カステラ', num: 1, den: 3 }, 0.334, LOOK);
    });
    place(ctx, 318, 316, 0.86, 0.12, () => paintCustomer(ctx, 'neko', 'happy', 1));
    headband(ctx, 318, 311, 0.86);
  }

  // 「あそびかた」の1コマずつ。幅 360・高さ 200 の絵として描く
  const SCENES = {
    order(ctx) {
      slip(ctx, 'カステラを 3分の1に', 180, 34, 21, -0.02);
      place(ctx, 180, 132, 0.98, 0, () => paintBoard(ctx, 'cut', { food: 'カステラ', num: 1, den: 3 }, 0.36, LOOK, '#ff5a4f'));
    },
    rank(ctx) {
      const plates = [[70, 118, '#8fd14f', '2点', 0.27], [184, 96, '#ff5a4f', '3点', 0.335], [298, 118, '#ffc52e', '0点', 0.47]];
      for (const [x, y, color, text, a] of plates) {
        place(ctx, x, y, 0.36, 0, () => paintBoard(ctx, 'cut', { food: 'カステラ', num: 1, den: 3 }, a, { ...LOOK, reveal: 1 }, color));
        word(ctx, text, x, y + 48, 24, '#fff', INK);
      }
      hanamaru(ctx, 184, 44, 33);
    },
    exact(ctx) {
      place(ctx, 156, 104, 1.25, 0, () => PAINT.yolk(ctx, EGG, Shokudo.orders.centerOf(EGG), LOOK));
      place(ctx, 272, 58, 1, 0.13, () => {
        box(ctx, -72, -22, 144, 44, 8, '#fff');
        box(ctx, -68, -18, 136, 36, 6, TRUE);
        word(ctx, 'ぴったり！', 0, 1, 23, '#fff');
      });
      word(ctx, '+2点', 288, 128, 38, '#ffd84a', INK);
    },
    band(ctx) {
      place(ctx, 126, 118, 1.35, 0, () => paintCustomer(ctx, 'kuma', 'wait', 1));
      headband(ctx, 126, 107, 1.35);
      word(ctx, '×2', 270, 104, 74, '#ffd84a', INK);
    },
    last(ctx) {
      slip(ctx, 'しめの一品', 118, 36, 25, 0.02);
      place(ctx, 118, 128, 0.78, -0.05, () => PAINT.bento(ctx, { x: -40, y: 0, side: 0 }, { x: -40, y: 0 }, LOOK));
      place(ctx, 288, 122, 0.98, 0, () => paintCustomer(ctx, 'usagi', 'happy', 1));
    },
  };

  function paintScene(canvas, name) {
    const ctx = canvas.getContext('2d');
    const paint = () => {
      ctx.setTransform(canvas.width / 360, 0, 0, canvas.width / 360, 0, 0);
      paintCloth(ctx, 360, 200, 28);
      SCENES[name](ctx);
    };
    paint();
    // 絵の中の文字は、字体が読みこまれてから描きなおす
    document.fonts?.load('400 20px "Dela Gothic One"').then(paint, () => {});
  }

  Shokudo.art = { paintCover, paintScene };
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
