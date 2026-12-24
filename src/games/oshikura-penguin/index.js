// おしくらペンギンの組み立てと登録。
(function (Chabudai, Penguin) {
  'use strict';
  const { rules, art, config } = Penguin;

  const element = (tag, className, parent) => {
    const node = document.createElement(tag);
    node.className = className;
    parent?.append(node);
    return node;
  };

  function showResults(root, { players, ranking, awards, onAgain, onExit }) {
    const veil = element('div', 'op-results', root);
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
    const buttons = element('div', 'op-results-buttons', sheet);
    for (const [text, className, action] of [['ゲームをえらぶ', 'button', onExit], ['もう一回', 'button primary', onAgain]]) {
      const node = element('button', className, buttons);
      node.type = 'button';
      node.textContent = text;
      Chabudai.onTap(node, action);
    }
  }

  function start(table) {
    const { root, players, options, audio } = table;
    root.classList.add('op');
    const sea = element('canvas', 'op-sea', root);
    const canvas = element('canvas', 'op-stage', root);
    const clock = Chabudai.createClock();
    const pads = Penguin.createPads(players);
    root.append(pads.layer);
    const hud = Penguin.createHud(root);
    root.append(pads.speech);
    const stage = Penguin.createStage({ sea, canvas, clock, players });
    const sounds = Penguin.createSounds(audio);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let layout = null;
    let flow = null;
    let skip = null;

    const seatIndex = (seat) => players.findIndex((p) => p.seat === seat);
    const dials = Penguin.createDials(root, {
      onAim(seat, way) { flow?.onAim(seatIndex(seat), Penguin.layout.wayToField(layout.field, way.x, way.y)); },
      onHold(seat, held) { pads.setHeld(seatIndex(seat), held); },
    });

    const game = table.saved ?? rules.createGame({ players: players.length, floes: options.floes });
    const quality = Chabudai.createQuality(() => resize());
    function resize() {
      layout = Penguin.layout.computeLayout(root.clientWidth, root.clientHeight, table.insets(), players.map((p) => p.seat), config.FLOCK[players.length] * players.length);
      stage.resize(layout, quality.ratio);
      hud.resize(layout);
      pads.resize(layout);
      table.placeMenu(layout.menu.x, layout.menu.y);
      for (const { seat, dial } of layout.pads) if (!players[seatIndex(seat)].isBot) dials.place(seat, dial);
      flow?.refreshAims();
    }

    clock.onFrame(() => {
      quality.tick();
      const { shake } = stage.view;
      root.style.transform = shake > 0.2 && !calm
        ? `translate(${(Math.random() - 0.5) * shake * 2}px, ${(Math.random() - 0.5) * shake * 2}px)` : '';
    });

    const ui = {
      offerSkip(names, onSkip) {
        if (!names) {
          skip?.remove();
          skip = null;
          return;
        }
        if (!skip) {
          skip = element('button', 'button op-skip', root);
          skip.type = 'button';
          Chabudai.onTap(skip, onSkip);
        }
        skip.textContent = `${names}を待たずに進む`;
      },
      showResults(ranking, awards) {
        hud.clearCaption();
        showResults(root, { players, ranking, awards, onAgain: table.again, onExit: table.exit });
      },
    };

    stage.setTheme(Penguin.THEME_ORDER[game.floes][Math.max(0, game.floeIndex)]);
    resize();
    sounds.seaStart();
    flow = Penguin.createFlow({
      game, players, think: options.think, level: options.level, clock, stage, hud, pads, sounds, ui, checkpoint: table.checkpoint,
      wayToScreen: (way) => Penguin.layout.wayToScreen(layout.field, way),
    });
    flow.run();

    return {
      resize,
      pause() {
        clock.pause();
        dials.setEnabled(false);
        audio.suspend();
      },
      resume() {
        clock.resume();
        dials.setEnabled(true);
        audio.resume();
      },
      stop() {
        clock.stop();
        dials.dispose();
        stage.dispose();
        sounds.seaStop();
      },
    };
  }

  const { knock, stay, lastValue } = config.POINTS;
  Chabudai.registerGame({
    id: 'oshikura-penguin',
    title: 'おしくらペンギン',
    lead: '見せた矢印は、ほんとう？\nせーの！で すべって、海へドボン。',
    players: [2, 6],
    minutes: 6,
    options: [
      { id: 'floes', label: '氷の数', value: 3, choices: [[1, '1まい'], [2, '2まい'], [3, '3まい']] },
      { id: 'think', label: 'ねらう時間', value: 9, choices: [[6, 'みじかい'], [9, 'ふつう'], [14, 'ながい']] },
      { id: 'level', label: 'CPU', value: 'normal', choices: [['easy', 'やさしい'], ['normal', 'ふつう'], ['hard', 'つよい']] },
    ],
    rules: [
      { art: 'aim', title: 'ダイヤルを引いて、ねらう', text: '自分の色のペンギンは、みんな同じ向きにすべる。矢印の先の輪が、ぶつからなければ止まる場所。' },
      { art: 'storm', title: 'ふぶきの間は、見えない', text: 'さいごの4秒は、だれの矢印も見えない。こっそり変えても、そのままでもいい。' },
      { art: 'knock', title: 'せーの！で、ぶつかる', text: `全員が同時にすべる。ほかの人のペンギンを海に落とすと、1羽${knock}点。` },
      { art: 'leap', title: '落ちても、もどれる', text: 'つぎの「せーの！」で、ねらった向きへ海から飛びのる。' },
      { art: 'stay', title: 'さいごまで、のこれ', text: `氷は毎回、ひびの所が割れて小さくなる。6回目が終わったとき、のっていたら1羽${stay}点。さいごの氷は、点がぜんぶ${lastValue}倍。` },
    ],
    paintRule: art.paintScene,
    cover: art.paintCover,
    start,
  });
})(globalThis.Chabudai, globalThis.OshikuraPenguin);
