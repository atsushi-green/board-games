// 各席の顔のボタン・名札・ふえ。押されているかどうかの判定は共通の touch.js が持ち、
// ここは見た目と、ふえ・指さしのボタンだけを受け持つ。
(function (Ookami) {
  'use strict';
  const { faceSvg } = Ookami.sprites;
  const { onTap } = globalThis.Chabudai;

  const WHISTLE_ICON = `<svg viewBox="0 0 34 24" aria-hidden="true">
    <path d="M14 4H33V11H25A10 10 0 1 1 14 4.6Z" fill="currentColor"/><circle cx="15" cy="14" r="4" class="hole"/>
    <path d="M7 1.6 5.4-1M2.6 5 0 3.4M12.4 0.6 12.4-2.4" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>`;

  // CPU の席では、ボタンの上に手が出てくる。人の指と同じように、いつ押しているかが見える
  const PAW = `<g class="so-paw"><ellipse cy="14" rx="19" ry="17" fill="#57637c"/><ellipse cy="13" rx="17" ry="15" fill="#7d8aa3"/>
    <circle cx="-12" cy="-3" r="6.4" fill="#7d8aa3"/><circle cy="-7" r="6.8" fill="#7d8aa3"/><circle cx="12" cy="-3" r="6.4" fill="#7d8aa3"/>
    <ellipse cy="14" rx="8" ry="6.5" fill="#f2a9a6"/></g>`;

  function createPads(players, { onWhistle }) {
    const layer = document.createElement('div');
    const speech = document.createElement('div');
    layer.className = 'so-pads';
    speech.className = 'so-pads so-speech';

    const pads = players.map((player, i) => {
      const node = document.createElement('div');
      const above = document.createElement('div');
      node.className = above.className = 'so-pad';
      node.style.setProperty('--c', player.color);
      above.style.setProperty('--c', player.color);
      node.innerHTML = `
        <svg class="so-face" viewBox="-60 -60 120 120" aria-hidden="true">
          <circle class="so-face-shadow" cx="4" cy="7" r="50"/>
          <g class="so-face-disc"><circle r="50" class="ring"/><circle r="43" class="inside"/>${faceSvg()}</g>
          <circle class="so-face-halo" r="56"/>${player.isBot ? PAW : ''}
        </svg>
        <div class="so-tag"><div class="so-name"></div><div class="so-score"><i class="so-crown" aria-hidden="true"></i><b>0</b>てん</div></div>
        <button type="button" class="so-whistle"><span>${WHISTLE_ICON}</span>ふえ</button>`;
      above.innerHTML = '<div class="so-say"></div><div class="so-plus"></div><button type="button" class="so-pick" hidden><b></b></button>';
      const name = node.querySelector('.so-name');
      name.textContent = player.name;
      name.style.setProperty('--fit', Math.min(1, 6.4 / player.name.length));
      const whistle = node.querySelector('.so-whistle');
      whistle.setAttribute('aria-label', `${player.name}のふえ`);
      whistle.disabled = true;
      if (!player.isBot) onTap(whistle, () => onWhistle(i));
      const [say, plus, pickButton] = above.children;
      let onPick = null;
      onTap(pickButton, () => onPick?.(i));
      layer.append(node);
      speech.append(above);
      return {
        node, above, say, plus, whistle, pickButton, score: node.querySelector('.so-score b'),
        ask(text, callback) {
          onPick = callback;
          pickButton.hidden = !callback;
          pickButton.firstChild.textContent = text;
        },
      };
    });

    return {
      layer,
      speech,
      resize(layout) {
        layout.pads.forEach(({ frame, side }, i) => {
          for (const { style } of [pads[i].node, pads[i].above]) {
            style.setProperty('--u', `${layout.unit}px`);
            style.setProperty('--side', side);
            style.transform = `translate(${frame.x}px, ${frame.y}px) rotate(${frame.angle}deg)`;
          }
        });
      },
      /** state: idle | call | play | court | accused | caught | rest | win */
      setState(i, state) { pads[i].node.dataset.state = state; },
      setHeld(i, held) { pads[i].node.classList.toggle('is-held', held); },
      setLost(i, lost) { pads[i].node.classList.toggle('is-lost', lost); },
      setLeader(i, leader) { pads[i].node.classList.toggle('is-leader', leader); },
      setScore(i, value) { pads[i].score.textContent = value; },
      /** left は残り回数。ready が false の間は、残っていてもまだふけない */
      setWhistle(i, left, ready) {
        const { whistle } = pads[i];
        whistle.disabled = !ready || left === 0 || players[i].isBot;
        whistle.classList.toggle('is-ready', ready && left > 0);
        whistle.classList.toggle('is-empty', left === 0);
      },
      say(i, text, tone = '') {
        if (pads[i].say.textContent !== text) pads[i].say.textContent = text;
        pads[i].say.dataset.tone = tone;
      },
      /** by 以外の席に「この人！」のボタンを出す。onPick を省くと消す */
      askWho(by, onPick = null) {
        pads.forEach((pad, i) => pad.ask('この人！', onPick && i !== by ? onPick : null));
      },
      /** 名札の上に「+5」などをふわっと出す */
      pop(i, text, tone = '') {
        const { plus } = pads[i];
        plus.textContent = text;
        plus.className = 'so-plus';
        void plus.offsetWidth; // アニメーションを頭からやり直す
        plus.className = `so-plus go ${tone}`;
      },
    };
  }

  Ookami.createPads = createPads;
})(globalThis.ShiranpuriOokami = globalThis.ShiranpuriOokami || {});
