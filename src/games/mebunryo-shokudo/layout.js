// 画面の大きさと席から、1人分の台・真ん中の注文・メニューの位置を決める。
// 1単位（unit）は、台の座標（orders.js）の 1。台はどの席も同じ大きさにする。
(function (Shokudo) {
  'use strict';
  const { BOARD } = Shokudo.orders;

  const STRIP = 44; // 台の手前の、名札の奥行き
  const PAD = { width: BOARD.width + 8, height: BOARD.height + STRIP + 6 }; // 1席ぶんの大きさ（席の人から見た幅と奥行き）
  const GAP = 8; // 台と台のあいだに、少なくともあける幅
  const LARGEST = 1.75; // 人数が少ないときに、台をどこまで大きくするか（短い方の辺が 820px の画面で）

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const apart = (p, q, gap) => p.x1 + gap <= q.x0 || q.x1 + gap <= p.x0 || p.y1 + gap <= q.y0 || q.y1 + gap <= p.y0;

  /** 幅 w・高さ h の場所に、向かい合わせで注文を書くときの文字の大きさ（shokudo.css の .ms-caption と合わせる） */
  const letter = (w, h) => Math.min(w / 14, h * 0.118);

  /** どの台にもかからない、真ん中の長方形。注文の文字がいちばん大きく書ける所。sideways は字幕が縦の辺を向くとき */
  function findCenter(rect, boxes, sideways) {
    let best = null;
    for (let i = -6; i <= 6; i++) {
      for (let j = -6; j <= 6; j++) {
        const [cx, cy] = [rect.x + rect.width * (0.5 + i * 0.035), rect.y + rect.height * (0.5 + j * 0.035)];
        for (const aspect of [0.4, 0.55, 0.75, 1, 1.35, 1.8, 2.5]) {
          let [lo, hi] = [0, 2000];
          for (let n = 0; n < 12; n++) {
            const mid = (lo + hi) / 2;
            const area = { x0: cx - mid * aspect, x1: cx + mid * aspect, y0: cy - mid, y1: cy + mid };
            const inside = area.x0 >= rect.x && area.x1 <= rect.x + rect.width && area.y0 >= rect.y && area.y1 <= rect.y + rect.height;
            if (inside && boxes.every((box) => apart(area, box, 0))) lo = mid;
            else hi = mid;
          }
          const [w, h] = [lo * aspect * 2, lo * 2];
          const size = sideways ? letter(h, w) : letter(w, h);
          const score = size * (1 - (Math.abs(i) + Math.abs(j)) * 0.01);
          if (!best || score > best.score) best = { x: cx, y: cy, width: w, height: h, size, score };
        }
      }
    }
    return best;
  }

  /** seats は使う席番号の並び。insets は画面のふちの使えない幅（時計やホームバー） */
  function computeLayout(width, height, insets, seats) {
    const { seatFrames, boxOf, findCorner, outsideBox } = globalThis.Chabudai.seats;
    const base = clamp(Math.min(width, height) / 820, 0.45, 1.6);
    const margin = Math.max(5, 9 * base);
    const rect = {
      x: insets.left + margin,
      y: insets.top + margin,
      width: width - insets.left - insets.right - margin * 2,
      height: height - insets.top - insets.bottom - margin * 2,
    };
    const place = (unit) => {
      const frames = seatFrames(rect, PAD.width * unit, PAD.height * unit);
      return { frames, boxes: seats.map((seat) => boxOf(frames[seat], 0, 0, PAD.width * unit, PAD.height * unit)) };
    };
    const sideways = Math.abs(seatFrames(rect, 1, 1)[1].angle) === 90; // 字幕は人の多い長い辺を向く
    const least = Math.min(rect.width, rect.height) * 0.036; // 注文の文字の、小さくてもこれだけ
    let [lo, hi] = [0.2, LARGEST * base];
    let chosen = null;
    for (let n = 0; n < 9; n++) {
      const unit = n === 0 ? hi : (lo + hi) / 2;
      const { frames, boxes } = place(unit);
      const free = boxes.every((p, i) => boxes.slice(0, i).every((q) => apart(p, q, GAP * unit)));
      const center = free && findCenter(rect, boxes, sideways);
      if (center && center.size >= least) {
        chosen = { unit, frames, boxes, center };
        lo = unit;
        if (n === 0) break;
      } else hi = unit;
    }
    const { unit, frames, boxes, center } = chosen;
    // 台の真ん中は、名札の分だけ奥にずれる
    const pads = seats.map((seat) => ({ seat, frame: frames[seat], board: { x: 0, y: -STRIP / 2 } }));
    const captionAngle = frames[1].angle;
    const keep = { x0: center.x - center.width * 0.42, x1: center.x + center.width * 0.42, y0: center.y - center.height * 0.42, y1: center.y + center.height * 0.42 };
    return { width, height, unit, pads, boxes, center, captionAngle, menu: findCorner(rect, boxes, (x, y) => outsideBox(x, y, keep)) };
  }

  /** 画面の座標を、その席の台の座標に直す */
  function toBoard({ unit }, { frame, board }, x, y) {
    const { dx, dy } = globalThis.Chabudai.seats.toLocal(frame, x, y);
    return { x: dx / unit - board.x, y: dy / unit - board.y };
  }

  Shokudo.layout = { PAD, STRIP, computeLayout, toBoard };
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
