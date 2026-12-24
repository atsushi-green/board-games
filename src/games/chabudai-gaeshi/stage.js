// 舞台。ちゃぶ台（CSS の立体）と料理（canvas）を描き、傾き・ぐらつき・ひっくり返る動きを受け持つ。
// 重なりは下から、床の canvas → ちゃぶ台 → 手前の canvas。どれも space.js の同じ見え方で描く。
(function (Gaeshi) {
  'use strict';
  const { DISHES, TABLE } = Gaeshi.config;
  const { rules, createTumble } = Gaeshi;
  const { FLOOR, FLAT, lean, apply, project, plane, css } = Gaeshi.space;
  const { createDishes, heightOf, isHot } = Gaeshi.dishes;
  const { EASE } = globalThis.Chabudai;

  const TAU = Math.PI * 2;
  const THICK = 0.055; // 天板の厚み
  const LEG = { at: 0.5, r: 0.055, length: 0.34 };
  const SPRING = { pull: 95, drag: 7.5 };
  const ZONE_CELLS = 220; // 安全な場所の色ぬりの細かさ

  /** 傾きの強さ（rules.load）から、見た目の角度。強くなるほど頭打ちにして、台が立ってしまわないようにする */
  const angleFor = (strong) => 0.38 * (1 - Math.exp(-0.42 * strong));

  const element = (tag, className, parent) => {
    const node = document.createElement(tag);
    node.className = className;
    parent?.append(node);
    return node;
  };

  /** ちゃぶ台の部品を組み立てる。天板の厚みは薄い円盤の重なり、脚は角材で作る */
  function buildTable(layer) {
    const node = element('div', 'cg-table', layer);
    const parts = []; // [要素, 幅, 高さ, 半径 r のときの transform]
    const part = (tag, className, width, height, place) => {
      const face = element(tag, className, node);
      parts.push([face, width, height, place]);
      return face;
    };
    for (let i = 1; i <= 5; i++) part('div', 'cg-edge', 2, 2, (r) => `translateZ(${(-THICK * i * r) / 5}px)`);
    part('div', 'cg-under', 2, 2, (r) => `translateZ(${-(THICK + 0.002) * r}px)`);
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const at = (r, z) => `translate3d(${sx * LEG.at * r}px, ${sy * LEG.at * r}px, ${-(THICK + z) * r}px)`;
      for (let i = 0; i < 4; i++) {
        part('div', `cg-leg side${i}`, LEG.r * 2, LEG.length, (r) => `${at(r, LEG.length / 2)} rotateZ(${i * 90}deg) translateY(${LEG.r * r}px) rotateX(90deg)`);
      }
      part('div', 'cg-leg', LEG.r * 2, LEG.r * 2, (r) => at(r, LEG.length));
    }
    const wood = part('canvas', 'cg-wood', 2 / 0.92, 2 / 0.92, () => '');
    const zones = part('canvas', 'cg-zones', 2, 2, () => 'translateZ(.6px)');
    zones.width = zones.height = ZONE_CELLS;
    const shade = part('div', 'cg-shade', 2, 2, () => '');
    const wall = part('div', 'cg-wall', 2, THICK, () => ''); // 真横を向いた瞬間に見える、天板の側面
    return {
      zones,
      showUnder(shown) { node.classList.toggle('is-flipping', shown); },
      setPose(pose, r) { node.style.transform = css(pose, r); },
      // 薄くするのは外側の要素。立体そのものに opacity をかけると、つぶれて平らな絵になってしまう
      setAlpha(alpha) { layer.style.opacity = alpha; },
      resize({ x, y, r }) {
        Object.assign(node.style, { left: `${x}px`, top: `${y}px` });
        for (const [face, width, height, place] of parts) {
          Object.assign(face.style, {
            width: `${width * r}px`, height: `${height * r}px`,
            margin: `${(-height * r) / 2}px 0 0 ${(-width * r) / 2}px`, transform: place(r),
          });
        }
        globalThis.Chabudai.room.drawTableTop(wood, (2 * r) / 0.92, { shadow: false });
      },
      /** direction は低くなる側の向き（ラジアン）、amount は影の濃さ 0〜1 */
      setShade(direction, amount, r) {
        shade.style.transform = `translateZ(1.2px) rotate(${direction}rad)`;
        shade.style.opacity = amount;
        wall.style.transform = `translateZ(${(-THICK * r) / 2}px) rotate(${direction + Math.PI / 2}rad) rotateX(90deg)`;
      },
    };
  }

  /** ふちがぼけた丸。影と湯気に使う */
  function softDisc(color, solid) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const fade = ctx.createRadialGradient(64, 64, 64 * solid, 64, 64, 64);
    fade.addColorStop(0, `rgba(${color},1)`);
    fade.addColorStop(0.5, `rgba(${color},.45)`);
    fade.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 128);
    return canvas;
  }

  // きけん度の色。[きけん度, 赤, 緑, 青, 濃さ]。安全は白、危なくなるほど、だいだいから濃い赤へ
  const ZONE_COLORS = [[0, 255, 251, 232, 186], [0.03, 255, 196, 120, 112], [0.25, 240, 106, 58, 138], [0.75, 176, 14, 22, 190], [1, 150, 6, 18, 200]];

  function zoneColor(risk) {
    const n = Math.max(1, ZONE_COLORS.findIndex(([until]) => risk <= until));
    const [a, b] = [ZONE_COLORS[n - 1], ZONE_COLORS[n]];
    const k = (risk - a[0]) / (b[0] - a[0]);
    return [1, 2, 3, 4].map((i) => a[i] + (b[i] - a[i]) * k);
  }

  /** floor と front は canvas、middle はちゃぶ台を入れる要素。この順に重ねておく */
  function createStage({ floor, middle, front, clock }) {
    const under = floor.getContext('2d');
    const over = front.getContext('2d');
    const table = buildTable(middle);
    const dishes = createDishes(300);
    const shadow = softDisc('40,16,4', 0.55);
    const steam = softDisc('255,255,255', 0);
    const view = { x: 0, y: 0, r: 1, ratio: 1, shake: 0 };
    let time = 0;

    let served = []; // 台にのっている料理 { kind, x, y, turn, hop }
    const loose = new Set(); // 台の外にある料理 { kind, x, y（px）, z, scale, turn }
    let preview = null; // 置こうとしている料理。台が先に傾いて見せる
    const pose = { x: 0, y: 0, vx: 0, vy: 0 }; // 台の傾き（低くなる向き×角度）
    const gauge = { x: 0, y: 0 }; // ふちの目もり（低くなる向き×傾きの強さ）
    const hold = { x: 0, y: 0, angle: 0 }; // 手で持ち上げている分
    let entrance = { z: 0, alpha: 1 }; // 台が出てくる・片づくときの高さと濃さ
    let wobble = null; // ぐらぐら { from, ms, power }
    let rattle = 0; // 食器がカタカタ鳴る大きさ
    let tumble = null;
    let zones = 0; // 色ぬりの濃さ
    let zonesTo = 0;
    let guide = null; // 運び方のお手本 { from(), to(), since }。どちらも画面の位置を返す
    let petals = [];

    // ───────── 台の傾き ─────────

    function currentPull() {
      const { x, y } = rules.pull(preview ? [...served, preview] : served);
      return { x: x / TABLE.limit, y: y / TABLE.limit };
    }

    function moveTable(dt) {
      const pull = currentPull();
      const strong = Math.hypot(pull.x, pull.y);
      const k = strong > 0 ? angleFor(strong) / strong : 0;
      const goal = { x: pull.x * k + hold.x * hold.angle, y: pull.y * k + hold.y * hold.angle };
      for (let rest = dt; rest > 0; rest -= 1 / 120) {
        const step = Math.min(rest, 1 / 120);
        for (const axis of ['x', 'y']) {
          pose[`v${axis}`] += ((goal[axis] - pose[axis]) * SPRING.pull - pose[`v${axis}`] * SPRING.drag) * step;
          pose[axis] += pose[`v${axis}`] * step;
        }
      }
      const follow = 1 - Math.exp(-14 * dt);
      gauge.x += (pull.x - gauge.x) * follow;
      gauge.y += (pull.y - gauge.y) * follow;
    }

    /** いまの傾き。ぐらぐらの分も足した、低くなる向き（ラジアン）と角度 */
    function currentLean() {
      let { x, y } = pose;
      if (wobble) {
        const k = Math.min(1, (time - wobble.from) / wobble.ms);
        const grow = wobble.power * (0.25 + 0.75 * k * k);
        const along = Math.sin(time * 9.2) * grow + Math.sin(time * 23) * grow * 0.18;
        const aside = Math.sin(time * 7.1 + 1) * grow * 0.4;
        [x, y] = [x + x * along - y * aside, y + y * along + x * aside];
      }
      return { direction: Math.atan2(y, x), angle: Math.hypot(x, y) };
    }

    function tablePose() {
      if (tumble) return tumble.table;
      const { direction, angle } = currentLean();
      return { turn: lean(Math.cos(direction), Math.sin(direction), angle), x: 0, y: 0, z: entrance.z };
    }

    // ───────── 描く ─────────

    /** pose の高さ h の面に、size を 1 とする座標を張る */
    function lay(ctx, at, h, size) {
      const [a, b, c, d, e, f] = plane(at, h);
      const k = view.r * view.ratio;
      ctx.setTransform(a * k * size, b * k * size, c * k * size, d * k * size, view.x * view.ratio + e * k, view.y * view.ratio + f * k);
    }

    function stamp(ctx, sprite, at, size, alpha) {
      ctx.globalAlpha = alpha;
      lay(ctx, at, 0, size);
      ctx.drawImage(sprite, -1, -1, 2, 2);
      ctx.globalAlpha = 1;
    }

    const onTable = (at, x, y, h = 0) => {
      const [dx, dy, dz] = apply(at.turn, x, y, h);
      return { turn: at.turn, x: at.x + dx, y: at.y + dy, z: at.z + dz };
    };

    /** 器のおよその真ん中の高さ。ここが指やお膳の真ん中に来るように描く */
    const middleOf = (kind) => heightOf(kind) * 0.75;

    /** 画面の位置（px）に見えるように置いたときの、立体の中の位置 */
    function fromScreen({ kind, x, y, z, scale }) {
      const { size } = project(0, 0, z + middleOf(kind) * scale);
      return { turn: FLAT, x: (x - view.x) / view.r / size, y: (y - view.y) / view.r / size, z };
    }

    function drawSteam(ctx, at, size, seed) {
      for (let i = 0; i < 2; i++) {
        const k = (time * 0.34 + i * 0.5 + seed * 0.37) % 1;
        const drift = Math.sin(time * 0.9 + seed * 2 + i * 3) * size * 0.35;
        stamp(ctx, steam, { turn: FLAT, x: at.x + drift, y: at.y - size * 0.25 * k, z: at.z + 0.1 + k * 0.3 }, size * (0.45 + k * 0.7), Math.sin(k * Math.PI) * 0.2);
      }
    }

    function drawServed(ctx, at) {
      const jitter = () => (rattle > 0 ? (Math.random() - 0.5) * rattle : 0);
      const slide = Math.max(0, hold.angle - 0.26) * 0.3; // 持ち上げすぎると、料理がすべりだす
      const placed = served.map((dish) => ({
        dish,
        at: onTable(at, dish.x + hold.x * slide + jitter() * 0.3, dish.y + hold.y * slide + jitter() * 0.3, dish.hop + Math.abs(jitter())),
      }));
      for (const { dish } of placed) {
        const { size } = DISHES[dish.kind];
        const high = dish.hop;
        stamp(ctx, shadow, onTable(at, dish.x + hold.x * slide + 0.022 + high * 0.2, dish.y + hold.y * slide + 0.032 + high * 0.3, 0.002), size * (1.16 + high), 0.5 / (1 + high * 5));
      }
      // 真上から見ると背の高い物は外へ倒れて見えるので、外側から描く
      placed.sort((a, b) => Math.hypot(b.dish.x, b.dish.y) - Math.hypot(a.dish.x, a.dish.y));
      for (const { dish, at: here } of placed) dishes.draw(ctx, dish.kind, view, here, { turn: dish.turn });
      for (const [i, { dish, at: here }] of placed.entries()) if (isHot(dish.kind)) drawSteam(ctx, here, DISHES[dish.kind].size, i);
    }

    function drawLoose(ctx) {
      for (const item of [...loose].sort((a, b) => a.z - b.z)) {
        const { kind, z, scale, turn } = item;
        const at = fromScreen(item);
        const size = DISHES[kind].size * scale;
        stamp(ctx, shadow, { turn: FLAT, x: at.x + 0.022 + z * 0.25, y: at.y + 0.032 + z * 0.36, z: 0 }, size * (1.16 + z * 0.8), item.alpha * (0.5 / (1 + z * 4)));
        ctx.globalAlpha = item.alpha;
        dishes.draw(ctx, kind, view, at, { turn, scale });
        ctx.globalAlpha = 1;
        if (isHot(kind) && scale > 0.9) drawSteam(ctx, at, size, 7);
      }
    }

    function drawBits(ctx, bits) {
      for (const { x, y, z, r, turn, color, resting } of bits) {
        const p = project(x, y, z);
        const k = view.r * view.ratio;
        ctx.setTransform(1, 0, 0, 1, view.x * view.ratio + p.x * k, view.y * view.ratio + p.y * k);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * k * p.size * (resting ? 1.25 : 1), r * k * p.size * 0.72, turn, 0, TAU);
        ctx.fill();
      }
    }

    function drawTumble() {
      const behind = (thing) => tumble.isBehind(thing);
      for (const [ctx, hidden] of [[under, true], [over, false]]) {
        ctx.globalAlpha = entrance.alpha;
        drawBits(ctx, tumble.bits.filter((bit) => behind(bit) === hidden && bit.resting));
        const pieces = tumble.pieces.filter((piece) => behind(piece) === hidden).sort((a, b) => a.z - b.z);
        for (const piece of pieces) {
          const high = Math.max(0, piece.z - FLOOR);
          stamp(ctx, shadow, { turn: FLAT, x: piece.x + 0.03 + high * 0.2, y: piece.y + 0.04 + high * 0.28, z: FLOOR }, DISHES[piece.kind].size * (1.15 + high * 0.4), (entrance.alpha * 0.45) / (1 + high * 2));
        }
        ctx.globalAlpha = entrance.alpha;
        for (const piece of pieces) dishes.draw(ctx, piece.kind, view, tumble.poseOf(piece), { turn: piece.turn });
        drawBits(ctx, tumble.bits.filter((bit) => behind(bit) === hidden && !bit.resting));
        ctx.globalAlpha = 1;
      }
    }

    /** ちゃぶ台のふちの外に出す、傾きの目もり。白いうちは安全、赤は返るかもしれない */
    function drawGauge(ctx) {
      const strong = Math.hypot(gauge.x, gauge.y);
      if (tumble || entrance.z > 0.05 || strong < 0.05) return;
      const risk = rules.risk(strong);
      const middle = Math.atan2(gauge.y, gauge.x);
      const half = 0.07 + 0.34 * Math.min(1, strong) + 0.7 * risk;
      const radius = view.r * 1.055;
      ctx.setTransform(view.ratio, 0, 0, view.ratio, view.x * view.ratio, view.y * view.ratio);
      ctx.lineCap = 'round';
      for (const [width, color] of [[0.05, 'rgba(50,24,8,.5)'], [0.032, strong > 1 ? `rgb(${238 - 20 * risk},${74 - 50 * risk},${50 - 30 * risk})` : '#fff6dc']]) {
        ctx.lineWidth = view.r * width * (strong > 1 ? 1.25 + 0.25 * Math.sin(time * 9) : 1);
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, radius, middle - half, middle + half);
        ctx.stroke();
      }
    }

    /** 「ここから、ここへ」の点線 */
    function drawGuide(ctx) {
      if (!guide) return;
      const [from, to] = [guide.from(), guide.to()];
      const bend = { x: (from.x + to.x) / 2 + (to.y - from.y) * 0.12, y: (from.y + to.y) / 2 - (to.x - from.x) * 0.12 };
      const alpha = Math.min(1, (time - guide.since) * 2);
      ctx.setTransform(view.ratio, 0, 0, view.ratio, 0, 0);
      const count = Math.max(6, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / (view.r * 0.11)));
      for (let i = 0; i < count; i++) {
        const k = (i + (time * 1.6) % 1) / count;
        const at = (axis) => (1 - k) ** 2 * from[axis] + 2 * k * (1 - k) * bend[axis] + k * k * to[axis];
        ctx.globalAlpha = alpha * Math.min(1, k * 5, (1 - k) * 5);
        const r = view.r * (0.014 + 0.012 * Math.max(0, Math.sin((k - time * 0.8) * TAU)));
        Gaeshi.dishes.disc(ctx, at('x'), at('y'), r * 1.6, 'rgba(43,26,16,.55)');
        Gaeshi.dishes.disc(ctx, at('x'), at('y'), r, '#fff6dc');
      }
      ctx.globalAlpha = 1;
    }

    function drawPetals(ctx, dt) {
      for (const petal of petals) {
        petal.z -= dt * petal.fall;
        petal.turn += dt * petal.roll;
        petal.x += Math.sin(time * 2 + petal.roll * 9) * dt * 0.25;
        if (petal.z < FLOOR) petal.z += 2.2;
        const p = project(petal.x, petal.y, petal.z);
        const k = view.r * view.ratio;
        ctx.setTransform(1, 0, 0, 1, view.x * view.ratio + p.x * k, view.y * view.ratio + p.y * k);
        ctx.fillStyle = petal.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, petal.r * k * p.size, petal.r * k * p.size * (0.25 + 0.5 * Math.abs(Math.sin(petal.turn))), petal.turn, 0, TAU);
        ctx.fill();
      }
    }

    function draw(dt) {
      for (const ctx of [under, over]) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      }
      const at = tablePose();
      table.setPose(at, view.r);
      const { direction, angle } = tumble ? { direction: tumble.direction, angle: 0.4 } : currentLean();
      table.setShade(direction, Math.min(1, angle / 0.34), view.r);
      table.zones.style.opacity = tumble ? 0 : zones;

      // 台の影。高いところほど、右下へずれて、ぼやける
      if (entrance.alpha > 0) {
        const high = at.z - FLOOR;
        const flat = Math.max(0.25, Math.abs(at.turn[8]));
        under.globalAlpha = entrance.alpha;
        stamp(under, shadow, { turn: FLAT, x: at.x + 0.02 + high * 0.1 - pose.x * 0.1, y: at.y + 0.03 + high * 0.16 - pose.y * 0.1, z: FLOOR }, 1.22 + high * 0.12, (0.62 * flat * entrance.alpha) / (1 + Math.max(0, high - 0.42) * 1.4));
      }

      if (tumble) drawTumble();
      else if (entrance.alpha > 0) drawServed(over, at);
      drawGauge(over);
      drawGuide(over);
      drawLoose(over);
      if (petals.length) drawPetals(over, dt);
    }

    clock.onFrame((dt, now) => {
      time = now / 1000;
      if (tumble) tumble.step(dt);
      else moveTable(dt);
      zones += (zonesTo - zones) * (1 - Math.exp(-9 * dt));
      view.shake *= Math.exp(-7 * dt);
      draw(dt);
    });

    // ───────── 動かす ─────────

    /** 台の外の料理をひとつ出す。x, y は画面の位置（px） */
    function add(kind, { x, y, z = 0, scale = 1, turn = 0, alpha = 1 }) {
      const item = { kind, x, y, z, scale, turn, alpha };
      loose.add(item);
      return item;
    }

    /** item を to（x, y, z, scale, turn）まで運ぶ。arc は途中で持ち上げる高さ */
    function carry(item, to, ms, { arc = 0, ease = EASE.inOut } = {}) {
      const from = { ...item };
      let turned = (to.turn ?? from.turn) - from.turn;
      turned -= Math.round(turned / TAU) * TAU; // 近い方へまわす
      return clock.tween(ms, (k) => {
        for (const key of ['x', 'y', 'scale', 'alpha']) if (key in to) item[key] = from[key] + (to[key] - from[key]) * k;
        item.z = from.z + ((to.z ?? 0) - from.z) * k + Math.sin(k * Math.PI) * arc;
        item.turn = from.turn + turned * k;
      }, ease);
    }

    /** 台に置いた衝撃。重いものほど、置いた側へ大きく揺れる */
    function thump({ kind, x, y }) {
      const { weight } = DISHES[kind];
      pose.vx += x * weight * 0.14;
      pose.vy += y * weight * 0.14;
      for (const dish of served) if (dish.x !== x || dish.y !== y) bounce(dish, 0.012 * weight * (0.6 + Math.random() * 0.6));
    }

    function bounce(dish, height) {
      clock.tween(200, (k) => { dish.hop = Math.sin(k * Math.PI) * height; }, EASE.linear);
    }

    /** 手にある料理を、台の (x, y) に置く */
    async function drop(item, { x, y }) {
      const to = onTable(tablePose(), x, y, middleOf(item.kind));
      const p = project(to.x, to.y, to.z);
      await carry(item, { x: view.x + p.x * view.r, y: view.y + p.y * view.r, z: 0, scale: 1 }, 130, { ease: EASE.in });
      loose.delete(item);
      const dish = { kind: item.kind, x, y, turn: item.turn, hop: 0 };
      served.push(dish);
      preview = null;
      thump(dish);
    }

    const screenOf = (x, y) => ({ x: view.x + x * view.r, y: view.y + y * view.r });

    return {
      view,
      resize(layout, ratio) {
        Object.assign(view, { x: layout.table.x, y: layout.table.y, r: layout.table.r, ratio });
        for (const canvas of [floor, front]) {
          canvas.width = Math.round(layout.width * ratio);
          canvas.height = Math.round(layout.height * ratio);
        }
        table.resize(view);
        dishes.setDetail(view.r * ratio);
        draw(0); // 大きさを変えると canvas は空になる。止まっている間や、このコマを描いたあとでも消えないように
      },
      add,
      carry,
      drop,
      remove: (item) => loose.delete(item),
      screenOf,
      /** 画面の位置（px）を、台の上の位置に直す */
      toTable: (x, y) => ({ x: (x - view.x) / view.r, y: (y - view.y) / view.r }),
      setPreview(dish) { preview = dish; },
      setGuide(from, to) { guide = from ? { from, to, since: time } : null; },

      /** 新しい台を、上からおろす */
      async open() {
        table.showUnder(false);
        await clock.tween(430, (k) => {
          entrance = { z: 0.9 * (1 - k), alpha: Math.min(1, k * 3) };
          table.setAlpha(entrance.alpha);
        }, EASE.in);
        view.shake = 3;
      },
      /** はじめの料理を、1品ずつならべる */
      async serve(list, onLand) {
        for (const dish of list) {
          const item = add(dish.kind, { ...screenOf(dish.x, dish.y), z: 0.9, turn: dish.turn, alpha: 0 });
          await carry(item, { x: item.x, y: item.y, z: 0, alpha: 1 }, 260, { ease: EASE.in });
          loose.delete(item);
          served.push({ ...dish, hop: 0 });
          thump(dish);
          onLand(dish.kind);
          await clock.wait(110);
        }
      },
      /** 料理ののった台を、そのまま出す（試合のはじめと、「つづきから」のとき） */
      restore(list) {
        served = list.map((dish) => ({ ...dish, hop: 0 }));
        entrance = { z: 0, alpha: 1 };
        table.setAlpha(1);
      },

      /** 渡された料理を置ける場所を色でぬる */
      showZones(state, kind) {
        const map = rules.chart(state, ZONE_CELLS);
        const risks = rules.risksOn(map, kind);
        const { size } = DISHES[kind];
        const ctx = table.zones.getContext('2d');
        const image = ctx.createImageData(ZONE_CELLS, ZONE_CELLS);
        let open = 0;
        risks.forEach((risk, i) => {
          if (Number.isNaN(risk)) return;
          open += 1;
          const [red, green, blue, alpha] = zoneColor(risk);
          // お皿のそばと、台のふちの境目を、なめらかに
          const soft = Math.min(1, 0.25 + Math.min(map.gap[i] - size, rules.reach(kind) - map.cells.far[i]) / 0.016);
          image.data.set([red, green, blue, alpha * soft], map.cells.index[i] * 4);
        });
        ctx.putImageData(image, 0, 0);
        zonesTo = 1;
        return open > 0;
      },
      hideZones() { zonesTo = 0; },

      /** 赤い所に置いたあとの、ぐらぐら。ms のあいだ、だんだん大きく揺れる */
      async teeter(ms, risk) {
        wobble = { from: time, ms: ms / 1000, power: 0.35 + risk * 0.5 };
        await clock.tween(ms, (k) => { rattle = 0.006 + 0.02 * k * k; }, EASE.linear);
      },
      /** ぐらぐらがおさまる */
      async calm() {
        const { power } = wobble;
        await clock.tween(420, (k) => {
          if (wobble) wobble.power = power * (1 - k);
          rattle = 0.02 * (1 - k);
        }, EASE.out);
        wobble = null;
        rattle = 0;
      },

      /** (x, y) の側が下がるように、手で持ち上げる。angle はラジアン */
      setHold(x, y, angle) { Object.assign(hold, { x, y, angle }); },
      letGo: () => {
        const { angle } = hold;
        return clock.tween(180, (k) => { hold.angle = angle * (1 - k); }, EASE.out);
      },

      /** ひっくり返す。dir は倒れていく向き（省くと、いま傾いている向き） */
      async flip(dir, onHit) {
        const { direction, angle } = currentLean();
        const to = dir ? Math.atan2(dir.y, dir.x) : direction;
        const next = createTumble({ dishes: served, dir: { x: Math.cos(to), y: Math.sin(to) }, angle, random: Math.random, onHit });
        tumble = Object.assign(next, { direction: to });
        wobble = null;
        rattle = zonesTo = zones = 0;
        hold.angle = 0;
        table.showUnder(true);
        view.shake = 7;
        await new Promise((resolve) => {
          const off = clock.onFrame(() => {
            if (!tumble.done) return;
            off();
            resolve();
          });
        });
      },
      /** 片づける */
      async clear() {
        await clock.tween(380, (k) => {
          entrance.alpha = 1 - k;
          table.setAlpha(entrance.alpha);
        });
        served = [];
        preview = tumble = null;
        Object.assign(pose, { x: 0, y: 0, vx: 0, vy: 0 });
        Object.assign(gauge, { x: 0, y: 0 });
      },

      /** 勝った人の色の紙ふぶき */
      celebrate(color) {
        const colors = [color, '#fff6dc', '#ffd84a', color];
        petals = Array.from({ length: 90 }, (_, i) => ({
          x: (Math.random() - 0.5) * 3.6, y: (Math.random() - 0.5) * 3, z: 0.3 + Math.random() * 1.9,
          r: 0.022 + Math.random() * 0.02, turn: Math.random() * TAU, roll: 1 + Math.random() * 3, fall: 0.5 + Math.random() * 0.5, color: colors[i % 4],
        }));
      },
      heightOf,
    };
  }

  Gaeshi.createStage = createStage;
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
