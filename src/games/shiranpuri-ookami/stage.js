// 舞台。羊の群れと、笛・種あかしの演出を描く。ルールは知らず、群れの様子（rules の day）を写し取るだけ。
// 演出は進行役（flow.js）に言われたものを再生して、終わったら Promise で知らせる。
//
// どの羊がだれのものかは、描き方に決して出さないこと。羊もオオカミも、同じ day.flock から同じように描く。
(function (Ookami) {
  'use strict';
  const { EASE } = globalThis.Chabudai;
  const { BITE, DAY } = Ookami.config;
  const { girth } = Ookami.rules;
  const { toScreen, toField, toScreenAngle } = Ookami.layout;
  const {
    drawSheep, drawFleece, drawWolf, drawPasture, drawFlower, drawMoon, drawStar, setSpriteScale, circle, ellipse, cloud, WOOL,
  } = Ookami.sprites;

  const TAU = Math.PI * 2;
  const lerp = (a, b, k) => a + (b - a) * k;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const PETALS = ['#fff', '#ffe27a', '#ffc1d9', '#bfe3ff'];

  // 日ざしの色。[日の進み具合, 赤, 緑, 青, 濃さ]
  const LIGHT = [[0, 255, 226, 150, 0.2], [0.2, 255, 240, 190, 0.02], [0.6, 255, 220, 140, 0.05], [0.85, 255, 140, 60, 0.24], [1, 150, 60, 110, 0.4]];
  function lightAt(t) {
    const i = Math.max(1, LIGHT.findIndex(([at]) => at >= t));
    const [a, b] = [LIGHT[i - 1], LIGHT[i]];
    const k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
    return a.slice(1).map((v, n) => lerp(v, b[n + 1], k));
  }

  function createStage({ ground, canvas, clock, players }) {
    const ctx = canvas.getContext('2d');
    const view = { sun: 0, night: 0, veil: 0, shake: 0, flash: 0, frozen: true, band: { left: 1, search: true } };
    let layout = null;
    let ratio = 1;
    let k = 1; // 絵の拡大率（体長100の絵を、画面の羊の大きさにする）
    let now = 0;
    let day = null;

    const looks = new Map(); // 羊の番号 → 足の運びなど、見た目だけの状態
    const hidden = new Set(); // 演出のために、群れからは消しておく羊
    const tufts = []; // 消えた羊のあとに残る毛
    const puffs = [];
    const petals = [];
    let court = null; // 笛の場面 { color, id, aim, line, hero }
    let wolves = []; // 正体をあらわしたオオカミ
    const flyers = new Set(); // 飛んでいる羊
    let winners = null;

    const place = (a) => toScreen(layout.field, a.x, a.y);
    const buttonOf = (i) => layout.pads[i].button;
    const centerOf = () => layout.field.center;
    const heroScale = () => (Math.min(layout.field.width, layout.field.height) * 0.36) / 100;

    function lookOf(a) {
      if (!looks.has(a.id)) looks.set(a.id, { walk: 0, graze: 0, beat: Math.random() * TAU, hop: 0, still: 0 });
      return looks.get(a.id);
    }

    // ── 小さな飾り ──
    function puff(x, y, count, { size = 1, colors = [WOOL[0][0]], speed = 1 } = {}) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU;
        const v = (40 + Math.random() * 130) * k * speed;
        puffs.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: (7 + Math.random() * 10) * k * size, life: 1, color: colors[i % colors.length] });
      }
    }

    function shake(power, ms) {
      if (calm) return Promise.resolve();
      return clock.tween(ms, (t) => { view.shake = power * (1 - t); }, EASE.linear);
    }
    function flash(ms) {
      if (!calm) clock.tween(ms, (t) => { view.flash = 1 - t; }, EASE.out);
    }

    // ───────────────────── 演出 ─────────────────────

    /** 新しい日。夜が明けて、新しい群れが草を食べている */
    async function dawn(next) {
      const from = view.night;
      if (from > 0) await clock.tween(420, (t) => { view.night = lerp(from, 1.25, t); });
      day = next;
      looks.clear();
      hidden.clear();
      flyers.clear();
      tufts.length = 0;
      wolves = [];
      court = null;
      winners = null;
      view.sun = 0;
      view.veil = 0;
      view.frozen = true;
      if (from > 0) await clock.tween(700, (t) => { view.night = 1.25 * (1 - t); });
    }

    /** 羊が消えた。毛が少し残って、しばらく場所が分かる */
    function vanish({ id, x, y, coat = 0 }) {
      const p = toScreen(layout.field, x, y);
      looks.delete(id);
      puff(p.x, p.y, 14, { colors: [WOOL[coat % 3][0], '#fff'] });
      tufts.push({ x, y, life: 1, turn: Math.random() * TAU, coat });
    }

    /** 食べすぎのゲップ。耳は day.slips を見て描く */
    function belch({ x, y }) {
      const p = toScreen(layout.field, x, y);
      puff(p.x, p.y, 9, { colors: ['#dfe9a0', '#f4f7d2'], speed: 0.7 });
    }

    /** 笛の場面のはじまり。羊はみんな立ち止まる */
    function openCourt(color) {
      court = { color, id: null, aim: null, line: 0, hero: null };
      view.frozen = true;
      return clock.tween(260, (t) => { view.veil = 0.5 * t; });
    }

    /** 画面の点にいちばん近い羊 */
    function sheepAt(px, py) {
      const p = toField(layout.field, px, py);
      let best = null;
      for (const a of day.flock) {
        const d = Math.hypot(a.x - p.x, a.y - p.y);
        if (d < 1.15 && (!best || d < best.d) && !day.bitten.some((b) => b.id === a.id)) best = { id: a.id, d };
      }
      return best?.id ?? null;
    }

    function select(id) {
      if (court.id === id) return;
      court.id = id;
      court.picked = now;
    }

    /** 指さした相手のボタンまで、羊から線をのばす */
    async function aimAt(i) {
      court.aim = i;
      await clock.tween(320, (t) => {
        court.line = t;
        view.veil = 0.5 + 0.5 * t;
      }, EASE.out);
    }

    /** 選んだ羊を真ん中に大きく出す。顔は、指さされた人の方を向く */
    async function bringForward() {
      const a = day.flock.find((s) => s.id === court.id);
      const from = place(a);
      const start = { x: from.x, y: from.y, angle: toScreenAngle(layout.field, a.dir), scale: (girth(a) * layout.field.scale) / 100 };
      const target = buttonOf(court.aim);
      const spin = () => {
        const goal = Math.atan2(target.y - centerOf().y, target.x - centerOf().x);
        return start.angle + Math.atan2(Math.sin(goal - start.angle), Math.cos(goal - start.angle));
      };
      const hero = { ...start, home: start, coat: a.coat, plump: girth(a) / a.size, mask: true, fleece: 0, peek: 0, tremble: 0, mood: 'shock', food: a.full, color: players[court.aim].color };
      court.hero = hero;
      hidden.add(a.id);
      await clock.tween(560, (t) => {
        hero.x = lerp(start.x, centerOf().x, t);
        hero.y = lerp(start.y, centerOf().y, t);
        hero.angle = lerp(start.angle, spin(), t);
        hero.scale = lerp(start.scale, heroScale(), t);
        court.line = 1 - t;
      }, EASE.inOut);
    }

    const tremble = (ms) => clock.tween(ms, (t) => { court.hero.tremble = t; }, EASE.linear);

    /** 当たり。皮がとんで、オオカミがとびだす */
    async function unmaskHero() {
      const { hero } = court;
      hero.tremble = 0;
      hero.mask = false;
      flash(240);
      shake(12, 420);
      puff(hero.x, hero.y, 34, { size: 2.2, speed: 2.4 });
      const size = heroScale();
      await clock.tween(620, (t) => {
        hero.fleece = t;
        hero.scale = size * (1 + Math.sin(Math.min(1, t * 1.6) * Math.PI) * 0.22);
      }, EASE.out);
    }

    /** のみこまれていた羊が、おなかからとびだして牧場に帰る */
    async function release(ids, onPop) {
      const { hero } = court;
      await Promise.all(ids.map(async (id, n) => {
        await clock.wait(n * 130);
        const a = day.flock.find((s) => s.id === id);
        const flyer = { coat: a.coat, x: hero.x, y: hero.y, angle: Math.random() * TAU, scale: 0 };
        flyers.add(flyer);
        onPop(n);
        hero.food = Math.max(0, hero.food - 1);
        const spin = (Math.random() - 0.5) * 9;
        await clock.tween(680, (t) => {
          const goal = place(a);
          flyer.x = lerp(hero.x, goal.x, t);
          flyer.y = lerp(hero.y, goal.y, t);
          flyer.angle = toScreenAngle(layout.field, a.dir) + spin * (1 - t);
          flyer.scale = (layout.field.scale / 100) * a.size * (t + Math.sin(t * Math.PI) * 0.9);
        }, EASE.out);
        flyers.delete(flyer);
        hidden.delete(id);
      }));
    }

    /** 見やぶられたオオカミは、すたこら逃げていく（どの羊にばけたかは、だれにも見えない） */
    async function scurry() {
      const { hero } = court;
      await clock.tween(420, (t) => {
        hero.scale = heroScale() * (1 - t);
        hero.angle += 0.2;
        hero.run = 1;
      }, EASE.in);
      puff(hero.x, hero.y, 16, { size: 1.3, colors: ['#e9f6d8', '#fff'] });
      court.hero = null;
    }

    /** はずれ。だれか別の人のオオカミだったときは、耳だけ出る */
    async function shrug(isWolf) {
      const { hero } = court;
      hero.tremble = 0;
      const base = hero.angle;
      if (isWolf) puff(hero.x, hero.y, 12, { size: 1.4 });
      await clock.tween(1000, (t) => {
        hero.peek = isWolf ? Math.min(1, t * 5) : 0;
        hero.angle = base + Math.sin(t * Math.PI * 4) * 0.16 * (1 - t);
      }, EASE.linear);
    }

    async function stepBack() {
      const { hero } = court;
      const { home } = hero;
      const from = { ...hero };
      await clock.tween(420, (t) => {
        for (const key of ['x', 'y', 'angle', 'scale']) hero[key] = lerp(from[key], home[key], t);
        hero.peek = from.peek * (1 - t);
      });
      hidden.delete(court.id);
      court.hero = null;
    }

    async function closeCourt() {
      const from = view.veil;
      await clock.tween(240, (t) => { view.veil = from * (1 - t); });
      if (court?.hero) hidden.delete(court.id);
      court = null;
    }

    function nightfall() {
      view.frozen = true;
      return clock.tween(1300, (t) => { view.night = t; });
    }

    /** 種あかしのあとに並ぶ場所。自分の席の、さくをはさんだ向かい側 */
    function denOf(i) {
      const { field, pads } = layout;
      const edge = field.scale * 0.95;
      const { button, frame } = pads[i];
      return {
        x: clamp(button.x, field.x + edge, field.x + field.width - edge),
        y: clamp(button.y, field.y + edge, field.y + field.height - edge),
        angle: ((frame.angle - 90) * Math.PI) / 180, // 席の人から見て、頭が奥
      };
    }

    /** 種あかし。皮をぬいで、自分の席の前へ跳び、のみこんだ羊をボタンへ届ける */
    async function unmask(i, id, count, onEach) {
      const a = day.flock.find((s) => s.id === id);
      const from = { ...place(a), angle: toScreenAngle(layout.field, a.dir) };
      const base = (girth(a) * layout.field.scale) / 100;
      const wolf = { player: i, k: 0, from, angle: from.angle, scale: base, fleece: 0, coat: a.coat, food: count, mood: count > 0 ? 'happy' : 'shock', color: players[i].color };
      hidden.add(id);
      wolves.push(wolf);
      puff(from.x, from.y, 14, { size: 1.2 });
      const size = (layout.field.scale / 100) * 1.55;
      await clock.tween(400, (t) => {
        wolf.fleece = clamp(t, 0, 1);
        wolf.scale = lerp(base, size, t);
      }, EASE.back);
      const turn = Math.atan2(Math.sin(denOf(i).angle - from.angle), Math.cos(denOf(i).angle - from.angle));
      await clock.tween(360, (t) => {
        wolf.k = t;
        wolf.angle = from.angle + turn * t;
        wolf.scale = size * (1 + Math.sin(t * Math.PI) * 0.35);
      });
      wolf.settled = true;
      await Promise.all(Array.from({ length: count }, async (_, n) => {
        await clock.wait(n * Math.min(120, 700 / count));
        const flyer = { coat: Math.floor(Math.random() * 9), x: 0, y: 0, angle: 0, scale: 0 };
        flyers.add(flyer);
        const bend = (Math.random() - 0.5) * 1.6;
        await clock.tween(400, (t) => {
          const den = denOf(i);
          const to = buttonOf(i);
          const mx = (den.x + to.x) / 2 + (to.y - den.y) * bend;
          const my = (den.y + to.y) / 2 - (to.x - den.x) * bend;
          flyer.x = (1 - t) ** 2 * den.x + 2 * (1 - t) * t * mx + t * t * to.x;
          flyer.y = (1 - t) ** 2 * den.y + 2 * (1 - t) * t * my + t * t * to.y;
          flyer.angle = t * 7;
          flyer.scale = (layout.field.scale / 100) * (0.4 + Math.sin(t * Math.PI) * 0.6);
        }, EASE.inOut);
        flyers.delete(flyer);
        wolf.food = Math.max(0, wolf.food - 0.5);
        onEach(n);
      }));
    }

    /** 優勝したオオカミを真ん中へ。花びらを降らせる */
    async function celebrate(who) {
      const { field, captionAngle } = layout;
      wolves = wolves.filter((w) => !who.includes(w.player));
      winners = who.map((i, order) => ({ color: players[i].color, player: i, slot: order - (who.length - 1) / 2, k: 0 }));
      winners.angle = (captionAngle * Math.PI) / 180;
      petals.active = true;
      puff(field.center.x, field.center.y, 30, { size: 2, speed: 2.4, colors: PETALS });
      await clock.tween(900, (t) => winners.forEach((w) => { w.k = Math.max(0, t); }), EASE.back); // back は、はじめに少しだけ負になる
    }

    // ───────────────────── 描画 ─────────────────────

    function update(dt) {
      for (const a of day?.flock ?? []) {
        const v = lookOf(a);
        const stuck = day.bitten.some((b) => b.id === a.id);
        const walking = a.walking && !view.frozen && !stuck;
        if (walking && v.still > 0) v.hop = 1;
        v.still = walking ? 0 : v.still + dt;
        v.walk += ((walking ? 1 : 0) - v.walk) * Math.min(1, dt * 14);
        v.graze += ((v.still > 0.12 && !stuck ? 1 : 0) - v.graze) * Math.min(1, dt * 8);
        v.beat += dt * 11 * v.walk;
        v.hop = Math.max(0, v.hop - dt * 5);
      }
      for (const list of [puffs, tufts]) {
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          if (list === puffs) {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= 1 - 3.2 * dt;
            p.vy *= 1 - 3.2 * dt;
            p.life -= dt * 1.5;
          } else if (!view.frozen) p.life -= dt / 7;
          if (p.life <= 0) list.splice(i, 1);
        }
      }
      if (petals.active && petals.length < 80 && Math.random() < dt * 30) {
        const n = Math.floor(Math.random() * PETALS.length);
        petals.push({ a: Math.random() * TAU, r: 0.05, spin: (Math.random() - 0.5) * 2, color: PETALS[n], size: 0.8 + Math.random() * 0.8 });
      }
      for (let i = petals.length - 1; i >= 0; i--) {
        const p = petals[i];
        p.r += dt * (0.2 + p.r * 0.7);
        p.a += p.spin * dt * 0.4;
        if (p.r > 1.4) petals.splice(i, 1);
      }
    }

    const at = (x, y, angle, sx, sy, paint) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(sx, sy);
      paint();
      ctx.restore();
    };

    /** 四方のさくに、残り時間の帯。それぞれの席の正面へ向かって縮んでいく */
    function drawBand() {
      const { x, y, width, height, fence } = layout.field;
      const { left, search } = view.band;
      if (left <= 0) return;
      ctx.strokeStyle = search ? '#bfe9ff' : left < 0.2 ? '#ff8a3c' : '#ffd84a';
      ctx.lineWidth = fence * 0.26;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const [cx, cy] = [x + width / 2, y + height / 2];
      const [hw, hh] = [((width + fence) / 2) * left, ((height + fence) / 2) * left];
      for (const py of [y - fence / 2, y + height + fence / 2]) { ctx.moveTo(cx - hw, py); ctx.lineTo(cx + hw, py); }
      for (const px of [x - fence / 2, x + width + fence / 2]) { ctx.moveTo(px, cy - hh); ctx.lineTo(px, cy + hh); }
      ctx.stroke();
    }

    /** 影は日が傾くほど長くのびる */
    function drawShadow(a, p) {
      const s = layout.field.scale * girth(a);
      const reach = lerp(-0.3, 0.46, view.sun);
      const [dx, dy] = [reach * s, (0.1 + Math.abs(reach) * 0.22) * s];
      const long = Math.hypot(dx, dy);
      ellipse(ctx, p.x + dx * 0.55, p.y + dy * 0.75, s * 0.42 + long * 0.42, s * 0.36, Math.atan2(dy, dx), 'rgba(40,66,20,.26)');
    }

    function drawOne(a) {
      const v = lookOf(a);
      const p = place(a);
      const s = layout.field.scale / 100;
      const stuck = day.bitten.find((b) => b.id === a.id);
      const slip = day.slips.find((b) => b.id === a.id);
      // のみこんだ分は、体長より横幅にふくらむ
      const fat = a.full * BITE.fat;
      const hop = 1 + Math.sin(v.hop * Math.PI) * 0.09;
      const fade = stuck ? clamp(stuck.left / 0.3, 0, 1) : 1;
      if (stuck) p.x += Math.sin(now * 60) * 1.6 * s * 2; // かまれた羊は、よく見ると ふるえている
      at(p.x, p.y, toScreenAngle(layout.field, a.dir), s * a.size * (1 + fat * 0.75) * hop * fade, s * a.size * (1 + fat * 1.35) * hop * fade, () => {
        drawSheep(ctx, {
          coat: a.coat, walk: v.walk, beat: v.beat, graze: v.graze * (slip ? 0 : 1), time: now + a.id * 0.7,
          peek: slip ? clamp(Math.min(slip.left * 6, (BITE.slip - slip.left) * 14), 0, 1) : 0,
        });
      });
      return p;
    }

    /** 皮がぬげて飛んでいくところ。t は 0〜1 */
    function drawFlyingFleece(t, coat) {
      if (t <= 0 || t >= 1) return;
      ctx.save();
      ctx.globalAlpha *= 1 - t * t;
      ctx.translate(-46 * t, -78 * t);
      ctx.rotate(-t * 1.5);
      ctx.scale(1 + t * 0.5, 1 + t * 0.5);
      drawFleece(ctx, coat);
      ctx.restore();
    }

    function drawHero() {
      const { hero } = court;
      const wobble = hero.tremble > 0 ? Math.sin(now * 70) * 2.4 * hero.tremble : 0;
      ellipse(ctx, hero.x + 5 * hero.scale, hero.y + 12 * hero.scale, 58 * hero.scale, 44 * hero.scale, 0, 'rgba(10,20,8,.35)');
      const wide = hero.mask ? 1 + (hero.plump - 1) * 0.6 : 1;
      at(hero.x + wobble * hero.scale, hero.y, hero.angle, hero.scale, hero.scale * wide, () => {
        if (hero.mask) drawSheep(ctx, { coat: hero.coat, time: now, peek: hero.peek, fine: true });
        else {
          drawWolf(ctx, { color: hero.color, mood: hero.mood, time: now, food: hero.food, run: hero.run ?? 0 });
          drawFlyingFleece(hero.fleece, hero.coat);
        }
      });
    }

    function drawCourt() {
      const { field } = layout;
      if (view.veil > 0) {
        ctx.fillStyle = `rgba(22,34,30,${0.62 * view.veil})`;
        ctx.fillRect(0, 0, layout.width, layout.height);
      }
      if (court.id === null) return;
      const a = day.flock.find((s) => s.id === court.id);
      if (!court.hero && a) {
        const p = drawOne(a);
        const pop = Math.max(0, 1 - (now - court.picked) * 5);
        const r = field.scale * (0.86 + 0.3 * pop + Math.sin(now * 5) * 0.03);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = field.scale * 0.17;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = court.color;
        ctx.lineWidth = field.scale * 0.1;
        ctx.stroke();
      }
      if (court.line > 0 && court.aim !== null) {
        const from = court.hero ?? place(a);
        const to = buttonOf(court.aim);
        const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
        const [ux, uy] = [(to.x - from.x) / d, (to.y - from.y) / d];
        const gap = field.scale * 0.9;
        const tip = gap + (d - gap - layout.pads[court.aim].radius * 1.2) * (court.hero ? 1 : court.line);
        ctx.globalAlpha = court.hero ? court.line : 1;
        ctx.lineCap = 'round';
        for (const [width, color] of [[0.24, '#fff'], [0.14, court.color]]) {
          ctx.strokeStyle = color;
          ctx.lineWidth = field.scale * width;
          ctx.setLineDash([field.scale * 0.26, field.scale * 0.34]);
          ctx.beginPath();
          ctx.moveTo(from.x + ux * gap, from.y + uy * gap);
          ctx.lineTo(from.x + ux * tip, from.y + uy * tip);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
      if (court.hero) drawHero();
    }

    /** 字幕の間に、体を横たえて並ぶ */
    function drawWinners() {
      const { center, width, height } = layout.field;
      const room = Math.max(width, height) * 0.94;
      const size = Math.min(heroScale() * 1.05, room / (winners.length * 205));
      for (const w of winners) {
        const den = denOf(w.player);
        const offset = w.slot * 205 * size;
        const x = lerp(den.x, center.x + Math.cos(winners.angle) * offset, w.k);
        const y = lerp(den.y, center.y + Math.sin(winners.angle) * offset, w.k);
        const s = size * w.k;
        ellipse(ctx, x, y + 10 * s, 60 * s, 46 * s, 0, 'rgba(8,8,30,.35)');
        at(x, y, winners.angle, s, s, () => drawWolf(ctx, { color: w.color, mood: 'happy', time: now, food: 3 }));
      }
    }

    function drawNight() {
      const { field } = layout;
      const n = Math.min(1, view.night);
      ctx.fillStyle = `rgba(22,24,72,${0.62 * n + Math.max(0, view.night - 1) * 1.5})`;
      ctx.fillRect(0, 0, layout.width, layout.height);
      ctx.save();
      ctx.globalAlpha = n;
      for (let i = 0; i < 26; i++) {
        const [fx, fy] = [((i * 0.618) % 1) * field.width, ((i * 0.381 + 0.1) % 1) * field.height];
        drawStar(ctx, field.x + fx, field.y + fy, field.scale * (0.05 + 0.05 * (0.5 + 0.5 * Math.sin(now * 2 + i * 2))), 'rgba(255,250,220,.75)');
      }
      drawMoon(ctx, field.x + field.width * 0.5, field.y + field.height * 0.5, field.scale * 0.85);
      ctx.restore();
    }

    function draw() {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, layout.width, layout.height);
      drawBand();
      if (day) {
        for (const t of tufts) {
          const p = toScreen(layout.field, t.x, t.y);
          ctx.globalAlpha = Math.min(1, t.life * 1.6);
          at(p.x, p.y, t.turn, k, k, () => {
            for (const [x, y, r] of [[-12, 4, 11], [7, -7, 13], [14, 9, 8]]) cloud(ctx, x, y, r, r * 0.8, 6, WOOL[t.coat % 3][1]);
            for (const [x, y, r] of [[-12, 4, 9], [7, -7, 11], [14, 9, 6.5]]) cloud(ctx, x, y, r, r * 0.8, 6, WOOL[t.coat % 3][0]);
          });
          ctx.globalAlpha = 1;
        }
        const visible = day.flock.filter((a) => !hidden.has(a.id));
        for (const a of visible) drawShadow(a, place(a));
        for (const a of visible) drawOne(a);
      }
      const [r, g, b, alpha] = lightAt(view.sun);
      ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${alpha * (1 - Math.min(1, view.night))})`;
      ctx.fillRect(0, 0, layout.width, layout.height);
      if (view.night > 0) drawNight();
      if (court) drawCourt();

      for (const w of wolves) {
        const den = denOf(w.player);
        const x = lerp(w.from.x, den.x, w.k);
        const y = lerp(w.from.y, den.y, w.k);
        ellipse(ctx, x + 4 * w.scale, y + 9 * w.scale, 54 * w.scale, 36 * w.scale, 0, 'rgba(8,8,30,.4)');
        at(x, y, w.settled ? den.angle : w.angle, w.scale, w.scale, () => {
          drawWolf(ctx, { color: w.color, mood: w.mood, time: now + w.player * 1.3, food: w.food });
          drawFlyingFleece(w.fleece, w.coat);
        });
      }
      for (const f of flyers) at(f.x, f.y, f.angle, f.scale, f.scale, () => drawSheep(ctx, { coat: f.coat, time: now }));
      for (const p of petals) {
        const reach = Math.hypot(layout.width, layout.height) / 2;
        drawFlower(ctx, layout.field.center.x + Math.cos(p.a) * p.r * reach, layout.field.center.y + Math.sin(p.a) * p.r * reach, (5 + p.r * 9) * p.size * k * 2, p.color);
      }
      if (winners) drawWinners();
      for (const p of puffs) {
        ctx.globalAlpha = Math.min(1, p.life * 1.8);
        circle(ctx, p.x, p.y, p.r * (0.5 + p.life * 0.5), p.color);
      }
      ctx.globalAlpha = 1;
      if (view.flash > 0) {
        ctx.fillStyle = `rgba(255,250,230,${view.flash * 0.8})`;
        ctx.fillRect(0, 0, layout.width, layout.height);
      }
    }

    clock.onFrame((dt, time) => {
      if (!layout) return;
      now = time / 1000;
      update(dt);
      draw();
    });

    return {
      view,
      resize(next, pixelRatio) {
        layout = next;
        ratio = pixelRatio;
        k = layout.field.scale / 100;
        setSpriteScale(k * ratio * 1.25);
        for (const sheet of [ground, canvas]) {
          sheet.width = Math.round(layout.width * ratio);
          sheet.height = Math.round(layout.height * ratio);
        }
        const paper = ground.getContext('2d');
        paper.setTransform(ratio, 0, 0, ratio, 0, 0);
        drawPasture(paper, layout, Ookami.rules.seededRng(11));
        draw();
      },
      /** 日の進み具合を写す。はじめの「さがす時間」は、帯だけを別の色で縮める */
      follow() {
        const searching = day.time < day.search;
        const past = clamp((day.time - day.search) / DAY.length, 0, 1);
        view.sun = past;
        view.band = searching ? { left: 1 - day.time / day.search, search: true } : { left: 1 - past, search: false };
      },
      /** とびだす番が来るまで、群れの中には描かない */
      conceal(ids) { ids.forEach((id) => hidden.add(id)); },
      sheepAt, vanish, belch,
      dawn, openCourt, select, aimAt, bringForward, tremble, unmaskHero, release, scurry, shrug, stepBack, closeCourt,
      nightfall, unmask, celebrate,
    };
  }

  Ookami.createStage = createStage;
})(globalThis.ShiranpuriOokami = globalThis.ShiranpuriOokami || {});
