// 画面の大きさと席から、牧場・席のボタン・名札・メニューの位置を決める。
// 1単位（unit）は「短い方の辺が 820px の画面での 1px」。
//
// 牧場の中の位置は、画面によらない座標（config の FIELD。横長で考える）で持ち、toScreen で画面に写す。
// 縦長の画面では席の並びと同じように90度まわるので、遊んでいる途中で画面を回しても、
// 羊と席の位置関係は変わらない。
(function (Ookami) {
  'use strict';
  const { FIELD } = Ookami.config;

  const PAD = { width: 236, height: 112 }; // 1席ぶんの大きさ（席の人から見た幅と奥行き）
  const BUTTON = { radius: 50, x: 65, y: 3 }; // 顔のボタンの中心（席の人から見て。x は画面中央の側が正）
  const TAG = { width: 114, height: 108, x: -58, y: 0 }; // 名札とふえ
  const FENCE = 25; // さくの太さ
  const GAP = 5;
  const MENU = 23; // メニューボタンの半径（px）
  const ROOMY = 8; // メニューボタンのまわりは、これだけ空いていれば十分（px）

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /** 席を避けて牧場に使える範囲。長い辺の方向（along）と短い辺の方向（across）それぞれの、両端の削りしろ */
  function trims(seats, depth, width) {
    const [START, END] = [0, 1]; // along は左→右、across は奥→手前
    const strips = { along: [0, 0], across: [0, 0] }; // 長い辺の席は、奥行きの分だけ帯として避ける
    const columns = { along: [0, 0], across: [0, 0] }; // 四隅の席は、幅の分だけ左右の柱として避ける
    const cut = (area, axis, side, size) => { area[axis][side] = Math.max(area[axis][side], size); };
    for (const seat of seats) {
      if (seat === 3 || seat === 7) {
        for (const area of [strips, columns]) cut(area, 'along', seat === 3 ? END : START, depth);
        continue;
      }
      const near = seat <= 2 ? END : START;
      cut(strips, 'across', near, depth);
      if (seat === 1 || seat === 5) cut(columns, 'across', near, depth);
      else cut(columns, 'along', seat === 2 || seat === 4 ? END : START, width);
    }
    return [strips, columns];
  }

  /** 牧場は、どの席にもぶつからない範囲でいちばん大きく */
  function placeField(rect, seats, unit) {
    const portrait = rect.height > rect.width;
    const [long, short] = portrait ? [rect.height, rect.width] : [rect.width, rect.height];
    const fence = FENCE * unit;
    const options = trims(seats, (PAD.height + GAP) * unit, (PAD.width + GAP) * unit).map(({ along, across }) => {
      const free = { along: long - along[0] - along[1] - fence * 2, across: short - across[0] - across[1] - fence * 2 };
      return { along, across, scale: Math.min(free.along / FIELD.width, free.across / FIELD.height) };
    });
    const { along, across, scale } = options.sort((a, b) => b.scale - a.scale)[0];
    const u = (along[0] + long - along[1]) / 2; // 牧場の中心（長い辺の方向）
    const v = (across[0] + short - across[1]) / 2;
    const center = portrait ? { x: rect.x + v, y: rect.y + rect.height - u } : { x: rect.x + u, y: rect.y + v };
    const [width, height] = portrait ? [FIELD.height * scale, FIELD.width * scale] : [FIELD.width * scale, FIELD.height * scale];
    return { x: center.x - width / 2, y: center.y - height / 2, width, height, center, scale, fence, portrait };
  }

  /** 牧場の座標を画面の座標に写す */
  function toScreen({ x, y, height, scale, portrait }, fx, fy) {
    return portrait ? { x: x + fy * scale, y: y + height - fx * scale } : { x: x + fx * scale, y: y + fy * scale };
  }

  /** 画面の座標を牧場の座標に戻す */
  function toField({ x, y, height, scale, portrait }, px, py) {
    return portrait ? { x: (y + height - py) / scale, y: (px - x) / scale } : { x: (px - x) / scale, y: (py - y) / scale };
  }

  /** 牧場の中での向きを、画面での向きに写す */
  const toScreenAngle = ({ portrait }, dir) => (portrait ? dir - Math.PI / 2 : dir);

  const outsideBox = (x, y, box) => Math.hypot(Math.max(box.x - x, 0, x - box.x - box.width), Math.max(box.y - y, 0, y - box.y - box.height));

  /** 点 (x, y) から、その席のボタンと名札までの近い方の距離 */
  function distanceToPad({ frame, side, button, radius }, x, y, unit) {
    const p = globalThis.Chabudai.seats.toLocal(frame, x, y);
    const tag = {
      x: (side * TAG.x - TAG.width / 2) * unit, y: (TAG.y - TAG.height / 2) * unit, width: TAG.width * unit, height: TAG.height * unit,
    };
    return Math.min(outsideBox(p.dx, p.dy, tag), Math.hypot(x - button.x, y - button.y) - radius * 1.12);
  }

  /** 席と牧場の間の空いているところで、いちばん画面のすみに近い場所をメニューボタンに使う */
  function findMenuSpot(rect, pads, field, unit) {
    const fenced = { x: field.x - field.fence, y: field.y - field.fence, width: field.width + field.fence * 2, height: field.height + field.fence * 2 };
    const [x0, y0, x1, y1] = [rect.x + MENU, rect.y + MENU, rect.x + rect.width - MENU, rect.y + rect.height - MENU];
    let best = null;
    for (let x = x0; x <= x1; x += 6) {
      for (let y = y0; y <= y1; y += 6) {
        const remote = Math.min(x - x0, x1 - x) + Math.min(y - y0, y1 - y); // すみからの遠さ
        if (best && ROOMY * 40 - remote <= best.score) continue; // いくら空いていても、いまの一番には勝てない
        const room = Math.min(outsideBox(x, y, fenced), ...pads.map((pad) => distanceToPad(pad, x, y, unit))) - MENU;
        const score = Math.min(room, ROOMY) * 40 - remote;
        if (!best || score > best.score) best = { x, y, room, score };
      }
    }
    return best;
  }

  /** seats は使う席番号の並び。insets は画面のふちの使えない幅（時計やホームバー） */
  function computeLayout(width, height, insets, seats) {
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
      return { seat, frame, side, button: fromSeat(frame, side * BUTTON.x * unit, BUTTON.y * unit), radius: BUTTON.radius * unit };
    });
    const field = placeField(rect, seats, unit);
    const menu = findMenuSpot(rect, pads, field, unit);
    // 字幕は人の多い長い辺を向く
    return { width, height, unit, pads, field, menu, captionAngle: frames[1].angle };
  }

  Ookami.layout = { computeLayout, toScreen, toField, toScreenAngle, PAD };
})(globalThis.ShiranpuriOokami = globalThis.ShiranpuriOokami || {});
