// 各席の名札（名前・点・はちまき・できばえ）と、台の上に押す順位のはんこ。台の絵そのものは stage.js が描く。
(function (Shokudo) {
  'use strict';

  // はなまる。うずまきから花びらまで、ひと筆で描く
  const HANAMARU = (() => {
    const points = [];
    for (let i = 0; i <= 90; i++) {
      const [a, r] = [(i / 90) * Math.PI * 5, 3 + (i / 90) * 25];
      points.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    for (let i = 0; i <= 96; i++) {
      const a = Math.PI * 5 + (i / 96) * Math.PI * 2;
      const r = 31 + 9 * Math.abs(Math.sin((i / 96) * Math.PI * 8));
      points.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`;
  })();

  function createPads(players, { onBand }) {
    const layer = document.createElement('div');
    layer.className = 'ms-pads';

    const pads = players.map((player, i) => {
      const node = document.createElement('div');
      node.className = 'ms-pad';
      node.style.setProperty('--c', player.color);
      node.innerHTML = `
        <div class="ms-strip">
          <div class="ms-name"></div>
          <div class="ms-score"><i class="ms-crown" aria-hidden="true"></i><b>0</b>点</div>
          <button type="button" class="ms-band"${player.isBot ? ' tabindex="-1"' : ''}><svg viewBox="0 0 40 20" aria-hidden="true"><path d="M4 12C12 5 28 5 36 12" stroke="#fff" stroke-width="8"/><path d="M4 12C12 5 28 5 36 12" stroke="#e23b2e" stroke-width="8" stroke-dasharray="4 5"/></svg>2倍</button>
          <div class="ms-verdict"><b></b><span></span></div>
          <div class="ms-time"><i></i></div>
        </div>
        <div class="ms-stamp"><svg viewBox="-44 -44 88 88" aria-hidden="true"><path d="${HANAMARU}" pathLength="100"/></svg><b></b></div>
        <div class="ms-exact">ぴったり！</div>
        <div class="ms-say"></div><div class="ms-plus"></div>`;
      const find = (selector) => node.querySelector(selector);
      const name = find('.ms-name');
      name.textContent = player.name;
      name.style.setProperty('--fit', Math.min(1, 5.4 / player.name.length));
      const band = find('.ms-band');
      band.setAttribute('aria-label', `${player.name}：はちまきをしめて2倍`);
      if (!player.isBot) globalThis.Chabudai.onTap(band, () => onBand(i));
      layer.append(node);
      return {
        node, band, score: find('.ms-score b'), time: find('.ms-time i'), say: find('.ms-say'), plus: find('.ms-plus'),
        value: find('.ms-verdict b'), goal: find('.ms-verdict span'), rank: find('.ms-stamp b'),
      };
    });

    return {
      layer,
      resize(layout) {
        layout.pads.forEach(({ frame }, i) => {
          const { style } = pads[i].node;
          style.setProperty('--u', `${layout.unit}px`);
          style.transform = `translate(${frame.x}px, ${frame.y}px) rotate(${frame.angle}deg)`;
        });
      },
      setScore(i, value) { pads[i].score.textContent = value; },
      setLeader(i, leader) { pads[i].node.classList.toggle('is-leader', leader); },
      /** はちまき。state: ready（使える） | off（いまは使えない） | on（しめた） | gone（使いおわった） */
      setBand(i, state) {
        pads[i].node.dataset.band = state;
        pads[i].band.disabled = players[i].isBot || (state !== 'ready' && state !== 'on');
      },
      /** 残り時間。1 で満タン。null で消す */
      setTimer(rest) {
        for (const { time } of pads) {
          time.parentNode.style.opacity = rest === null ? 0 : 1;
          if (rest !== null) time.style.transform = `scaleX(${rest})`;
        }
      },
      /** できばえと、それにそえる文 */
      setVerdict(i, value, goal) {
        pads[i].node.classList.add('is-judged');
        for (const [line, text] of [[pads[i].value, value], [pads[i].goal, goal]]) {
          line.textContent = text;
          line.style.fontSize = '';
          const room = line.parentNode.clientWidth * 0.9;
          if (line.offsetWidth > room) line.style.fontSize = `${(parseFloat(getComputedStyle(line).fontSize) * room) / line.offsetWidth}px`;
        }
      },
      stamp(i, rank, exact) {
        pads[i].rank.textContent = `${rank}位`;
        pads[i].node.dataset.rank = rank === 1 ? 'best' : 'other';
        pads[i].node.classList.toggle('is-exact', exact);
      },
      wipe(i) {
        pads[i].node.classList.remove('is-judged', 'is-exact');
        delete pads[i].node.dataset.rank;
      },
      say(i, text, tone = '') {
        if (pads[i].say.textContent !== text) pads[i].say.textContent = text;
        pads[i].say.dataset.tone = tone;
      },
      /** 名札の上に「+3」などをふわっと出す */
      pop(i, text) {
        const { plus } = pads[i];
        plus.textContent = text;
        plus.className = 'ms-plus';
        void plus.offsetWidth; // アニメーションを頭からやり直す
        plus.className = 'ms-plus go';
      },
    };
  }

  Shokudo.createPads = createPads;
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
