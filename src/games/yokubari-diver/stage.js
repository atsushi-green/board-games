// 舞台。穴の中のダイバー・宝・怪物を動かして描く。ルールは知らず、進行役（flow.js）に
// 言われた演出を再生して、終わったら Promise で知らせるだけ。
// 位置はすべて「穴の中心からの角度と、穴の半径に対する比」で持つので、画面の大きさに依らない。
(function (Diver) {
  'use strict';
  const { EASE } = globalThis.Chabudai;
  const { TEMPO } = Diver.config;
  const {
    drawDiver, drawGem, drawPearl, drawMonster, drawSparkle, tentacle, circle, poly, GEM_COLORS, GOLD,
  } = Diver.sprites;

  const TAU = Math.PI * 2;
  const GOLDEN = 2.39996; // ひまわりの種の並び。何個でも均等に円く並ぶ
  const MAX_SPRITES = 60; // 一度に並べる宝石の上限（これを超えるほど深い回は、数字だけで示す）
  const lerp = (a, b, k) => a + (b - a) * k;
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  function createStage({ canvas, water, clock, players }) {
    const ctx = canvas.getContext('2d');
    const view = { depth: 0, dim: 0, alarm: 0, shake: 0, veil: 0, flash: 0, countdown: null };
    const divers = players.map((player, i) => ({
      player, out: 0, scale: 1, spin: 0, mood: 'calm', bag: 0, seed: i * 1.7, spot: null,
    }));
    let layout = null;
    let ratio = 1;
    let k = 1; // 絵の拡大率
    let now = 0;

    let cluster = []; // 真ん中に出た宝石（まだだれのものでもない）
    const flying = new Set();
    const leftover = []; // 海に残った宝石。穴のふちに漂う
    const pearls = [];
    const shadows = [];
    let attack = null; // 襲撃の絵。(ctx) => void
    const bubbles = [];
    const sparks = [];
    const ripples = [];
    const confetti = [];
    const plankton = Array.from({ length: 46 }, (_, i) => ({ a: i * GOLDEN, z: (i / 46) * 8, size: 1 + (i % 3) }));

    // ── 位置 ──
    const at = (angle, radius) => ({
      x: layout.hole.x + Math.cos(angle) * radius * layout.hole.r,
      y: layout.hole.y + Math.sin(angle) * radius * layout.hole.r,
    });
    const homeAngle = (i) => Math.atan2(layout.pads[i].float.y - layout.hole.y, layout.pads[i].float.x - layout.hole.x);
    /** 段の深さの差から、上から見たときの半径（water.js の段の広がり方と合わせてある） */
    const radiusAt = (z) => 1 / (1 + 0.2 * z + 0.03 * z * z);

    function diverPosition(i) {
      const d = divers[i];
      if (d.spot) return d.spot;
      const home = layout.pads[i].float;
      const dock = at(homeAngle(i), layout.pads[i].dock);
      const bob = d.out * 6 * k;
      return {
        x: lerp(home.x, dock.x, d.out) + Math.cos(now * 1.3 + d.seed) * bob,
        y: lerp(home.y, dock.y, d.out) + Math.sin(now * 1.7 + d.seed * 2) * bob,
      };
    }
    /** 残り宝の置き場所のうち、空いているいちばん若い番号 */
    function freeSlot() {
      const used = new Set([...leftover, ...flying].map((gem) => gem.slot));
      let slot = 0;
      while (used.has(slot)) slot += 1;
      return slot;
    }
    const leftoverSpot = (j) => at(j * GOLDEN + 0.6, 0.83 + 0.05 * (j % 3));
    const pearlSpot = (j) => at(-Math.PI / 2 + j * 2.2, 0.78);
    const diverSize = () => 1.08 * k;

    // ── 小さな飾り ──
    function bubble(x, y, spread = 1) {
      if (bubbles.length > 90) return;
      const angle = Math.atan2(y - layout.hole.y, x - layout.hole.x) + (Math.random() - 0.5) * 1.2;
      bubbles.push({ x, y, angle, r: (2 + Math.random() * 5) * k, speed: (30 + Math.random() * 60) * k * spread, life: 1 });
    }
    function burst(x, y, count, colors = ['#fff', '#ffe98a']) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU;
        sparks.push({ x, y, vx: Math.cos(a) * (60 + Math.random() * 180) * k, vy: Math.sin(a) * (60 + Math.random() * 180) * k, r: (5 + Math.random() * 8) * k, life: 1, color: colors[i % colors.length] });
      }
    }
    function ripple(x, y, size = 1) {
      ripples.push({ x, y, size, life: 1 });
    }

    // ── 動かす道具 ──
    const newGem = (x, y, golden, i) => ({
      x, y, size: 26 * k, twinkle: 0, alpha: 1, color: golden ? GOLD : GEM_COLORS[i % GEM_COLORS.length], phase: i * 0.9,
    });

    /** item を to()（毎フレーム聞きなおす行き先）へ、弧を描いて飛ばす */
    async function fly(item, to, { delay = 0, ms = 430, bend = 0.22, size = item.size } = {}) {
      if (delay > 0) await clock.wait(delay);
      const from = { x: item.x, y: item.y, size: item.size };
      await clock.tween(ms, (t) => {
        const goal = to();
        const mx = (from.x + goal.x) / 2 + (goal.y - from.y) * bend;
        const my = (from.y + goal.y) / 2 - (goal.x - from.x) * bend;
        item.x = (1 - t) ** 2 * from.x + 2 * (1 - t) * t * mx + t * t * goal.x;
        item.y = (1 - t) ** 2 * from.y + 2 * (1 - t) * t * my + t * t * goal.y;
        item.size = lerp(from.size, size, t);
      }, EASE.inOut);
    }

    const moveDiver = (i, out, ms, ease = EASE.inOut) => {
      const from = divers[i].out;
      return clock.tween(ms, (t) => { divers[i].out = lerp(from, out, t); }, ease);
    };

    function shake(power, ms) {
      if (calm) return Promise.resolve();
      return clock.tween(ms, (t) => { view.shake = power * (1 - t); }, EASE.linear);
    }
    function flash(ms) {
      if (calm) return;
      clock.tween(ms, (t) => { view.flash = 1 - t; }, EASE.out);
    }

    // ───────────────────── 演出 ─────────────────────

    function reset() {
      cluster = [];
      flying.clear();
      leftover.length = pearls.length = shadows.length = 0;
      attack = null;
      view.alarm = view.veil = 0;
      for (const d of divers) Object.assign(d, { bag: 0, mood: 'calm', spin: 0, spot: null, scale: 1 });
    }

    /** 海面へ戻る（次の潜水の前） */
    const toSurface = () => {
      const from = view.depth;
      return clock.tween(Math.min(1100, 300 + from * 90), (t) => { view.depth = lerp(from, 0, t); }, EASE.inOut);
    };

    /** 浮き輪から穴へ飛び込む */
    async function jumpIn(who, onSplash) {
      await Promise.all(who.map(async (i, order) => {
        await clock.wait(order * 90);
        await clock.tween(520, (t) => {
          divers[i].out = t;
          divers[i].scale = 1 + Math.sin(t * Math.PI) * 0.5;
        }, EASE.inOut);
        const { x, y } = diverPosition(i);
        ripple(x, y, 1.4);
        for (let b = 0; b < 7; b++) bubble(x, y, 1.6);
        onSplash?.(order);
      }));
    }

    async function descend() {
      const from = Math.round(view.depth);
      for (const i of divers.keys()) {
        if (divers[i].out > 0.5) for (let b = 0; b < 4; b++) bubble(diverPosition(i).x, diverPosition(i).y, 2.4);
      }
      await clock.tween(TEMPO.descend, (t) => { view.depth = from + t; }, EASE.inOut);
    }

    /** 真ん中の闇から宝石がわいて出る */
    async function showTreasure(amount, golden) {
      const count = Math.min(amount, MAX_SPRITES);
      const spread = Math.min(25 * k, (0.33 * layout.hole.r) / Math.sqrt(count));
      cluster = Array.from({ length: count }, (_, i) => {
        const r = spread * Math.sqrt(i + 0.4);
        return Object.assign(newGem(layout.hole.x, layout.hole.y, golden, i), {
          tx: layout.hole.x + Math.cos(i * GOLDEN) * r, ty: layout.hole.y + Math.sin(i * GOLDEN) * r, delay: (i / count) * 0.45,
        });
      });
      burst(layout.hole.x, layout.hole.y, 10);
      await clock.tween(TEMPO.reveal * 0.62, (t) => {
        for (const gem of cluster) {
          const own = EASE.back(Math.max(0, Math.min(1, (t - gem.delay) / 0.55)));
          gem.x = lerp(layout.hole.x, gem.tx, own);
          gem.y = lerp(layout.hole.y, gem.ty, own);
          gem.size = 26 * k * Math.max(0, own);
        }
      }, EASE.linear);
      await clock.wait(TEMPO.reveal * 0.38);
    }

    /** 1個ずつ配る。onArrive(だれ, 何個ぶん) は届くたびに呼ばれる */
    async function split(who, share, rest, onArrive) {
      const gems = cluster;
      cluster = [];
      const shown = gems.length;
      const total = share * who.length + rest;
      const perPerson = Math.round((share / total) * shown);
      const step = Math.min(26, 430 / Math.max(1, shown));
      const received = who.map(() => 0);
      const jobs = [];
      let index = 0;
      for (let round = 0; round < perPerson; round++) {
        who.forEach((i, w) => {
          const gem = gems[index];
          if (!gem) return;
          flying.add(gem);
          jobs.push(fly(gem, () => diverPosition(i), { delay: index * step, size: 14 * k }).then(() => {
            flying.delete(gem);
            received[w] += 1;
            const value = Math.round((share * received[w]) / perPerson);
            divers[i].bag = value + (divers[i].before ?? 0);
            onArrive(i, value, round === perPerson - 1);
          }));
          index += 1;
        });
      }
      for (const gem of gems.slice(index)) {
        gem.slot = freeSlot();
        flying.add(gem);
        jobs.push(fly(gem, () => leftoverSpot(gem.slot), { delay: index * step, ms: 620, bend: -0.3, size: 21 * k }).then(() => {
          flying.delete(gem);
          leftover.push(gem);
        }));
      }
      for (const i of who) divers[i].mood = share > 0 ? 'happy' : 'calm';
      await Promise.all([...jobs, clock.wait(TEMPO.split)]);
    }

    async function showPearl() {
      const pearl = { x: layout.hole.x, y: layout.hole.y, scale: 0.1, slot: pearls.length };
      pearls.push(pearl);
      burst(pearl.x, pearl.y, 18, ['#fff', '#ffb9d0', '#bfe9ff']);
      await clock.tween(700, (t) => { pearl.scale = 0.1 + 2.1 * t; }, EASE.back);
      await clock.wait(900);
      const spot = pearlSpot(pearl.slot);
      await clock.tween(560, (t) => {
        pearl.x = lerp(layout.hole.x, spot.x, t);
        pearl.y = lerp(layout.hole.y, spot.y, t);
        pearl.scale = lerp(2.2, 1, t);
      });
      pearl.settled = true;
    }

    /** 1回目の遭遇。字幕に顔が隠れない向きで姿を見せてから、影になって穴の中を回りはじめる */
    async function showShadow(id) {
      const shadow = { id, angle: shadows.length * 2.1 + 0.4, turn: 0, radius: 0, scale: 0.15, dim: 0.9, alpha: 0, speed: 0.34 + shadows.length * 0.06 };
      const big = id === 'moray' ? 1.05 : 1.35;
      shadows.push(shadow);
      divers.forEach((d) => { if (d.out > 0.5) d.mood = 'worry'; });
      clock.tween(900, (t) => { view.alarm = 0.3 * Math.sin(t * Math.PI); }, EASE.linear);
      await clock.tween(950, (t) => {
        shadow.alpha = Math.min(1, t * 3);
        shadow.scale = lerp(0.15, big, t);
        shadow.dim = lerp(0.9, 0, t);
        shadow.radius = 0.05 * t;
      }, EASE.out);
      await clock.wait(500);
      const orbit = 0.33 + (shadows.length % 3) * 0.09;
      await clock.tween(600, (t) => {
        shadow.scale = lerp(big, 0.52, t);
        shadow.turn = t;
        shadow.dim = lerp(0, 0.62, t);
        shadow.radius = lerp(0.05, orbit, t);
      });
    }

    /** 浮上。残った宝を拾いながら浮き輪へ戻る */
    async function surface(surfaced, { share, pearls: pearlCount, solo }, onLand) {
      const total = shownLeftover(share * surfaced.length);
      const picks = leftover.splice(0, total);
      const takenPearls = pearlCount > 0 ? pearls.splice(0) : [];
      const jobs = surfaced.map(async (i, order) => {
        divers[i].mood = 'happy';
        const mine = picks.filter((_, j) => j % surfaced.length === order);
        for (const [j, gem] of mine.entries()) {
          flying.add(gem);
          fly(gem, () => diverPosition(i), { delay: 60 + j * 35, ms: 460, size: 12 * k }).then(() => flying.delete(gem));
        }
        for (const [j, pearl] of takenPearls.entries()) {
          pearl.settled = false;
          pearls.push(pearl);
          fly(Object.assign(pearl, { size: 1 }), () => diverPosition(i), { delay: 120 + j * 120, ms: 620 })
            .then(() => { pearls.splice(pearls.indexOf(pearl), 1); });
        }
        for (let b = 0; b < 5; b++) bubble(diverPosition(i).x, diverPosition(i).y, 2);
        await clock.wait(160 + Math.min(360, mine.length * 35));
        await clock.tween(560, (t) => {
          divers[i].out = 1 - t;
          divers[i].scale = 1 + Math.sin(t * Math.PI) * 0.45;
        }, EASE.inOut);
        const { x, y } = diverPosition(i);
        ripple(x, y, 1.6);
        burst(x, y, solo ? 22 : 8);
        divers[i].bag = 0;
        onLand(i);
      });
      await Promise.all([...jobs, clock.wait(TEMPO.surface)]);
    }
    const shownLeftover = (count) => Math.min(leftover.length, count);

    async function throwBait(who, onSplash) {
      await Promise.all(who.map(async (i, order) => {
        const from = layout.pads[i].float;
        const bait = { bait: true, x: from.x, y: from.y, size: 1, phase: order };
        flying.add(bait);
        await fly(bait, () => ({ x: layout.hole.x + (order - (who.length - 1) / 2) * 40 * k, y: layout.hole.y }), { delay: order * 160, ms: 620, bend: 0.35, size: 0.55 });
        flying.delete(bait);
        ripple(layout.hole.x, layout.hole.y, 2.4);
        for (let b = 0; b < 9; b++) bubble(layout.hole.x, layout.hole.y, 1.5);
        onSplash(i);
      }));
    }

    // ── 襲撃 ──

    /** 穴のふちから牙が閉じてくる。t は 0＝全開、1＝かみ合う */
    function jaws(t, { teeth, gum, lip, length, needle }) {
      const { x, y, r } = layout.hole;
      const inner = r * lerp(1.02, 0.6, t);
      ctx.fillStyle = gum;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.02, 0, TAU);
      ctx.arc(x, y, inner, 0, TAU, true);
      ctx.fill();
      ctx.strokeStyle = lip;
      ctx.lineWidth = 12 * k;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.99, 0, TAU);
      ctx.stroke();
      for (let i = 0; i < teeth; i++) {
        const a = ((i + 0.5) / teeth) * TAU;
        const half = (Math.PI / teeth) * (needle ? 0.62 : 0.96);
        const reach = length * (needle ? 0.72 + 0.28 * Math.sin(i * 2.7) ** 2 : 1 - 0.14 * (i % 2)) * lerp(0.35, 1, t);
        const p = (angle, radius) => [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
        const tip = p(a, inner - r * reach);
        poly(ctx, [p(a - half, inner + 4), tip, p(a, inner + 4)], '#fffaf0');
        poly(ctx, [p(a, inner + 4), tip, p(a + half, inner + 4)], '#d9cdb8');
      }
    }

    function lightning(from, to, seed) {
      const steps = 9;
      const nx = -(to.y - from.y);
      const ny = to.x - from.x;
      for (const [width, color] of [[11, 'rgba(120,220,255,.45)'], [4, '#fff']]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * k;
        ctx.lineJoin = 'miter';
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const jag = i === 0 || i === steps ? 0 : Math.sin(seed * 91.7 + i * 57.3) * 0.13;
          ctx[i ? 'lineTo' : 'moveTo'](lerp(from.x, to.x, t) + nx * jag, lerp(from.y, to.y, t) + ny * jag);
        }
        ctx.stroke();
      }
    }

    const monsterAt = (id, x, y, scale, angle = 0, dim = 0) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(scale, scale);
      drawMonster(ctx, id, now, dim);
      ctx.restore();
    };

    // 怪物ごとの「かかってくる絵」。rush＝迫る 0→1、hit＝かみつく 0→1（引くときは 1→0）
    const ATTACKS = {
      shark: (rush, hit) => {
        if (hit === 0) {
          const a = rush * TAU * 1.5;
          const p = at(a, 0.52);
          monsterAt('shark', p.x, p.y, (0.5 + rush * 1.1) * k, a + Math.PI / 2);
        } else jaws(hit, { teeth: 24, gum: '#7d1836', lip: '#4f7f94', length: 0.5 });
      },
      angler: (rush, hit) => {
        if (hit === 0) monsterAt('angler', layout.hole.x - 60 * k * rush, layout.hole.y + 30 * k * rush, (0.4 + rush * 1.5) * k, 0, 1 - rush);
        else jaws(hit, { teeth: 34, gum: '#2c0f2e', lip: '#6d3f7c', length: 0.56, needle: true });
      },
      octopus: (rush, hit) => {
        const reach = hit === 0 ? rush * 0.35 : lerp(0.35, 1, hit);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + 0.2;
          tentacle(ctx, {
            x: layout.hole.x, y: layout.hole.y, angle: a + Math.sin(now * 5 + i) * 0.12, length: layout.hole.r * 1.42 * reach,
            width: 40 * k, curl: Math.sin(now * 3 + i * 1.9) * 1.3, fill: i % 2 ? '#b23a5e' : '#9c2f52', sucker: '#f0a0b4',
          });
        }
        const s = (0.5 + rush * 1.15) * k;
        circle(ctx, layout.hole.x, layout.hole.y, 62 * s, '#8f294b');
        circle(ctx, layout.hole.x - 3 * s, layout.hole.y - 4 * s, 57 * s, '#c9476b');
        for (const side of [-1, 1]) {
          circle(ctx, layout.hole.x + side * 24 * s, layout.hole.y, 17 * s, '#ffe9a8');
          circle(ctx, layout.hole.x + side * 24 * s, layout.hole.y, 7 * s, '#030a18');
        }
      },
      moray: (rush, hit, victims) => {
        victims.forEach((i) => {
          const a = homeAngle(i);
          const head = hit === 0 ? rush * 0.3 : lerp(0.3, layout.pads[i].dock + 0.1, hit);
          const s = 1.5 * k;
          const p = at(a, head - (150 * s) / layout.hole.r);
          monsterAt('moray', p.x, p.y, s, a);
        });
        circle(ctx, layout.hole.x, layout.hole.y, 58 * k, '#02060f');
      },
      jelly: (rush, hit, victims) => {
        if (hit > 0) victims.forEach((i) => lightning(layout.hole, diverPosition(i), Math.floor(now * 14) + i));
        monsterAt('jelly', layout.hole.x, layout.hole.y, (0.5 + rush * 1.1 + hit * 0.25) * k, now * 0.6);
      },
    };

    async function attackBy(id, victims, { onHit }) {
      for (const i of victims) divers[i].mood = 'shock';
      const pose = { rush: 0, hit: 0 };
      // しんと暗くなって……
      await clock.tween(480, (t) => {
        view.veil = 0.72 * t;
        for (const s of shadows) s.alpha = Math.min(s.alpha, 1 - t);
      });
      shadows.length = 0;
      attack = () => ATTACKS[id](pose.rush, pose.hit, victims);
      await clock.tween(620, (t) => { pose.rush = t; view.alarm = 0.7 * t; }, EASE.in);
      // ガブッ
      flash(260);
      shake(17, 520);
      onHit();
      await clock.tween(130, (t) => { pose.hit = t; }, EASE.in);
      for (const i of victims) {
        const d = divers[i];
        const { x, y } = diverPosition(i);
        d.mood = 'dizzy';
        for (let g = 0; g < Math.min(14, d.bag); g++) {
          const gem = newGem(x, y, false, g);
          flying.add(gem);
          const a = Math.random() * TAU;
          const out = { x: x + Math.cos(a) * 90 * k, y: y + Math.sin(a) * 90 * k };
          fly(gem, () => out, { ms: 420, bend: 0 })
            .then(() => fly(gem, () => layout.hole, { ms: 800, bend: 0.4, size: 2 }))
            .then(() => flying.delete(gem));
        }
        d.bag = 0;
      }
      await clock.wait(560);
      await clock.tween(420, (t) => {
        pose.hit = 1 - t;
        pose.rush = 1 - t;
        view.alarm = 0.7 * (1 - t);
        view.veil = 0.72 * (1 - t);
      });
      attack = null;
      // 命綱で引き上げられる
      await Promise.all(victims.map((i, order) => clock.wait(order * 80).then(() => clock.tween(820, (t) => {
        divers[i].out = 1 - t;
        divers[i].spin = Math.sin(t * Math.PI * 3) * 0.5 * (1 - t);
      }))));
    }

    /** 優勝者を真ん中へ。宝石の紙吹雪を降らせる */
    async function celebrate(winners) {
      const spots = winners.map((_, order) => ({
        x: layout.hole.x + (order - (winners.length - 1) / 2) * 130 * k, y: layout.hole.y,
      }));
      confetti.active = true;
      await Promise.all(winners.map((i, order) => {
        const from = diverPosition(i);
        divers[i].mood = 'happy';
        return clock.tween(900, (t) => {
          divers[i].spot = { x: lerp(from.x, spots[order].x, t), y: lerp(from.y, spots[order].y, t) };
          divers[i].scale = lerp(1, winners.length > 1 ? 1.7 : 2.5, t);
        }, EASE.inOut);
      }));
      for (let i = 0; i < 3; i++) burst(layout.hole.x, layout.hole.y, 24, ['#fff', '#ffe98a', '#ff9dbb']);
    }

    // ───────────────────── 描画 ─────────────────────

    function update(dt) {
      for (const list of [bubbles, sparks, ripples]) {
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          if (list === bubbles) {
            p.x += Math.cos(p.angle) * p.speed * dt;
            p.y += Math.sin(p.angle) * p.speed * dt;
            p.life -= dt * 0.75;
          } else if (list === sparks) {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= 0.95;
            p.vy *= 0.95;
            p.life -= dt * 1.5;
          } else p.life -= dt * 1.1;
          if (p.life <= 0) list.splice(i, 1);
        }
      }
      for (const s of shadows) s.angle += s.speed * dt * (s.radius > 0.1 ? 1 : 0);
      if (Math.random() < dt * 2.2) {
        const inWater = divers.map((d, i) => (d.out > 0.5 ? i : -1)).filter((i) => i >= 0);
        if (inWater.length) {
          const p = diverPosition(inWater[Math.floor(Math.random() * inWater.length)]);
          bubble(p.x, p.y);
        }
      }
      if (confetti.active && confetti.length < 70 && Math.random() < dt * 26) {
        confetti.push({ gem: newGem(0, 0, Math.random() < 0.3, Math.floor(Math.random() * 5)), a: Math.random() * TAU, r: 0.05, spin: (Math.random() - 0.5) * 2 });
      }
      for (let i = confetti.length - 1; i >= 0; i--) {
        const c = confetti[i];
        c.r += dt * (0.25 + c.r * 0.9);
        c.a += c.spin * dt * 0.4;
        if (c.r > 2.2) confetti.splice(i, 1);
      }
    }

    function drawHose(i) {
      const d = divers[i];
      if (d.out < 0.04 || d.spot) return;
      const home = layout.pads[i].float;
      const p = diverPosition(i);
      const a = Math.atan2(p.y - home.y, p.x - home.x);
      const reach = layout.pads[i].floatRadius * 0.92;
      const sx = home.x + Math.cos(a) * reach;
      const sy = home.y + Math.sin(a) * reach;
      const length = Math.hypot(p.x - sx, p.y - sy);
      const slack = Math.sin(now * 1.4 + d.seed) * 0.12 * length * d.out;
      const mx = (sx + p.x) / 2 - Math.sin(a) * slack;
      const my = (sy + p.y) / 2 + Math.cos(a) * slack;
      ctx.lineCap = 'round';
      for (const [dx, dy, width, color] of [[3, 4, 7, 'rgba(0,10,30,.28)'], [0, 0, 7, '#fff'], [0, 0, 4, d.player.color]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * k;
        ctx.beginPath();
        ctx.moveTo(sx + dx * k, sy + dy * k);
        ctx.quadraticCurveTo(mx + dx * k, my + dy * k, p.x + dx * k, p.y + dy * k);
        ctx.stroke();
      }
    }

    function drawDiverAt(i) {
      const d = divers[i];
      const { x, y } = diverPosition(i);
      const pad = layout.pads[i];
      const upright = (pad.frame.angle * Math.PI) / 180;
      // 潜っている間は、少しだけ穴の中心へ体を傾ける
      const toCenter = Math.atan2(layout.hole.y - y, layout.hole.x - x) + Math.PI / 2;
      const lean = Math.atan2(Math.sin(toCenter - upright), Math.cos(toCenter - upright));
      const inFloat = layout.unit * 0.72;
      const s = d.spot ? diverSize() * d.scale : lerp(inFloat, diverSize(), d.out) * d.scale;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(upright + lean * 0.4 * d.out + d.spin + Math.sin(now * 1.1 + d.seed) * 0.05);
      ctx.scale(s, s);
      ctx.translate(0, d.spot ? 0 : lerp(4, 0, d.out));
      drawDiver(ctx, {
        color: d.player.color, mood: d.mood, time: now + d.seed, bag: d.bag, lamp: d.out > 0.9 ? Math.min(1, view.depth / 5) : 0,
      });
      ctx.restore();
    }

    function drawLeftovers() {
      leftover.forEach((gem) => {
        const spot = leftoverSpot(gem.slot);
        gem.x = spot.x + Math.sin(now * 1.2 + gem.phase) * 3 * k;
        gem.y = spot.y + Math.cos(now * 1.5 + gem.phase) * 3 * k;
        gemAt(gem);
      });
    }

    function gemAt(gem) {
      ctx.save();
      ctx.translate(gem.x, gem.y);
      if (gem.bait) {
        ctx.scale(gem.size * 1.5 * k, gem.size * 1.5 * k);
        ctx.rotate(now * 6);
        drawFishBait();
      } else {
        const tw = Math.max(0, Math.sin(now * 2.6 + gem.phase * 3) - 0.82) * 5.5;
        drawGem(ctx, { color: gem.color, size: Math.max(0.1, gem.size), twinkle: Math.min(1, tw) });
      }
      ctx.restore();
    }

    function drawFishBait() {
      poly(ctx, [[-14, 0], [-28, -10], [-28, 10]], '#c9d6dd');
      Diver.sprites.ellipse(ctx, 0, 0, 18, 9, 0, '#8fa9b5');
      Diver.sprites.ellipse(ctx, 0, 2, 16, 6, 0, '#dfe9ed');
      circle(ctx, 10, -2, 2.4, '#12303f');
    }

    function drawCountdown() {
      if (view.countdown === null) return;
      const { left, urgent } = view.countdown;
      const { x, y, r } = layout.hole;
      ctx.lineCap = 'round';
      ctx.strokeStyle = urgent ? '#ff4b3e' : '#ffd84a';
      ctx.lineWidth = Math.max(4, 9 * k);
      // 四方の席のそれぞれに、自分の正面へ縮んでくる弧を見せる
      const half = (Math.PI / 4) * left;
      for (let q = 0; q < 4; q++) {
        ctx.beginPath();
        ctx.arc(x, y, r - 9 * k, (q * Math.PI) / 2 - half, (q * Math.PI) / 2 + half);
        ctx.stroke();
      }
    }

    function draw(dt) {
      water.draw({ dt, time: now, hole: layout.hole, depth: view.depth, dim: Math.min(0.5, view.depth * 0.045), alarm: view.alarm });
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, layout.width, layout.height);
      const { x, y, r } = layout.hole;

      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.clip();
      const glow = Math.min(1, view.depth / 6);
      for (const p of plankton) {
        const z = (((p.z - view.depth) % 8) + 8) % 8;
        const spot = at(p.a, radiusAt(z) * 0.97);
        ctx.globalAlpha = (0.12 + 0.6 * glow * (0.5 + 0.5 * Math.sin(now * 2 + p.a * 5))) * Math.min(1, z, (8 - z) / 2);
        circle(ctx, spot.x, spot.y, p.size * k * (1.6 - z * 0.12), p.size > 2 ? '#8ff5e6' : '#fff');
      }
      ctx.globalAlpha = 1;
      for (const s of shadows) {
        const p = at(s.angle, s.radius);
        ctx.globalAlpha = s.alpha;
        monsterAt(s.id, p.x, p.y, s.scale * k, lerp((layout.captionAngle * Math.PI) / 180, s.angle + Math.PI / 2, s.turn), s.dim);
      }
      ctx.globalAlpha = 1;
      if (view.veil > 0) {
        ctx.fillStyle = `rgba(1,4,12,${view.veil})`;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      ctx.restore();

      for (const p of ripples) {
        ctx.strokeStyle = `rgba(255,255,255,${p.life * 0.75})`;
        ctx.lineWidth = 4 * k * p.life;
        ctx.beginPath();
        ctx.arc(p.x, p.y, (1 - p.life) * 74 * p.size * k + 4, 0, TAU);
        ctx.stroke();
      }

      drawLeftovers();
      for (const pearl of pearls) {
        ctx.save();
        if (pearl.settled) Object.assign(pearl, pearlSpot(pearl.slot));
        ctx.translate(pearl.x, pearl.y + Math.sin(now * 1.4 + pearl.slot) * 4 * k);
        const s = pearl.scale * k;
        ctx.scale(s, s);
        drawPearl(ctx, now);
        ctx.restore();
      }
      cluster.forEach(gemAt);
      // 命綱は中央の大きな浮き輪の下をくぐる（輪の文字にかぶらないように）
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, layout.width, layout.height);
      for (const edge of [layout.outer + 2 * k, r - 2 * k]) {
        ctx.moveTo(x + edge, y);
        ctx.arc(x, y, edge, 0, TAU);
      }
      ctx.clip('evenodd');
      divers.forEach((_, i) => drawHose(i));
      ctx.restore();
      // 潜っている人を先に、浮き輪の上の人を後に描く
      const order = divers.map((_, i) => i).sort((a, b) => divers[b].out - divers[a].out);
      for (const i of order) if (!divers[i].spot) drawDiverAt(i);
      flying.forEach(gemAt);

      for (const b of bubbles) {
        ctx.strokeStyle = `rgba(255,255,255,${b.life * 0.7})`;
        ctx.lineWidth = 1.6 * k;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, TAU);
        ctx.stroke();
      }
      attack?.();
      drawCountdown();
      for (const c of confetti) {
        const p = at(c.a, c.r);
        gemAt(Object.assign(c.gem, { x: p.x, y: p.y, size: (8 + c.r * 26) * k }));
      }
      for (const i of order) if (divers[i].spot) drawDiverAt(i);
      for (const s of sparks) drawSparkle(ctx, s.x, s.y, s.r * s.life, s.color);
      if (view.flash > 0) {
        ctx.fillStyle = `rgba(255,240,230,${view.flash * 0.85})`;
        ctx.fillRect(0, 0, layout.width, layout.height);
      }
    }

    clock.onFrame((dt, time) => {
      if (!layout) return;
      now = time / 1000;
      update(dt);
      draw(dt);
    });

    return {
      view,
      resize(next, pixelRatio) {
        layout = next;
        ratio = pixelRatio;
        k = layout.hole.r / 330;
        canvas.width = Math.round(layout.width * ratio);
        canvas.height = Math.round(layout.height * ratio);
        draw(0);
      },
      setMood(i, mood) { divers[i].mood = mood; },
      setBag(i, count) { divers[i].bag = divers[i].before = count; },
      ripple,
      reset, toSurface, jumpIn, descend, showTreasure, split, showPearl, showShadow, surface, throwBait, attackBy, celebrate, moveDiver,
    };
  }

  Diver.createStage = createStage;
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
