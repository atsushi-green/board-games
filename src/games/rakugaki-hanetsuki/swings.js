// 羽子板をふる指の動きを読みとる。次の3通りの、どれで遊んでもよい。
//   ・触れて、すぐはじく … 触れてから、はじくまでの間を「ふった間」とする
//   ・先に指をおいておき、はじく … 動きだしてからを「ふった間」とする
//   ・ポンとたたく … 向きは決まらない（打ってきた人へ返す）
(function (Hane) {
  'use strict';
  const { FLICK } = Hane.config;

  /**
   * now() はいまの時刻（ミリ秒）、unit() は羽子板の座標の1が画面で何 px か。
   * onSwing(key, { from, until, angle, power, still })
   *   angle … はじいた向き（画面での角度）。たたいただけなら null
   *   still … 触れたまま動かない。羽根が来ていればたたいたことにするが、来ていなければ、指をおいただけ
   */
  function createSwings({ now, unit, onSwing }) {
    const fingers = new Map(); // key → { at, x, y, state, trail }。state: fresh（触れたばかり） | rest（おいている） | used（ふりおわった）

    const powerOf = (speed) => (speed >= FLICK.hard ? 'hard' : speed <= FLICK.soft ? 'soft' : 'plain');

    function flick(key, finger, start, x, y) {
      const until = now();
      const [dx, dy] = [x - start.x, y - start.y];
      const speed = Math.hypot(dx, dy) / unit() / Math.max(8, until - start.at);
      finger.state = 'used';
      onSwing(key, { from: start.at, until, angle: Math.atan2(dy, dx), power: powerOf(speed), still: false });
    }

    /** ms だけ前にいた場所。それより前から触れていなければ、触れた場所 */
    function earlier(finger, ms) {
      const { trail } = finger;
      while (trail.length > 1 && trail[1].at <= now() - ms) trail.shift();
      return trail[0];
    }

    return {
      down(key, x, y) {
        const at = now();
        fingers.set(key, { at, x, y, state: 'fresh', trail: [{ at, x, y }] });
      },
      move(key, x, y) {
        const finger = fingers.get(key);
        if (!finger) return;
        finger.trail.push({ at: now(), x, y });
        const far = (from) => Math.hypot(x - from.x, y - from.y) / unit();
        if (finger.state === 'fresh') {
          if (far(finger) >= FLICK.far) flick(key, finger, finger, x, y);
          return;
        }
        const before = earlier(finger, FLICK.rest);
        if (finger.state === 'rest' && far(before) >= FLICK.far) flick(key, finger, before, x, y);
        else if (finger.state === 'used' && far(before) < FLICK.far * 0.3) finger.state = 'rest'; // 止まったら、もう一度はじける
      },
      up(key) {
        const finger = fingers.get(key);
        fingers.delete(key);
        if (finger?.state === 'fresh') onSwing(key, { from: finger.at, until: now(), angle: null, power: 'plain', still: false });
      },
      /** 毎フレーム呼ぶ。触れたまま動かない指を見つける */
      tick() {
        for (const [key, finger] of fingers) {
          if (finger.state !== 'fresh' || now() - finger.at <= FLICK.gesture) continue;
          finger.state = 'rest';
          onSwing(key, { from: finger.at, until: finger.at, angle: null, power: 'plain', still: true });
        }
      },
      /** 触れたばかりで、まだどうふるか決まっていない指の、触れた時刻。なければ null */
      freshSince(key) {
        const finger = fingers.get(key);
        return finger?.state === 'fresh' ? finger.at : null;
      },
      clear() { fingers.clear(); },
    };
  }

  Hane.createSwings = createSwings;
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
