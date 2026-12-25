// 画面の大きさと席から、羽子板・真ん中の円・ねらう向き・メニューの位置を決める。
// 1単位（unit）は、羽子板の座標（faces.js）の 1。羽子板はどの席も同じ大きさにする。
(function (Hane) {
  'use strict';

  const PAD = { width: 140, height: 198 }; // 1席ぶんの大きさ（席の人から見た幅と奥行き）
  const BOARD = { width: 124, height: 146, y: -21 }; // 顔のある板。y は席の真ん中から見た、板の真ん中
  const GAP = 10; // 羽子板と羽子板のあいだに、少なくともあける幅
  const LARGEST = 1.3; // 人数が少ないときに、どこまで大きくするか（短い方の辺が 820px の画面で）
  const ROOM = 0.2; // 真ん中の円の半径を、短い方の辺のこれだけは残す
  const BODY = 130; // 席の真ん中から、座っている人までの遠さ
  const APART = (27 * Math.PI) / 180; // となりあう人の向きを、少なくともこれだけ離す

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const apart = (p, q, gap) => p.x1 + gap <= q.x0 || q.x1 + gap <= p.x0 || p.y1 + gap <= q.y0 || q.y1 + gap <= p.y0;
  /** 角度の差を -π 〜 π に直す */
  const turn = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

  /** どの羽子板にもかからない、いちばん大きな円 */
  function findCircle(rect, boxes) {
    const { outsideBox } = globalThis.Chabudai.seats;
    let best = null;
    for (let i = -8; i <= 8; i++) {
      for (let j = -8; j <= 8; j++) {
        const [x, y] = [rect.x + rect.width * (0.5 + i * 0.02), rect.y + rect.height * (0.5 + j * 0.02)];
        const radius = Math.min(x - rect.x, rect.x + rect.width - x, y - rect.y, rect.y + rect.height - y, ...boxes.map((box) => outsideBox(x, y, box)));
        const score = radius * (1 - (Math.abs(i) + Math.abs(j)) * 0.012); // 同じくらいなら、画面の真ん中に近い方
        if (!best || score > best.score) best = { x, y, radius, score };
      }
    }
    return best;
  }

  /** 小さい順の角度を、なるべく動かさずに gap ずつは離す */
  function spread(angles, gap) {
    const blocks = [];
    angles.forEach((angle, i) => {
      blocks.push({ sum: angle - i * gap, n: 1 });
      while (blocks.length > 1) {
        const [p, q] = blocks.slice(-2);
        if (p.sum / p.n <= q.sum / q.n) break;
        blocks.splice(-2, 2, { sum: p.sum + q.sum, n: p.n + q.n });
      }
    });
    return blocks.flatMap(({ sum, n }) => Array(n).fill(sum / n)).map((v, i) => v + i * gap);
  }

  /** 席 me から見た、ほかの人のいる方。左から順に { player, angle（画面での向き） } */
  function fanOf(people, frames, me) {
    const forward = ((frames[me].angle - 90) * Math.PI) / 180; // 正面は、画面の内側
    const others = people.map((body, player) => ({ player, side: turn(Math.atan2(body.y - frames[me].y, body.x - frames[me].x) - forward) }))
      .filter(({ player }) => player !== me).sort((p, q) => p.side - q.side);
    return spread(others.map((o) => o.side), APART).map((side, i) => ({ player: others[i].player, angle: forward + side }));
  }

  /** はじいた向きに、いちばん近い人 */
  const pickTarget = (fan, angle) => fan.slice().sort((p, q) => Math.abs(turn(p.angle - angle)) - Math.abs(turn(q.angle - angle)))[0].player;

  /** seats は使う席番号の並び。insets は画面のふちの使えない幅（時計やホームバー） */
  function computeLayout(width, height, insets, seats) {
    const { seatFrames, boxOf, toScreen, findCorner } = globalThis.Chabudai.seats;
    const short = Math.min(width, height);
    const base = clamp(short / 820, 0.4, 1.6);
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
    let [lo, hi] = [0.2, LARGEST * base];
    let chosen = null;
    for (let n = 0; n < 9; n++) {
      const unit = n === 0 ? hi : (lo + hi) / 2;
      const { frames, boxes } = place(unit);
      const free = boxes.every((p, i) => boxes.slice(0, i).every((q) => apart(p, q, GAP * unit)));
      const circle = free && findCircle(rect, boxes);
      if (circle && circle.radius >= Math.min(rect.width, rect.height) * ROOM) {
        chosen = { unit, frames, boxes, circle };
        lo = unit;
        if (n === 0) break;
      } else hi = unit;
    }
    const { unit, frames, boxes, circle } = chosen;
    const used = seats.map((seat) => frames[seat]);
    const people = used.map((frame) => toScreen(frame, 0, BODY * unit));
    const pads = seats.map((seat, i) => ({ seat, frame: used[i], board: toScreen(used[i], 0, BOARD.y * unit), fan: fanOf(people, used, i) }));
    const fromCircle = (x, y) => Math.hypot(x - circle.x, y - circle.y) - circle.radius * 0.9;
    return {
      width, height, unit, pads, boxes, circle,
      captionAngle: frames[1].angle, // 字幕は人の多い長い辺を向く
      easel: Math.min(short * 0.64, circle.radius * 2.5) / BOARD.height, // らくがきのときの、羽子板の座標の1
      menu: findCorner(rect, boxes, fromCircle),
    };
  }

  Hane.layout = { PAD, BOARD, computeLayout, spread, pickTarget, turn };
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
