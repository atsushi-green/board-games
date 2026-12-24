// めぶんりょう食堂の調整値。遊び心地に関わる数字はすべてここに置く。
// 変えたら `npm run simulate:mebunryo-shokudo` で確かめること。
(function (Shokudo) {
  'use strict';

  const POINTS = {
    rank: [3, 2, 1], // 近かった順の点。ただし、いちばん遠かった人には入らない
    exact: 2, // ぴったり賞
    band: 2, // はちまきをしめた注文は、これだけ倍
    last: 2, // しめの一品は、これだけ倍
  };

  // CPU の手元のくるい（ふつうの人を1とする）
  const LEVELS = { easy: 1.9, normal: 1.1, hard: 0.6 };
  const FAVOURITE = 0.5; // 得意料理では、くるいがこれだけ小さくなる

  // 進行のテンポ（ミリ秒）
  const TEMPO = {
    welcome: 2000, // 「いらっしゃい！」
    ticket: 2000, // 注文を読む時間（この間も、もう手を動かせる）
    memo: 2400, // 「よく見て！」で、おぼえる時間
    stop: 750, // 「そこまで！」
    measure: 1300, // 正解とくらべる
    stamp: 430, // 順位を1つずつ見せる間
    rest: 2200, // つぎの注文までのひと息。みんなのできばえを見くらべる
    skipAfter: 9000, // はじめの注文で、まだ触れない人をこれだけ待ったら、待たずに進むボタンを出す
  };

  Shokudo.config = { POINTS, LEVELS, FAVOURITE, TEMPO };
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
