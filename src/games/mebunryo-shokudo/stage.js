// テーブルクロス・1人分ずつの台・真ん中のお客さんの絵。ルールは知らず、進行役（flow）に言われたとおりに見せる。
(function (Shokudo) {
  'use strict';
  const { CUSTOMERS, PAINT, paintBoard, paintBand, paintCustomer, paintCloth } = Shokudo.foods;
  const { ORDERS } = Shokudo.orders;
  const { EASE } = globalThis.Chabudai;

  function createStage({ canvas, clock, players }) {
    const ctx = canvas.getContext('2d');
    let layout = null;
    let ratio = 1;
    let cloth = null;
    let now = 0;

    let dish = null; // { id, task }
    let served = 1; // 台に料理が出てくる度合い
    let answers = players.map(() => null);
    const shared = { memo: 0, reveal: 0, clock: null };
    const hands = players.map(() => ({ held: false, touched: false, band: false }));

    const customer = { kind: CUSTOMERS[0], mood: 'wait', angle: 0, goal: 0, hop: 0, size: 1 };
    let effects = []; // { age, life, delay, paint(k) }

    const add = (life, paint, delay = 0) => effects.push({ age: -delay, life, paint });

    function drawBoard(i) {
      const { frame, board } = layout.pads[i];
      ctx.save();
      ctx.translate(frame.x, frame.y);
      ctx.rotate((frame.angle * Math.PI) / 180);
      ctx.scale(layout.unit, layout.unit);
      ctx.translate(board.x, board.y);
      paintBoard(ctx, null, null, null, null, players[i].color);
      if (hands[i].band) paintBand(ctx, now);
      if (dish && served > 0.02) {
        ctx.globalAlpha = Math.min(1, served * 1.5);
        const size = 0.8 + 0.2 * served;
        ctx.scale(size, size);
        PAINT[dish.id](ctx, dish.task, answers[i] ?? ORDERS[dish.id].rest, { t: now + i * 0.37, ...shared, ...hands[i] });
      }
      ctx.restore();
    }

    function drawCustomer() {
      const { center } = layout;
      const size = (Math.min(center.width, center.height) * 0.26 * customer.size) / 100;
      const beat = customer.mood === 'happy' ? Math.abs(Math.sin(now * 7)) * 0.12 : Math.sin(now * 2) * 0.02;
      ctx.save();
      ctx.translate(center.x, center.y);
      ctx.rotate(customer.angle);
      ctx.scale(size * (1 - beat * 0.4), size * (1 + beat));
      ctx.translate(0, -8);
      paintCustomer(ctx, customer.kind, customer.mood, now);
      ctx.restore();
    }

    clock.onFrame((dt) => {
      if (!layout) return;
      now += dt;
      customer.angle += (customer.goal - customer.angle) * Math.min(1, dt * 6);
      for (const effect of effects) effect.age += dt;
      effects = effects.filter(({ age, life }) => age < life);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(cloth, 0, 0);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      players.forEach((_, i) => drawBoard(i));
      if (customer.size > 0.01) drawCustomer();
      for (const { age, life, paint } of effects) if (age >= 0) paint(Math.min(1, age / life));
      ctx.globalAlpha = 1;
    });

    return {
      resize(next, pixelRatio) {
        layout = next;
        ratio = pixelRatio;
        canvas.width = Math.round(layout.width * ratio);
        canvas.height = Math.round(layout.height * ratio);
        cloth = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
        paintCloth(cloth.getContext('2d'), canvas.width, canvas.height, 44 * layout.unit * ratio);
        customer.goal = (layout.captionAngle * Math.PI) / 180;
      },
      /** つぎの注文の料理を、全員の台に出す */
      async serve(id, task, n) {
        await clock.tween(180, (k) => { served = Math.min(served, 1 - k); });
        dish = { id, task };
        answers = players.map(() => null);
        Object.assign(shared, { memo: 0, reveal: 0, clock: null });
        for (const hand of hands) hand.touched = false;
        customer.kind = CUSTOMERS[n % CUSTOMERS.length];
        customer.mood = 'wait';
        customer.goal = (layout.captionAngle * Math.PI) / 180;
        await clock.tween(320, (k) => { served = k; }, EASE.back);
      },
      setAnswer(i, answer) {
        answers[i] = answer;
        hands[i].touched = true;
      },
      setHeld(i, held) { hands[i].held = held; },
      setBand(i, band) { hands[i].band = band; },
      setClock(seconds) { shared.clock = seconds; },
      /** おぼえる注文の見本を、見せる・かくす */
      memo: (open) => clock.tween(260, (k) => { shared.memo = open ? k : 1 - k; }),
      reveal: (ms) => clock.tween(ms, (k) => { shared.reveal = k; }, EASE.linear),
      setMood(mood) { customer.mood = mood; },
      /** お客さんが、その席の方を向く */
      lookAt(i) {
        const { center } = layout;
        const { frame } = layout.pads[i];
        const goal = Math.atan2(frame.y - center.y, frame.x - center.x) - Math.PI / 2; // 顔の下が、その席へ向く
        customer.goal = customer.angle + Math.atan2(Math.sin(goal - customer.angle), Math.cos(goal - customer.angle));
      },
      /** 結果発表の間は、真ん中をあける */
      async clear() {
        dish = null;
        await clock.tween(300, (k) => { customer.size = 1 - k; });
      },
      async greet(kind) {
        customer.kind = kind ?? customer.kind;
        customer.mood = 'happy';
        customer.goal = (layout.captionAngle * Math.PI) / 180;
        await clock.tween(500, (k) => { customer.size = k * 1.25; }, EASE.back);
      },
      celebrate() {
        const colors = [...players.map((p) => p.color), '#fff'];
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
      /** ぴったり賞の、きらきら */
      sparkle(i) {
        const { frame, board } = layout.pads[i];
        const { x, y } = globalThis.Chabudai.seats.toScreen(frame, board.x * layout.unit, board.y * layout.unit);
        for (let n = 0; n < 16; n++) {
          const [a, far, size] = [(n / 16) * Math.PI * 2 + Math.random() * 0.4, (90 + Math.random() * 90) * layout.unit, (5 + Math.random() * 6) * layout.unit];
          add(0.9, (k) => {
            const go = EASE.out(k) * far;
            ctx.save();
            ctx.translate(x + Math.cos(a) * go, y + Math.sin(a) * go * 0.8);
            ctx.rotate(k * 3 + n);
            ctx.globalAlpha = 1 - k * k;
            ctx.beginPath();
            for (let p = 0; p < 8; p++) {
              const r = p % 2 ? size * 0.4 : size;
              ctx.lineTo(Math.cos((p / 8) * Math.PI * 2) * r, Math.sin((p / 8) * Math.PI * 2) * r);
            }
            ctx.closePath();
            ctx.fillStyle = n % 3 ? '#ffc52e' : '#fff';
            ctx.fill();
            ctx.restore();
          });
        }
      },
    };
  }

  Shokudo.createStage = createStage;
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
