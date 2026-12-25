// CPU のらくがき。どれも羽子板の座標（目は左右 19・-5、口は 0・24）で書いた、筆の通り道の並び。
(function (Hane) {
  'use strict';
  const TAU = Math.PI * 2;

  const curve = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n));
  const ring = (x, y, r, turns = 1.06, from = -0.6) => curve(Math.round(26 * turns), (k) => [x + Math.cos(from + k * turns * TAU) * r, y + Math.sin(from + k * turns * TAU) * r]);
  const spiral = (x, y, r, turns = 2.6, side = 1) => curve(44, (k) => [x + side * Math.cos(k * turns * TAU) * (1.5 + k * r), y + Math.sin(k * turns * TAU) * (1.5 + k * r)]);
  const bow = (x0, y0, x1, y1, sag) => curve(12, (k) => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + Math.sin(k * Math.PI) * sag]);
  const zigzag = (x0, y0, x1, y1, tall, times) => curve(times * 6, (k) => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + Math.sin(k * times * Math.PI) * tall]);
  const mirror = (stroke) => stroke.map(([x, y]) => [-x, y]);
  const pair = (stroke) => [mirror(stroke), stroke];

  // 描く場所（place）が同じものは、ひとつの顔に重ねない。speed は筆の速さ（座標の1 / ミリ秒）で、速いほど細い線になる。
  // closed は、輪のように閉じるもの。描きおわりを、はらわない
  const DOODLES = {
    glasses: { place: 'eyes', closed: true, strokes: () => [ring(-19, -5, 16), bow(-4, -7, 4, -7, -3), ring(19, -5, 16, 1.06, 2.6), bow(35, -8, 52, -14, 0), bow(-35, -8, -52, -14, 0)] },
    panda: { place: 'eyes', closed: true, strokes: () => [ring(-19, -5, 14.5, 1.7), ring(19, -5, 14.5, 1.7, 2.6)] },
    lashes: { place: 'eyes', strokes: () => [0, 1, 2].flatMap((i) => pair(bow(24 + i * 4, -15 + i * 4, 32 + i * 7, -27 + i * 6, -1))) },
    unibrow: { place: 'brow', strokes: () => [zigzag(-34, -23, 34, -23, 3.4, 11)] },
    wrinkles: { place: 'brow', speed: 0.4, strokes: () => [0, 1, 2].map((i) => zigzag(-24 + i * 2, -46 + i * 9, 24 - i * 2, -46 + i * 9, 2, 4)) },
    cross: { place: 'brow', strokes: () => [bow(-12, -47, 12, -25, 1), bow(12, -47, -12, -25, 1)] },
    flower: { place: 'brow', closed: true, speed: 0.55, strokes: () => [spiral(0, -35, 8, 2), curve(48, (k) => { const [a, r] = [k * TAU, 13 + 4.5 * Math.abs(Math.sin(k * Math.PI * 6))]; return [Math.cos(a) * r, -35 + Math.sin(a) * r]; })] },
    swirls: { place: 'cheek', closed: true, speed: 0.56, strokes: () => pair(spiral(36, 17, 13, 2.4)) },
    whiskers: { place: 'cheek', speed: 0.36, strokes: () => [0, 1, 2].flatMap((i) => pair(bow(24, 11 + i * 7, 52, 5 + i * 11, -1.5))) },
    scar: { place: 'cheek', speed: 0.42, strokes: () => [bow(22, 4, 46, 32, 2), ...[0.16, 0.4, 0.64, 0.88].map((k) => bow(22 + 24 * k + 6, 4 + 28 * k - 5, 22 + 24 * k - 6, 4 + 28 * k + 5, 0))] },
    heart: { place: 'cheek', closed: true, strokes: () => [curve(40, (k) => { const a = k * TAU; return [35 + 0.72 * 16 * Math.sin(a) ** 3, 15 - 0.72 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))]; })] },
    stache: { place: 'mouth', speed: 0.2, strokes: () => pair(curve(66, (k) => [1 + k * 25, 13 + k * k * 9 + Math.sin(k * 13 * Math.PI) * (5 - k * 2.5)])) },
    kaiser: { place: 'mouth', strokes: () => pair([...bow(1, 14, 26, 18, 5), ...curve(10, (k) => [26 + Math.sin(k * 3.6) * 9, 18 - 11 + Math.cos(k * 3.6) * 11])]) },
    bubble: { place: 'mouth', closed: true, speed: 0.44, strokes: () => [ring(-10, 24, 9.5, 1.08, -0.9), bow(-15, 21, -11, 18, -1)] },
    goatee: { place: 'chin', strokes: () => [-2, -1, 0, 1, 2].map((i) => bow(i * 6, 41 - Math.abs(i) * 1.5, i * 3.4, 62 - Math.abs(i) * 5, 0)) },
    loach: { place: 'chin', strokes: () => pair(curve(20, (k) => [9 + k * 26 + Math.sin(k * 6) * 2, 18 + k * 34 + Math.sin(k * Math.PI) * -7])) },
  };

  const speedOf = (name) => DOODLES[name].speed ?? 0.3;

  /** 手描きらしく、少しだけゆがめる */
  function wobble(strokes, rng) {
    const [size, tilt, dx, dy] = [0.94 + rng() * 0.14, (rng() - 0.5) * 0.12, (rng() - 0.5) * 4, (rng() - 0.5) * 3];
    return strokes.map((stroke) => {
      const [a, b, c] = [rng() * TAU, rng() * TAU, 0.6 + rng() * 0.9];
      return stroke.map(([x, y], i) => {
        const [px, py] = [x * size + Math.sin(i * 0.5 + a) * c, y * size + Math.cos(i * 0.43 + b) * c];
        return [px * Math.cos(tilt) - py * Math.sin(tilt) + dx, px * Math.sin(tilt) + py * Math.cos(tilt) + dy];
      });
    });
  }

  /** この顔に、まだ描いていないらくがきを2つえらぶ。marks は、その顔にもうあるもの */
  function choose(marks, rng) {
    const names = Object.keys(DOODLES);
    const taken = new Set(marks.flatMap((m) => m.what ?? []).map((name) => DOODLES[name]?.place));
    const picked = [];
    for (let n = 0; n < 2; n++) {
      const fresh = names.filter((name) => !picked.includes(name) && !taken.has(DOODLES[name].place));
      const list = fresh.length ? fresh : names.filter((name) => !picked.includes(name));
      const name = list[Math.floor(rng() * list.length)];
      picked.push(name);
      taken.add(DOODLES[name].place);
    }
    return picked;
  }

  Hane.doodles = { DOODLES, choose, speedOf, sketch: (name, rng) => wobble(DOODLES[name].strokes(), rng) };
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
