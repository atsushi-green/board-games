// 画面の大きさと席から、浮き輪ボタン・名札・中央の穴の位置を決める。
// 1単位（unit）は「短い方の辺が 820px の画面での 1px」。
(function (Diver) {
  'use strict';

  const PAD = { width: 236, height: 128 };
  const FLOAT = { radius: 50, x: 64, y: 11 }; // 浮き輪の中心（席の人から見て。x は画面中央の側が正）
  const TAG = { width: 116, height: 92, x: -58, y: 14 };
  const BAND = 0.088; // 中央の大きな浮き輪の太さ（外径に対する比）
  const GAP = 12;

  const DOCK = 0.64; // 潜っているダイバーの位置（穴の半径に対する比）
  const DOCK_BEHIND_CAPTION = 0.38; // 字幕と同じ方向の席は、字幕の裏に隠れないよう中央寄りに
  const MENU = 23; // 画面のふちに置くメニューボタンの半径（px）

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /** 点 (x, y) から、その席の浮き輪と名札までの近い方の距離 */
  function distanceToPad({ frame, side, float, floatRadius }, x, y, unit) {
    const p = globalThis.Chabudai.seats.toLocal(frame, x, y);
    const dx = Math.max(0, Math.abs(p.dx - side * TAG.x * unit) - (TAG.width / 2) * unit);
    const dy = Math.max(0, Math.abs(p.dy - TAG.y * unit) - (TAG.height / 2) * unit);
    return Math.min(Math.hypot(dx, dy), Math.hypot(x - float.x, y - float.y) - floatRadius * 1.2);
  }

  /** 画面のふちをぐるりと調べて、席と穴からいちばん離れた場所をメニューボタンに使う */
  function findMenuSpot(rect, pads, hole, outer, unit) {
    const [x0, y0, w, h] = [rect.x + MENU, rect.y + MENU, rect.width - MENU * 2, rect.height - MENU * 2];
    let best = { x: x0, y: y0, room: -Infinity };
    for (let d = 0; d < 2 * (w + h); d += 12) {
      const [x, y] = d < h ? [x0, y0 + d]
        : d < h + w ? [x0 + d - h, y0 + h]
          : d < 2 * h + w ? [x0 + w, y0 + h - (d - h - w)] : [x0 + w - (d - 2 * h - w), y0];
      const room = Math.min(Math.hypot(x - hole.x, y - hole.y) - outer, ...pads.map((pad) => distanceToPad(pad, x, y, unit)));
      if (room > best.room + 1) best = { x, y, room };
    }
    return best;
  }

  /** seats は使う席番号の並び。insets は画面のふちの使えない幅（時計やホームバー） */
  function computeLayout(width, height, insets, seats) {
    const { seatFrames, toScreen } = globalThis.Chabudai.seats;
    const unit = clamp(Math.min(width, height) / 820, 0.55, 1.5);
    const margin = Math.max(7, 12 * unit);
    const rect = {
      x: insets.left + margin,
      y: insets.top + margin,
      width: width - insets.left - insets.right - margin * 2,
      height: height - insets.top - insets.bottom - margin * 2,
    };
    const frames = seatFrames(rect, PAD.width * unit, PAD.height * unit);
    const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };

    const pads = seats.map((seat) => {
      const frame = frames[seat];
      const side = frame.end || 1;
      const float = toScreen(frame, side * FLOAT.x * unit, FLOAT.y * unit);
      return { seat, frame, side, float, floatRadius: FLOAT.radius * unit };
    });

    // 穴は、どの席の浮き輪・名札にもぶつからない範囲でいちばん大きく
    let outer = Math.min(rect.width, rect.height) / 2 + margin * 0.3;
    for (const pad of pads) {
      outer = Math.min(outer, distanceToPad(pad, center.x, center.y, unit) - GAP * unit);
    }
    const band = clamp(outer * BAND, 15, 42);
    // 字幕は人の多い長い辺を向く。長い辺の真ん中の席（1 と 5）は、ちょうど字幕の方向にあたる
    const captionAngle = frames[1].angle;
    for (const pad of pads) pad.dock = pad.seat === 1 || pad.seat === 5 ? DOCK_BEHIND_CAPTION : DOCK;
    const menu = findMenuSpot(rect, pads, center, outer, unit);
    return { width, height, unit, pads, outer, band, menu, captionAngle, hole: { ...center, r: outer - band } };
  }

  Diver.layout = { computeLayout, PAD, FLOAT, TAG };
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
