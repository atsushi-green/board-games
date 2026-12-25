// 墨と筆。指の動きを、速いと細く・ゆっくりだと太くなる線に直す。
// 線は [x, y, 太さ, x, y, 太さ, …]（羽子板の座標を 10 倍した整数）で持ち、そのまま保存できる。
(function (Hane) {
  'use strict';
  const { INK } = Hane.config;
  const { BOARD } = Hane.layout;

  const COLOR = '#17110e';
  const STEP = 1.5; // 線の点と点のあいだ
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /** 筆。墨は INK.length の長さで切れる。strokes が描いた線 */
  function createBrush() {
    const strokes = [];
    let tip = null; // { x, y, at, width, speed, way, mid（線をのばした先。ひとつ前の位置との真ん中） }
    let left = INK.length;

    function dot(x, y, width) { strokes[strokes.length - 1].push(Math.round(x * 10), Math.round(y * 10), Math.round(width * 10)); }

    /**
     * 筆先を (x, y) へ動かす。速さから太さをきめ、墨がなくなってきたら細くする。
     * 位置と位置の真ん中どうしを曲線でつなぐので、すばやく丸を描いても角ばらない
     */
    function move(x, y, at) {
      if (!tip || left <= 0) return;
      const far = Math.hypot(x - tip.x, y - tip.y);
      if (far < STEP) return;
      const speed = far / Math.max(4, at - tip.at);
      const goal = clamp(INK.thick - speed * 9.5, INK.thin, INK.thick) * Math.min(1, 0.35 + left / 90);
      const mid = [(tip.x + x) / 2, (tip.y + y) / 2];
      const steps = Math.ceil(far / 4);
      for (let i = 1; i <= steps && left > 0; i++) {
        const k = i / steps;
        const [a, b, c] = [(1 - k) ** 2, 2 * k * (1 - k), k * k];
        tip.width += (goal - tip.width) * 0.3;
        left -= far / steps;
        dot(a * tip.mid[0] + b * tip.x + c * mid[0], a * tip.mid[1] + b * tip.y + c * mid[1], tip.width);
      }
      Object.assign(tip, { speed: tip.speed * 0.5 + speed * 0.5, way: [(x - tip.x) / far, (y - tip.y) / far], x, y, at, mid });
    }

    return {
      strokes,
      get left() { return Math.max(0, left / INK.length); },
      down(x, y, at) {
        if (left <= 0) return;
        strokes.push([]);
        tip = { x, y, at, width: 5.4, speed: 0, way: null, mid: [x, y] };
        dot(x, y, tip.width);
      },
      move,
      /** 筆をはなす。速いままはなしたら、すっとはらう */
      up(sweep = true) {
        if (tip?.way && left > 0) dot(tip.x, tip.y, tip.width);
        if (sweep && tip?.way && tip.speed > 0.16) {
          const long = Math.min(15, tip.speed * 34);
          for (let i = 1; i <= 5; i++) dot(tip.x + (tip.way[0] * long * i) / 5, tip.y + (tip.way[1] * long * i) / 5, tip.width * (1 - i / 5.6));
        }
        tip = null;
      },
    };
  }

  /** 線の from 番目の点からあとを描く。羽子板の座標で呼ぶ */
  function paintStroke(ctx, stroke, from = 0) {
    ctx.strokeStyle = ctx.fillStyle = COLOR;
    ctx.lineCap = ctx.lineJoin = 'round';
    const count = stroke.length / 3;
    if (from === 0 && count > 0) {
      ctx.beginPath();
      ctx.arc(stroke[0] / 10, stroke[1] / 10, stroke[2] / 20, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = Math.max(1, from); i < count; i++) {
      const [x0, y0, w0, x1, y1, w1] = stroke.slice(i * 3 - 3, i * 3 + 3);
      ctx.lineWidth = (w0 + w1) / 20;
      ctx.beginPath();
      ctx.moveTo(x0 / 10, y0 / 10);
      ctx.lineTo(x1 / 10, y1 / 10);
      ctx.stroke();
    }
  }

  /** ひとつの顔の、墨の層。scale は1単位が何画素か */
  function createSheet(scale) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(BOARD.width * 1.12 * scale);
    canvas.height = Math.ceil(BOARD.height * 1.08 * scale);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
    Hane.faces.boardPath(ctx, 1); // 板からはみ出した分は、つかない
    ctx.clip();
    return {
      paint(stroke, from) { paintStroke(ctx, stroke, from); },
      /** もう使わない。絵の置き場を、すぐに空ける */
      free() { canvas.width = canvas.height = 0; },
      /** いまの座標の (0, 0) を真ん中にして、墨をのせる */
      stamp(target) { target.drawImage(canvas, -canvas.width / scale / 2, -canvas.height / scale / 2, canvas.width / scale, canvas.height / scale); },
    };
  }

  Hane.ink = { COLOR, createBrush, paintStroke, createSheet };
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
