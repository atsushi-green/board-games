// 海・氷・ペンギンの絵と動き。ルールは知らず、進行役（flow）に言われたとおりに見せる。
// 位置は氷の座標（ペンギンの幅が1）で持ち、描くときに画面へ写す。
(function (Penguin) {
  'use strict';
  const { LEAP } = Penguin.config;
  const { rules } = Penguin;
  const { toScreen, wayToField, toScreenAngle } = Penguin.layout;
  const { circle, ellipse, drawArrow, drawPenguin, createSprites } = Penguin.sprites;
  const { EASE } = globalThis.Chabudai;

  const TAU = Math.PI * 2;
  const SWIM = 7; // 泳ぐ速さ（毎秒）
  const TOUCH = 0.86; // 絵の大きさ。すべるときに伸びる分だけ、体より小さく描く
  const SNOW = 170; // ふぶきの雪の数

  // 氷の色。[表面, 表面のむら, ふち, 側面, 海の中, ひびの入った所, ひび]
  const ICE = {
    morning: ['#f3fbff', '#e6f4fb', '#ffffff', '#a4cfe4', 'rgba(84,160,196,.55)', '#b7dcee', '#4c93b8'],
    sunset: ['#fff6ee', '#ffe9dc', '#ffffff', '#e9b8a8', 'rgba(168,92,124,.5)', '#f6cdb9', '#b8667a'],
    night: ['#dcecfb', '#cbdff4', '#f3fbff', '#7fa4cf', 'rgba(40,74,140,.6)', '#9dbfe6', '#3c68a8'],
  };

  const blend = (from, to, k) => from + (to - from) * k;
  const scatter = (i, salt) => { // 番号から決まる、ばらばらな 0〜1 の数
    const v = Math.sin((i + 1) * salt) * 43758.5453;
    return v - Math.floor(v);
  };
  const near = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)); // いちばん近い回り方の角度
  const layer = (width, height) => Object.assign(document.createElement('canvas'), { width: Math.ceil(width), height: Math.ceil(height) });

  function createStage({ sea, canvas, clock, players }) {
    const ctx = canvas.getContext('2d');
    const water = Penguin.createSea(sea);
    const view = { shake: 0 };
    let layout = null;
    let ratio = 1;
    let sprite = null;
    let theme = 'morning';
    let now = 0;

    let floe = null;
    let ice = null;
    let turn = 1; // いまの「せーの！」の回。これより前に割れるかけらは、もうない
    let art = null; // 氷の絵 { solid, cracks, x, y }
    let half = { x: 1, y: 1, cx: 0, cy: 0 }; // 海の色の段を合わせるための、氷のおよその大きさ
    let halfGoal = half;
    let rise = 1; // 氷が海から出てくる度合い
    let cracked = 0; // ひびの見え具合

    let birds = [];
    let slide = null;
    let aims = players.map(() => null); // 見せている矢印
    let arrows = 0; // 矢印の濃さ
    let storm = 0;
    let stormGoal = 0;
    let champions = null;

    let tracks = []; // すべった跡
    let shards = []; // 割れて流れていくかけら
    let effects = []; // { age, life, delay, paint(k) }

    const field = () => layout.field;
    const px = (v) => v * field().scale;
    // 波でゆっくりゆれる
    const sway = () => ({ x: Math.sin(now * 0.7) * 0.03, y: Math.cos(now * 0.53) * 0.03 });
    function place(x, y) {
      const s = sway();
      return toScreen(field(), x + s.x, y + s.y);
    }
    const add = (life, paint, delay = 0) => effects.push({ age: -delay, life, paint });
    const homeOf = (player) => layout.pads[player].dial;
    /** その席の人がいる方（氷の上での向き） */
    function toward(player, x = 0, y = 0) {
      const from = toScreen(field(), x, y);
      const way = wayToField(field(), homeOf(player).x - from.x, homeOf(player).y - from.y);
      const far = Math.hypot(way.x, way.y) || 1;
      return { x: way.x / far, y: way.y / far };
    }

    // ───────── 氷の絵 ─────────

    function outline(c, polygon, dx = 0, dy = 0) {
      polygon.forEach(([x, y], i) => {
        const p = toScreen(field(), x, y);
        if (i) c.lineTo(p.x + dx, p.y + dy);
        else c.moveTo(p.x + dx, p.y + dy);
      });
      c.closePath();
    }
    function trace(c, ...shape) {
      c.beginPath();
      outline(c, ...shape);
    }

    /** いまある氷を描いておく。毎回描くには重いので、割れたときだけ描き直す */
    function paintIce() {
      if (!ice || !layout) return;
      const [top, spot, rim, side, deep, frail, line] = ICE[theme];
      const { center, width, height } = field();
      const pad = px(1.2);
      const [x0, y0] = [center.x - width / 2 - pad, center.y - height / 2 - pad];
      const [w, h] = [(width + pad * 2) * ratio, (height + pad * 2) * ratio];
      const solid = layer(w, h);
      const cracks = layer(w, h);
      const [c, d] = [solid.getContext('2d'), cracks.getContext('2d')];
      for (const context of [c, d]) context.setTransform(ratio, 0, 0, ratio, -x0 * ratio, -y0 * ratio);
      const alive = ice.tiles.map((_, i) => i).filter((i) => ice.breaks[i] >= turn);
      const fill = (color, grow, dx = 0, dy = 0) => {
        c.fillStyle = c.strokeStyle = color;
        c.lineJoin = 'round';
        c.lineWidth = px(grow) * 2;
        for (const i of alive) {
          trace(c, ice.tiles[i].polygon, dx, dy);
          c.fill();
          c.stroke();
        }
      };
      fill(deep, 0.1, px(0.12), px(0.36));
      fill(side, 0.07, px(0.06), px(0.17));
      fill(rim, 0.07);
      fill(top, 0.01);
      // 表面のむらと、雪だまり。側面にはかからないように、上の面だけに描く
      const random = Penguin.ice.seededRng(floe.seed + 1);
      c.save();
      c.beginPath();
      for (const i of alive) outline(c, ice.tiles[i].polygon);
      c.clip();
      for (let i = 0; i < 34; i++) {
        const p = toScreen(field(), (random() * 2 - 1) * ice.a, (random() * 2 - 1) * ice.b);
        ellipse(c, p.x, p.y, px(0.4 + random() * 1.1), px(0.2 + random() * 0.5), random() * TAU, i % 3 ? spot : rim);
      }
      c.restore();
      // かけらの境目は、うっすらと
      c.strokeStyle = side;
      c.globalAlpha = 0.32;
      c.lineWidth = Math.max(1, px(0.025));
      for (const i of alive) {
        trace(c, ice.tiles[i].polygon);
        c.stroke();
      }
      // このあと割れる所。色を変えて、ひびを入れる
      d.lineJoin = d.lineCap = 'round';
      const weak = alive.filter((i) => ice.breaks[i] === turn);
      for (const i of weak) {
        trace(d, ice.tiles[i].polygon);
        d.fillStyle = d.strokeStyle = frail;
        d.lineWidth = px(0.03);
        d.fill();
        d.stroke();
      }
      for (const i of weak) {
        const { polygon, x, y } = ice.tiles[i];
        const middle = toScreen(field(), x, y);
        d.strokeStyle = line;
        d.lineWidth = Math.max(1.4, px(0.055));
        trace(d, polygon);
        d.stroke();
        d.lineWidth = Math.max(1, px(0.04));
        d.beginPath();
        polygon.forEach(([vx, vy], n) => {
          if (n % Math.ceil(polygon.length / 5)) return;
          const end = toScreen(field(), vx, vy);
          const bend = [0.35, 0.7].map((k) => ({
            x: blend(middle.x, end.x, k) + (random() - 0.5) * px(0.26), y: blend(middle.y, end.y, k) + (random() - 0.5) * px(0.26),
          }));
          d.moveTo(middle.x, middle.y);
          for (const p of [...bend, end]) d.lineTo(p.x, p.y);
        });
        d.stroke();
      }
      art = { solid, cracks, x: x0, y: y0, width: width + pad * 2, height: height + pad * 2 };
      // 海の色の段は、のこっている氷に合わせて縮める
      let [xs, ys] = [[], []];
      for (const i of alive) for (const [x, y] of ice.tiles[i].polygon) [xs, ys] = [xs.concat(x), ys.concat(y)];
      const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      halfGoal = { x: (r - l) / 2, y: (b - t) / 2, cx: (l + r) / 2, cy: (t + b) / 2 };
    }

    // ───────── ペンギン ─────────

    /** 海で待つ場所。ねらいが決まっていれば飛びのる場所、まだなら自分の席に近い岸 */
    function swimTargets(player) {
      const aim = aims[player];
      const way = aim && rules.travel(aim);
      if (way?.distance > 0) return rules.swimmers(floe, player, way);
      const home = toward(player, ice ? rules.heart(ice, turn).x : 0, ice ? rules.heart(ice, turn).y : 0);
      return rules.swimmers(floe, player, { x: -home.x, y: -home.y });
    }

    function setFloe(next, id, immediately = false) {
      floe = next;
      ice = floe && rules.iceOf(floe);
      theme = id;
      water.setTheme(id, immediately);
      if (!floe) return;
      turn = floe.turn;
      cracked = immediately ? 1 : 0;
      slide = null;
      champions = null;
      tracks = [];
      shards = [];
      aims = players.map(() => null);
      paintIce();
      half = immediately ? halfGoal : { ...halfGoal, x: halfGoal.x * 0.6, y: halfGoal.y * 0.6 };
      birds = floe.birds.map(({ player, x, y, sea }) => {
        const home = toward(player, x, y);
        return { player, x, y, sea, angle: Math.atan2(home.y, home.x), z: 0, pose: 'stand', wake: 0, dive: 0, hidden: false, sink: 0, hop: Math.random() * 9 };
      });
      for (const player of players.keys()) for (const { index, x, y } of swimTargets(player)) Object.assign(birds[index], { x, y });
    }

    // ───────── 効果 ─────────

    function splash(x, y, size = 1) {
      const drops = Array.from({ length: 11 }, () => ({ a: Math.random() * TAU, v: 0.6 + Math.random() * 1.1, r: 0.07 + Math.random() * 0.1 }));
      add(0.95, (k) => {
        const p = place(x, y);
        ctx.lineWidth = px(0.13) * (1 - k);
        ctx.strokeStyle = `rgba(255,255,255,${(0.95 * (1 - k)).toFixed(3)})`;
        for (const [from, to] of [[0.2, 1.35], [0.05, 0.85]]) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, px(blend(from, to, EASE.out(k)) * size), 0, TAU);
          ctx.stroke();
        }
        const fly = EASE.out(k);
        for (const { a, v, r } of drops) {
          circle(ctx, p.x + Math.cos(a) * px(v * fly * size), p.y + Math.sin(a) * px(v * fly * size) - px(Math.sin(k * Math.PI) * 0.5), px(r * (1 - k * 0.8) * size), '#fff');
        }
      });
    }

    function burst(x, y, power) {
      const size = 0.34 + Math.min(0.55, power * 0.11);
      const turned = Math.random() * TAU;
      add(0.26, (k) => {
        const p = place(x, y);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(turned);
        ctx.globalAlpha = 1 - k * k;
        for (const [grow, fill] of [[1.25, '#ff8a3c'], [1, '#fff3a8']]) {
          ctx.beginPath();
          for (let i = 0; i < 16; i++) {
            const r = px(size) * grow * (i % 2 ? 0.45 : 1) * (0.5 + 0.7 * EASE.out(k));
            ctx.lineTo(Math.cos((i / 16) * TAU) * r, Math.sin((i / 16) * TAU) * r);
          }
          ctx.fillStyle = fill;
          ctx.fill();
        }
        ctx.restore();
      });
    }

    function puff(x, y, count = 6) {
      for (let i = 0; i < count; i++) {
        const [a, v, r] = [Math.random() * TAU, 0.3 + Math.random() * 0.5, 0.1 + Math.random() * 0.12];
        add(0.5, (k) => {
          const p = place(x + Math.cos(a) * v * EASE.out(k), y + Math.sin(a) * v * EASE.out(k));
          circle(ctx, p.x, p.y, px(r * (1 - k)), 'rgba(255,255,255,.9)');
        });
      }
    }

    function shake(power) { view.shake = Math.max(view.shake, power * layout.unit); }

    /** 海に落ちる。しぶきのあと、頭を出して自分の待つ場所へ泳いでいく */
    function sinkBird(i) {
      const bird = birds[i];
      bird.sea = true;
      bird.sink = 0.55;
      splash(bird.x, bird.y);
    }

    /** 点が、落ちた所から席まで飛んでいく */
    async function deliver(x, y, player, text) {
      const { color } = players[player];
      const { angle } = layout.pads[player].frame;
      await new Promise((resolve) => {
        const life = 0.72;
        add(life, (k) => {
          const from = place(x, y);
          const to = homeOf(player);
          const t = k < 0.35 ? 0 : EASE.inOut((k - 0.35) / 0.65);
          const at = { x: blend(from.x, to.x, t), y: blend(from.y, to.y, t) };
          ctx.save();
          ctx.translate(at.x, at.y);
          ctx.rotate((angle * Math.PI) / 180);
          const size = px(0.95) * Math.min(1, k * 7) * (1 + Math.sin(Math.min(1, k * 4) * Math.PI) * 0.25);
          circle(ctx, 0, 0, size * 0.62, '#fff');
          circle(ctx, 0, 0, size * 0.53, color);
          ctx.fillStyle = '#1d2745';
          ctx.font = `400 ${size * 0.6}px "Dela Gothic One", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, 0, size * 0.03);
          ctx.restore();
        });
        clock.wait(life * 1000).then(resolve);
      });
    }

    // ───────── 場面 ─────────

    /** 新しい氷がうかび上がり、ペンギンが自分の席の方から飛びのってくる */
    async function openFloe(next, id, onLand) {
      setFloe(next, id);
      const targets = birds.map(({ x, y }) => ({ x, y }));
      for (const bird of birds) bird.hidden = true;
      rise = 0;
      await clock.tween(900, (k) => { rise = k; }, EASE.out);
      await Promise.all(birds.map(async (bird, i) => {
        const home = toward(bird.player, targets[i].x, targets[i].y);
        const from = rules.leapFrom(ice, turn, { x: -home.x, y: -home.y });
        await clock.wait(i * 70);
        bird.hidden = false;
        splash(from.x, from.y, 0.6);
        await clock.tween(480, (k) => {
          bird.x = blend(from.x, targets[i].x, k);
          bird.y = blend(from.y, targets[i].y, k);
          bird.z = Math.sin(k * Math.PI) * 1.1;
          bird.pose = k < 1 ? 'up' : 'stand';
          bird.angle = Math.atan2(targets[i].y - from.y, targets[i].x - from.x);
        }, EASE.linear);
        onLand(i);
        puff(bird.x, bird.y, 4);
      }));
    }

    /** 「つづきから」。途中の氷をそのまま出す */
    function restore(next, id) {
      setFloe(next, id, true);
      rise = 1;
    }

    /** このあと割れる所に、ひびを入れる */
    async function crack() {
      turn = floe.turn;
      paintIce();
      cracked = 0;
      await clock.tween(520, (k) => { cracked = k; }, EASE.out);
    }

    /** ふぶきで矢印をかくす・もどす */
    function setStorm(on) { stormGoal = on ? 1 : 0; }

    /** ほんとうのねらいを見せる。海のペンギンは、飛びのる場所に顔を出す */
    function reveal(real) {
      aims = real.slice();
      stormGoal = 0;
      for (const player of players.keys()) {
        for (const { index, x, y } of swimTargets(player)) {
          Object.assign(birds[index], { x, y, dive: 0, sink: 0 });
          if (rules.travel(real[player]).distance > 0) splash(x, y, 0.5);
        }
      }
    }

    function launch(next) { slide = next; }

    function onHit({ x, y, power }) {
      burst(x, y, power);
      if (power > 3) shake((power - 2) * 1.6);
    }

    function onLand({ i, x, y }) {
      puff(x, y);
      birds[i].sea = false;
    }

    /** すべり終わった。ふちぎりぎりで止まったペンギンの番号を返す */
    function settle() {
      const shaky = [];
      birds.forEach((bird, i) => {
        bird.z = 0;
        if (bird.sea) return;
        bird.pose = 'stand';
        const edge = [0, 1, 2, 3, 4, 5, 6, 7].some((n) => !rules.isIce(ice, turn, bird.x + Math.cos((n / 8) * TAU) * 0.34, bird.y + Math.sin((n / 8) * TAU) * 0.34));
        if (!edge) return;
        bird.panic = 0.9;
        shaky.push(i);
      });
      slide = null;
      return shaky;
    }

    /** ひびの入った所が割れて、流れていく。falls はいっしょに落ちるペンギン */
    async function breakIce(falls) {
      const middle = rules.heart(ice, turn);
      ice.tiles.forEach((tile, i) => {
        if (ice.breaks[i] !== turn) return;
        const [dx, dy] = [tile.x - middle.x, tile.y - middle.y];
        const far = Math.hypot(dx, dy) || 1;
        shards.push({ tile, vx: (dx / far) * (0.5 + Math.random() * 0.5), vy: (dy / far) * (0.5 + Math.random() * 0.5), spin: (Math.random() - 0.5) * 0.7, age: 0 });
      });
      turn += 1;
      paintIce();
      cracked = 0;
      shake(9);
      for (const { index } of falls) sinkBird(index);
      await clock.wait(420);
    }

    /** 氷にのこったペンギンが、とびはねて喜ぶ */
    async function cheer(onHop) {
      const left = birds.filter((bird) => !bird.sea);
      await Promise.all(left.map(async (bird, i) => {
        await clock.wait(i * 130);
        onHop(bird);
        for (let n = 0; n < 3; n++) await clock.tween(260, (k) => { bird.z = Math.sin(k * Math.PI) * 0.5; bird.pose = k < 0.5 ? 'up' : 'down'; }, EASE.linear);
        bird.pose = 'stand';
      }));
    }

    /** のこった氷がしずみ、つぎの氷の場所をあける */
    async function closeFloe() {
      birds.forEach((bird, i) => { if (!bird.sea) sinkBird(i); });
      await clock.tween(700, (k) => { rise = 1 - k; }, EASE.in);
      floe = ice = art = null;
      birds = [];
    }

    /** 優勝した人のペンギンが、真ん中で大きく喜ぶ */
    function celebrate(winners) {
      champions = { list: winners.map((i) => players[i].color), age: 0 };
      const colors = [...players.map((p) => p.color), '#fff'];
      for (let i = 0; i < 90; i++) {
        const [x, r, spin, c] = [Math.random(), 4 + Math.random() * 6, Math.random() * 9, colors[i % colors.length]];
        add(2.6 + Math.random() * 1.8, (k) => {
          const y = -30 + (layout.height + 60) * k;
          ctx.save();
          ctx.translate(x * layout.width + Math.sin(k * 9 + spin) * 26, y);
          ctx.rotate(spin + k * 7);
          ctx.scale(1, Math.cos(k * 16 + spin));
          ctx.fillStyle = c;
          ctx.fillRect(-r, -r * 0.6, r * 2, r * 1.2);
          ctx.restore();
        }, Math.random() * 1.6);
      }
    }

    // ───────── 毎フレーム ─────────

    function updateBird(bird, i, dt) {
      const aim = aims[bird.player];
      const way = aim && rules.travel(aim);
      const aimed = way?.distance > 0;
      if (slide && slide.mode[i] !== rules.SEA) {
        const speed = Math.hypot(slide.vx[i], slide.vy[i]);
        bird.sea = false;
        [bird.x, bird.y] = [slide.x[i], slide.y[i]];
        const flying = slide.mode[i] === rules.AIR;
        bird.z = flying ? Math.sin(Math.min(1, (LEAP.gap + 1.6 - slide.air[i]) / LEAP.gap) * Math.PI) * 0.9 : 0;
        bird.pose = speed > 0.5 || flying ? 'slide' : 'stand';
        if (speed > 0.3) bird.angle += (near(bird.angle, Math.atan2(slide.vy[i], slide.vx[i])) - bird.angle) * Math.min(1, dt * 16);
        if (!flying && speed > 0.7 && (!bird.track || Math.hypot(bird.x - bird.track.x, bird.y - bird.track.y) > 0.22)) {
          if (bird.track) tracks.push({ x1: bird.track.x, y1: bird.track.y, x2: bird.x, y2: bird.y, age: 0 });
          bird.track = { x: bird.x, y: bird.y };
        }
        return;
      }
      bird.track = null;
      if (bird.panic > 0) {
        bird.panic -= dt;
        bird.pose = bird.panic <= 0 ? 'stand' : Math.floor(bird.panic * 11) % 2 ? 'up' : 'down';
      }
      if (bird.sea) {
        bird.sink = Math.max(0, bird.sink - dt);
        bird.dive += ((storm > 0.3 && stormGoal ? 1 : 0) - bird.dive) * Math.min(1, dt * 7);
        return;
      }
      // ねらいの方を向く。ふぶきの間は、向きで本音がばれないように動かさない
      if (stormGoal || bird.z > 0) return;
      const home = aimed ? way : toward(bird.player, bird.x, bird.y);
      const idle = aimed ? 0 : Math.sin(now * 0.9 + bird.hop) * 0.35;
      bird.angle += (near(bird.angle, Math.atan2(home.y, home.x) + idle) - bird.angle) * Math.min(1, dt * 9);
    }

    function updateSwimmers(dt) {
      if (!floe || slide || stormGoal) return;
      for (const player of players.keys()) {
        for (const { index, x, y } of swimTargets(player)) {
          const bird = birds[index];
          if (!bird?.sea || bird.sink > 0) continue;
          const [dx, dy] = [x - bird.x, y - bird.y];
          const far = Math.hypot(dx, dy);
          const move = Math.min(far, SWIM * dt);
          if (far > 1e-3) {
            bird.x += (dx / far) * move;
            bird.y += (dy / far) * move;
          }
          const aim = aims[player] && rules.travel(aims[player]);
          const face = far > 0.25 ? { x: dx, y: dy } : aim?.distance > 0 ? aim : toward(player, -bird.x, -bird.y);
          bird.angle += (near(bird.angle, Math.atan2(face.y, face.x)) - bird.angle) * Math.min(1, dt * 10);
        }
      }
    }

    function drawSprite(bird, pose, x, y, size, alpha = 1) {
      const { canvas: image, reach } = sprite(players[bird.player].color, pose);
      const r = px(reach * size);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(toScreenAngle(field(), bird.angle));
      ctx.drawImage(image, -r, -r, r * 2, r * 2);
      ctx.restore();
    }

    function drawSwimmer(bird) {
      const p = place(bird.x, bird.y);
      if (bird.sink > 0) { // しずんでいく
        const k = bird.sink / 0.55;
        drawSprite(bird, Math.floor(bird.sink * 14) % 2 ? 'up' : 'down', p.x, p.y, TOUCH * (0.55 + 0.45 * k), k);
        return;
      }
      const show = 1 - bird.dive;
      const beat = (now * 0.8 + bird.hop) % 1;
      ctx.lineWidth = px(0.06);
      ctx.strokeStyle = `rgba(255,255,255,${(0.7 * (1 - beat) * (0.35 + 0.65 * show)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, px(0.36 + beat * 0.4), 0, TAU);
      ctx.stroke();
      if (show > 0.02) drawSprite(bird, 'swim', p.x, p.y + Math.sin(now * 3 + bird.hop) * px(0.03), TOUCH * 0.9 * (0.7 + 0.3 * show), show);
    }

    function drawBird(bird) {
      if (bird.hidden) return;
      const p = place(bird.x, bird.y);
      const lift = px(bird.z * 0.62);
      ctx.globalAlpha = 1;
      ellipse(ctx, p.x + px(0.07) + lift * 0.35, p.y + px(0.13) + lift * 0.5, px(0.46), px(0.43), 0, `rgba(30,60,100,${(0.26 / (1 + bird.z)).toFixed(3)})`);
      drawSprite(bird, bird.pose, p.x, p.y - lift, TOUCH * (1 + bird.z * 0.22));
    }

    function drawArrows() {
      if (arrows < 0.02 || !floe) return;
      ctx.globalAlpha = arrows;
      players.forEach(({ color }, player) => {
        const aim = aims[player];
        const way = aim && rules.travel(aim);
        if (!(way?.distance > 0)) return;
        const angle = toScreenAngle(field(), Math.atan2(way.y, way.x));
        birds.forEach((bird) => {
          if (bird.player !== player || bird.sink > 0) return;
          const length = bird.sea ? LEAP.gap + Math.min(LEAP.most, Math.max(LEAP.least, way.distance)) : way.distance;
          const p = place(bird.x, bird.y);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(angle);
          drawArrow(ctx, { length: px(length), color, unit: px(1), safe: rules.isIce(ice, turn + 1, bird.x + way.x * length, bird.y + way.y * length) });
          ctx.restore();
        });
      });
      ctx.globalAlpha = 1;
    }

    function drawShards() {
      const [top, , rim, side] = ICE[theme];
      for (const { tile, vx, vy, spin, age } of shards) {
        const k = Math.min(1, age / 1.7);
        const go = age * (1 - k * 0.4);
        const [cos, sin] = [Math.cos(spin * age), Math.sin(spin * age)];
        const size = 1 - k * 0.45;
        const polygon = tile.polygon.map(([x, y]) => {
          const [dx, dy] = [(x - tile.x) * size, (y - tile.y) * size];
          return [tile.x + vx * go + dx * cos - dy * sin, tile.y + vy * go + dx * sin + dy * cos];
        });
        ctx.globalAlpha = 1 - k * k;
        trace(ctx, polygon, px(0.05), px(0.14) * (1 - k));
        ctx.fillStyle = side;
        ctx.fill();
        trace(ctx, polygon);
        ctx.fillStyle = top;
        ctx.fill();
        ctx.lineWidth = px(0.05);
        ctx.strokeStyle = rim;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    function drawTracks() {
      ctx.lineCap = 'butt'; // 重なった所が濃くならないように、角ばった端でつなぐ
      ctx.lineWidth = px(0.42);
      for (const { x1, y1, x2, y2, age } of tracks) {
        if (!rules.isIce(ice, turn, x2, y2)) continue;
        const [p, q] = [place(x1, y1), place(x2, y2)];
        ctx.strokeStyle = `rgba(120,175,210,${(0.24 * (1 - age / 3)).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
    }

    function drawStorm() {
      if (storm < 0.02) return;
      const { width, height } = layout;
      ctx.fillStyle = `rgba(116,154,192,${(0.52 * storm).toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.lineCap = 'round';
      for (let i = 0; i < SNOW * storm; i++) {
        // 位置は番号と時刻だけから決まる。画面のはしに出たら、反対側から戻ってくる
        const [a, b, c] = [scatter(i, 12.9898), scatter(i, 78.233), scatter(i, 39.425)];
        const speed = 0.75 + b * 0.9;
        const x = (((a * 1.4 - now * speed) % 1.4) + 1.4) % 1.4 - 0.2;
        const y = (((c * 1.4 + now * speed * 0.42) % 1.4) + 1.4) % 1.4 - 0.2;
        const long = (0.014 + b * 0.03) * width;
        ctx.strokeStyle = `rgba(255,255,255,${(0.35 + 0.6 * b).toFixed(2)})`;
        ctx.lineWidth = (1.6 + c * 3.4) * layout.unit;
        ctx.beginPath();
        ctx.moveTo(x * width, y * height);
        ctx.lineTo(x * width + long, y * height - long * 0.42 * (height / width));
        ctx.stroke();
      }
    }

    function drawChampions(dt) {
      champions.age += dt;
      const { list, age } = champions;
      const { center } = field();
      const size = Math.min(field().width, field().height) * Math.min(0.42, 0.8 / list.length) * EASE.back(Math.min(1, age / 0.5));
      const turned = (layout.captionAngle * Math.PI) / 180;
      ctx.save();
      ctx.translate(center.x, center.y);
      ctx.rotate(turned);
      ellipse(ctx, size * 0.05, size * 0.14, size * (0.62 + (list.length - 1) * 0.5), size * 0.66, 0, 'rgba(20,40,90,.35)');
      ellipse(ctx, 0, 0, size * (0.62 + (list.length - 1) * 0.5), size * 0.66, 0, '#eef8ff');
      list.forEach((color, i) => {
        const hop = Math.abs(Math.sin(age * 5 + i * 0.7));
        ctx.save();
        ctx.translate((i - (list.length - 1) / 2) * size * 0.98, -hop * size * 0.07);
        ctx.rotate(Math.sin(age * 2.4 + i) * 0.35 + Math.PI / 2);
        ctx.scale((size / 100) * (0.8 + hop * 0.08), (size / 100) * (0.8 + hop * 0.08));
        drawPenguin(ctx, { color, pose: hop > 0.5 ? 'up' : 'down' });
        ctx.restore();
      });
      ctx.restore();
    }

    function draw(dt) {
      const middle = place(half.cx, half.cy);
      const turnedHalf = field().portrait ? { x: half.y, y: half.x } : half;
      water.draw({ dt, time: now, center: middle, half: { x: px(turnedHalf.x * (0.7 + 0.3 * rise)), y: px(turnedHalf.y * (0.7 + 0.3 * rise)) }, unit: px(1) });
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, layout.width, layout.height);
      birds.forEach((bird) => { if (bird.sea && !bird.hidden) drawSwimmer(bird); });
      drawShards();
      if (art && rise > 0.01) {
        const s = place(0, 0);
        const { center } = field();
        const size = 0.86 + 0.14 * rise;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.scale(size, size);
        ctx.translate(-center.x, -center.y);
        ctx.globalAlpha = Math.min(1, rise * 1.4);
        ctx.drawImage(art.solid, art.x, art.y, art.width, art.height);
        if (cracked > 0.01) {
          ctx.globalAlpha = cracked;
          ctx.drawImage(art.cracks, art.x, art.y, art.width, art.height);
        }
        ctx.restore();
        ctx.globalAlpha = 1;
        drawTracks();
      }
      drawArrows();
      const standing = birds.filter((bird) => !bird.sea).sort((p, q) => p.z - q.z);
      standing.forEach(drawBird);
      if (champions) drawChampions(dt);
      for (const effect of effects) if (effect.age >= 0) effect.paint(Math.min(1, effect.age / effect.life));
      ctx.globalAlpha = 1;
      drawStorm();
    }

    clock.onFrame((dt) => {
      if (!layout) return;
      now += dt;
      storm += (stormGoal - storm) * Math.min(1, dt * 7);
      arrows += ((stormGoal || slide ? 0 : 1) - arrows) * Math.min(1, dt * 12);
      view.shake *= Math.exp(-dt * 7);
      const k = 1 - Math.exp(-dt * 3);
      half = { x: blend(half.x, halfGoal.x, k), y: blend(half.y, halfGoal.y, k), cx: blend(half.cx, halfGoal.cx, k), cy: blend(half.cy, halfGoal.cy, k) };
      birds.forEach((bird, i) => updateBird(bird, i, dt));
      updateSwimmers(dt);
      for (const list of [tracks, shards, effects]) for (const item of list) item.age += dt;
      tracks = tracks.filter(({ age }) => age < 3);
      shards = shards.filter(({ age }) => age < 1.7);
      effects = effects.filter(({ age, life }) => age < life);
      draw(dt);
    });

    return {
      view,
      resize(next, pixelRatio) {
        layout = next;
        ratio = pixelRatio;
        canvas.width = Math.round(layout.width * ratio);
        canvas.height = Math.round(layout.height * ratio);
        water.resize(layout.width, layout.height, ratio);
        sprite = createSprites(px(1) * ratio * 1.15);
        paintIce();
      },
      dispose: water.dispose,
      setTheme: (id) => water.setTheme(id, true),
      setAims(next) { aims = next; },
      openFloe, restore, crack, setStorm, reveal, launch, onHit, onLand, settle, breakIce, cheer, closeFloe, celebrate, deliver, splash,
      /** すべっている途中で、海に落ちた */
      onFall({ i }) { sinkBird(i); },
    };
  }

  Penguin.createStage = createStage;
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
