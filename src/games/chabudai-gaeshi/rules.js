// ちゃぶ台返しのルール。画面にも時間にも触らない純粋なロジックだけを置く。
// 状態はそのまま JSON にできる（途中保存に使う）。乱数は外から渡す。
//
//   startMeal → give（相手が置く料理を渡す）→ place（置く）→ give → place → …
//   place で事故が起きるか、置く番の人が flip（自分から返す）すると、その回はおしまい。
//
// 場所は、ちゃぶ台の中心を原点、半径を 1 とした座標で持つ。
(function (Gaeshi) {
  'use strict';
  const { DISHES, MEALS, TABLE, POINTS } = Gaeshi.config;

  const EPSILON = 1e-9; // ぴったり触れ合うお皿を「重なっている」とみなさないため
  const other = (who) => 1 - who;

  // ───────── 進行 ─────────

  function createGame({ target, rng }) {
    return {
      target, // 先にこの点を取ったら勝ち
      score: [0, 0],
      round: -1,
      giver: rng() < 0.5 ? 0 : 1, // つぎの回に、先に渡す人
      table: null, // いまの食卓。回の合間は null
      history: [], // 終わった回の記録。称号の計算に使う
    };
  }

  const mealOf = (round) => MEALS[round % MEALS.length];

  /** 山から1枚引く。なくなったら、切りなおした山を足す */
  function draw(table, rng) {
    if (table.bag.length === 0) {
      const bag = Object.entries(MEALS[table.meal].dishes).flatMap(([kind, count]) => Array(count).fill(kind));
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      table.bag = bag;
    }
    return table.bag.pop();
  }

  /** はじめのお皿の置き場所。見つからなければ null */
  function findStartingSpot(table, kind, rng) {
    const { size } = DISHES[kind];
    for (let i = 0; i < 40; i++) {
      const angle = rng() * Math.PI * 2;
      const far = TABLE.hollow + rng() * Math.max(0, 1 - size - TABLE.hollow);
      const x = Math.cos(angle) * far;
      const y = Math.sin(angle) * far;
      if (canPlace(table, kind, x, y) && load(table, { kind, x, y }) < 0.8) return { x, y };
    }
    return null;
  }

  function startMeal(game, rng) {
    game.round += 1;
    const table = {
      meal: game.round % MEALS.length,
      dishes: [], // { kind, x, y, by }。by は置いた人（はじめからあったお皿は null）
      bag: [],
      choices: [], // つぎに渡せる料理
      hand: null, // 置く番の人が、いま持っている料理
      turn: game.giver, // いま動く人
      phase: 'give', // give（渡す料理をえらぶ） | place（置くか、返す）
      log: [], // { who, kind, risk }
    };
    while (table.dishes.length < TABLE.start) {
      const kind = draw(table, rng);
      const spot = findStartingSpot(table, kind, rng);
      if (spot) table.dishes.push({ kind, ...spot, by: null });
      else table.bag.unshift(kind); // 重すぎて置けないものは、山のいちばん下へ
    }
    table.choices = Array.from({ length: TABLE.choices }, () => draw(table, rng));
    game.table = table;
    return table;
  }

  /** choices の index 番目を相手に渡す。空いたところには山から1枚足す */
  function give(game, index, rng) {
    const { table } = game;
    const kind = table.choices[index];
    table.choices[index] = draw(table, rng);
    table.hand = kind;
    table.turn = other(table.turn);
    table.phase = 'place';
    return kind;
  }

  /** 持っている料理を置く。risk は事故が起きる確率、end は事故が起きたときの結末 */
  function place(game, x, y, rng) {
    const { table } = game;
    const kind = table.hand;
    const risk = riskAt(table, kind, x, y);
    if (Number.isNaN(risk)) throw new Error('そこには置けません');
    table.dishes.push({ kind, x, y, by: table.turn });
    table.log.push({ who: table.turn, kind, risk });
    table.hand = null;
    if (rng() < risk) return { kind, risk, end: finish(game, 'accident') };
    table.phase = 'give';
    return { kind, risk, end: null };
  }

  /** 自分からちゃぶ台を返す */
  const flip = (game) => finish(game, 'flip');

  function finish(game, how) {
    const { table } = game;
    const by = table.turn;
    const plates = table.dishes.length;
    const points = plates * POINTS[how];
    game.score[other(by)] += points;
    game.history.push({ meal: table.meal, how, by, plates, points, hand: table.hand, log: table.log });
    game.giver = by; // 返した人が、つぎの食事の配膳をする
    game.table = null;
    return { how, by, winner: other(by), plates, points };
  }

  const isOver = (game) => Math.max(...game.score) >= game.target;

  /** いま返したとき・置いて事故になったときに、相手に入る点 */
  const stakes = (table) => ({
    flip: table.dishes.length * POINTS.flip,
    accident: (table.dishes.length + 1) * POINTS.accident,
  });

  // ───────── 傾きと危険 ─────────

  /** お皿全部がちゃぶ台を引っぱる向きと強さ。低くなる側を指す */
  function pull(dishes) {
    const sum = { x: 0, y: 0 };
    for (const { kind, x, y } of dishes) {
      sum.x += DISHES[kind].weight * x;
      sum.y += DISHES[kind].weight * y;
    }
    return sum;
  }

  /** 傾きの強さ。1 までは絶対に返らない。extra を足したらどうなるかも調べられる */
  function load(table, extra = null) {
    const { x, y } = pull(extra ? [...table.dishes, extra] : table.dishes);
    return Math.hypot(x, y) / TABLE.limit;
  }

  /** 傾きの強さから、ひっくり返る確率。画面に出す「きけん度」はこの値そのもの */
  const risk = (strong) => Math.min(1, Math.max(0, (strong - 1) / (TABLE.flipAt - 1)));

  const reach = (kind) => 1 - DISHES[kind].size * (1 - TABLE.overhang); // お皿の中心が、中心からどこまで離れてよいか

  function canPlace(table, kind, x, y) {
    const { size } = DISHES[kind];
    return Math.hypot(x, y) <= reach(kind) + EPSILON
      && table.dishes.every((dish) => Math.hypot(dish.x - x, dish.y - y) >= size + DISHES[dish.kind].size - EPSILON);
  }

  /** そこに置いたときの危険。置けない場所なら NaN */
  const riskAt = (table, kind, x, y) => (canPlace(table, kind, x, y) ? risk(load(table, { kind, x, y })) : NaN);

  // ───────── 見取り図 ─────────
  // 台を升目に切って、置ける場所と危険をまとめて調べる。CPU の先読みと、画面の色ぬりで使う。
  // 升ごとに「いちばん近いお皿のふちまでの距離」を覚えておくので、1枚足した図もすぐ作れる。

  const grids = new Map();
  /** 台の上にある升の中心の並び。size は一辺の升の数 */
  function grid(size) {
    if (!grids.has(size)) {
      const cells = [];
      for (let i = 0; i < size * size; i++) {
        const x = (2 * (i % size) + 1) / size - 1;
        const y = (2 * Math.floor(i / size) + 1) / size - 1;
        const far = Math.hypot(x, y);
        if (far < 1) cells.push([x, y, far, i]);
      }
      const column = (n) => Float64Array.from(cells, (cell) => cell[n]);
      grids.set(size, { x: column(0), y: column(1), far: column(2), index: column(3), count: cells.length });
    }
    return grids.get(size);
  }

  function chart(table, size) {
    const cells = grid(size);
    let map = { size, cells, gap: new Float64Array(cells.count).fill(Infinity), pull: { x: 0, y: 0 } };
    for (const dish of table.dishes) map = withDish(map, dish);
    return map;
  }

  /** 見取り図に、お皿を1枚足す */
  function withDish(map, { kind, x, y }) {
    const { cells, gap } = map;
    const { size, weight } = DISHES[kind];
    const next = new Float64Array(cells.count);
    for (let i = 0; i < cells.count; i++) {
      const dx = cells.x[i] - x;
      const dy = cells.y[i] - y;
      next[i] = Math.min(gap[i], Math.sqrt(dx * dx + dy * dy) - size); // Math.hypot より、ずっと速い
    }
    return { ...map, gap: next, pull: { x: map.pull.x + weight * x, y: map.pull.y + weight * y } };
  }

  /** 升ごとの、kind を置いたときの危険。置けない升は NaN（riskAt と同じ答えになる） */
  function risksOn(map, kind) {
    const { cells, gap, pull: from } = map;
    const { size, weight } = DISHES[kind];
    const need = size - EPSILON;
    const farthest = reach(kind) + EPSILON;
    const risks = new Float64Array(cells.count);
    for (let i = 0; i < cells.count; i++) {
      const x = from.x + weight * cells.x[i];
      const y = from.y + weight * cells.y[i];
      risks[i] = gap[i] < need || cells.far[i] > farthest ? NaN : risk(Math.sqrt(x * x + y * y) / TABLE.limit);
    }
    return risks;
  }

  /**
   * 重なって置けない場所のときに、近くの置ける場所を探す。within より遠ければ null。
   * 指ではぴったり合わせられない、せまいすき間に置くための手助け。
   */
  function nearestSpot(table, kind, x, y, within) {
    if (canPlace(table, kind, x, y)) return { x, y };
    const STEP = 0.006;
    for (let far = STEP; far <= within; far += STEP) {
      const turns = Math.ceil((Math.PI * 2 * far) / STEP);
      for (let i = 0; i < turns; i++) {
        const angle = (i / turns) * Math.PI * 2;
        const spot = { x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far };
        if (canPlace(table, kind, spot.x, spot.y)) return spot;
      }
    }
    return null;
  }

  /** テストとシミュレーション用の、種を決められる乱数 */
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

  Gaeshi.rules = {
    createGame, startMeal, give, place, flip, isOver, stakes, mealOf, other,
    pull, load, risk, riskAt, canPlace, reach, nearestSpot,
    chart, withDish, risksOn, seededRng,
  };
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
