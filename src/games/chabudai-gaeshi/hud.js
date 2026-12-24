// 文字の表示。2人のお膳（名前・得点）と、ひとことの紙、台の上の大きな字幕、きけん度の札、
// 台を返すための手形。どれも読む人の方を向く。
(function (Gaeshi) {
  'use strict';
  const { DISHES } = Gaeshi.config;

  const element = (tag, className, parent) => {
    const node = document.createElement(tag);
    node.className = className;
    parent?.append(node);
    return node;
  };

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // 台のふちに添える左手。指先は上（奥）を向く。お皿の絵とあそびかたの挿絵でも使う
  const HAND = {
    fingers: 'M-12.7-29.8V0M-3.2-35.8V-4M6.2-33.8V-4M15.5-27V-2M-33.5-3.5L-20.5 15.5', // 太さ width の線
    palm: 'M-18-8H20V16Q18 32 0 32-14 32-18 14Z',
    width: 8.5,
  };
  const HAND_SVG = (() => {
    const shape = `<path d="${HAND.palm}"/><path class="fingers" d="${HAND.fingers}"/>`;
    return `<svg viewBox="-40 -46 72 84" aria-hidden="true"><g class="edge">${shape}</g><g class="skin">${shape}</g></svg>`;
  })();

  function createHud({ seats, front, players }) {
    const people = players.map((player) => {
      const node = element('div', 'cg-seat', seats);
      node.style.setProperty('--c', player.color);
      element('div', 'cg-zen', node);
      const band = element('div', 'cg-band', node);
      const name = element('span', 'cg-name', band);
      name.textContent = player.name;
      const score = element('b', '', band);
      const goal = element('small', '', band);
      const note = element('div', 'cg-note', seats);
      const plus = element('div', 'cg-plus', front);
      return { node, name, note, plus, score, goal, shown: 0 };
    });
    const captions = element('div', 'cg-captions', front);
    captions.setAttribute('aria-live', 'polite');
    const risk = element('div', 'cg-risk', front);
    risk.hidden = true;
    const grip = element('div', 'cg-grip', front);
    grip.hidden = true;
    grip.innerHTML = `<div class="left">${HAND_SVG}</div><div class="right">${HAND_SVG}</div><p><b>返す</b><span></span></p>`;
    let layout = null;
    let gripped = 0; // 手形を出している人
    let spoken = null; // いま出ている字幕 [大きい字, 小さい字, 調子]

    /** 長い名前は、得点の横に入る大きさまで縮める */
    function fitName({ name }) {
      name.style.setProperty('--fit', 1);
      const fit = name.clientWidth / name.scrollWidth;
      if (fit < 1) name.style.setProperty('--fit', fit * 0.95); // 端数で最後の字が欠けないように、少し余らせる
    }

    const pin = (node, x, y, angle, extra = '') => { node.style.transform = `translate(${x}px, ${y}px) rotate(${angle}deg) ${extra}`; };

    /** 字幕を読む向き。2人が同じ側に座っていれば1つでよい */
    const directions = () => [...new Set(layout.people.map(({ angle }) => angle))];

    function placeGrip() {
      const { table, people: spots } = layout;
      pin(grip, table.x, table.y, spots[gripped].angle);
      grip.style.setProperty('--r', `${table.r}px`);
    }

    function paintCaption(main, sub, tone) {
      captions.replaceChildren(...directions().map((angle, n, all) => {
        const node = element('div', `cg-caption ${tone}`);
        if (n > 0) node.setAttribute('aria-hidden', 'true');
        pin(node, layout.table.x, layout.table.y, angle, all.length > 1 ? `translateY(${layout.table.r * 0.44}px)` : '');
        const inner = element('div', '', node);
        element('b', '', inner).textContent = main;
        if (sub) element('span', '', inner).textContent = sub;
        return node;
      }));
    }

    return {
      resize(next) {
        layout = next;
        for (const root of [seats, front]) root.style.setProperty('--u', `${layout.unit}px`);
        people.forEach(({ node, note, plus }, i) => {
          const spot = layout.people[i];
          pin(node, spot.block.x, spot.block.y, spot.angle);
          for (const [key, value] of [['--w', spot.block.width], ['--d', spot.block.depth], ['--strip', layout.strip], ['--plate', layout.plate]]) node.style.setProperty(key, `${value}px`);
          pin(note, spot.note.x, spot.note.y, spot.angle, 'translate(-50%, -50%)');
          for (const [key, value] of [['--w', spot.note.width], ['--d', spot.note.depth]]) note.style.setProperty(key, `${value}px`);
          pin(plus, spot.plate.x, spot.plate.y, spot.angle);
        });
        people.forEach(fitName);
        for (const root of [captions, risk]) root.style.setProperty('--r', `${layout.table.r}px`);
        if (spoken) paintCaption(...spoken);
        placeGrip();
      },

      setGoal(target) {
        for (const { goal } of people) goal.textContent = `/${target}点`;
        people.forEach(fitName);
      },
      setScore(i, value) {
        people[i].shown = value;
        people[i].score.textContent = value;
      },
      /** 得点が数え上がる。step は1点ごとに呼ばれる */
      async countUp(i, value, clock, step) {
        const from = people[i].shown;
        await clock.tween(Math.min(1100, 260 + (value - from) * 55), (k) => {
          const now = Math.round(from + (value - from) * k);
          if (now === people[i].shown) return;
          people[i].shown = now;
          people[i].score.textContent = now;
          step(now - from);
        }, globalThis.Chabudai.EASE.linear);
      },
      /** お膳の上に「+12」をふわっと出す */
      pop(i, text) {
        const { plus } = people[i];
        plus.innerHTML = '';
        element('b', '', plus).textContent = text;
      },

      /** ひとことの紙。lines は [大きい字, 小さい字, …]。大きい字には要素も入れられる */
      say(i, title, ...lines) {
        const { note } = people[i];
        note.replaceChildren();
        note.classList.toggle('is-out', Boolean(title));
        if (!title) return;
        const head = element('b', '', note);
        head.append(...[title].flat());
        for (const text of lines.filter(Boolean)) element('span', '', note).append(...[text].flat());
      },
      /** いま動く人のお膳を目立たせる。null なら、だれも目立たせない */
      setTurn(i) { people.forEach(({ node, note }, n) => [node, note].forEach((el) => el.classList.toggle('is-turn', n === i))); },
      /** はなせば渡せる場所に来たとき、受けとるお膳を光らせる */
      setReady(i, ready) { people[i].node.classList.toggle('is-ready', ready); },
      setWinner(i) { people[i].node.classList.add('is-winner'); },

      /** 台の上の大きな字幕。どちらの席からも読めるように、向きごとに出す */
      caption(main, sub = '', tone = '') {
        spoken = [main, sub, tone];
        paintCaption(...spoken);
      },
      clearCaption() {
        spoken = null;
        captions.replaceChildren();
      },

      /** 運んでいる料理のそばに、いま置いたときのきけん度を出す。risk が null なら置けない場所 */
      showRisk(next) {
        risk.hidden = !next;
        if (!next) return;
        const { person, item, risk: value } = next;
        const { angle } = layout.people[person];
        const away = (DISHES[item.kind].size + 0.13) * layout.table.r;
        const at = globalThis.Chabudai.seats.toScreen({ x: item.x, y: item.y, angle }, 0, -away);
        const edge = layout.table.r * 0.13; // 奥のふちに置くときも、画面の外に出ないように
        pin(risk, clamp(at.x, edge, layout.width - edge), clamp(at.y, edge, layout.height - edge), angle, 'translate(-50%, -50%)');
        const text = value === null ? 'おけない' : value === 0 ? '安全' : `${Math.max(1, Math.round(value * 100))}%`;
        if (risk.textContent !== text) risk.textContent = text;
        risk.dataset.tone = value === null ? 'none' : value === 0 ? 'safe' : value < 0.25 ? 'low' : 'high';
      },

      /** 台を返すための手形。points は返したときに相手に入る点 */
      showGrip(i, points, urgent = false) {
        gripped = i;
        grip.hidden = false;
        grip.style.setProperty('--c', players[i].color);
        grip.classList.toggle('is-urgent', urgent);
        grip.querySelector('span').textContent = `${points}点`;
        this.pullGrip(i, null);
        placeGrip();
      },
      hideGrip() { grip.hidden = true; },
      /** pull は、返るまでの進み具合 0〜1。null は触れていないとき */
      pullGrip(i, pull) {
        grip.classList.toggle('is-held', pull !== null);
        grip.classList.toggle('is-ready', pull === 1);
        grip.style.setProperty('--pull', pull ?? 0);
        grip.querySelector('b').textContent = pull === 1 ? 'はなすと、返る！' : '返す';
      },
    };
  }

  Gaeshi.createHud = createHud;
  Gaeshi.HAND = HAND;
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
