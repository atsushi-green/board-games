// 描画が追いつかない端末で、少しずつ解像度を下げる。
(function (Chabudai) {
  'use strict';

  const STEPS = [2, 1.5, 1.15, 0.85]; // 解像度の段（画面の 1px に、何画素で描くか）

  /**
   * 毎フレーム tick() を呼ぶ。解像度を変えたいときに onChange() を呼ぶので、ratio で描き直す。
   * いちばん下げても速くならなければ、遅い原因は描画ではない（iPad の低電力モードなど）ので元に戻す。
   */
  function createQuality(onChange) {
    const screen = globalThis.devicePixelRatio || 1;
    let step = Math.max(0, STEPS.filter((r) => r >= screen).length - 1);
    let last = 0;
    let times = [];
    let first = null; // 下げはじめる前の段と、1コマの時間
    let settled = false;
    return {
      get ratio() { return Math.min(STEPS[step], screen); },
      tick() {
        const now = performance.now();
        const ms = now - last;
        last = now;
        if (settled || ms > 200) return; // 200ms を超えるのは、裏に回っていたとき
        times.push(ms);
        if (times.length < 90) return;
        const typical = times.sort((a, b) => a - b)[45];
        times = [];
        if (typical < 24) return;
        if (step < STEPS.length - 1) {
          first ??= { step, typical };
          step += 1;
          onChange();
        } else if (first && typical > first.typical * 0.92) {
          step = first.step;
          settled = true;
          onChange();
        }
      },
    };
  }

  Chabudai.createQuality = createQuality;
})(globalThis.Chabudai = globalThis.Chabudai || {});
