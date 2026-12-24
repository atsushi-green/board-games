// 席ごとのボタン（1人1個）の同時押しを扱う。指・マウス・キーボードのどれでも押せる。
//
// 操作は2通り：
//   hold … 指を置いているあいだ押されている（既定）
//   tap  … タップするたびに押す／離すが入れ替わる
//
// iPadOS 26 以降には、4〜5本の指が「ほぼ同時に」触れて動くと、OS が全部の指の入力を
// 打ち切ってしまう不具合がある（設定では防げず、27 でも再現報告あり）。打ち切られた席は
// lost にして知らせ、ゲーム側で置きなおしてもらう。時間差で触れた指と、指を離す動きは
// 影響を受けないので、ゲームの大事な判断は「離す」側に割り当てること。
(function (Chabudai) {
  'use strict';
  const { SEAT_KEYS } = Chabudai.seats;

  const MASS_CANCEL = { fingers: 3, within: 400 }; // これだけまとめて途切れたら OS のしわざとみなす

  function createTouchPads(surface, { mode = 'hold', onChange = () => {}, onMiss = () => {}, onMassCancel = () => {} } = {}) {
    const pads = new Map(); // 席番号 → { area, held, lost, pointers }
    const owner = new Map(); // pointerId → 席番号
    let enabled = true;
    let recentCancels = [];

    const padAt = (x, y) => {
      let best = null;
      for (const [seat, pad] of pads) {
        const distance = pad.area(x, y);
        if (distance !== null && (!best || distance < best.distance)) best = { seat, distance };
      }
      return best?.seat ?? null;
    };

    function setHeld(seat, held, cause) {
      const pad = pads.get(seat);
      if (!pad || pad.held === held) return;
      pad.held = held;
      onChange(seat, held, cause);
    }

    function press(seat, pointer) {
      const pad = pads.get(seat);
      pad.pointers.add(pointer);
      pad.lost = false;
      setHeld(seat, mode === 'tap' ? !pad.held : true, 'press');
    }

    function release(seat, pointer, cancelled) {
      const pad = pads.get(seat);
      if (!pad || !pad.pointers.delete(pointer)) return;
      if (mode === 'tap' || pad.pointers.size > 0) return;
      if (cancelled && pad.held) pad.lost = true;
      setHeld(seat, false, cancelled ? 'cancel' : 'release');
    }

    function onDown(event) {
      if (!enabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
      if (event.target.closest?.('button, input, a, [data-ui]')) return;
      const seat = padAt(event.clientX, event.clientY);
      if (seat === null) {
        onMiss(event.clientX, event.clientY);
        return;
      }
      owner.set(event.pointerId, seat);
      press(seat, event.pointerId);
    }

    function onUp(event) {
      const seat = owner.get(event.pointerId);
      if (seat === undefined) return;
      owner.delete(event.pointerId);
      const cancelled = event.type === 'pointercancel';
      if (cancelled && enabled) {
        recentCancels = [...recentCancels.filter((t) => event.timeStamp - t < MASS_CANCEL.within), event.timeStamp];
        if (recentCancels.length === MASS_CANCEL.fingers) onMassCancel();
      }
      // 一時停止中に離した指も「途切れた」扱いにして、再開したら置きなおしてもらう
      release(seat, event.pointerId, cancelled || !enabled);
    }

    function onKey(event) {
      const seat = SEAT_KEYS.indexOf(event.code);
      if (!enabled || event.repeat || !pads.has(seat) || event.target.closest?.('input')) return;
      if (event.type === 'keydown') press(seat, event.code);
      else release(seat, event.code, false);
    }

    // 長押しの選択・拡大鏡・ダブルタップ拡大を止める。ボタンや入力欄のクリックは邪魔しない
    function onTouchStart(event) {
      if (event.cancelable && !event.target.closest?.('button, input, a, [data-ui]')) event.preventDefault();
    }
    const prevent = (event) => event.preventDefault();

    const bindings = [
      [surface, 'pointerdown', onDown],
      [window, 'pointerup', onUp],
      [window, 'pointercancel', onUp],
      [window, 'keydown', onKey],
      [window, 'keyup', onKey],
      [surface, 'touchstart', onTouchStart, { passive: false }],
      [surface, 'contextmenu', prevent],
      [document, 'gesturestart', prevent, { passive: false }],
    ];
    for (const [target, type, handler, options] of bindings) target.addEventListener(type, handler, options);

    return {
      get mode() { return mode; },
      /** 途中で変えたときは、途切れた席のことも、いま触れている指のことも忘れて仕切りなおす */
      setMode(value) {
        mode = value;
        owner.clear();
        for (const pad of pads.values()) {
          pad.lost = false;
          pad.pointers.clear();
        }
      },
      setEnabled(value) { enabled = value; },
      /** area(x, y) は、その席のボタンとみなす範囲なら中心からの距離、外なら null を返す関数 */
      place(seat, area) {
        const pad = pads.get(seat);
        if (pad) pad.area = area;
        else pads.set(seat, { area, held: false, lost: false, pointers: new Set() });
      },
      isHeld: (seat) => pads.get(seat)?.held ?? false,
      isLost: (seat) => pads.get(seat)?.lost ?? false,
      /** tap のときに、場面の変わり目で初期状態を決める。hold では指の状態が正なので何もしない */
      preset(seat, held) {
        if (mode === 'tap') setHeld(seat, held, 'preset');
      },
      /** CPU や自動操作から押す */
      set(seat, held) { setHeld(seat, held, 'auto'); },
      dispose() {
        for (const [target, type, handler, options] of bindings) target.removeEventListener(type, handler, options);
        pads.clear();
        owner.clear();
      },
    };
  }

  const TAP = { slop: 10, within: 1000 }; // これより動いた指はスクロール、長い接触は置いた手とみなす

  // 指で受けた直後に届く click は、同じ操作の二重なので捨てる。押したボタンが消えたあと、
  // その下にあった別のボタンへ届くこともあるので、画面全体で見張る（detail が 0 なのはキーボード）
  let tappedAt = -Infinity;
  document.addEventListener('click', (event) => {
    const twice = event.timeStamp - tappedAt < 500 && event.detail > 0 && !event.target.closest?.('input');
    if (!twice) return;
    event.stopPropagation();
    event.preventDefault();
  }, true);

  /**
   * ボタンが押されたら action を呼ぶ。ゲーム中に出すボタンには、click ではなく必ずこれを使う。
   * ほかの人の指が画面にのっている間は、ブラウザが別の指のタップから click を作ってくれないため、
   * 指で触れたときは touchend で受ける。マウスとキーボードは、ふつうの click で届く。
   */
  function onTap(node, action) {
    const starts = new Map(); // 指の番号 → 触れた位置と時刻
    node.addEventListener('touchstart', (event) => {
      for (const t of event.changedTouches) starts.set(t.identifier, { x: t.clientX, y: t.clientY, at: event.timeStamp });
    }, { passive: true });
    node.addEventListener('touchcancel', (event) => {
      for (const t of event.changedTouches) starts.delete(t.identifier);
    });
    node.addEventListener('touchend', (event) => {
      for (const t of event.changedTouches) {
        const from = starts.get(t.identifier);
        starts.delete(t.identifier);
        if (!from || node.disabled) continue;
        if (Math.hypot(t.clientX - from.x, t.clientY - from.y) > TAP.slop || event.timeStamp - from.at > TAP.within) continue;
        tappedAt = event.timeStamp;
        action(event);
        return;
      }
    });
    node.addEventListener('click', action);
  }

  Chabudai.createTouchPads = createTouchPads;
  Chabudai.onTap = onTap;
})(globalThis.Chabudai = globalThis.Chabudai || {});
