// 氷の形と、割れていく順番。DOM も乱数も直接触らず、すべて seed から決まる。
// だから保存するのは seed と「何回目か」だけでよく、いつでも同じ氷を作りなおせる。
(function (Penguin) {
  'use strict';
  const { FLOE } = Penguin.config;

  const TAU = Math.PI * 2;
  const CELL = 0.1; // どのかけらの上かを引く表の、目の細かさ
  const NEVER = 99; // さいごまで割れないかけら

  /** 同じ種からは同じ並びが出る乱数 */
  function seededRng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 多角形を、点 (px, py) を通り (nx, ny) を向いた直線で切り、手前側だけを残す */
  function clip(polygon, px, py, nx, ny) {
    const result = [];
    polygon.forEach(([x, y], i) => {
      const [x2, y2] = polygon[(i + 1) % polygon.length];
      const a = (x - px) * nx + (y - py) * ny;
      const b = (x2 - px) * nx + (y2 - py) * ny;
      if (a <= 0) result.push([x, y]);
      if ((a < 0 && b > 0) || (a > 0 && b < 0)) result.push([x + ((x2 - x) * a) / (a - b), y + ((y2 - y) * a) / (a - b)]);
    });
    return result;
  }

  function measure(polygon) {
    let [area, cx, cy] = [0, 0, 0];
    polygon.forEach(([x, y], i) => {
      const [x2, y2] = polygon[(i + 1) % polygon.length];
      const cross = x * y2 - x2 * y;
      area += cross / 2;
      cx += (x + x2) * cross;
      cy += (y + y2) * cross;
    });
    return { area: Math.abs(area), x: cx / (6 * area), y: cy / (6 * area) };
  }

  /** ペンギンの数から決まる、はじめの氷の大きさ（横と縦の半分） */
  function halfSize(birds) {
    const b = Math.sqrt((birds * FLOE.room) / (3.38 * FLOE.aspect));
    return { a: b * FLOE.aspect, b };
  }

  /** 角のまるい横長の輪郭。中心から角度 t の方向への距離を返す */
  function shape(rng, birds) {
    const { a, b } = halfSize(birds);
    const waves = [[2, 0.03], [3, 0.035], [5, 0.022], [8, 0.012]].map(([n, amount]) => [n, amount * (0.5 + rng() * 0.5), rng() * TAU]);
    const reach = (t) => {
      const round = (Math.abs(Math.cos(t) / a) ** 2.5 + Math.abs(Math.sin(t) / b) ** 2.5) ** (-1 / 2.5);
      return round * waves.reduce((k, [n, amount, phase]) => k + amount * Math.cos(n * t + phase), 1);
    };
    return { a, b, reach };
  }

  /** 輪郭を、同じくらいの大きさのかけらに分ける */
  function shatter(rng, outline, { a, b, reach }, size) {
    const step = Math.sqrt((size / FLOE.tiles) * 1.1547);
    let sites = [];
    for (let row = -9; row <= 9; row++) {
      for (let col = -9; col <= 9; col++) {
        const x = (col + (row % 2 ? 0.5 : 0)) * step + (rng() - 0.5) * step * 0.55;
        const y = row * step * 0.866 + (rng() - 0.5) * step * 0.55;
        if (Math.hypot(x, y) < reach(Math.atan2(y, x)) - step * 0.2 && Math.abs(x) < a * 1.1 && Math.abs(y) < b * 1.1) sites.push({ x, y });
      }
    }
    const cut = (site) => sites.reduce((polygon, other) => (other === site || polygon.length === 0 ? polygon
      : clip(polygon, (site.x + other.x) / 2, (site.y + other.y) / 2, other.x - site.x, other.y - site.y)), outline);
    for (let i = 0; i < 2; i++) sites = sites.map((site) => measure(cut(site))); // 真ん中へ寄せて、大きさをそろえる
    return sites.map((site) => {
      const polygon = cut(site);
      return { ...measure(polygon), polygon, sx: site.x, sy: site.y };
    });
  }

  /** どの場所がどのかけらの上かを、すぐ引けるように表にする。海は -1 */
  function chart(tiles, { a, b, reach }) {
    const [x0, y0] = [-a * 1.15, -b * 1.15];
    const [cols, rows] = [Math.ceil((-2 * x0) / CELL), Math.ceil((-2 * y0) / CELL)];
    const table = new Int8Array(cols * rows).fill(-1);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const [x, y] = [x0 + (col + 0.5) * CELL, y0 + (row + 0.5) * CELL];
        if (Math.hypot(x, y) > reach(Math.atan2(y, x))) continue;
        let [best, least] = [-1, Infinity];
        tiles.forEach(({ sx, sy }, i) => {
          const d = (sx - x) ** 2 + (sy - y) ** 2;
          if (d < least) [best, least] = [i, d];
        });
        table[row * cols + col] = best;
      }
    }
    const tileAt = (x, y) => {
      const col = Math.floor((x - x0) / CELL);
      const row = Math.floor((y - y0) / CELL);
      return col < 0 || row < 0 || col >= cols || row >= rows ? -1 : table[row * cols + col];
    };
    const near = tiles.map(() => new Set()); // となりあうかけら
    for (let i = 0; i < table.length; i++) {
      for (const j of [i + 1, i + cols]) {
        if (j >= table.length || table[i] < 0 || table[j] < 0 || table[i] === table[j]) continue;
        near[table[i]].add(table[j]);
        near[table[j]].add(table[i]);
      }
    }
    return { tileAt, near };
  }

  function isJoined(alive, near) {
    const [first] = alive;
    const seen = new Set([first]);
    const queue = [first];
    while (queue.length > 0) {
      for (const next of near[queue.pop()]) {
        if (!alive.has(next) || seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    return seen.size === alive.size;
  }

  /** 何回目の「せーの！」のあとに割れるかを、かけらごとに決める。毎回ちがう1点へ向かって、離れずに小さくなる */
  function schedule(rng, tiles, near, { a, b }, size) {
    const goal = { x: (rng() - 0.5) * a * 0.7, y: (rng() - 0.5) * b * 0.6 };
    const queue = tiles
      .map(({ x, y }, i) => ({ i, far: Math.hypot((x - goal.x) / 1.2, y - goal.y) + rng() * 0.8 }))
      .sort((p, q) => q.far - p.far);
    const alive = new Set(tiles.keys());
    const breaks = tiles.map(() => NEVER);
    let left = size;
    FLOE.keep.forEach((share, turn) => {
      while (left > size * share && alive.size > 1) {
        const n = queue.findIndex(({ i }) => {
          alive.delete(i);
          const fine = isJoined(alive, near);
          if (!fine) alive.add(i);
          return fine;
        });
        const [{ i }] = queue.splice(n, 1);
        breaks[i] = turn + 1;
        left -= tiles[i].area;
      }
    });
    return breaks;
  }

  /**
   * 氷を1枚つくる。{ tiles, outline, breaks, a, b, tileAt(x, y) }
   * breaks[かけら] は、割れる回（1〜）。tileAt は、その場所のかけらの番号（海なら -1）
   */
  function createIce(seed, birds) {
    const rng = seededRng(seed);
    const size = birds * FLOE.room;
    const form = shape(rng, birds);
    const outline = Array.from({ length: 96 }, (_, i) => {
      const t = (i / 96) * TAU;
      return [Math.cos(t) * form.reach(t), Math.sin(t) * form.reach(t)];
    });
    const tiles = shatter(rng, outline, form, size);
    const { tileAt, near } = chart(tiles, form);
    const total = tiles.reduce((sum, { area }) => sum + area, 0);
    return { tiles, outline, tileAt, near, a: form.a, b: form.b, breaks: schedule(rng, tiles, near, form, total) };
  }

  Penguin.ice = { createIce, seededRng, halfSize, isJoined, NEVER };
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
