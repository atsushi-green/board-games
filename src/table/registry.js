// ゲームの登録簿。各ゲームの index.js が registerGame を呼ぶと、選択画面のちゃぶ台に並ぶ。
// 項目の意味と書き方は、雛形 src/games/_template/index.js を参照。
(function (Chabudai) {
  'use strict';

  const REQUIRED = ['id', 'title', 'lead', 'players', 'minutes', 'cover', 'start'];
  const games = [];

  function registerGame(game) {
    const missing = REQUIRED.filter((key) => !(key in game));
    if (missing.length) throw new Error(`ゲーム「${game.id ?? '?'}」に ${missing.join(', ')} がありません`);
    if (games.some((g) => g.id === game.id)) throw new Error(`ゲームID「${game.id}」が重複しています`);
    if (game.rules?.length && !game.paintRule) throw new Error(`ゲーム「${game.id}」の rules には paintRule も要ります`);
    games.push({ options: [], rules: [], ...game });
  }

  Chabudai.games = games;
  Chabudai.registerGame = registerGame;
})(globalThis.Chabudai = globalThis.Chabudai || {});
