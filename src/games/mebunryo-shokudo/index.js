// めぶんりょう食堂の組み立てと登録。
(function (Chabudai, Shokudo) {
  'use strict';
  const { rules, art, config } = Shokudo;

  const element = (tag, className, parent) => {
    const node = document.createElement(tag);
    node.className = className;
    parent?.append(node);
    return node;
  };

  function showResults(root, { players, ranking, awards, onAgain, onExit }) {
    const veil = element('div', 'ms-results', root);
    veil.dataset.ui = '';
    const sheet = element('div', '', veil);
    const list = element('ol', '', sheet);
    ranking.forEach(({ player, score, rank }) => {
      const row = element('li', '', list);
      row.style.setProperty('--c', players[player].color);
      const write = (tag, text, parent = row) => { element(tag, '', parent).textContent = text; };
      write('b', `${rank}位`);
      const award = element('div', '', row);
      write('span', players[player].name, award);
      write('strong', awards[player].title, award);
      write('p', awards[player].reason, award);
      write('em', `${score}点`);
    });
    const buttons = element('div', 'ms-results-buttons', sheet);
    for (const [text, className, action] of [['ゲームをえらぶ', 'button', onExit], ['もう一回', 'button primary', onAgain]]) {
      const node = element('button', className, buttons);
      node.type = 'button';
      node.textContent = text;
      Chabudai.onTap(node, action);
    }
  }

  function start(table) {
    const { root, players, options, audio } = table;
    root.classList.add('ms');
    const canvas = element('canvas', 'ms-stage', root);
    const clock = Chabudai.createClock();
    let flow = null;
    const pads = Shokudo.createPads(players, { onBand: (i) => flow?.onBand(i) });
    root.append(pads.layer);
    const hud = Shokudo.createHud(root);
    const stage = Shokudo.createStage({ canvas, clock, players });
    const sounds = Shokudo.createSounds(audio);
    let layout = null;
    let skip = null;

    const REACH = 12; // 台のまわりも、少しだけ触れたことにする
    const drags = Chabudai.createDrags(root, {
      pick(x, y) {
        const { width, height } = Shokudo.layout.PAD;
        const i = layout.pads.findIndex((pad, n) => {
          const p = Shokudo.layout.toBoard(layout, pad, x, y);
          return !players[n].isBot && Math.abs(p.x) < width / 2 + REACH && Math.abs(p.y + pad.board.y) < height / 2 + REACH;
        });
        return i < 0 ? null : i;
      },
      onDrag(i, x, y, first) {
        const p = Shokudo.layout.toBoard(layout, layout.pads[i], x, y);
        flow?.onTouch(i, p.x, p.y, first);
      },
      onHold: stage.setHeld,
    });

    const quality = Chabudai.createQuality(() => resize());
    function resize() {
      layout = Shokudo.layout.computeLayout(root.clientWidth, root.clientHeight, table.insets(), players.map((p) => p.seat));
      stage.resize(layout, quality.ratio);
      hud.resize(layout);
      pads.resize(layout);
      table.placeMenu(layout.menu.x, layout.menu.y);
    }
    clock.onFrame(() => quality.tick());

    const ui = {
      offerSkip(names, onSkip) {
        if (!names) {
          skip?.remove();
          skip = null;
          return;
        }
        if (!skip) {
          skip = element('button', 'button ms-skip', root);
          skip.type = 'button';
          Object.assign(skip.style, { left: `${layout.center.x}px`, top: `${layout.center.y}px` });
          Chabudai.onTap(skip, onSkip);
        }
        skip.textContent = `${names}を待たずに進む`;
      },
      showResults(ranking, awards) {
        hud.clearCaption();
        showResults(root, { players, ranking, awards, onAgain: table.again, onExit: table.exit });
      },
    };

    const game = table.saved ?? rules.createGame({ players: players.length, count: options.count }, Math.random);
    resize();
    flow = Shokudo.createFlow({
      game, players, think: options.think, level: options.level, clock, stage, hud, pads, sounds, ui, checkpoint: table.checkpoint,
    });
    flow.run();

    return {
      resize,
      pause() {
        clock.pause();
        drags.setEnabled(false);
        audio.suspend();
      },
      resume() {
        clock.resume();
        drags.setEnabled(true);
        audio.resume();
      },
      stop() {
        clock.stop();
        drags.dispose();
      },
    };
  }

  const { rank, exact } = config.POINTS;
  Chabudai.registerGame({
    id: 'mebunryo-shokudo',
    title: 'めぶんりょう食堂',
    lead: 'はかりも ものさしも ありません。\n目分量で、いちばん ぴったりの人が勝ち。',
    players: [2, 6],
    minutes: 4,
    options: [
      { id: 'count', label: '注文の数', value: 10, choices: [[6, '6品'], [10, '10品'], [15, '15品']] },
      { id: 'think', label: '作る時間', value: 8, choices: [[5, 'みじかい'], [8, 'ふつう'], [12, 'ながい']] },
      { id: 'level', label: 'CPU', value: 'normal', choices: [['easy', 'やさしい'], ['normal', 'ふつう'], ['hard', 'つよい']] },
    ],
    rules: [
      { art: 'order', title: '注文どおりに、目分量で', text: '全員が同時に、同じ注文を作る。自分の台を指でなぞるか、さわるだけ。' },
      { art: 'rank', title: '近かった順に、点が入る', text: `正解に近い人から ${rank.join('点・')}点。いちばん遠かった人は0点。` },
      { art: 'exact', title: 'ぴったり賞', text: `ずれがほとんどなければ、順位とはべつに${exact}点。` },
      { art: 'band', title: 'はちまきは、1回だけ', text: '名札のはちまきを押しておくと、その注文の点が2倍。とくいな注文がくるまで、とっておこう。' },
      { art: 'last', title: 'さいごは、しめの一品', text: 'みんなの点が2倍になる。はちまきは使えない。' },
    ],
    paintRule: art.paintScene,
    cover: art.paintCover,
    start,
  });
})(globalThis.Chabudai, globalThis.MebunryoShokudo);
