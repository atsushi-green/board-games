// 立体の計算。天井の真ん中から見おろしたときに、傾いたちゃぶ台や飛びちる料理が
// 画面のどこに、どんな形で見えるかを出す。
//
// 長さの単位は「ちゃぶ台の半径＝1」、原点は天板の真ん中。x と y は画面と同じ向きで、
// z は上（カメラの方）が正。向きは 3×3 の回転行列を [x の行, y の行, z の行] に並べた配列で持つ。
(function (Gaeshi) {
  'use strict';

  const EYE = 2.6; // カメラの高さ。小さいほど遠近が強くつく
  const FLOOR = -0.42; // 畳の高さ

  /** (dx, dy) の側が下がるように angle だけ倒す回転 */
  function lean(dx, dy, angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [
      dx * dx * c + dy * dy, dx * dy * (c - 1), dx * s,
      dx * dy * (c - 1), dy * dy * c + dx * dx, dy * s,
      -dx * s, -dy * s, c,
    ];
  }

  const apply = (m, x, y, z = 0) => [
    m[0] * x + m[1] * y + m[2] * z,
    m[3] * x + m[4] * y + m[5] * z,
    m[6] * x + m[7] * y + m[8] * z,
  ];

  /** 画面での位置と大きさの倍率 */
  function project(x, y, z) {
    const size = EYE / Math.max(0.2, EYE - z);
    return { x: x * size, y: y * size, size };
  }

  /**
   * pose = { turn, x, y, z } に置いた物の、高さ h の水平な面を画面に写す変換。
   * canvas の setTransform と同じ [a, b, c, d, e, f] を返す（面のまわりだけの近似。料理には十分）。
   */
  function plane({ turn: m, x, y, z }, h) {
    const px = x + m[2] * h;
    const py = y + m[5] * h;
    const size = EYE / Math.max(0.2, EYE - (z + m[8] * h));
    const slope = size / EYE;
    return [
      size * (m[0] + px * slope * m[6]), size * (m[3] + py * slope * m[6]),
      size * (m[1] + px * slope * m[7]), size * (m[4] + py * slope * m[7]),
      px * size, py * size,
    ];
  }

  /** 同じ見え方をする CSS の transform。r は、ちゃぶ台の半径（px） */
  function css({ turn: m, x, y, z }, r) {
    const n = (v) => v.toFixed(5);
    return `perspective(${(EYE * r).toFixed(1)}px) translate3d(${n(x * r)}px,${n(y * r)}px,${n(z * r)}px) `
      + `matrix3d(${n(m[0])},${n(m[3])},${n(m[6])},0,${n(m[1])},${n(m[4])},${n(m[7])},0,${n(m[2])},${n(m[5])},${n(m[8])},0,0,0,0,1)`;
  }

  Gaeshi.space = { EYE, FLOOR, FLAT: lean(1, 0, 0), lean, apply, project, plane, css };
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
