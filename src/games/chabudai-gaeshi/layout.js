// 画面の大きさと席から、ちゃぶ台・お膳・お盆・メニューの位置を決める。
//
// 真ん中に、丸いちゃぶ台をいっぱいに置く。すると四隅が空くので、
//   ・2人のお膳（名前と得点、渡された料理）を、なるべく向かい合う隅に1つずつ
//   ・渡す料理をのせたお盆は、残りの隅へ。渡す番の人の手元に動いてくる
// と使う。1単位（unit）は「短い方の辺が 820px の画面での 1px」。
(function (Gaeshi) {
  'use strict';
  const { DISHES, TABLE } = Gaeshi.config;

  const LARGEST = Math.max(...Object.values(DISHES).map(({ size }) => size));
  const CORNERS = [[-1, 1], [1, 1], [1, -1], [-1, -1]]; // 左下・右下・右上・左上
  const MENU = 23; // メニューボタンの半径（px）

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /** (x, y) から長方形までの距離。turned は90度まわっている（左右のふちに座る人のもの） */
  function distanceToBox({ x, y, width, depth, angle }, px, py) {
    const turned = Math.abs(angle) === 90;
    const [w, h] = turned ? [depth, width] : [width, depth];
    return Math.hypot(Math.max(0, Math.abs(px - x) - w / 2), Math.max(0, Math.abs(py - y) - h / 2));
  }

  /** 隅にぴったり寄せた長方形 */
  function boxAt(corner, rect, angle, width, depth) {
    const [w, h] = Math.abs(angle) === 90 ? [depth, width] : [width, depth];
    const [cx, cy] = CORNERS[corner];
    return {
      x: rect.x + rect.width / 2 + (cx * (rect.width - w)) / 2,
      y: rect.y + rect.height / 2 + (cy * (rect.height - h)) / 2,
      width, depth, angle,
    };
  }

  /** その人が座っているふちの両端の隅。近い方が先 */
  function nearCorners(frame, rect) {
    const back = globalThis.Chabudai.seats.toScreen({ x: 0, y: 0, angle: frame.angle }, 0, 1);
    const far = ([cx, cy]) => Math.hypot(rect.x + (rect.width * (1 + cx)) / 2 - frame.x, rect.y + (rect.height * (1 + cy)) / 2 - frame.y);
    return CORNERS.map((_, i) => i)
      .filter((i) => CORNERS[i][0] * back.x + CORNERS[i][1] * back.y > 0.5)
      .sort((a, b) => far(CORNERS[a]) - far(CORNERS[b]));
  }

  /** 2人のお膳の隅を決める。向かい合う隅がいちばんよく、つぎに、それぞれの席に近い隅 */
  function assignCorners(near) {
    let best = null;
    for (const a of near[0]) {
      for (const b of near[1]) {
        if (a === b) continue;
        const cost = (Math.abs(a - b) === 2 ? 0 : 10) + near[0].indexOf(a) + near[1].indexOf(b);
        if (!best || cost < best.cost) best = { cost, corners: [a, b] };
      }
    }
    return best.corners;
  }

  /** seats は2人の席番号。insets は画面のふちの使えない幅（時計やホームバー） */
  function computeLayout(width, height, insets, seats) {
    const unit = clamp(Math.min(width, height) / 820, 0.6, 1.5);
    const margin = Math.max(6, 12 * unit);
    const rect = {
      x: insets.left + margin,
      y: insets.top + margin,
      width: width - insets.left - insets.right - margin * 2,
      height: height - insets.top - insets.bottom - margin * 2,
    };
    const frames = globalThis.Chabudai.seats.seatFrames(rect, 0, 0);
    const near = seats.map((seat) => nearCorners(frames[seat], rect));
    const corners = assignCorners(near);
    const free = [0, 1, 2, 3].filter((i) => !corners.includes(i));
    const spots = seats.map((seat, i) => ({
      seat,
      angle: frames[seat].angle,
      corner: corners[i],
      trayCorner: near[i].find((corner) => free.includes(corner)) ?? free.find((corner) => Math.abs(corner - corners[i]) !== 2),
    }));

    // ちゃぶ台は大きいほどよい。四隅に物がのりきらない画面（正方形に近いもの）では、少しずつ小さくする
    let size = 0.415;
    let layout = arrange(rect, unit, size, spots);
    while (layout.room < 0 && size > 0.26) {
      size -= 0.005;
      layout = arrange(rect, unit, size, spots);
    }
    const solid = layout.people.flatMap((person) => [person.block, person.tray, person.note]);
    return { width, height, unit, ...layout, menu: findMenuSpot(rect, layout.table, solid) };
  }

  /** ちゃぶ台の大きさを決めたときの配置。room は、いちばん狭いすき間（負なら、どこかが重なっている） */
  function arrange(rect, unit, size, spots) {
    const { toScreen, toLocal } = globalThis.Chabudai.seats;
    const r = Math.min(rect.width, rect.height) * size;
    const table = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, r };
    const plate = LARGEST * 2.16 * r; // お膳の一辺。いちばん大きい料理が、台と同じ大きさのままのる
    const strip = Math.max(28, 44 * unit); // 名前と得点の帯
    const label = Math.max(15, 21 * unit); // お盆の、重さの●を書くところ
    const pad = 7 * unit;
    const block = [Math.max(plate, 150), plate + strip];

    // お盆は、ちゃぶ台にかからない範囲でいちばん大きく
    let tray;
    for (let scale = 0.78; ; scale -= 0.02) {
      const slot = LARGEST * 2 * r * scale;
      tray = { scale, slot, width: slot * TABLE.choices + pad * 2, depth: slot + label + pad * 2 };
      const clear = spots.every(({ trayCorner, angle }) => boxClearance(boxAt(trayCorner, rect, angle, tray.width, tray.depth), table) >= 0);
      if (clear || scale < 0.52) break;
    }

    const people = spots.map(({ seat, angle, corner, trayCorner }) => {
      const home = boxAt(corner, rect, angle, ...block);
      const spot = boxAt(trayCorner, rect, angle, tray.width, tray.depth);
      return {
        seat,
        angle,
        turn: (angle * Math.PI) / 180,
        block: home,
        plate: { ...toScreen(home, 0, -strip / 2), size: plate },
        tray: {
          ...spot,
          slots: Array.from({ length: TABLE.choices }, (_, n) => toScreen(spot, (n - (TABLE.choices - 1) / 2) * tray.slot, -label / 2)),
        },
      };
    });

    // ひとことの紙は、お膳の奥（ふつう）か、お膳の横。ほかのものから離れている方に置く
    const note = { width: Math.max(block[0], 150), depth: Math.max(66, 92 * unit) };
    const rooms = people.map((person, i) => {
      const { block: home, angle } = person;
      const inward = Math.sign(toLocal(home, table.x, table.y).dx) || 1;
      const gap = 8 * unit;
      const beside = { ...toScreen(home, inward * (home.width / 2 + gap + note.width / 2), (home.depth - note.depth) / 2), ...note, angle };
      const above = { ...toScreen(home, (inward * (note.width - home.width)) / 2, -(home.depth / 2 + gap + note.depth / 2)), ...note, angle };
      const others = [...people.map((p) => p.tray), people[1 - i].block];
      const room = (box) => Math.min(boxClearance(box, table), ...others.map((other) => boxGap(box, other)));
      person.note = room(above) >= 0 || room(above) >= room(beside) ? above : beside;
      return Math.min(room(person.note), boxClearance(home, table), boxClearance(person.tray, table));
    });
    const room = Math.min(...rooms, boxGap(people[0].note, people[1].note));
    return { table, people, strip, pad, label, tray, plate, room };
  }

  /** 長方形が、ちゃぶ台からどれだけ離れているか（負なら重なっている） */
  const boxClearance = (box, table) => distanceToBox(box, table.x, table.y) - table.r * 1.04;

  /** 2つの長方形のすき間（負なら重なっている） */
  function boxGap(a, b) {
    const half = ({ width, depth, angle }) => (Math.abs(angle) === 90 ? [depth / 2, width / 2] : [width / 2, depth / 2]);
    const [aw, ah] = half(a);
    const [bw, bh] = half(b);
    return Math.max(Math.abs(a.x - b.x) - aw - bw, Math.abs(a.y - b.y) - ah - bh);
  }

  /** 画面のふちをぐるりと調べて、ほかのものからいちばん離れた場所をメニューボタンに使う */
  function findMenuSpot(rect, table, boxes) {
    const [x0, y0, w, h] = [rect.x + MENU, rect.y + MENU, rect.width - MENU * 2, rect.height - MENU * 2];
    let best = { x: x0, y: y0, room: -Infinity };
    for (let d = 0; d < 2 * (w + h); d += 10) {
      const [x, y] = d < h ? [x0, y0 + d]
        : d < h + w ? [x0 + d - h, y0 + h]
          : d < 2 * h + w ? [x0 + w, y0 + h - (d - h - w)] : [x0 + w - (d - 2 * h - w), y0];
      const room = Math.min(Math.hypot(x - table.x, y - table.y) - table.r * 1.1, ...boxes.map((box) => distanceToBox(box, x, y)));
      if (room > best.room + 1) best = { x, y, room };
    }
    return best;
  }

  Gaeshi.layout = { computeLayout, distanceToBox, boxGap, boxClearance, MENU };
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
