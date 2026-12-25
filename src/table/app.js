// 画面の進行：ゲームをえらぶ → 席につく → あそぶ → もどる。
// 選択も席ぎめも同じ「畳の部屋とちゃぶ台」の上で起き、あそぶときはちゃぶ台の天板が
// そのままゲームの盤面へ広がる。
(function (Chabudai) {
  'use strict';
  const { games, store, room, onTap } = Chabudai;
  const { MAX_PLAYERS, SEAT_COUNT, seatFrames, nextSeat } = Chabudai.seats;

  const COLORS = [
    ['#ff5a4f', 'あか'], ['#ffc52e', 'きいろ'], ['#8fd14f', 'みどり'], ['#ff86c0', 'もも'],
    ['#a97bff', 'むらさき'], ['#ff9640', 'だいだい'], ['#5fd3e8', 'みずいろ'],
  ];
  const RESUME_LIMIT = 3 * 60 * 60 * 1000; // 途中保存を「つづきから」に出しておく時間

  const $ = (selector) => document.querySelector(selector);
  const isIOS = /iPad|iPhone/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isFramed = window.top !== window; // ほかのページの中に埋めこまれている
  const worksOffline = location.protocol === 'https:' && !isFramed; // 端末に保存しておけるのは、公開した URL を直接開いたときだけ

  const audio = Chabudai.createAudio();
  const app = {
    game: games.find(({ id }) => id === store.load('game', '')) ?? games[0], // 前に遊んだゲームから見せる
    // 席番号 → { name, color, isBot }。名前は次に遊ぶときも覚えておく
    seated: new Map(store.load('seats', []).filter(([seat, p]) => seat < SEAT_COUNT && p?.name && p?.color)),
    running: null,
  };

  // ───────── 小さな部品 ─────────

  function make(tag, className = '', text = '') {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(text, className, action) {
    const node = make('button', className, text);
    node.type = 'button';
    onTap(node, action);
    return node;
  }

  /** 画面のふちの、使えない幅（iPad の時計やホームバー） */
  function insets() {
    const style = getComputedStyle($('#safe-area'));
    return Object.fromEntries(['top', 'right', 'bottom', 'left'].map((side) => [side, parseFloat(style[`padding-${side}`]) || 0]));
  }

  /** 画面の手前に出す紙。閉じるまで後ろは触れない。閉じる関数を返す */
  function openSheet(title, content, buttons, { onClose, className = '' } = {}) {
    const veil = make('div', 'veil');
    const sheet = make('section', `sheet ${className}`);
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', title);
    const close = () => {
      veil.remove();
      document.removeEventListener('keydown', onKey);
      onClose?.();
    };
    const onKey = (event) => { if (event.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    veil.addEventListener('click', (event) => { if (event.target === veil) close(); });
    const row = make('div', 'sheet-buttons');
    row.append(...buttons.map(([text, action, primary]) => button(text, `button${primary ? ' primary' : ''}`, () => {
      close();
      action?.();
    })));
    sheet.append(make('h2', '', title), content, row);
    veil.append(sheet);
    document.body.append(veil);
    return close;
  }

  // ───────── 部屋の大きさ ─────────

  function layoutRoom() {
    const width = innerWidth;
    const height = innerHeight;
    room.drawTatami($('#tatami'), width, height);
    const safe = insets();
    const short = Math.min(width, height);
    const unit = Math.min(1.5, Math.max(0.55, short / 820));
    document.documentElement.style.setProperty('--u', `${unit}px`);
    document.documentElement.style.setProperty('--short', `${short}px`);
    // スマホくらいの画面では、天板に文字が収まらないので紙に載せて出す（table.css の .compact）
    document.body.classList.toggle('compact', short < 600);
    document.body.classList.toggle('portrait', height > width);
    room.drawTableTop($('#wood'), short * 0.98);
    const margin = Math.max(7, 12 * unit);
    const rect = {
      x: safe.left + margin,
      y: safe.top + margin,
      width: width - safe.left - safe.right - margin * 2,
      height: height - safe.top - safe.bottom - margin * 2,
    };
    app.frames = seatFrames(rect, 150 * unit, 132 * unit);
    [...$('#cushions').children].forEach((node, seat) => {
      const f = app.frames[seat];
      Object.assign(node.style, { left: `${f.x}px`, top: `${f.y}px`, rotate: `${f.angle}deg` });
    });
  }

  function show(screen) {
    $('#room').dataset.screen = screen;
    if (screen === 'shelf') renderShelf();
    if (screen === 'seats') {
      dismissBots();
      renderSeats();
    }
  }

  // ───────── ゲームをえらぶ ─────────

  /** お皿にのったゲームの絵 */
  function dish(game) {
    const node = make('span', 'dish');
    if (game) {
      const canvas = make('canvas');
      canvas.width = canvas.height = 720;
      game.cover(canvas);
      node.append(canvas);
    } else {
      node.classList.add('empty');
      node.append(make('span', '', '準備中'));
    }
    return node;
  }
  const covers = new Map();
  const dishFor = (game) => {
    if (!covers.has(game)) covers.set(game, dish(game));
    return covers.get(game);
  };

  function renderShelf() {
    const shelf = $('#shelf');
    const { game } = app;
    const others = games.filter((g) => g !== game);
    while (others.length < 2) others.push(null); // 空いているところは「準備中」の札
    const crowded = others.length > 2;
    shelf.classList.toggle('crowded', crowded);
    shelf.classList.toggle('several', games.length > 1);

    const main = make('div', 'main-dish');
    main.append(dishFor(game));
    onTap(main, () => show('seats'));

    // まわりの小皿は、ちゃぶ台の奥側の弧に等間隔で並べる
    const spread = Math.min(190, (others.length - 1) * 120);
    const sides = others.map((g, i) => {
      const angle = ((270 - spread / 2 + (spread / (others.length - 1)) * i) * Math.PI) / 180;
      const node = g ? button('', 'side-dish', () => {
        app.game = g;
        renderShelf();
      }) : make('div', 'side-dish soon');
      node.style.left = `${50 + Math.cos(angle) * 41.5}%`;
      node.style.top = `${50 + Math.sin(angle) * 41.5}%`;
      node.append(g ? dishFor(g) : dish(null));
      if (g) {
        node.setAttribute('aria-label', g.title);
        node.append(make('b', '', g.title));
      }
      return node;
    });
    const props = (crowded ? [] : [['tea', 13, 66], ['mikan', 86, 68]]).map(([name, x, y]) => {
      const node = make('div', 'prop');
      node.innerHTML = room.PROPS[name];
      Object.assign(node.style, { left: `${x}%`, top: `${y}%` });
      return node;
    });

    const label = make('div', 'label');
    const saved = store.load('resume', null);
    const canResume = saved && saved.game === game.id && Date.now() - saved.at < RESUME_LIMIT;
    label.append(make('h2', '', game.title), make('p', '', game.lead));
    const row = make('div', 'label-buttons');
    if (canResume) row.append(button('つづきから', 'button', () => resume(saved)));
    row.append(button('あそぶ', 'button primary', () => show('seats')));
    const [fewest, most] = game.players;
    label.append(row, make('small', '', `${fewest === most ? most : `${fewest}〜${most}`}人・約${game.minutes}分`));
    shelf.replaceChildren(...props, ...sides, main, label);
  }

  // ───────── 席につく ─────────

  const maxPlayers = () => Math.min(MAX_PLAYERS, app.game.players[1]);
  const freeColor = () => COLORS.find(([color]) => ![...app.seated.values()].some((p) => p.color === color));

  function sit(seat, isBot = false) {
    if (app.seated.size >= maxPlayers()) return;
    const [color, name] = freeColor();
    app.seated.set(seat, { name, color, isBot });
    audio.tone({ freq: 392 * 2 ** (app.seated.size / 6), type: 'triangle', gain: 0.22, release: 0.25 });
    renderSeats();
  }

  /** 人数の少ないゲームに変えて席が足りなくなったら、あとから入った CPU から席を立つ */
  function dismissBots() {
    for (const [seat, { isBot }] of [...app.seated].reverse()) {
      if (isBot && app.seated.size > maxPlayers()) app.seated.delete(seat);
    }
  }

  function saveSeats() {
    store.save('seats', [...app.seated]);
  }

  /** 空いた座布団は触れた瞬間に座る。座っている座布団は、もう一度触れると設定が開く */
  function buildCushions() {
    $('#cushions').append(...Array.from({ length: SEAT_COUNT }, (_, seat) => {
      let sitting = false; // いま触れている指で座ったところ
      let satAt = -Infinity;
      const node = button('', 'cushion', (event) => {
        if (sitting) {
          sitting = false;
          satAt = event.timeStamp;
        } else if (!app.seated.has(seat)) sit(seat); // キーボードで選んだとき
        else if (event.timeStamp - satAt > 400) editSeat(seat); // 続けて2回触れても開かないように
      });
      node.addEventListener('pointerdown', () => {
        sitting = !app.seated.has(seat);
        if (sitting) sit(seat);
      });
      node.innerHTML = `${room.CUSHION}<span></span>`;
      return node;
    }));
  }

  function renderSeats() {
    const { game, seated } = app;
    saveSeats();
    const full = seated.size >= maxPlayers();
    [...$('#cushions').children].forEach((node, seat) => {
      const player = seated.get(seat);
      node.classList.toggle('taken', Boolean(player));
      node.hidden = !player && full;
      node.style.setProperty('--c', player?.color ?? '');
      const label = node.querySelector('span');
      label.textContent = player ? player.name : '＋';
      label.style.fontSize = player ? `calc(var(--u) * ${Math.min(26, 122 / player.name.length)})` : '';
      node.dataset.bot = player?.isBot ? 'CPU' : '';
      node.setAttribute('aria-label', player ? `${player.name}の席を変える` : 'この席に座る');
    });

    const panel = $('#setup');
    const count = seated.size;
    const humans = [...seated.values()].filter((p) => !p.isBot).length;
    const short = game.players[0] - count;
    const over = count - maxPlayers();
    const message = humans === 0 ? '自分の前の座布団をタッチして、席につこう'
      : over > 0 ? `このゲームは${maxPlayers()}人まで。あと${over}人、席を立ってください`
        : short > 0 ? `あと${short}人で始められる` : `${count}人で遊ぶ${count > humans ? `（うちCPU ${count - humans}人）` : ''}`;
    const note = humans > 0 && short <= 0 && over <= 0 ? '座布団をもう一度タッチすると、名前と色を変えられる' : '';
    const options = make('div', 'options');
    for (const option of game.options) options.append(optionRow(option));
    const start = button('はじめる', 'button primary big', () => begin());
    start.disabled = short > 0 || over > 0 || humans === 0;
    const row = make('div', 'setup-buttons');
    row.append(button('もどる', 'text', () => show('shelf')));
    if (game.rules.length > 0) row.append(button('あそびかた', 'text', () => showRules()));
    if (!full) {
      row.append(button('CPUを足す', 'text', () => sit(nextSeat([...seated.keys()], maxPlayers()), true)));
    }
    const lines = make('p', 'message', message);
    if (note) lines.append(make('small', '', note));
    panel.replaceChildren(make('h2', '', game.title), lines, options, start, row);
  }

  const optionValue = (option) => {
    const saved = store.load(`option:${app.game.id}:${option.id}`, option.value);
    return option.choices.some(([value]) => value === saved) ? saved : option.value;
  };

  function optionRow(option) {
    const row = make('div', 'option');
    row.setAttribute('role', 'radiogroup');
    row.setAttribute('aria-label', option.label);
    const choices = make('div', 'choices');
    for (const [value, text] of option.choices) {
      const node = button(text, '', () => {
        store.save(`option:${app.game.id}:${option.id}`, value);
        renderSeats();
      });
      node.setAttribute('role', 'radio');
      node.setAttribute('aria-checked', String(optionValue(option) === value));
      choices.append(node);
    }
    row.append(make('span', '', option.label), choices);
    return row;
  }

  function editSeat(seat) {
    const player = app.seated.get(seat);
    const body = make('div', 'seat-editor');
    const input = make('input');
    input.id = 'seat-name';
    input.value = player.name;
    input.maxLength = 8;
    input.autocomplete = 'off';
    input.enterKeyHint = 'done';
    input.addEventListener('input', () => {
      player.name = input.value.trim() || player.name;
      renderSeats();
    });
    const nameRow = make('label', '', 'なまえ');
    nameRow.append(input);
    const swatches = make('div', 'swatches');
    const paintSwatches = () => swatches.replaceChildren(...COLORS.map(([color, name]) => {
      const node = button('', 'swatch', () => {
        // ほかの人が使っている色を選んだら、交換する
        const other = [...app.seated.values()].find((p) => p !== player && p.color === color);
        if (other) other.color = player.color;
        player.color = color;
        paintSwatches();
        renderSeats();
      });
      node.style.setProperty('--c', color);
      node.setAttribute('aria-label', name);
      node.setAttribute('aria-pressed', String(player.color === color));
      return node;
    }));
    paintSwatches();
    body.append(nameRow, swatches);
    openSheet('だれの席？', body, [
      ['席を立つ', () => { app.seated.delete(seat); renderSeats(); }],
      [player.isBot ? '人が座る' : 'CPUにする', () => { player.isBot = !player.isBot; renderSeats(); }],
      ['決定', null, true],
    ], { className: 'small' });
  }

  function showRules(onClose) {
    const { game } = app;
    const list = make('ol', 'rules');
    for (const rule of game.rules) {
      const item = make('li');
      const canvas = make('canvas');
      canvas.width = 720;
      canvas.height = 400;
      game.paintRule(canvas, rule.art);
      item.append(canvas, make('h3', '', rule.title), make('p', '', rule.text));
      list.append(item);
    }
    openSheet('あそびかた', list, [['わかった', null, true]], { onClose, className: 'wide' });
  }

  function showTips() {
    const list = make('ul', 'tips');
    const menu = isIOS ? 'Safari の共有ボタン' : 'ブラウザのメニュー';
    const tips = [
      'タブレットは平らに置いて、画面の自動回転をロックしておくと安心です。',
      ...(isFramed || location.protocol === 'file:' ? []
        : [`${menu}から「ホーム画面に追加」すると、全画面で遊べ${worksOffline ? 'て、オフラインでも動き' : ''}ます。`]),
      ...(isIOS ? ['「設定」→「マルチタスクとジェスチャ」で、4本指・5本指の操作をオフにしておくと、大人数で触ったときにほかのアプリへ切りかわりにくくなります。'] : []),
      '指をおいて遊ぶゲーム（よくばりダイバー、しらんぷりオオカミ）で指が反応しなくなるときは、席ぎめの画面で操作を「タップ」に変えてください。',
      'パソコンでも遊べます。指をおく代わりに、席の並びのとおりに Q・T・P（奥）、A・L（左右）、Z・B・M（手前）のキーを押します。ちゃぶ台返し、おしくらペンギン、めぶんりょう食堂、らくがき羽根つき、しらんぷりオオカミのふえは、マウスで動かします。',
    ];
    list.append(...tips.map((tip) => make('li', '', tip)));
    openSheet('うまく遊ぶコツ', list, [['とじる', null, true]]);
  }

  // ───────── あそぶ ─────────

  function begin() {
    const { game } = app;
    const key = `rules-seen:${game.id}`;
    if (game.rules.length > 0 && !store.load(key, false)) {
      store.save(key, true);
      showRules(() => play());
      return;
    }
    play();
  }

  function resume(saved) {
    app.seated = new Map(saved.players.map(({ seat, ...player }) => [seat, player]));
    saveSeats();
    play({ saved: saved.data, options: saved.options, players: saved.players });
  }

  let wakeLock = null;
  const keepAwake = async () => {
    try {
      wakeLock = await navigator.wakeLock?.request('screen');
    } catch { /* 電池の残りが少ないときなどは断られる */ }
  };

  function play({ saved = null, options, players } = {}) {
    const { game } = app;
    store.save('game', game.id);
    app.running?.stop();
    audio.unlock();
    const root = $('#play');
    root.replaceChildren();
    root.className = '';
    root.removeAttribute('style');
    root.hidden = false;
    $('#room').inert = true;
    const settings = options ?? Object.fromEntries(game.options.map((o) => [o.id, optionValue(o)]));
    const seats = players ?? [...app.seated].map(([seat, p]) => ({ seat, ...p }));
    let trouble = 0;

    const running = game.start({
      root,
      players: seats,
      options: settings,
      audio,
      insets,
      saved,
      placeMenu,
      /** 潜水の合間など、きりのよいところの状態を渡しておくと、閉じても「つづきから」で戻れる */
      checkpoint(data) {
        if (data) store.save('resume', { game: game.id, players: seats, options: settings, data, at: Date.now() });
        else store.remove('resume');
      },
      /** 遊んでいる途中で変えた設定を、次に遊ぶときも使う */
      setOption(id, value) {
        settings[id] = value;
        store.save(`option:${game.id}:${id}`, value);
      },
      /** たくさんの指がまとめて途切れたとき。くり返すようならタップ操作をすすめる */
      touchTrouble(useTap) {
        trouble += 1;
        if (trouble !== 2) return;
        running.pause();
        const text = make('p', '', 'タブレットによっては、4本以上の指がほぼ同時に触れると、入力がまとめて途切れることがあります。「タップ」操作なら影響を受けません。');
        let tap = false;
        openSheet('指の入力が途切れました', text, [['このまま続ける', null], ['タップ操作にする', () => { tap = true; }, true]], {
          onClose: () => queueMicrotask(() => {
            if (tap) useTap();
            running.resume();
          }),
        });
      },
      again: () => play(),
      exit: leave,
    });

    app.running = running;

    // ちゃぶ台の天板が、そのまま盤面へ広がる。広がりきるまで、後ろの部屋は残しておく。
    // 続けてもう一回遊ぶときは、部屋に戻らないのでそのまま始める
    if ($('#room').dataset.screen !== 'play') {
      const from = Math.min(innerWidth, innerHeight) * 0.315;
      const to = Math.hypot(innerWidth, innerHeight) / 2;
      root.animate([{ clipPath: `circle(${from}px at 50% 50%)` }, { clipPath: `circle(${to}px at 50% 50%)` }], { duration: 750, easing: 'cubic-bezier(.6,0,.3,1)' })
        .finished.then(() => { if (app.running === running) show('play'); });
    }
    keepAwake();
    if (!isIOS && matchMedia('(pointer: coarse)').matches && document.fullscreenEnabled && !document.fullscreenElement) {
      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
  }

  /** メニューボタンの中心を決める。空いている場所はゲームごとに違うので、ゲームから呼ぶ */
  function placeMenu(x, y) {
    let menu = $('#play .menu-button');
    if (!menu) {
      menu = button('', 'menu-button', openMenu);
      menu.setAttribute('aria-label', 'メニュー');
      $('#play').append(menu);
    }
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
  }

  let closeMenu = null;
  function openMenu() {
    if (!app.running || $('.veil')) return; // もう何か出ているなら、すでに止まっている
    app.running.pause();
    let next = () => app.running.resume();
    const body = make('div', 'menu');
    const sound = button('', 'button', () => {
      audio.setMuted(!audio.muted);
      paintSound();
    });
    const paintSound = () => { sound.textContent = audio.muted ? '音を出す' : '音を消す'; };
    paintSound();
    const leaveTo = (action) => () => {
      next = action;
      closeMenu();
    };
    body.append(sound, button('はじめからやり直す', 'button', leaveTo(() => play())), button('ゲームをえらぶ', 'button', leaveTo(leave)));
    closeMenu = openSheet('ひとやすみ', body, [['つづける', null, true]], {
      className: 'small',
      onClose: () => {
        closeMenu = null;
        next();
      },
    });
  }

  function leave() {
    app.running?.stop();
    app.running = null;
    audio.resume();
    const root = $('#play');
    root.hidden = true;
    $('#room').inert = false;
    root.replaceChildren();
    wakeLock?.release?.().catch(() => {});
    wakeLock = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    show('shelf');
  }

  // ───────── 起動 ─────────

  function buildTools() {
    const sound = button('', 'tool', () => {
      audio.setMuted(!audio.muted);
      paint();
    });
    const paint = () => {
      sound.classList.toggle('off', audio.muted);
      sound.textContent = audio.muted ? '音なし' : '音あり';
    };
    paint();
    const tools = [sound];
    if (document.fullscreenEnabled && !isIOS) {
      tools.push(button('全画面', 'tool', () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => {});
      }));
    }
    tools.push(button('コツ', 'tool', showTips));
    $('#tools').append(...tools);
  }

  function boot() {
    buildCushions();
    buildTools();
    layoutRoom();
    show('shelf');

    let queued = 0;
    addEventListener('resize', () => {
      cancelAnimationFrame(queued);
      queued = requestAnimationFrame(() => {
        layoutRoom();
        app.running?.resize();
      });
    });
    // 音はブラウザの決まりで、画面に触れてからでないと鳴らせない
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
      document.addEventListener(type, () => { if (!closeMenu) audio.unlock(); }, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) openMenu();
      else if (app.running) keepAwake();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && app.running && !closeMenu) openMenu();
    });
    if ('serviceWorker' in navigator && worksOffline) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  Chabudai.app = app;
  boot();
})(globalThis.Chabudai);
