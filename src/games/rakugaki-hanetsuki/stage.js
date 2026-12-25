// 和紙の上の羽子板・飛びかう羽根・墨の円・らくがきの台の絵。ルールは知らず、進行役（flow）に言われたとおりに見せる。
(function (Hane) {
  'use strict';
  const { faces, ink, props } = Hane;
  const { SWING, SPLIT } = Hane.config;
  const { INK, RED, GOLD } = props;
  const { EASE } = globalThis.Chabudai;
  const { toLocal } = globalThis.Chabudai.seats;

  const TAU = Math.PI * 2;
  const TARGET = 52; // 打つところの輪の半径（羽子板の座標）
  const APPEAR = 850; // 輪は、羽根がとどくこれだけ前から見せる（ミリ秒）
  const SHRINK = 0.095; // 輪が1ミリ秒に縮む長さ
  const HEIGHT = { smash: 0.25, plain: 0.75, weak: 1.25, lob: 1.7 }; // 飛び方ごとの、山の高さ
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function createStage({ canvas, clock, players }) {
    const ctx = canvas.getContext('2d');
    let layout = null;
    let ratio = 1;
    let paper = null;
    let rings = [];
    let now = 0; // 秒

    const boards = players.map((player, i) => ({
      color: player.color, kind: faces.kindOf(player.color), mood: 'plain', gaze: [0, 0.15], blink: 1 + i * 0.7,
      swing: null, aim: false, marks: [], sheet: null,
    }));
    const flights = new Map(); // 羽根の番号 → { from, to, start, arrive, kind, bow, held, still }
    const stains = []; // 紙にのこる、墨のしぶき
    const circle = { hits: 0, shown: 0, number: true };
    const easel = { player: null, k: 0, angle: 0, wobble: { x: 0, y: 0, turn: 0, vx: 0, vy: 0, vturn: 0 }, tip: null, left: 1, rest: 1, seal: null };
    let effects = []; // { age, life, paint(k), under }
    let shake = 0;

    const add = (life, paint, delay = 0, under = false) => effects.push({ age: -delay, life, paint, under });
    const at = (x, y, scale, angle, paint) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(scale, scale);
      paint();
      ctx.restore();
    };
    const angleOf = (i) => (layout.pads[i].frame.angle * Math.PI) / 180;

    // ───────── 紙・円 ─────────

    function bakeStain({ x, y, seed, size }) {
      const g = paper.getContext('2d');
      g.save();
      g.setTransform(ratio, 0, 0, ratio, x * layout.width * ratio, y * layout.height * ratio);
      g.scale(size, size);
      g.globalAlpha = 0.13;
      props.paintSplat(g, seed, 1);
      g.restore();
    }

    const radius = () => Math.min(layout.circle.radius * 0.8, Math.min(layout.width, layout.height) * 0.27);

    function drawCircle(dt) {
      const { hits } = circle;
      circle.shown += (hits - circle.shown) * Math.min(1, dt * 14);
      const r = radius();
      const lap = Math.floor(circle.shown / SPLIT.every + 1e-3);
      const part = clamp(circle.shown / SPLIT.every - lap, 0, 1);
      at(layout.circle.x, layout.circle.y, 1, (layout.captionAngle * Math.PI) / 180, () => {
        ctx.globalAlpha = 0.09;
        props.drawRing(ctx, rings[0], r, 0, 1);
        if (lap > 0) {
          ctx.globalAlpha = 0.85;
          props.drawRing(ctx, rings[Math.min(lap - 1, 2)], r, 0, 1);
        }
        ctx.globalAlpha = 1;
        props.drawRing(ctx, rings[Math.min(lap, 2)], r, 0, part);
        if (hits === 0 || !circle.number) return;
        const size = r * 0.62;
        for (const side of [0, Math.PI]) {
          at(0, 0, 1, side, () => {
            props.word(ctx, String(hits), 0, r * 0.36, size, INK, '#f5ecd8', 0.12);
          });
        }
      });
    }

    // ───────── 羽子板 ─────────

    /** 顔の目が見ている方。羽子板の座標での向き */
    function gazeOf(i, x, y) {
      const { dx, dy } = toLocal({ ...layout.pads[i].board, angle: layout.pads[i].frame.angle }, x, y);
      const far = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, far / (90 * layout.unit));
      return [(dx / far) * k, (dy / far) * k];
    }

    function watch(i, dt) {
      const board = boards[i];
      let goal = [0, 0.15];
      const mine = [...flights.values()].sort((p, q) => (q.to === i) - (p.to === i) || p.arrive - q.arrive)[0];
      if (easel.player !== null && easel.tip) goal = gazeOf(i, layout.circle.x, layout.circle.y);
      else if (mine) goal = gazeOf(i, ...placeOf(mine).slice(0, 2));
      board.gaze = board.gaze.map((v, n) => v + (goal[n] - v) * Math.min(1, dt * 12));
      board.blink -= dt;
      if (board.blink < -0.13) board.blink = 1.6 + Math.random() * 3.4;
      if (board.swing) {
        board.swing.age += dt;
        if (board.swing.age > 0.3) board.swing = null;
      }
    }

    /** 顔と、ぬられた墨。いまの座標の (0, 0) が板の真ん中 */
    function drawFace(board, mood = board.mood, gaze = board.gaze) {
      faces.paintBoard(ctx, board.color);
      faces.paintFace(ctx, board.kind, { mood, gaze, blink: board.blink < 0 });
      board.sheet?.stamp(ctx);
    }

    function drawBoard(i) {
      const board = boards[i];
      const { frame, board: spot } = layout.pads[i];
      if (easel.player === i && easel.k > 0) return; // らくがきの台へ出ている
      ctx.save();
      ctx.translate(spot.x, spot.y);
      const { swing } = board;
      if (swing) { // ふった向きへ、ぐっと出てもどる
        const k = Math.sin(Math.min(1, swing.age / 0.3) ** 0.55 * Math.PI);
        ctx.translate(Math.cos(swing.angle) * 20 * k * layout.unit, Math.sin(swing.angle) * 20 * k * layout.unit);
        ctx.rotate(swing.lean * 0.26 * k);
        ctx.scale(1 + 0.05 * k, 1 + 0.05 * k);
      }
      ctx.rotate((frame.angle * Math.PI) / 180);
      ctx.scale(layout.unit, layout.unit);
      faces.boardPath(ctx, 1);
      ctx.save();
      ctx.translate(3, 6);
      faces.boardPath(ctx, 1);
      faces.paint(ctx, 'rgba(90,60,20,.28)');
      ctx.restore();
      drawFace(board);
      ctx.restore();
    }

    /** 打つ瞬間を知らせる輪。縮む速さはいつも同じで、ぴったりの瞬間に、打つところの輪と重なる */
    function drawRings() {
      for (const flight of flights.values()) {
        const left = flight.arrive - clock.now;
        if (flight.held || left > APPEAR) continue;
        const { x, y } = layout.pads[flight.to].board;
        const good = Math.abs(left) <= SWING.reach;
        const best = Math.abs(left) <= SWING.sharp;
        const size = TARGET + Math.max(-14, left * SHRINK);
        ctx.globalAlpha = clamp((APPEAR - left) / 220, 0, 1) * (players[flight.to].isBot ? 0.4 : 1);
        ctx.beginPath();
        ctx.arc(x, y, TARGET * layout.unit, 0, TAU);
        ctx.strokeStyle = 'rgba(255,255,255,.9)';
        ctx.lineWidth = 9 * layout.unit;
        ctx.stroke();
        ctx.strokeStyle = best ? RED : good ? '#f0a020' : 'rgba(64,33,15,.55)';
        ctx.lineWidth = 4.5 * layout.unit;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, size * layout.unit, 0, TAU);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 12 * layout.unit;
        ctx.stroke();
        ctx.strokeStyle = best ? RED : INK;
        ctx.lineWidth = 7 * layout.unit;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    function drawAims() {
      boards.forEach((board, i) => {
        if (!board.aim) return;
        const { board: spot, fan } = layout.pads[i];
        for (const { player, angle } of fan) {
          const far = (93 + Math.sin(now * 7) * 4) * layout.unit;
          at(spot.x + Math.cos(angle) * far, spot.y + Math.sin(angle) * far, layout.unit * 1.05, angle, () => props.paintArrow(ctx, players[player].color));
        }
      });
    }

    // ───────── 羽根 ─────────

    /** 羽根のいま。[x, y, 高さ, 向き] */
    function placeOf(flight) {
      const to = layout.pads[flight.to].board;
      if (flight.from === null) return [to.x, to.y, 0.35 + Math.sin(now * 4) * 0.06, angleOf(flight.to) - Math.PI / 2];
      if (flight.held) {
        const { x, y, high, way, since } = flight.held;
        const k = Math.min(1, (clock.now - since) / 45);
        return [mix(x, to.x, k), mix(y, to.y, k), mix(high, 0.02, k), way];
      }
      const from = layout.pads[flight.from].board;
      const k = clamp((clock.now - flight.start) / (flight.arrive - flight.start), 0, 1.25);
      const [dx, dy] = [to.x - from.x, to.y - from.y];
      const arch = 4 * k * (1 - k);
      const place = (s) => {
        const bend = 4 * s * (1 - s) * flight.bow;
        return [from.x + dx * s - dy * bend, from.y + dy * s + dx * bend];
      };
      const [x, y] = place(k);
      const [ax, ay] = place(k + 0.01);
      return [x, y, Math.max(-0.25, arch * HEIGHT[flight.kind]), Math.atan2(ay - y, ax - x)];
    }

    function drawFlight(flight) {
      const [x, y, high, way] = placeOf(flight);
      const { unit } = layout;
      if (!flight.held && flight.from !== null) { // 飛んだあとの筆のあと
        flight.trail.push([x, y - high * 16 * unit]);
        if (flight.trail.length > (flight.kind === 'smash' ? 13 : 9)) flight.trail.shift();
        ctx.lineCap = 'round';
        const [color, thick] = flight.kind === 'smash' ? ['216,52,42', 15] : flight.kind === 'lob' ? ['120,150,190', 9] : ['60,45,35', 9];
        for (let i = 1; i < flight.trail.length; i++) {
          const k = i / flight.trail.length;
          ctx.strokeStyle = `rgba(${color},${k * (flight.kind === 'smash' ? 0.6 : 0.26)})`;
          ctx.lineWidth = thick * k * unit;
          ctx.beginPath();
          ctx.moveTo(...flight.trail[i - 1]);
          ctx.lineTo(...flight.trail[i]);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 0.22;
      at(x + high * 20 * unit, y + high * 30 * unit, unit, way, () => faces.oval(ctx, -14, 0, 28, 12, '#3a2410'));
      ctx.globalAlpha = 1;
      at(x, y - high * 16 * unit, unit * (1.08 + high * 0.55), way, () => props.paintShuttle(ctx, now + flight.bow * 9));
    }

    // ───────── らくがきの台 ─────────

    /** 台の上の顔の、いまの置き場所。{ x, y, scale, angle } */
    function easelPose() {
      const k = easel.k;
      const { board, frame } = layout.pads[easel.player];
      const from = (frame.angle * Math.PI) / 180;
      const { wobble } = easel;
      return {
        x: mix(board.x, layout.circle.x, k) + wobble.x * layout.easel, y: mix(board.y, layout.circle.y, k) + wobble.y * layout.easel,
        scale: mix(layout.unit, layout.easel, k), angle: from + turn(easel.angle - from) * k + wobble.turn,
      };
    }

    function drawEasel(dt) {
      if (easel.player === null) return;
      const { wobble } = easel;
      for (const [p, v] of [['x', 'vx'], ['y', 'vy'], ['turn', 'vturn']]) { // ばねで、もとの場所へもどる
        wobble[v] += (-wobble[p] * 190 - wobble[v] * 11) * dt;
        wobble[p] += wobble[v] * dt;
      }
      ctx.fillStyle = `rgba(245,236,216,${0.72 * easel.k})`;
      ctx.fillRect(0, 0, layout.width, layout.height);
      const { x, y, scale, angle } = easelPose();
      at(x, y, scale, angle, () => {
        ctx.save();
        ctx.translate(2.4, 4.5);
        faces.boardPath(ctx, 1);
        faces.paint(ctx, 'rgba(90,60,20,.3)');
        ctx.restore();
        drawFace(boards[easel.player], boards[easel.player].mood, easel.tip ? [clamp(easel.tip.x / 40, -1, 1), clamp((easel.tip.y + 5) / 40, -1, 1)] : [0, 0.15]);
        if (easel.seal) {
          const k = easel.seal.k;
          ctx.globalAlpha = Math.min(1, k * 2);
          at(0, 61, mix(2.2, 1, Math.min(1, k)), 0, () => props.paintSeal(ctx, easel.seal.text, 9.5));
          ctx.globalAlpha = 1;
        }
        if (easel.tip) at(easel.tip.x, easel.tip.y, 0.62, 0, () => props.paintBrush(ctx));
      });
      if (easel.k < 1 || easel.seal) return;
      // 残りの時間（朱）と、残りの墨（黒）
      at(layout.circle.x, layout.circle.y, layout.easel, easel.angle, () => {
        const bar = (top, tall, k, color) => {
          for (const [w, fill, pad] of [[100, '#fff', 1.6], [100, 'rgba(64,33,15,.22)', 0], [100 * k, color, 0]]) {
            ctx.fillStyle = fill;
            ctx.fillRect(-50 - pad, top - pad, w + pad * 2, tall + pad * 2);
          }
        };
        bar(78.5, 4.2, easel.left, INK);
        bar(84.8, 1.8, easel.rest, RED);
      });
    }

    clock.onFrame((dt) => {
      if (!layout) return;
      now += dt;
      shake *= Math.exp(-dt * 13);
      for (const effect of effects) effect.age += dt;
      effects = effects.filter(({ age, life }) => age < life);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(paper, 0, 0);
      ctx.setTransform(ratio, 0, 0, ratio, Math.sin(now * 71) * shake * ratio, Math.cos(now * 83) * shake * ratio);
      drawCircle(dt);
      const run = (under) => { for (const { age, life, paint, under: u } of effects) if (u === under && age >= 0) paint(Math.min(1, age / life)); };
      run(true);
      ctx.globalAlpha = 1;
      players.forEach((_, i) => {
        watch(i, dt);
        drawBoard(i);
      });
      drawAims();
      drawRings();
      for (const flight of flights.values()) drawFlight(flight);
      run(false);
      ctx.globalAlpha = 1;
      drawEasel(dt);
    });

    // ───────── 進行役から ─────────

    /** 筆の線を、放射状に散らす */
    function burst(x, y, { count, inner, outer, width, color, life = 0.32 }) {
      for (let i = 0; i < count; i++) {
        const [a, far] = [(i / count) * TAU + Math.random() * 0.3, outer * (0.75 + Math.random() * 0.5)];
        add(life, (k) => {
          const [from, to] = [mix(inner, far, EASE.out(k)), mix(inner, far, EASE.out(Math.min(1, k * 1.7)))];
          ctx.strokeStyle = color(i);
          ctx.lineCap = 'round';
          ctx.lineWidth = width * (1 - k);
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * from, y + Math.sin(a) * from);
          ctx.lineTo(x + Math.cos(a) * to, y + Math.sin(a) * to);
          ctx.stroke();
        });
      }
    }

    const newSheet = () => ink.createSheet(clamp(layout.easel * ratio, 2.5, 6.5));
    function refreshSheet(board) {
      board.sheet?.free();
      board.sheet = board.marks.length ? newSheet() : null;
      for (const strokes of board.marks) for (const stroke of strokes) board.sheet.paint(stroke, 0);
    }

    return {
      resize(next, pixelRatio) {
        layout = next;
        ratio = pixelRatio;
        canvas.width = Math.round(layout.width * ratio);
        canvas.height = Math.round(layout.height * ratio);
        [paper, ...rings].forEach(props.release);
        paper = props.canvasOf(canvas.width, canvas.height);
        props.paintPaper(paper.getContext('2d'), canvas.width, canvas.height, ratio);
        rings = [INK, RED, GOLD].map((color, i) => props.createRing(radius() * Math.min(ratio, 1.5), color, 5 + i * 7));
        stains.forEach(bakeStain);
        boards.forEach(refreshSheet);
        for (const flight of flights.values()) flight.trail = [];
      },
      setMood(i, mood) { boards[i].mood = mood; },
      setMoods(mood) { for (const board of boards) board.mood = mood; },
      setAim(i, on) { boards[i].aim = on; },
      setHits(n) {
        if (n === 0) circle.shown = 0;
        Object.assign(circle, { hits: n, number: true });
      },
      /** 字幕を出すので、回数の数字だけを隠す */
      hideHits() { circle.number = false; },
      /** 顔の墨を、はじめからぬる。marks は [strokes, …] */
      setMarks(i, marks) {
        boards[i].marks = marks.slice();
        if (layout) refreshSheet(boards[i]);
      },

      /** サーブの前。羽根が、打つ人の羽子板の上に浮く */
      offer(id, player) { flights.set(id, { from: null, to: player, start: 0, arrive: Infinity, kind: 'plain', bow: 0, trail: [] }); },
      launch({ id, from, to, start, arrive, kind }) {
        const side = Math.random() < 0.5 ? -1 : 1;
        flights.set(id, { from, to, start, arrive, kind, bow: side * (kind === 'smash' ? 0.03 : 0.07 + Math.random() * 0.1), trail: [] });
      },
      /** 羽子板に当たった瞬間。はじく向きが決まるまで、くっついて見せる */
      hold(id) {
        const flight = flights.get(id);
        if (!flight || flight.held) return;
        const [x, y, high, way] = placeOf(flight);
        flight.held = { x, y, high, way, since: clock.now };
      },
      /** 飛んでいる羽根を、ms だけ手前にもどす */
      delay(ms) {
        for (const flight of flights.values()) {
          if (flight.held) continue;
          flight.start += ms;
          flight.arrive += ms;
          flight.trail = [];
        }
      },
      /** 羽子板をふる。angle は画面での向き */
      swing(i, angle = angleOf(i) - Math.PI / 2) {
        const side = turn(angle - (angleOf(i) - Math.PI / 2));
        boards[i].swing = { age: 0, angle, lean: clamp(side, -1, 1) };
      },
      /** 打った手ごたえ */
      spark(i, grade, kind) {
        const { x, y } = layout.pads[i].board;
        const { unit } = layout;
        if (grade === 'perfect') burst(x, y, { count: 14, inner: 40 * unit, outer: 120 * unit, width: 10 * unit, color: (n) => (n % 2 ? GOLD : '#ffd65a'), life: 0.42 });
        burst(x, y, { count: 9, inner: 34 * unit, outer: (kind === 'smash' ? 118 : 82) * unit, width: (kind === 'smash' ? 11 : 6) * unit, color: () => (kind === 'smash' ? RED : INK) });
        if (kind === 'smash') shake = 7 * unit;
      },
      /** 羽根が2つにわかれた */
      splitFlash() {
        const { x, y } = layout.circle;
        const r = radius();
        add(0.7, (k) => {
          ctx.globalAlpha = (1 - k) * 0.8;
          ctx.strokeStyle = RED;
          ctx.lineWidth = 18 * (1 - k) * layout.unit;
          ctx.beginPath();
          ctx.arc(x, y, r * (1 + EASE.out(k) * 0.5), 0, TAU);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }, 0, true);
      },
      /** 羽根が落ちて、墨がはねる。ほかの羽根は消える */
      drop(id) {
        const flight = flights.get(id);
        const [x, y, , way] = placeOf(flight);
        flights.clear();
        const { unit } = layout;
        const [fx, fy] = [x + Math.cos(way) * 12 * unit, y + Math.sin(way) * 12 * unit];
        add(1.6, (k) => at(mix(x, fx, EASE.out(k)), mix(y, fy, EASE.out(k)), unit * mix(1.05, 0.92, Math.min(1, k * 6)), way + Math.min(1, k * 5) * 0.9, () => {
          ctx.globalAlpha = clamp((1 - k) * 4, 0, 1);
          props.paintShuttle(ctx, 0);
        }));
        const stain = { x: fx / layout.width, y: fy / layout.height, seed: 1 + Math.floor(Math.random() * 1e6), size: 1.5 * unit };
        add(1.5, (k) => {
          ctx.globalAlpha = clamp((1 - k) * 2.2, 0.13, 0.94);
          at(fx, fy, stain.size, 0, () => props.paintSplat(ctx, stain.seed, EASE.out(Math.min(1, k * 9))));
        }, 0, true);
        clock.wait(1480).then(() => {
          stains.push(stain);
          bakeStain(stain);
        });
        shake = 10 * unit;
      },
      clearFlights() { flights.clear(); },

      // ───── らくがき
      /** player の顔を、by の人の方へ向けて、真ん中に大きく出す。strokes は、これから描く線の入れもの */
      async openEasel(player, by, strokes) {
        Object.assign(easel, { player, k: 0.001, angle: angleOf(by), tip: null, left: 1, rest: 1, seal: null });
        Object.assign(easel.wobble, { x: 0, y: 0, turn: 0, vx: 0, vy: 0, vturn: 0 });
        boards[player].marks.push(strokes);
        boards[player].sheet ??= newSheet();
        await clock.tween(560, (k) => { easel.k = Math.max(0.001, k); }, EASE.inOut);
      },
      async closeEasel() {
        easel.tip = null;
        await clock.tween(420, (k) => { easel.k = Math.max(0.001, 1 - k); }, EASE.inOut);
        easel.player = null;
        easel.k = 0;
      },
      /** 画面の (x, y) は、台の上の顔のどこか。板からはずれていれば null */
      toEasel(x, y) {
        if (easel.player === null || easel.k < 1) return null;
        const pose = easelPose();
        const [dx, dy] = [(x - pose.x) / pose.scale, (y - pose.y) / pose.scale];
        const [cos, sin] = [Math.cos(-pose.angle), Math.sin(-pose.angle)];
        return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
      },
      /** 顔がゆれているずれ。CPU の筆は、このずれの分だけ手元がくるう */
      get wobble() { return easel.wobble; },
      paintInk(stroke, from) { boards[easel.player].sheet.paint(stroke, from); },
      setEasel({ tip, left, rest }) { Object.assign(easel, { tip, left, rest }); },
      /** じたばた。顔が、ひと揺れする */
      squirm(power = 1) {
        const { wobble } = easel;
        const a = Math.random() * TAU;
        wobble.vx += Math.cos(a) * 130 * power;
        wobble.vy += Math.sin(a) * 90 * power;
        wobble.vturn += (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 1.3) * power;
        // ばねが強くはねすぎないように
        for (const [v, most] of [['vx', 230], ['vy', 190], ['vturn', 3.8]]) wobble[v] = clamp(wobble[v], -most, most);
      },
      async sign(text) {
        easel.tip = null;
        easel.seal = { text, k: 0 };
        await clock.tween(200, (k) => { if (easel.seal) easel.seal.k = k; }, EASE.in);
      },

      /** 紙ふぶき */
      celebrate() {
        const colors = [...players.map((p) => p.color), '#fff', '#ffd65a'];
        for (let i = 0; i < 90; i++) {
          const [x, r, spin, c] = [Math.random(), 4 + Math.random() * 6, Math.random() * 9, colors[i % colors.length]];
          add(2.6 + Math.random() * 1.8, (k) => {
            ctx.save();
            ctx.translate(x * layout.width + Math.sin(k * 9 + spin) * 26, -30 + (layout.height + 60) * k);
            ctx.rotate(spin + k * 7);
            ctx.scale(1, Math.cos(k * 16 + spin));
            ctx.fillStyle = c;
            ctx.fillRect(-r, -r * 0.6, r * 2, r * 1.2);
            ctx.restore();
          }, Math.random() * 1.6);
        }
      },
    };
  }

  Hane.createStage = createStage;
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
