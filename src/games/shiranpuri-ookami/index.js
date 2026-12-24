// しらんぷりオオカミの組み立てと登録。
(function (Chabudai, Ookami) {
  'use strict';
  const { rules, art } = Ookami;
  const { BITE, WHISTLE, DAY } = Ookami.config;

  const element = (tag, className, parent) => {
    const node = document.createElement(tag);
    node.className = className;
    parent?.append(node);
    return node;
  };

  /**
   * 描画が追いつかない端末では、少しずつ解像度を下げる。
   * いちばん下げても速くならなければ、遅い原因は描画ではない（iPad の低電力モードなど）ので元に戻す。
   */
  function createQuality(onChange) {
    const STEPS = [2, 1.5, 1.15, 0.85];
    const screen = globalThis.devicePixelRatio || 1;
    let step = Math.max(0, STEPS.filter((r) => r >= screen).length - 1);
    let last = 0;
    let times = [];
    let first = null; // 下げはじめる前の段と、1コマの時間
    let settled = false;
    return {
      get ratio() { return Math.min(STEPS[step], screen); },
      tick() {
        const now = performance.now();
        const ms = now - last;
        last = now;
        if (settled || ms > 200) return; // 200ms を超えるのは、裏に回っていたとき
        times.push(ms);
        if (times.length < 90) return;
        const typical = times.sort((a, b) => a - b)[45];
        times = [];
        if (typical < 24) return;
        if (step < STEPS.length - 1) {
          first ??= { step, typical };
          step += 1;
          onChange();
        } else if (first && typical > first.typical * 0.92) {
          step = first.step;
          settled = true;
          onChange();
        }
      },
    };
  }

  function showResults(root, { players, ranking, awards, onAgain, onExit }) {
    const veil = element('div', 'so-results', root);
    veil.dataset.ui = '';
    const sheet = element('div', '', veil);
    const list = element('ol', '', sheet);
    ranking.forEach(({ player, score, rank }) => {
      const row = element('li', '', list);
      row.style.setProperty('--c', players[player].color);
      const cell = (tag, text, parent = row) => { element(tag, '', parent).textContent = text; };
      cell('b', `${rank}位`);
      const award = element('div', '', row);
      cell('span', players[player].name, award);
      cell('strong', awards[player].title, award);
      cell('p', awards[player].reason, award);
      cell('em', `${score}点`);
    });
    const buttons = element('div', 'so-results-buttons', sheet);
    const button = (text, className, action) => {
      const node = element('button', className, buttons);
      node.type = 'button';
      node.textContent = text;
      Chabudai.onTap(node, action);
    };
    button('ゲームをえらぶ', 'button', onExit);
    button('もう一回', 'button primary', onAgain);
  }

  function start(table) {
    const { root, players, options, audio } = table;
    root.classList.add('so');
    const ground = element('canvas', 'so-ground', root);
    const canvas = element('canvas', 'so-stage', root);
    const clock = Chabudai.createClock();
    const pads = Ookami.createPads(players, { onWhistle: (i) => flow?.onWhistle(i) });
    root.append(pads.layer);
    const hud = Ookami.createHud(root);
    root.append(pads.speech);
    const stage = Ookami.createStage({ ground, canvas, clock, players });
    const sounds = Ookami.createSounds(audio);
    let layout = null;
    let flow = null;
    let skip = null;

    const quality = createQuality(() => resize());
    function resize() {
      layout = Ookami.layout.computeLayout(root.clientWidth, root.clientHeight, table.insets(), players.map((p) => p.seat));
      stage.resize(layout, quality.ratio);
      hud.resize(layout);
      pads.resize(layout);
      table.placeMenu(layout.menu.x, layout.menu.y);
      const { field } = layout;
      layout.pads.forEach((pad) => {
        // 押しやすいように、顔の見た目より広めに受けつける。牧場の中は、羊を指さすために空けておく
        touch.place(pad.seat, (x, y) => {
          const inField = x > field.x && y > field.y && x < field.x + field.width && y < field.y + field.height;
          const distance = Math.hypot(x - pad.button.x, y - pad.button.y);
          return !inField && distance < pad.radius * 1.4 ? distance : null;
        });
      });
    }

    const touch = Chabudai.createTouchPads(root, {
      mode: options.input,
      onChange: (...args) => flow?.onTouchChange(...args),
      onMiss: (x, y) => flow?.onFieldTouch(x, y),
      onMassCancel: () => table.touchTrouble(() => {
        touch.setMode('tap');
        table.setOption('input', 'tap');
        flow.onModeChange();
      }),
    });

    clock.onFrame(() => {
      quality.tick();
      const { shake } = stage.view;
      root.style.transform = shake > 0.2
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
          skip = element('button', 'button so-skip', root);
          skip.type = 'button';
          Chabudai.onTap(skip, onSkip);
        }
        skip.textContent = `${names}ぬきで進む`;
      },
      showResults(ranking, awards) {
        hud.clearCaption();
        showResults(root, { players, ranking, awards, onAgain: table.again, onExit: table.exit });
      },
    };

    const game = table.saved ?? rules.createGame({ players: players.length, days: options.days, flock: options.flock });
    resize();
    sounds.fieldStart();
    flow = Ookami.createFlow({
      game, players, touch, clock, stage, hud, pads, sounds, ui, checkpoint: table.checkpoint,
    });
    flow.run();

    return {
      resize,
      pause() {
        clock.pause();
        touch.setEnabled(false);
        audio.suspend();
      },
      resume() {
        flow.onResume();
        clock.resume();
        touch.setEnabled(true);
        audio.resume();
      },
      stop() {
        clock.stop();
        touch.dispose();
        sounds.fieldStop();
      },
    };
  }

  Chabudai.registerGame({
    id: 'shiranpuri-ookami',
    title: 'しらんぷりオオカミ',
    lead: 'きみのオオカミは、羊の群れの中。\nこっそり食べて、あいつを見やぶれ。',
    players: [2, 6],
    minutes: 6,
    options: [
      { id: 'days', label: '日数', value: 3, choices: [[2, '2日'], [3, '3日'], [4, '4日']] },
      { id: 'flock', label: '羊の数', value: 1, choices: [[0.75, '少なめ'], [1, 'ふつう'], [1.3, '多め']] },
      { id: 'input', label: '操作', value: 'hold', choices: [['hold', '指をおく'], ['tap', 'タップ']] },
    ],
    rules: [
      { art: 'find', title: 'どれが自分の羊？', text: '指をおいている間、自分の羊が歩く。はなすと止まる。動きの合う1匹を、こっそり見つけよう。' },
      { art: 'bite', title: 'はなして、がぶり', text: '目の前に羊がいるとき指をはなすと、のみこむ。ひと声鳴いて、その羊は少しあとで消える。' },
      { art: 'night', title: '日がくれたら、点になる', text: `のみこんだ羊は、日がくれるまで見つからなければ1ひき1点。食べるほど太り、${BITE.burp}ひき目からはゲップで耳が出る。` },
      { art: 'whistle', title: 'ふえで、見やぶる', text: `ふえは1日1回。あやしい羊と、だれのオオカミかを指さす。当たれば助けた羊の数＋${WHISTLE.bonus}点、はずれは−${WHISTLE.lie}点。` },
      { art: 'again', title: '見やぶられても、また羊に', text: `おなかは空っぽになるけれど、別の羊にばけなおして続けられる。さいごの日は、点がぜんぶ${DAY.lastValue}倍。` },
    ],
    paintRule: art.paintScene,
    cover: art.paintCover,
    start,
  });
})(globalThis.Chabudai, globalThis.ShiranpuriOokami);
