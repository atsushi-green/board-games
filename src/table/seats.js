// 席の位置。画面のふちに8か所あり、それぞれ「いちばん近いふち」に座る人の方を向く。
//
//    6   5   4        横長の画面では長辺に3席ずつ・短辺に1席ずつ。
//    7       3        縦長の画面では全体を90度まわして、やはり長辺に3席ずつにする。
//    0   1   2
(function (Chabudai) {
  'use strict';

  const SEAT_COUNT = 8;
  const MAX_PLAYERS = 6;
  // CPU を足すときに埋めていく順。四隅 → 短辺 → 長辺の真ん中（真ん中は中央の盤面を狭くする）
  const FILL_ORDER = [0, 4, 2, 6, 3, 7, 1, 5];
  // キーボードで遊ぶときのキー。席の並びとキーの並びをそろえてある
  const SEAT_KEYS = ['KeyZ', 'KeyB', 'KeyM', 'KeyL', 'KeyP', 'KeyT', 'KeyQ', 'KeyA'];

  // [長辺方向 -1〜1, 短辺方向 -1〜1, 向き(度)]
  const LAYOUT = [
    [-1, 1, 0], [0, 1, 0], [1, 1, 0], [1, 0, -90],
    [1, -1, 180], [0, -1, 180], [-1, -1, 180], [-1, 0, 90],
  ];

  /**
   * 席ごとの { x, y, angle, end } を返す。
   * angle はその席の人から見て正立する回転角（度）。end は席の人から見て、画面中央が
   * どちら側にあるか（1＝右、-1＝左、0＝正面）。
   * rect は使ってよい範囲、w/h は1席ぶんの大きさ（席の人から見た幅と奥行き）。
   */
  function seatFrames(rect, w, h) {
    const portrait = rect.height > rect.width;
    const long = portrait ? rect.height : rect.width;
    const short = portrait ? rect.width : rect.height;
    return LAYOUT.map(([along, across, angle]) => {
      const sideways = across === 0;
      const u = long / 2 + along * (long / 2 - (sideways ? h : w) / 2);
      const v = short / 2 + across * (short / 2 - h / 2);
      const end = sideways ? 0 : -along * (across > 0 ? 1 : -1);
      return portrait
        ? { x: rect.x + v, y: rect.y + rect.height - u, angle: normalize(angle - 90), end: end || 0 }
        : { x: rect.x + u, y: rect.y + v, angle, end: end || 0 };
    });
  }

  const normalize = (deg) => (deg <= -180 ? deg + 360 : deg);

  /** 席の人から見た (dx, dy) を画面座標に直す。dy は手前が正 */
  function toScreen(frame, dx, dy) {
    const rad = (frame.angle * Math.PI) / 180;
    return {
      x: frame.x + dx * Math.cos(rad) - dy * Math.sin(rad),
      y: frame.y + dx * Math.sin(rad) + dy * Math.cos(rad),
    };
  }

  /** 画面座標を、席の人から見た { dx, dy } に直す */
  function toLocal(frame, x, y) {
    const rad = (-frame.angle * Math.PI) / 180;
    const dx = x - frame.x;
    const dy = y - frame.y;
    return { dx: dx * Math.cos(rad) - dy * Math.sin(rad), dy: dx * Math.sin(rad) + dy * Math.cos(rad) };
  }

  /** つぎの CPU が座る席。taken は座っている席の番号。2人用のゲームでは、もう1人の向かいに座る */
  function nextSeat(taken, maxPlayers = MAX_PLAYERS) {
    if (maxPlayers === 2 && taken.length === 1) return (taken[0] + SEAT_COUNT / 2) % SEAT_COUNT;
    return FILL_ORDER.find((seat) => !taken.includes(seat));
  }

  const outsideBox = (x, y, { x0, y0, x1, y1 }) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));

  /**
   * 空いているところで、いちばん画面のすみに近い場所をさがす（メニューボタン用。radius はその半径）。
   * boxes はさける長方形 { x0, y0, x1, y1 }、fromCenter(x, y) は中央の盤面からの遠さ（px）。
   */
  function findCorner(rect, boxes, fromCenter, radius = 23) {
    const roomy = 8; // まわりがこれだけ空いていれば十分（px）
    const [x0, y0, x1, y1] = [rect.x + radius, rect.y + radius, rect.x + rect.width - radius, rect.y + rect.height - radius];
    let best = null;
    for (let x = x0; x <= x1; x += 8) {
      for (let y = y0; y <= y1; y += 8) {
        const remote = Math.min(x - x0, x1 - x) + Math.min(y - y0, y1 - y); // すみからの遠さ
        if (best && roomy * 40 - remote <= best.score) continue;
        const room = Math.min(fromCenter(x, y), ...boxes.map((box) => outsideBox(x, y, box))) - radius;
        const score = Math.min(room, roomy) * 40 - remote;
        if (!best || score > best.score) best = { x, y, room, score };
      }
    }
    return best;
  }

  /** 席の人から見た長方形（中心が x, y）を、画面での { x0, y0, x1, y1 } に直す */
  function boxOf(frame, x, y, width, height) {
    const [p, q] = [toScreen(frame, x - width / 2, y - height / 2), toScreen(frame, x + width / 2, y + height / 2)];
    return { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), y0: Math.min(p.y, q.y), y1: Math.max(p.y, q.y) };
  }

  Chabudai.seats = {
    SEAT_COUNT, MAX_PLAYERS, FILL_ORDER, SEAT_KEYS, seatFrames, toScreen, toLocal, nextSeat, outsideBox, findCorner, boxOf,
  };
})(globalThis.Chabudai = globalThis.Chabudai || {});
