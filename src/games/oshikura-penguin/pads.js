// 各席のダイヤルと名札の見た目。指の判定は dials.js が受け持つ。
(function (Penguin) {
  'use strict';
  const { SLIDE } = Penguin.config;
  const { drawPenguin } = Penguin.sprites;

  const REACH = 41; // つまみが動く半径（ダイヤルの絵は半径 50）
  const ROUND = 2 * Math.PI * 55; // 残り時間の輪の長さ

  // CPU の席では、ダイヤルの上に手が出てくる。人の指と同じように、いつ動かしているかが見える
  const PAW = `<g class="op-paw"><ellipse cy="22" rx="17" ry="17" fill="#57637c"/><ellipse cy="21" rx="15" ry="15" fill="#7d8aa3"/>
    <circle cx="-10" cy="6" r="5.6" fill="#7d8aa3"/><circle cy="3" r="6" fill="#7d8aa3"/><circle cx="10" cy="6" r="5.6" fill="#7d8aa3"/></g>`;
  const FLAKE = [0, 60, 120].map((a) => `<g transform="rotate(${a})"><path d="M0-34V34M-7-28 0-20 7-28M-7 28 0 20 7 28"/></g>`).join('');

  function createPads(players) {
    const layer = document.createElement('div');
    const speech = document.createElement('div');
    layer.className = 'op-pads';
    speech.className = 'op-pads op-speech';

    const pads = players.map((player) => {
      const node = document.createElement('div');
      const above = document.createElement('div');
      node.className = above.className = 'op-pad';
      for (const { style } of [node, above]) style.setProperty('--c', player.color);
      node.innerHTML = `
        <svg class="op-dial" viewBox="-60 -60 120 120" aria-hidden="true">
          <circle class="shadow" cx="4" cy="7" r="52"/><circle class="ring" r="51"/><circle class="inside" r="44"/>
          <path class="marks" d="${Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    const from = i % 6 ? 39 : 35;
    return `M${(Math.cos(a) * from).toFixed(1)} ${(Math.sin(a) * from).toFixed(1)}L${(Math.cos(a) * 41.5).toFixed(1)} ${(Math.sin(a) * 41.5).toFixed(1)}`;
  }).join('')}"/>
        </svg>
        <canvas class="op-mini" aria-hidden="true"></canvas>
        <svg class="op-dial" viewBox="-60 -60 120 120" aria-hidden="true">
          <g class="op-pull"><line class="edge"/><line class="core"/><circle class="knob" r="13"/></g>
          <g class="op-cover"><circle r="44"/><g class="flake">${FLAKE}</g><text y="13">？</text></g>
          <circle class="op-timer" r="55" transform="rotate(-90)" stroke-dasharray="${ROUND}"/>
          <circle class="op-halo" r="55"/>${player.isBot ? PAW : ''}
        </svg>
        <div class="op-tag"><div class="op-name"></div><div class="op-score"><i class="op-crown" aria-hidden="true"></i><b>0</b>てん</div></div>`;
      above.innerHTML = '<div class="op-say"></div><div class="op-plus"></div>';
      const name = node.querySelector('.op-name');
      name.textContent = player.name;
      name.style.setProperty('--fit', Math.min(1, 6.4 / player.name.length));
      const mini = node.querySelector('.op-mini');
      mini.width = mini.height = 200;
      const ctx = mini.getContext('2d');
      ctx.setTransform(1.1, 0, 0, 1.1, 100, 100);
      drawPenguin(ctx, { color: player.color });
      layer.append(node);
      speech.append(above);
      const find = (selector) => node.querySelector(selector);
      return {
        node, above, mini, turn: 0, angle: 0, say: above.querySelector('.op-say'), plus: above.querySelector('.op-plus'),
        score: find('.op-score b'), knob: find('.knob'), lines: node.querySelectorAll('.op-pull line'), timer: find('.op-timer'), paw: find('.op-paw'),
      };
    });

    return {
      layer,
      speech,
      resize(layout) {
        layout.pads.forEach(({ frame, side }, i) => {
          pads[i].angle = (frame.angle * Math.PI) / 180;
          for (const { style } of [pads[i].node, pads[i].above]) {
            style.setProperty('--u', `${layout.unit}px`);
            style.setProperty('--side', side);
            style.transform = `translate(${frame.x}px, ${frame.y}px) rotate(${frame.angle}deg)`;
          }
        });
      },
      /** way は画面での向きと強さ。まだ決めていなければ null */
      setAim(i, way) {
        const pad = pads[i];
        const pull = way ? Math.hypot(way.x, way.y) : 0;
        const moving = pull >= SLIDE.dead;
        const [cos, sin] = [Math.cos(-pad.angle), Math.sin(-pad.angle)];
        const x = way ? (way.x * cos - way.y * sin) * REACH : 0;
        const y = way ? (way.x * sin + way.y * cos) * REACH : 0;
        pad.node.classList.toggle('is-aimed', moving);
        pad.node.classList.toggle('is-still', Boolean(way) && !moving);
        for (const line of pad.lines) {
          line.setAttribute('x2', x);
          line.setAttribute('y2', y);
        }
        pad.knob.setAttribute('cx', x);
        pad.knob.setAttribute('cy', y);
        pad.paw?.setAttribute('transform', `translate(${x} ${y})`);
        // 真ん中のペンギンが、ねらいの方を向く。まだのときは、席の人から見て奥を向く
        const goal = moving ? Math.atan2(y, x) : -Math.PI / 2;
        pad.turn += Math.atan2(Math.sin(goal - pad.turn), Math.cos(goal - pad.turn));
        pad.mini.style.transform = `rotate(${pad.turn}rad)`;
      },
      /** state: idle | call（さわってほしい） | open（ねらい中） | win | rest */
      setState(i, state) { pads[i].node.dataset.state = state; },
      setHeld(i, held) { pads[i].node.classList.toggle('is-held', held); },
      setLeader(i, leader) { pads[i].node.classList.toggle('is-leader', leader); },
      setScore(i, value) { pads[i].score.textContent = value; },
      /** 残り時間。1 で満タン。null で消す */
      setTimer(rest) {
        for (const { timer } of pads) {
          timer.style.opacity = rest === null ? 0 : 1;
          if (rest !== null) timer.setAttribute('stroke-dashoffset', ROUND * (1 - rest));
        }
      },
      /** ふぶきの間は、ダイヤルも雪でかくれる */
      setStorm(on) { layer.classList.toggle('is-storm', on); },
      say(i, text, tone = '') {
        if (pads[i].say.textContent !== text) pads[i].say.textContent = text;
        pads[i].say.dataset.tone = tone;
      },
      /** 名札の上に「+1」などをふわっと出す */
      pop(i, text) {
        const { plus } = pads[i];
        plus.textContent = text;
        plus.className = 'op-plus';
        void plus.offsetWidth; // アニメーションを頭からやり直す
        plus.className = 'op-plus go';
      },
    };
  }

  Penguin.createPads = createPads;
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
