// 一時停止できる時計。ゲーム中の「待つ」と動きはすべてこれを通すので、
// pause() ひとつで進行も動きも丸ごと止まる。
// stop() したあとは、待っていた処理は二度と再開しない（途中でゲームをやめたとき用）。
(function (Chabudai) {
  'use strict';

  const MAX_STEP = 100; // 画面が裏に回って戻ったとき、時間が一気に飛ばないように（ミリ秒）

  const EASE = {
    linear: (k) => k,
    in: (k) => k * k,
    out: (k) => 1 - (1 - k) ** 3,
    inOut: (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2),
    // 少し行きすぎてから戻る
    back: (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2,
  };

  function createClock() {
    const waits = new Set();
    const listeners = new Set();
    let now = 0;
    let last = null;
    let paused = false;
    let stopped = false;
    let speed = 1;
    let raf = requestAnimationFrame(frame);

    function frame(time) {
      raf = requestAnimationFrame(frame);
      const dt = last === null ? 0 : Math.min(time - last, MAX_STEP);
      last = time;
      if (paused) return;
      now += dt * speed;
      for (const wait of [...waits]) {
        if (now >= wait.at) {
          waits.delete(wait);
          wait.resolve();
        }
      }
      for (const listener of [...listeners]) listener((dt * speed) / 1000, now);
    }

    /** 毎フレーム listener(経過秒, 時刻ミリ秒) を呼ぶ。返り値で解除 */
    function onFrame(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }

    const wait = (ms) => new Promise((resolve) => { waits.add({ at: now + ms, resolve }); });

    /** ms かけて step(0→1) を呼び続ける */
    function tween(ms, step, ease = EASE.inOut) {
      const from = now;
      step(ease(0));
      return new Promise((resolve) => {
        const off = onFrame(() => {
          const k = Math.min(1, (now - from) / ms);
          step(ease(k));
          if (k === 1) {
            off();
            resolve();
          }
        });
      });
    }

    return {
      get now() { return now; },
      get paused() { return paused; },
      onFrame,
      wait,
      tween,
      pause() { paused = true; },
      resume() { paused = false; },
      setSpeed(value) { speed = value; },
      stop() {
        if (stopped) return;
        stopped = true;
        cancelAnimationFrame(raf);
        waits.clear();
        listeners.clear();
      },
    };
  }

  Chabudai.createClock = createClock;
  Chabudai.EASE = EASE;
})(globalThis.Chabudai = globalThis.Chabudai || {});
