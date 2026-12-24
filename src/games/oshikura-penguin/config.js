// おしくらペンギンの調整値。遊び心地に関わる数字はすべてここに置く。
// 長さの単位は「ペンギン1羽の胴の幅」、時間は秒。変えたら `npm run simulate:oshikura-penguin` で確かめること。
(function (Penguin) {
  'use strict';

  // 人数ごとの、ひとりが受け持つペンギンの数
  const FLOCK = { 2: 4, 3: 3, 4: 3, 5: 2, 6: 2 };

  const FLOE = {
    room: 9.4, // ペンギン1羽あたりの、はじめの氷の広さ
    aspect: 1.5, // 横長の度合い
    tiles: 44, // 1枚の氷を分ける、かけらの数
    // 「せーの！」のたびに割れて、これだけの広さが残る（はじめを1とする）。並んだ数が、氷1枚で遊ぶ回数になる
    keep: [0.92, 0.8, 0.67, 0.53, 0.38, 0.22],
  };

  const SLIDE = {
    reach: 4.2, // いっぱいに引いたときにすべる距離
    dead: 0.2, // 引いた長さがこれより短ければ「うごかない」（いっぱいを1とする）
    friction: 2.9, // 氷の上で、1秒ごとに遅くなる速さ。大きいほど早く止まるだけで、止まる場所は変わらない
    bounce: 0.84, // はねかえりの強さ
    limit: 7, // これだけ経ったら、すべり終わったことにする
  };

  // 海に落ちたペンギンは、向かう方の反対側の岸から飛びのる
  const LEAP = { gap: 1.3, least: 1.3, most: 2.2 }; // 岸からの助走と、のったあとにすべる距離の下限・上限

  const POINTS = { knock: 1, stay: 2, lastValue: 2 };

  // 進行のテンポ（ミリ秒）
  const TEMPO = {
    storm: 4000, // ふぶきで矢印が見えない時間。さいごの3秒は数える
    reveal: 750, // 「せーの！」で、ほんとうの矢印を見せておく時間
    skipAfter: 9000, // はじめの1回で、ダイヤルに触れない人をこれだけ待ったら、待たずに進むボタンを出す
    think: 3, // CPU が考えるのに、1フレームで使ってよい時間
  };

  Penguin.config = { FLOCK, FLOE, SLIDE, LEAP, POINTS, TEMPO };
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
