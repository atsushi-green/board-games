// 画面の大きさと席から、氷・席のダイヤル・名札・メニューの位置を決める。
// 1単位（unit）は「短い方の辺が 820px の画面での 1px」。
//
// 氷の上の位置は、画面によらない座標（真ん中が 0,0 で横長）で持ち、toScreen で画面に写す。
// 縦長の画面では席の並びと同じように90度まわるので、遊んでいる途中で画面を回しても、
// ペンギンと席の位置関係は変わらない。
(function (Penguin) {
  'use strict';

  const PAD = { width: 236, height: 112 }; // 1席ぶんの大きさ（席の人から見た幅と奥行き）
  const DIAL = { radius: 50, x: 65, y: 3 }; // ダイヤルの中心（席の人から見て。x は画面中央の側が正）
  const TAG = { width: 114, height: 72, x: -58, y: 3 }; // 名札
  const SHORE = 0.75; // 氷と席のあいだに見せておく海の幅（ペンギンの幅を1として）
  const SWELL = 1.06; // 氷のでこぼこの分のゆとり
  const MENU = 23; // メニューボタンの半径（px）
  const HINT = 0.085; // ねらっている間の字幕の高さの半分（氷の短い方の幅を1として）
  const ROOMY = 8; // メニューボタンのまわりは、これだけ空いていれば十分（px）

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /** 席の人から見た長方形を、画面での { x0, y0, x1, y1 } に直す */
  function boxOf(frame, side, { x, y, width, height }) {
    const { toScreen } = globalThis.Chabudai.seats;
    const [p, q] = [toScreen(frame, side * x - width / 2, y - height / 2), toScreen(frame, side * x + width / 2, y + height / 2)];
    return { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), y0: Math.min(p.y, q.y), y1: Math.max(p.y, q.y) };
  }

  /** 角のまるい氷の枠（横の半分 a・縦の半分 b）の、外か中か。1 より小さければ中 */
  const depthIn = (x, y, a, b) => (Math.abs(x / a) ** 2.5 + Math.abs(y / b) ** 2.5) ** 0.4;

  const outsideBox = (x, y, { x0, y0, x1, y1 }) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));

  /** どの席にもぶつからない範囲で、氷をいちばん大きく置ける所をさがす */
  function placeField(rect, boxes, birds) {
    const half = Penguin.ice.halfSize(birds);
    const portrait = rect.height > rect.width;
    const size = (scale, shore) => {
      const [a, b] = [(half.a * SWELL + shore) * scale, (half.b * SWELL + shore) * scale];
      return portrait ? [b, a] : [a, b];
    };
    const fits = (cx, cy, scale) => {
      const [w, h] = size(scale, 0.5);
      if (cx - w < rect.x || cy - h < rect.y || cx + w > rect.x + rect.width || cy + h > rect.y + rect.height) return false;
      const [a, b] = size(scale, SHORE);
      return boxes.every(({ x0, y0, x1, y1 }) => depthIn(clamp(0, x0 - cx, x1 - cx), clamp(0, y0 - cy, y1 - cy), a, b) >= 1);
    };
    let best = null;
    for (let i = -6; i <= 6; i++) {
      for (let j = -6; j <= 6; j++) {
        const [cx, cy] = [rect.x + rect.width * (0.5 + i * 0.02), rect.y + rect.height * (0.5 + j * 0.02)];
        const shift = (Math.abs(i) + Math.abs(j)) * 0.04; // 同じくらいなら、画面の真ん中に近い方
        let [lo, hi] = [best ? best.score + shift : 0, 200];
        if (!fits(cx, cy, lo)) continue; // いままでのいちばんに届かない
        for (let n = 0; n < 16; n++) {
          const mid = (lo + hi) / 2;
          if (fits(cx, cy, mid)) lo = mid;
          else hi = mid;
        }
        if (!best || lo - shift > best.score) best = { cx, cy, scale: lo, score: lo - shift };
      }
    }
    const { cx, cy, scale } = best;
    const [width, height] = size(scale, 0).map((v) => v * 2);
    return { center: { x: cx, y: cy }, scale, width, height, portrait };
  }

  /** 氷の座標を画面の座標に写す */
  function toScreen({ center, scale, portrait }, x, y) {
    return portrait ? { x: center.x + y * scale, y: center.y - x * scale } : { x: center.x + x * scale, y: center.y + y * scale };
  }

  /** 画面の座標を氷の座標に戻す */
  function toField({ center, scale, portrait }, px, py) {
    const [dx, dy] = [(px - center.x) / scale, (py - center.y) / scale];
    return portrait ? { x: -dy, y: dx } : { x: dx, y: dy };
  }

  /** 画面での向き（dx, dy）を、氷の上での向きに直す */
  const wayToField = ({ portrait }, dx, dy) => (portrait ? { x: -dy, y: dx } : { x: dx, y: dy });
  /** 氷の上での向きを、画面での向きに直す */
  const wayToScreen = ({ portrait }, { x, y }) => (portrait ? { x: y, y: -x } : { x, y });
  const toScreenAngle = ({ portrait }, angle) => (portrait ? angle - Math.PI / 2 : angle);

  /** 席と氷のあいだの空いているところで、いちばん画面のすみに近い場所をメニューボタンに使う */
  function findMenuSpot(rect, boxes, field) {
    const [a, b] = [field.width / 2 + 10, field.height / 2 + 10];
    const [x0, y0, x1, y1] = [rect.x + MENU, rect.y + MENU, rect.x + rect.width - MENU, rect.y + rect.height - MENU];
    let best = null;
    for (let x = x0; x <= x1; x += 8) {
      for (let y = y0; y <= y1; y += 8) {
        const remote = Math.min(x - x0, x1 - x) + Math.min(y - y0, y1 - y); // すみからの遠さ
        if (best && ROOMY * 40 - remote <= best.score) continue;
        const [dx, dy] = [x - field.center.x, y - field.center.y];
        const off = (1 - 1 / Math.max(0.01, depthIn(dx, dy, a, b))) * Math.hypot(dx, dy); // 氷のふちからの遠さ
        const room = Math.min(off, ...boxes.map((box) => outsideBox(x, y, box))) - MENU;
        const score = Math.min(room, ROOMY) * 40 - remote;
        if (!best || score > best.score) best = { x, y, room, score };
      }
    }
    return best;
  }

  /**
   * ねらっている間の字幕を、なるべく氷の外へ寄せる。
   * 氷の真ん中からの遠さを、氷の短い方の幅を1として返す（両側に向かい合わせで置く）
   */
  function placeHint(rect, boxes, { center, width, height }, angle) {
    const [long, short] = [Math.max(width, height), Math.min(width, height)];
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    // 字幕から見た向きに直す
    const local = ({ x0, y0, x1, y1 }) => {
      const points = [[x0, y0], [x1, y1]].map(([x, y]) => [(x - center.x) * cos + (y - center.y) * sin, (y - center.y) * cos - (x - center.x) * sin]);
      const [xs, ys] = [0, 1].map((i) => points.map((p) => p[i]));
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    };
    const [w, h] = [long * 0.33, short * HINT];
    const screen = local({ x0: rect.x, y0: rect.y, x1: rect.x + rect.width, y1: rect.y + rect.height });
    const pads = boxes.map(local);
    for (let at = 0.62; at > 0.38; at -= 0.01) {
      const free = [at * short, -at * short].every((y) => y - h > screen.y0 && y + h < screen.y1
        && pads.every((box) => box.x1 < -w || box.x0 > w || box.y1 < y - h || box.y0 > y + h));
      if (free) return at;
    }
    return 0.38;
  }

  /** seats は使う席番号の並び。insets は画面のふちの使えない幅（時計やホームバー） */
  function computeLayout(width, height, insets, seats, birds) {
    const { seatFrames, toScreen: fromSeat } = globalThis.Chabudai.seats;
    const unit = clamp(Math.min(width, height) / 820, 0.55, 1.5);
    const margin = Math.max(6, 10 * unit);
    const rect = {
      x: insets.left + margin,
      y: insets.top + margin,
      width: width - insets.left - insets.right - margin * 2,
      height: height - insets.top - insets.bottom - margin * 2,
    };
    const frames = seatFrames(rect, PAD.width * unit, PAD.height * unit);
    const pads = seats.map((seat) => {
      const frame = frames[seat];
      const side = frame.end || 1;
      const scaled = ({ x, y, ...size }) => ({ x: x * unit, y: y * unit, width: size.width * unit, height: size.height * unit });
      const round = { x: DIAL.x, y: DIAL.y, width: DIAL.radius * 2 + 10, height: DIAL.radius * 2 + 10 };
      return {
        seat, frame, side,
        dial: { ...fromSeat(frame, side * DIAL.x * unit, DIAL.y * unit), radius: DIAL.radius * unit },
        boxes: [boxOf(frame, side, scaled(round)), boxOf(frame, side, scaled(TAG))],
      };
    });
    const boxes = pads.flatMap((pad) => pad.boxes);
    const field = placeField(rect, boxes, birds);
    const captionAngle = frames[1].angle; // 字幕は人の多い長い辺を向く
    return {
      width, height, unit, pads, field, captionAngle,
      menu: findMenuSpot(rect, boxes, field),
      hintAt: placeHint(rect, boxes, field, (captionAngle * Math.PI) / 180),
    };
  }

  Penguin.layout = { computeLayout, toScreen, toField, wayToField, wayToScreen, toScreenAngle, depthIn };
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
