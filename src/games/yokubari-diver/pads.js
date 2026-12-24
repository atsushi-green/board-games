// 各席の浮き輪ボタンと名札。押されているかどうかの判定は共通の touch.js が持ち、
// ここは見た目だけを受け持つ。
(function (Diver) {
  'use strict';

  const GEM_ICON = '<svg class="yd-gem" viewBox="-13 -13 26 28" aria-hidden="true"><path d="M-11-5-6-11H6L11-5 0 13Z" fill="#ff4f6d"/><path d="M-6-11H6L5-5H-5Z" fill="#ffb9c4"/><path d="M-11-5-6-11-5-5Z" fill="#ff97a7"/><path d="M5-5H11L0 13Z" fill="#b8384f"/></svg>';

  /** 白と席の色が交互に並ぶ浮き輪 */
  function floatSvg() {
    const wedge = (i) => {
      const a = (i / 8) * Math.PI * 2;
      const b = ((i + 1) / 8) * Math.PI * 2;
      const p = (r, t) => `${(Math.cos(t) * r).toFixed(2)} ${(Math.sin(t) * r).toFixed(2)}`;
      return `<path d="M${p(50, a)}A50 50 0 0 1 ${p(50, b)}L${p(23, b)}A23 23 0 0 0 ${p(23, a)}Z" class="${i % 2 ? 'w' : 'c'}"/>`;
    };
    return `<svg class="yd-float" viewBox="-60 -60 120 120" aria-hidden="true">
      <circle class="yd-float-shadow" cx="5" cy="7" r="50"/>
      <circle class="yd-float-water" r="26"/>
      <g class="yd-float-ring">${Array.from({ length: 8 }, (_, i) => wedge(i)).join('')}
        <circle r="48.5" class="edge"/><circle r="24" class="edge"/>
        <path d="M-37-21A43 43 0 0 1-12-41" class="shine"/></g>
      <circle class="yd-float-halo" r="56"/>
    </svg>`;
  }

  /** 層は2枚。浮き輪と名札はダイバーの絵の下、ふきだしは絵の上に重ねる */
  function createPads(players) {
    const layer = document.createElement('div');
    const speech = document.createElement('div');
    layer.className = speech.className = 'yd-pads';

    const pads = players.map((player) => {
      const node = document.createElement('div');
      const above = document.createElement('div');
      node.className = above.className = 'yd-pad';
      node.style.setProperty('--c', player.color);
      node.innerHTML = `
        ${floatSvg()}
        <div class="yd-tag">
          <div class="yd-name"></div>
          <div class="yd-carry">${GEM_ICON}<b>0</b></div>
          <div class="yd-bank"><i class="yd-crown" aria-hidden="true"></i>確定 <b>0</b></div>
        </div>`;
      above.innerHTML = '<div class="yd-say"></div><div class="yd-plus"></div>';
      const name = node.querySelector('.yd-name');
      name.textContent = player.name;
      name.style.setProperty('--fit', Math.min(1, 6.4 / player.name.length));
      layer.append(node);
      speech.append(above);
      const [say, plus] = above.children;
      return { node, above, say, plus, carry: node.querySelector('.yd-carry b'), bank: node.querySelector('.yd-bank b') };
    });

    return {
      layer,
      speech,
      resize(layout) {
        layout.pads.forEach(({ frame, side }, i) => {
          for (const { style } of [pads[i].node, pads[i].above]) {
            style.setProperty('--u', `${layout.unit}px`);
            style.setProperty('--side', side);
            style.left = `${frame.x}px`;
            style.top = `${frame.y}px`;
            style.transform = `rotate(${frame.angle}deg)`;
          }
        });
      },
      /** state: wait | call | dive | rise | boat | down | rest | win */
      setState(i, state) { pads[i].node.dataset.state = state; },
      setHeld(i, held) { pads[i].node.classList.toggle('is-held', held); },
      setLost(i, lost) { pads[i].node.classList.toggle('is-lost', lost); },
      setLeader(i, leader) { pads[i].node.classList.toggle('is-leader', leader); },
      say(i, text, tone = '') {
        if (pads[i].say.textContent !== text) pads[i].say.textContent = text;
        pads[i].say.dataset.tone = tone;
      },
      setCarry(i, value) { pads[i].carry.textContent = value; },
      setBank(i, value) { pads[i].bank.textContent = value; },
      /** 名札の上に「+12」などをふわっと出す */
      pop(i, text, tone = '') {
        const { plus } = pads[i];
        plus.textContent = text;
        plus.className = 'yd-plus';
        void plus.offsetWidth; // アニメーションを頭からやり直す
        plus.className = `yd-plus go ${tone}`;
      },
    };
  }

  Diver.createPads = createPads;
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
