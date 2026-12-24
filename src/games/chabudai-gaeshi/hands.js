// 1本の指で「つかむ → 運ぶ → はなす」を受けとる。指でもマウスでも同じように届く。
//
// 何をつかめるかは、そのつど ask に渡す begin が決める。決断はいつも「はなす」ときに起きるので、
// OS に入力を打ち切られても（pointercancel）、つかんだ物が元に戻るだけで、勝手に置かれることはない。
// 料理が届ききる前に触れた指も覚えておき、置いたまま待っていれば、受けつけた瞬間につかめる。
(function (Gaeshi) {
  'use strict';

  const FLICK = 110; // はなす直前の、これだけの時間（ミリ秒）の動きから、投げた勢いを測る

  function createHands(root) {
    let enabled = true;
    let waiting = null; // { begin, resolve }
    let held = null; // { id, grab, trail }
    let early = null; // 受けつける前に触れて、まだはなしていない指の、いちばん新しいイベント

    function track({ clientX: x, clientY: y, timeStamp: at }) {
      held.trail.push({ x, y, at });
      while (held.trail.length > 2 && at - held.trail[0].at > FLICK) held.trail.shift();
    }

    /** はなしたときの速さ（px/秒） */
    function speed(trail) {
      const [first, last] = [trail[0], trail[trail.length - 1]];
      const time = Math.max(16, last.at - first.at) / 1000;
      return { x: (last.x - first.x) / time, y: (last.y - first.y) / time };
    }

    function onDown(event) {
      if (!enabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
      if (event.target.closest?.('button, input, a, [data-ui]')) return;
      if (waiting && !held) take(event);
      else early = event;
    }

    function take(event) {
      const grab = waiting.begin(event.clientX, event.clientY, event.pointerType !== 'mouse');
      if (!grab) return;
      held = { id: event.pointerId, grab, trail: [] };
      track(event);
    }

    function onMove(event) {
      if (early?.pointerId === event.pointerId) early = event;
      if (held?.id !== event.pointerId) return;
      track(event);
      held.grab.move(event.clientX, event.clientY);
    }

    function onUp(event) {
      if (early?.pointerId === event.pointerId) early = null;
      if (held?.id !== event.pointerId) return;
      const { grab, trail } = held;
      if (event.type === 'pointercancel') {
        cancel();
        return;
      }
      track(event);
      held = null;
      const answer = grab.end(event.clientX, event.clientY, speed(trail));
      if (answer === undefined) return;
      const { resolve } = waiting;
      waiting = null;
      resolve(answer);
    }

    function cancel() {
      const grab = held?.grab;
      held = null;
      grab?.cancel();
    }

    // 長押しの選択・拡大鏡・ダブルタップ拡大を止める。ボタンのタップは邪魔しない
    function onTouchStart(event) {
      if (event.cancelable && !event.target.closest?.('button, input, a, [data-ui]')) event.preventDefault();
    }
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
      /**
       * begin(x, y, touch) が { move, end, cancel } を返したら、つかんだことになる（touch は指やペンのとき true）。
       * end(x, y, 速さ) が値を返したら、それを答えにして終わる。undefined なら、もう一度つかめる。
       */
      ask: (begin) => new Promise((resolve) => {
        waiting = { begin, resolve };
        const finger = early;
        early = null;
        if (finger) take(finger);
      }),
      get busy() { return held !== null; },
      setEnabled(value) {
        enabled = value;
        if (value) return;
        early = null;
        cancel();
      },
      dispose() {
        for (const [target, type, handler, options] of bindings) target.removeEventListener(type, handler, options);
        waiting = held = early = null;
      },
    };
  }

  Gaeshi.createHands = createHands;
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
