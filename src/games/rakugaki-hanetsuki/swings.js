// 羽子板をふる指の動きを読みとる。次の3通りの、どれで遊んでもよい。
//   ・触れて、すぐはじく … 触れた瞬間に、ふったことにする
//   ・先に指をおいておき、はじく … 動きだした瞬間に、ふったことにする
//   ・ポンとたたく … 向きは決まらない（打ってきた人へ返す）
(function (Hane) {
  'use strict';
  const { FLICK } = Hane.config;

  /**
   * now() はゲームの時刻（ミリ秒）、unit() は羽子板の座標の1が画面で何 px か。
   * down / move に渡す stamp は、指の速さを測るための時刻（event.timeStamp）。
   * onSwing(key, { at, angle, power, still })
   *   at    … ふった瞬間の、ゲームの時刻
   *   angle … はじいた向き（画面での角度）。たたいただけなら null
   *   still … 触れたまま動かない。触れたときに羽根をとらえていればたたいたことに、いなければ指をおいただけのことにする
   */
  function createSwings({ now, unit, onSwing }) {
    const fingers = new Map(); // key → { at, x, y, state, trail }。state: fresh（触れたばかり） | rest（おいている） | used（ふりおわった）

    /** いまの速さ（px / ミリ秒）。さいごの動きだけで測る（触れてから止まっていた間は数えない） */
    function speedOf({ trail }) {
      const last = trail[trail.length - 1];
      let i = trail.length - 2;
      while (i > 0 && last.stamp - trail[i].stamp < 7) i -= 1;
      const before = trail[i];
      return Math.hypot(last.x - before.x, last.y - before.y) / Math.max(7, last.stamp - before.stamp);
    }

    function flick(key, finger, at, from, x, y) {
      const speed = speedOf(finger);
      finger.state = 'used';
      onSwing(key, { at, angle: Math.atan2(y - from.y, x - from.x), power: speed >= FLICK.hard ? 'hard' : speed <= FLICK.soft ? 'soft' : 'plain', still: false });
    }

    /** ms だけ前にいた場所。それより前から触れていなければ、触れた場所 */
    function earlier({ trail }, ms) {
      while (trail.length > 2 && trail[1].at <= now() - ms) trail.shift();
      return trail[0];
    }

    return {
      down(key, x, y, stamp) {
        const at = now();
        fingers.set(key, { at, x, y, state: 'fresh', trail: [{ at, stamp, x, y }] });
      },
      move(key, x, y, stamp) {
        const finger = fingers.get(key);
        if (!finger) return;
        finger.trail.push({ at: now(), stamp, x, y });
        const far = (from) => Math.hypot(x - from.x, y - from.y) / unit();
        if (finger.state === 'fresh') {
          if (far(finger) >= FLICK.far) flick(key, finger, finger.at, finger, x, y);
          return;
        }
        const before = earlier(finger, FLICK.rest);
        if (finger.state === 'rest' && far(before) >= FLICK.far) flick(key, finger, Math.max(before.at, now() - FLICK.rest / 2), before, x, y);
        else if (finger.state === 'used' && far(before) < FLICK.far * 0.3) finger.state = 'rest'; // 止まったら、もう一度はじける
      },
      up(key) {
        const finger = fingers.get(key);
        fingers.delete(key);
        if (finger?.state === 'fresh') onSwing(key, { at: finger.at, angle: null, power: 'plain', still: false });
      },
      /** 毎フレーム呼ぶ。触れたまま動かない指を見つける */
      tick() {
        for (const [key, finger] of fingers) {
          if (finger.state !== 'fresh' || now() - finger.at <= FLICK.gesture) continue;
          finger.state = 'rest';
          onSwing(key, { at: finger.at, angle: null, power: 'plain', still: true });
        }
      },
    };
  }

  Hane.createSwings = createSwings;
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
