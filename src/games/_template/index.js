// 新しいゲームの雛形。このままでも動く早押しゲーム。
//
//   1. このフォルダを src/games/<ゲームのID>/ に写して書きかえる
//   2. index.html の「ゲームを足すときは、ここに」の下に <script> を1行足す（CSS を使うなら <link> も）
//   3. 画面の文字を増やしたら、最後に `uv run tools/build-fonts.py`
//
// 部屋（選択画面・席ぎめ・一時停止メニュー・音の許可・画面の点灯）は src/table/ が受け持つので、
// ゲームは start() の中で root に絵を出し、resize / pause / resume / stop を返せばよい。
(function (Chabudai) {
  'use strict';

  /**
   * table の中身
   *   root                   … 画面いっぱいの要素。この中は自由に使ってよい（終わると空にされる）
   *   players                … [{ seat: 席番号, name, color, isBot }]
   *   options                … 下の options で選ばれた値。{ wait: 2 } など
   *   audio                  … 音。tone / noise / drone（src/table/audio.js）
   *   insets()               … 画面のふちの使えない幅 { left, right, top, bottom }
   *   placeMenu(x, y)        … メニューボタンの位置。resize のたびに、空いている場所を伝える
   *   setOption(id, value)   … 遊んでいる途中で変えた設定を、次に遊ぶときも使う
   *   again() / exit()       … 同じ席でもう一回 / 選択画面へ
   *   checkpoint(data)       … 途中の状態（JSON にできるもの）を預けると「つづきから」が出る。終わったら null
   *   saved                  … 「つづきから」で始まったときの data。ふだんは null
   *   touchTrouble(useTap)   … たくさんの指がまとめて途切れたときに呼ぶ（touch の onMassCancel から）
   */
  function start({ root, players, options, audio, placeMenu, exit }) {
    // 時間はすべてこの時計で計る。pause() ひとつで、待ち時間も動きも止まる
    const clock = Chabudai.createClock();
    const message = document.createElement('div');
    message.style.cssText = 'position:absolute;inset:0;display:grid;place-content:center;text-align:center;font:400 40px var(--display);color:#fff';
    root.append(message);
    let ready = false;

    // 席ごとのボタン。指・マウス・キーボードのどれで押しても同じように届く。
    // <button> を置くときは addEventListener('click') ではなく Chabudai.onTap(node, action) を使う
    // （ほかの人の指が画面にのっている間、click は届かない）
    const touch = Chabudai.createTouchPads(root, {
      onChange(seat, held) {
        if (!held || !ready) return;
        ready = false;
        message.textContent = `${players.find((player) => player.seat === seat).name}の勝ち！`;
        audio.tone({ freq: 784, type: 'triangle', gain: 0.3, release: 0.8 });
        clock.wait(3000).then(exit);
      },
    });

    function resize() {
      // 席の位置と向き（x, y, angle）は席ぎめの画面と同じ計算で出せる
      const rect = { x: 0, y: 0, width: root.clientWidth, height: root.clientHeight };
      const frames = Chabudai.seats.seatFrames(rect, 200, 140);
      for (const { seat } of players) {
        const { x, y } = frames[seat];
        touch.place(seat, (px, py) => {
          const distance = Math.hypot(px - x, py - y);
          return distance < 110 ? distance : null; // null は「この席のボタンではない」
        });
      }
      placeMenu(rect.width / 2, 40);
    }

    resize();
    root.style.background = '#2b5f8c';
    message.textContent = 'まだ押さないで…';
    clock.wait((1 + Math.random()) * options.wait * 1000).then(() => {
      ready = true;
      root.style.background = '#d63e27';
      message.textContent = 'いま！';
    });

    return {
      resize,
      pause() {
        clock.pause();
        touch.setEnabled(false);
      },
      resume() {
        clock.resume();
        touch.setEnabled(true);
      },
      stop() {
        clock.stop();
        touch.dispose();
      },
    };
  }

  Chabudai.registerGame({
    id: 'hayaoshi', // 保存データの鍵にもなる。あとから変えない
    title: 'はやおし',
    lead: '赤くなったら、いちばんに押せ。',
    players: [2, 6],
    minutes: 1,
    /** お皿の絵。正方形の canvas に描く（丸く切り抜かれる） */
    cover(canvas) {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#d63e27';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    },
    start,
    // ここから下は省略できる
    options: [{ id: 'wait', label: '待ち時間', value: 2, choices: [[1, 'みじかい'], [2, 'ふつう']] }],
    rules: [{ art: 'button', title: '赤くなったら押す', text: 'いちばん早かった人の勝ち。' }],
    /** 「あそびかた」の挿絵。rules の art の値が name に入る */
    paintRule(canvas, name) {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = name === 'button' ? '#d63e27' : '#2b5f8c';
      ctx.beginPath();
      ctx.arc(canvas.width / 2, canvas.height / 2, canvas.height * 0.3, 0, Math.PI * 2);
      ctx.fill();
    },
  });
})(globalThis.Chabudai);
