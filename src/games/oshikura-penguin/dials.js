// 席のダイヤルへの指の動きを受けとる。何人が同時に触れても、指ごとに自分のダイヤルだけを動かす。
//
// ねらいは「ダイヤルの真ん中から見た、指の位置」そのもの。はなしても、さいごのねらいが残る。
// だから OS に入力を打ち切られても（pointercancel）ねらいは消えず、もう一度触れれば続きから動かせる。
(function (Penguin) {
  'use strict';

  const GRAB = 1.35; // ダイヤルの半径の、何倍まで触れたことにするか

  /** onAim(席番号, { x, y }) に、画面での向きと強さ（いっぱいで長さ1）が届く。onHold(席番号, 触れているか) */
  function createDials(root, { onAim, onHold }) {
    const dials = new Map(); // 席番号 → { x, y, radius }
    const fingers = new Map(); // pointerId → 席番号
    let enabled = true;

    function report(seat, event) {
      const { x, y, radius } = dials.get(seat);
      const [dx, dy] = [(event.clientX - x) / radius, (event.clientY - y) / radius];
      const long = Math.max(1, Math.hypot(dx, dy));
      onAim(seat, { x: dx / long, y: dy / long });
    }

    function onDown(event) {
      if (!enabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
      if (event.target.closest?.('button, input, a, [data-ui]')) return;
      let best = null;
      for (const [seat, { x, y, radius }] of dials) {
        const far = Math.hypot(event.clientX - x, event.clientY - y) / radius;
        if (far < GRAB && (!best || far < best.far)) best = { seat, far };
      }
      if (!best) return;
      for (const [id, seat] of fingers) if (seat === best.seat) fingers.delete(id); // あとから触れた指が引きつぐ
      fingers.set(event.pointerId, best.seat);
      onHold(best.seat, true);
      report(best.seat, event);
    }

    function onMove(event) {
      const seat = fingers.get(event.pointerId);
      if (seat !== undefined) report(seat, event);
    }

    function onUp(event) {
      const seat = fingers.get(event.pointerId);
      if (seat === undefined) return;
      fingers.delete(event.pointerId);
      onHold(seat, false);
    }

    function releaseAll() {
      for (const seat of fingers.values()) onHold(seat, false);
      fingers.clear();
    }

    // 長押しの選択・拡大鏡・ダブルタップ拡大を止める。ボタンのタップは邪魔しない
    const onTouchStart = (event) => {
      if (event.cancelable && !event.target.closest?.('button, input, a, [data-ui]')) event.preventDefault();
    };
    const prevent = (event) => event.preventDefault();
    const bindings = [
      [root, 'pointerdown', onDown],
      [window, 'pointermove', onMove],
      [window, 'pointerup', onUp],
      [window, 'pointercancel', onUp],
      [root, 'touchstart', onTouchStart, { passive: false }],
      [root, 'contextmenu', prevent],
      [document, 'gesturestart', prevent, { passive: false }],
    ];
    for (const [target, type, handler, options] of bindings) target.addEventListener(type, handler, options);

    return {
      place(seat, dial) { dials.set(seat, dial); },
      isHeld: (seat) => [...fingers.values()].includes(seat),
      setEnabled(value) {
        enabled = value;
        if (!value) releaseAll();
      },
      dispose() {
        for (const [target, type, handler, options] of bindings) target.removeEventListener(type, handler, options);
        fingers.clear();
      },
    };
  }

  Penguin.createDials = createDials;
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
