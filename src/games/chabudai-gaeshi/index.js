// ちゃぶ台返しの組み立てと登録。
(function (Chabudai, Gaeshi) {
  'use strict';
  const { rules, art, config } = Gaeshi;

  const element = (tag, className, parent) => {
    const node = document.createElement(tag);
    node.className = className;
    parent?.append(node);
    return node;
  };

  /** order は勝った人から順の番号 */
  function showResults(root, { players, score, order, awards, onAgain, onExit }) {
    const veil = element('div', 'cg-results', root);
    veil.dataset.ui = '';
    const sheet = element('div', '', veil);
    const list = element('ol', '', sheet);
    order.forEach((i, n) => {
      const row = element('li', '', list);
      row.style.setProperty('--c', players[i].color);
      const write = (tag, text, parent = row) => { element(tag, '', parent).textContent = text; };
      write('b', n === 0 ? '勝ち' : '負け');
      const award = element('div', '', row);
      write('span', players[i].name, award);
      write('strong', awards[i].title, award);
      write('p', awards[i].reason, award);
      write('em', `${score[i]}点`);
    });
    const buttons = element('div', 'cg-results-buttons', sheet);
    for (const [text, className, action] of [['ゲームをえらぶ', 'button', onExit], ['もう一回', 'button primary', onAgain]]) {
      const node = element('button', className, buttons);
      node.type = 'button';
      node.textContent = text;
      Chabudai.onTap(node, action);
    }
  }

  function start(table) {
    const { root, players, options, audio } = table;
    root.classList.add('cg');
    // 下から順に、畳 → 光 → 床に落ちた物 → お膳 → お盆 → ちゃぶ台 → 料理 → 字幕
    const tatami = element('canvas', 'cg-full', root);
    element('div', 'cg-full cg-light', root);
    const floor = element('canvas', 'cg-full', root);
    const seats = element('div', 'cg-layer', root);
    const tray = element('div', 'cg-tray', root);
    const middle = element('div', 'cg-full cg-middle', root);
    const dishes = element('canvas', 'cg-full', root);
    const front = element('div', 'cg-layer', root);

    const clock = Chabudai.createClock();
    const stage = Gaeshi.createStage({ floor, middle, front: dishes, clock });
    const hud = Gaeshi.createHud({ seats, front, players });
    const trays = Gaeshi.createTrays({ node: tray, stage, clock });
    const sounds = Gaeshi.createSounds(audio, clock);
    const hands = Gaeshi.createHands(root);
    let layout = null;
    const getLayout = () => layout;
    const moves = Gaeshi.createMoves({ hands, stage, trays, hud, sounds, clock, getLayout });

    const quality = Chabudai.createQuality(() => resize());
    function resize() {
      const { clientWidth: width, clientHeight: height } = root;
      layout = Gaeshi.layout.computeLayout(width, height, table.insets(), players.map(({ seat }) => seat));
      Chabudai.room.drawTatami(tatami, width, height);
      stage.resize(layout, quality.ratio);
      hud.resize(layout);
      trays.resize(layout);
      table.placeMenu(layout.menu.x, layout.menu.y);
    }

    clock.onFrame(() => {
      quality.tick();
      const { shake } = stage.view;
      root.style.transform = shake > 0.2
        ? `translate(${(Math.random() - 0.5) * shake * 2}px, ${(Math.random() - 0.5) * shake * 2}px)` : '';
    });

    const game = table.saved ?? rules.createGame({ target: options.target, rng: Math.random });
    resize();
    Gaeshi.createFlow({
      game, players, level: options.level, clock, stage, trays, moves, hud, sounds, getLayout,
      setMeal(id) { root.dataset.meal = id; },
      showResults(order, awards) {
        showResults(root, { players, score: game.score, order, awards, onAgain: table.again, onExit: table.exit });
      },
      checkpoint: table.checkpoint,
    }).run();

    return {
      resize,
      pause() {
        hands.setEnabled(false);
        clock.pause();
        audio.suspend();
      },
      resume() {
        clock.resume();
        hands.setEnabled(true);
        audio.resume();
      },
      stop() {
        clock.stop();
        hands.dispose();
      },
    };
  }

  const { flip, accident } = config.POINTS;
  Chabudai.registerGame({
    id: 'chabudai-gaeshi',
    title: 'ちゃぶ台返し',
    lead: '料理をどうぞ、と渡しあう。\n負けそうなら、ひっくり返せ！',
    players: [2, 2],
    minutes: 6,
    options: [
      { id: 'target', label: '勝つ点数', value: 30, choices: [[20, '20点'], [30, '30点'], [50, '50点']] },
      { id: 'level', label: 'CPU', value: 'normal', choices: [['easy', 'やさしい'], ['normal', 'ふつう'], ['hard', 'つよい']] },
    ],
    rules: [
      { art: 'give', title: '選ぶのは、相手の料理', text: 'お盆の3品から、相手が置く料理を選んで、相手のお膳まで運ぶ。●が多いほど重い。' },
      { art: 'place', title: '渡されたら、台に置く', text: '重いものを、ふちに置くほど傾く。白い所なら絶対に安全。反対側に置けば立て直せる。' },
      { art: 'risk', title: '赤い所は、返るかも', text: `「きけん度」の確率でひっくり返る。事故になると、相手にお皿の数×${accident}点。` },
      { art: 'flip', title: '負けそうなら、自分から返す', text: `置く番の人は、手前のふちをはじき上げると、ちゃぶ台返し。相手に入るのは、お皿の数×${flip}点で済む。` },
      { art: 'goal', title: '先に決めた点を取った人の勝ち', text: '台が返るたびに、朝・昼・晩と食卓が変わる。晩ごはんほど、重くて危ない。' },
    ],
    paintRule: art.paintScene,
    cover: art.paintCover,
    start,
  });
})(globalThis.Chabudai, globalThis.ChabudaiGaeshi);
