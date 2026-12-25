// らくがき羽根つきの組み立てと登録。
(function (Chabudai, Hane) {
  'use strict';
  const { rules, art, config } = Hane;
  const { toLocal } = Chabudai.seats;

  const element = (tag, className, parent) => {
    const node = document.createElement(tag);
    node.className = className;
    parent?.append(node);
    return node;
  };

  function showResults(root, { game, players, ranking, awards, onAgain, onExit }) {
    const veil = element('div', 'rh-results', root);
    veil.dataset.ui = '';
    const sheet = element('div', '', veil);
    const list = element('ol', '', sheet);
    ranking.forEach(({ player, ink, aces, rank }) => {
      const row = element('li', '', list);
      row.style.setProperty('--c', players[player].color);
      const write = (tag, text, parent = row) => { element(tag, '', parent).textContent = text; };
      write('b', `${rank}位`);
      const face = element('canvas', '', row);
      face.width = 268;
      face.height = 306;
      const ctx = face.getContext('2d');
      ctx.setTransform(2, 0, 0, 2, 134, 156);
      art.paintPortrait(ctx, {
        color: players[player].color, marks: game.marks.filter((m) => m.on === player).map((m) => m.strokes), mood: rank === 1 ? 'happy' : 'sad', scale: 3.5,
      });
      const award = element('div', '', row);
      write('span', players[player].name, award);
      write('strong', awards[player].title, award);
      write('p', awards[player].reason, award);
      const score = element('em', '', row);
      score.append('すみ ', Object.assign(document.createElement('b'), { textContent: ink }));
      write('small', `決めた ${aces}回`, score);
    });
    const longest = Math.max(...game.history.map((r) => r.hits));
    element('p', 'rh-longest', sheet).textContent = `いちばん長い ラリーは ${longest}回`;
    const buttons = element('div', 'rh-results-buttons', sheet);
    for (const [text, className, action] of [['ゲームをえらぶ', 'button', onExit], ['もう一回', 'button primary', onAgain]]) {
      const node = element('button', className, buttons);
      node.type = 'button';
      node.textContent = text;
      Chabudai.onTap(node, action);
    }
  }

  function start(table) {
    const { root, players, options, audio } = table;
    root.classList.add('rh');
    const canvas = element('canvas', 'rh-stage', root);
    const clock = Chabudai.createClock();
    const people = players.map((_, i) => i).filter((i) => !players[i].isBot);
    const game = table.saved ?? rules.createGame({
      players: players.length, limit: options.limit, pace: options.pace, server: people[Math.floor(Math.random() * people.length)],
    });
    const pads = Hane.createPads(players, game.limit);
    root.append(pads.layer);
    const hud = Hane.createHud(root);
    const stage = Hane.createStage({ canvas, clock, players });
    const sounds = Hane.createSounds(audio);
    let layout = null;
    let flow = null;

    const swings = Hane.createSwings({ now: () => clock.now, unit: () => layout.unit, onSwing: (i, swing) => flow.onSwing(i, swing) });
    const REACH = 70; // 羽子板のまわりも、これだけは触れたことにする
    const drags = Chabudai.createDrags(root, {
      pick(x, y) {
        const spot = flow?.drawing && stage.toEasel(x, y);
        if (spot && Math.abs(spot.x) < 76 && Math.abs(spot.y) < 86) return 'brush';
        const { PAD } = Hane.layout;
        const near = layout.pads.map(({ frame }, i) => {
          const { dx, dy } = toLocal(frame, x, y);
          return { i, far: Math.hypot(Math.max(0, Math.abs(dx) - (PAD.width / 2) * layout.unit), Math.max(0, Math.abs(dy) - (PAD.height / 2) * layout.unit)) };
        }).filter(({ i, far }) => !players[i].isBot && far < REACH * layout.unit).sort((p, q) => p.far - q.far);
        return near.length ? near[0].i : null;
      },
      onDrag(key, x, y, first) {
        if (key === 'brush') flow.onBrush(x, y, first);
        else flow?.onFinger(key, x, y, first);
      },
      onHold(key, held) {
        if (held) return;
        if (key === 'brush') flow.onBrushUp();
        else swings.up(key);
      },
    });

    const quality = Chabudai.createQuality(() => resize());
    function resize() {
      layout = Hane.layout.computeLayout(root.clientWidth, root.clientHeight, table.insets(), players.map((p) => p.seat));
      stage.resize(layout, quality.ratio);
      hud.resize(layout);
      pads.resize(layout);
      table.placeMenu(layout.menu.x, layout.menu.y);
    }
    clock.onFrame(() => quality.tick());

    const ui = {
      showResults(ranking, awards) {
        hud.clearCaption();
        showResults(root, { game, players, ranking, awards, onAgain: table.again, onExit: table.exit });
      },
    };

    resize();
    flow = Hane.createFlow({
      game, players, level: options.level, clock, stage, hud, pads, sounds, swings, fanOf: (i) => layout.pads[i].fan, ui, checkpoint: table.checkpoint,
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
        flow.breathe();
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

  const { every } = config.SPLIT;
  Chabudai.registerGame({
    id: 'rakugaki-hanetsuki',
    title: 'らくがき羽根つき',
    lead: '羽根を落としたら、顔にらくがき。\nいちばん きれいな顔の人が勝ち。',
    players: [2, 6],
    minutes: 4,
    options: [
      { id: 'limit', label: 'おしまい', value: 3, choices: [[2, '2回ぬられたら'], [3, '3回'], [5, '5回']] },
      { id: 'pace', label: '羽根の速さ', value: 1, choices: [[1.3, 'ゆっくり'], [1, 'ふつう'], [0.82, 'はやい']] },
      { id: 'level', label: 'CPU', value: 'normal', choices: [['easy', 'やさしい'], ['normal', 'ふつう'], ['hard', 'つよい']] },
    ],
    rules: [
      { art: 'ring', title: '輪が かさなったら、はじく', text: '自分の羽子板に羽根が来たら、2つの輪がかさなった瞬間に、ねらう人のほうへ指ではじく。ポンとたたけば、打ってきた人へ返る。' },
      { art: 'power', title: '強くはじくと 速い羽根', text: 'ただし、タイミングが合わないと、へろへろの羽根になる。そっとはじくと、ふんわり飛ぶ。' },
      { art: 'doodle', title: '落としたら、顔にらくがき', text: 'さいごに打った人が、落とした人の顔に、指ですみをぬる。落とした人は、自分の羽子板をたたいて じたばたできる。' },
      { art: 'split', title: `${every}回つづくと、羽根がふえる`, text: '打つたびに速くなり、曲も1音ずつ進む。どこまで続くかな。' },
      { art: 'end', title: 'だれかが3回ぬられたら、おしまい', text: 'いちばん ぬられていない人が勝ち。同じなら、たくさん決めた人が勝ち。' },
    ],
    paintRule: art.paintScene,
    cover: art.paintCover,
    start,
  });
})(globalThis.Chabudai, globalThis.RakugakiHanetsuki);
