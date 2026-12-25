// 席ごとの「引いて動かす」操作を受けとる。何人が同時に触れても、指ごとに自分の分だけを動かす。
//
// 使う側には、指の位置をそのまま渡す。指をはなしても、さいごの位置で決めたことが残るので、
// OS に入力を打ち切られても（pointercancel。詳しくは touch.js）消えず、もう一度触れれば続きから動かせる。
(function (Chabudai) {
  'use strict';

  /**
   * pick(x, y) … そこに触れたとき動かすもの（席番号など）を返す。なければ null
   * onDrag(key, x, y, first, stamp) … 指の位置が届く。first は触れた瞬間だけ true。stamp は触れた時刻（ミリ秒。速さを測るとき用）
   * onHold(key, held) … 触れているか
   */
  function createDrags(root, { pick, onDrag, onHold = () => {} }) {
    const fingers = new Map(); // pointerId → key
    let enabled = true;

    function onDown(event) {
      if (!enabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
      if (event.target.closest?.('button, input, a, [data-ui]')) return;
      const key = pick(event.clientX, event.clientY);
      if (key === null) return;
      for (const [id, other] of fingers) if (other === key) fingers.delete(id); // あとから触れた指が引きつぐ
      fingers.set(event.pointerId, key);
      onHold(key, true);
      onDrag(key, event.clientX, event.clientY, true, event.timeStamp);
    }

    function onMove(event) {
      const key = fingers.get(event.pointerId);
      if (key !== undefined) onDrag(key, event.clientX, event.clientY, false, event.timeStamp);
    }

    function onUp(event) {
      const key = fingers.get(event.pointerId);
      if (key === undefined) return;
      fingers.delete(event.pointerId);
      onHold(key, false);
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
      setEnabled(value) {
        enabled = value;
        if (value) return;
        for (const key of fingers.values()) onHold(key, false);
        fingers.clear();
      },
      dispose() {
        for (const [target, type, handler, options] of bindings) target.removeEventListener(type, handler, options);
        fingers.clear();
      },
    };
  }

  Chabudai.createDrags = createDrags;
})(globalThis.Chabudai = globalThis.Chabudai || {});
