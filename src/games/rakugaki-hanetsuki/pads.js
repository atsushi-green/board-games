// 各席の名札（名前・ぬられた数・筆をにぎった数）と、ひとこと。羽子板の絵そのものは stage.js が描く。
(function (Hane) {
  'use strict';

  const BRUSH = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 18C2 13 4 11 7 10l3 3c-1 3-3 5-8 5z" fill="#17110e"/><path d="M8 9 16 1.500l2.500 2.500L11 12z" fill="#c98f45" stroke="#40210f" stroke-width="1"/></svg>';

  function createPads(players, limit) {
    const layer = document.createElement('div');
    layer.className = 'rh-pads';

    const pads = players.map((player) => {
      const node = document.createElement('div');
      node.className = 'rh-pad';
      node.style.setProperty('--c', player.color);
      node.innerHTML = `
        <div class="rh-plate">
          <div class="rh-name"></div>
          <div class="rh-marks" style="--n:${limit}">${'<i></i>'.repeat(limit)}</div>
          <div class="rh-aces">${BRUSH}<b>0</b></div>
        </div>
        <div class="rh-say"></div>`;
      const find = (selector) => node.querySelector(selector);
      const name = find('.rh-name');
      name.textContent = player.name;
      name.style.setProperty('--fit', Math.min(1, 3.85 / player.name.length));
      layer.append(node);
      return { node, marks: [...node.querySelectorAll('.rh-marks i')], aces: find('.rh-aces b'), say: find('.rh-say') };
    });

    /** ひとことを出す。名札の幅に入るように、長い文は字を小さくする */
    function write(i, text, tone) {
      const { say } = pads[i];
      if (say.textContent !== text) {
        const widest = Math.max(...text.split('\n').map((line) => line.length - (line.split(' ').length - 1) * 0.7));
        say.style.setProperty('--fit', Math.min(1, 8.3 / widest));
        say.textContent = text;
      }
      say.dataset.tone = tone;
    }

    return {
      layer,
      resize(layout) {
        layout.pads.forEach(({ frame }, i) => {
          const { style } = pads[i].node;
          style.setProperty('--u', `${layout.unit}px`);
          style.transform = `translate(${frame.x}px, ${frame.y}px) rotate(${frame.angle}deg)`;
        });
      },
      /** ぬられた数 */
      setInk(i, count) {
        pads[i].marks.forEach((mark, n) => mark.classList.toggle('on', n < count));
        pads[i].node.classList.toggle('is-close', count === limit - 1);
      },
      /** 筆をにぎった数 */
      setAces(i, count) { pads[i].aces.textContent = count; },
      setLeader(i, leader) { pads[i].node.classList.toggle('is-leader', leader); },
      say(i, text, tone = '') { write(i, text, tone); },
      /** 打ったときのひとこと。すぐに消える */
      cheer(i, text, tone) {
        write(i, text, '');
        void pads[i].say.offsetWidth; // アニメーションを頭からやり直す
        pads[i].say.dataset.tone = tone;
      },
    };
  }

  Hane.createPads = createPads;
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
