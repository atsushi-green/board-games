// よくばりダイバーの組み立てと登録。
(function (Chabudai, Diver) {
  'use strict';
  const { rules, art } = Diver;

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
    const veil = element('div', 'yd-results', root);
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
    const buttons = element('div', 'yd-results-buttons', sheet);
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
    root.classList.add('yd');
    const waterCanvas = element('canvas', 'yd-water', root);
    const clock = Chabudai.createClock();
    const water = Diver.createWater(waterCanvas);
    const hud = Diver.createHud(root);
    const pads = Diver.createPads(players);
    root.append(pads.layer);
    const stageCanvas = element('canvas', 'yd-stage', root);
    root.append(pads.speech, hud.captions);
    const stage = Diver.createStage({ canvas: stageCanvas, water, clock, players });
    const sounds = Diver.createSounds(audio);
    let layout = null;
    let flow = null;
    let skip = null;

    const quality = createQuality(() => resize());
    function resize() {
      layout = Diver.layout.computeLayout(root.clientWidth, root.clientHeight, table.insets(), players.map((p) => p.seat));
      water.resize(layout.width, layout.height, quality.ratio);
      hud.resize(layout);
      pads.resize(layout);
      stage.resize(layout, quality.ratio);
      table.placeMenu(layout.menu.x, layout.menu.y);
      layout.pads.forEach((pad) => {
        // 押しやすいように、浮き輪の見た目より広めに受けつける
        touch.place(pad.seat, (x, y) => {
          const distance = Math.hypot(x - pad.float.x, y - pad.float.y);
          return distance < pad.floatRadius * 1.45 ? distance : null;
        });
      });
    }

    const touch = Chabudai.createTouchPads(root, {
      mode: options.input,
      onChange: (...args) => flow?.onTouchChange(...args),
      onMiss: (x, y) => stage.ripple(x, y),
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
      floatPosition: (i) => [layout.pads[i].float.x, layout.pads[i].float.y],
      offerSkip(names, onSkip) {
        if (!names) {
          skip?.remove();
          skip = null;
          return;
        }
        if (!skip) {
          skip = element('button', 'button yd-skip', root);
          skip.type = 'button';
          Chabudai.onTap(skip, onSkip);
        }
        skip.textContent = `${names}ぬきで出発`;
      },
      showResults(ranking, awards) {
        hud.clearCaption();
        showResults(root, { players, ranking, awards, onAgain: table.again, onExit: table.exit });
      },
    };

    const game = table.saved ?? rules.createGame({ players: players.length, dives: options.dives, rng: Math.random });
    water.setArea(game.areas[Math.max(0, game.diveIndex + 1)], true);
    resize();
    sounds.seaStart();
    flow = Diver.createFlow({
      game, players, countdownSeconds: options.pace, touch, clock, stage, hud, pads, sounds, ui,
      setArea: (id) => water.setArea(id),
      checkpoint: table.checkpoint,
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
        clock.resume();
        touch.setEnabled(true);
        audio.resume();
      },
      stop() {
        clock.stop();
        touch.dispose();
        sounds.seaStop();
        water.dispose();
      },
    };
  }

  Chabudai.registerGame({
    id: 'yokubari-diver',
    title: 'よくばりダイバー',
    lead: '指をおけば、もぐる。はなせば、浮かぶ。\n宝をかかえて、いつ逃げる？',
    players: [2, 6],
    minutes: 7,
    options: [
      { id: 'dives', label: 'もぐる回数', value: 5, choices: [[3, '3回'], [5, '5回']] },
      { id: 'pace', label: 'カウント', value: 5, choices: [[4, 'はやい'], [5, 'ふつう'], [8, 'ゆっくり']] },
      { id: 'input', label: '操作', value: 'hold', choices: [['hold', '指をおく'], ['tap', 'タップ']] },
    ],
    rules: [
      { art: 'dive', title: 'おいている間、もぐる', text: '1段もぐるたびに何かが出る。宝は、もぐっている人で山分け。割り切れない分は海に残る。' },
      { art: 'surface', title: '0ではなしたら、浮上', text: 'カウント0のとき指をはなしていた人は、手持ちの宝とのこり宝を持ち帰れる。' },
      { art: 'monster', title: '同じ怪物の2回目で、全部なくす', text: '1回目は影だけ。もう一度出たら、もぐっていた人はその回の宝をすべて落とす。' },
      { art: 'pearl', title: '真珠は、ひとりのもの', text: `ひとりだけで浮上した人だけが、人魚の真珠（${Diver.config.PEARL_VALUE}点）を持ち帰れる。` },
      { art: 'bait', title: '船の上から、エサをまく', text: `浮上した人は、試合中に1回だけ。0で押していると、次の1段のきけん度が${Math.round(Diver.config.BAIT.riskUp * 100)}%上がる。` },
    ],
    paintRule: art.paintScene,
    cover: art.paintCover,
    start,
  });
})(globalThis.Chabudai, globalThis.YokubariDiver);
