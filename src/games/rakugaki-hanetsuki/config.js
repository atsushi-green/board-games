// らくがき羽根つきの調整値。遊び心地に関わる数字はすべてここに置く。時間はどれもミリ秒。
// 変えたら `npm run simulate:rakugaki-hanetsuki` で確かめること。
(function (Hane) {
  'use strict';

  // 羽根が相手にとどくまでの時間。打つたびに rate 倍になる。floor まで速くなったら、あとは slow 倍ずつ
  const FLIGHT = { first: 1550, rate: 0.965, floor: 660, slow: 0.992, least: 430 };

  // 羽子板をふるタイミング。ぴったりの瞬間から前後どれだけまで、よしとするか
  const SWING = {
    perfect: 55, // ぴったり
    sharp: 80, // ここまでなら、強く打てる
    reach: 190, // ここまでなら、当たる
    kind: 12, // 1回ぬられるごとに、reach をこれだけ広げる
    early: 450, // これより前の素振りは、数えない
    react: 150, // 相手が打ってからこれだけの間も、数えない（まだ見えていないので）
    lag: 45, // 画面と指の遅れの分。人の指は、これだけ前から触れていたことにする
  };

  // 飛び方ごとの、とどくまでの時間の倍率
  const SHOT = {
    smash: 0.82, // バシッ：強くはじいて、タイミングも合ったとき
    plain: 1,
    weak: 1.5, // へろへろ：強くはじいたのに、タイミングがずれたとき
    lob: 1.32, // ふわり：そっとはじいたとき。高く上がる
    perfect: 0.9, // ぴったりなら、さらにこの倍率（ふわりには、かけない）
  };

  // 指の動きの読みとり。長さは羽子板の座標の1。速さは、画面の px をミリ秒で割ったもの
  // （px の大きさはどの端末でも近いので、小さい画面でも、指の実際の速さで強さが決まる）
  const FLICK = {
    far: 20, // これだけ動いたら、はじいたことにする
    gesture: 170, // 触れてからこの間にはじけば、触れた瞬間にふったことにする
    rest: 60, // 先においておいた指は、この間に far だけ動けば、はじいたことにする
    soft: 0.55, // これよりおそければ「そっと」（1秒に10cm くらい）
    hard: 1.5, // これより速ければ「強く」（1秒に30cm くらい）
  };

  const SPLIT = { every: 12, most: 3, slow: 1.25 }; // every 回つづくごとに羽根が1つふえる。most は同時に飛ぶ数の上限
  const GAP = 420; // 同じ人に2つ飛んでくるとき、少なくともあける時間

  // ラリーが1回つづくごとに、1音ずつ進む曲。『お正月』（滝廉太郎 作曲、1901年）の旋律。主音からの半音の数
  const TUNE = [
    0, 2, 0, 2, 4, 7, 4, 2, 2, 0, 2, 4,
    0, 0, -3, -3, -5, -5, -5, 0, 0, 2, 2, 4,
    4, 4, 2, 0, 0, 0, 0, 2, 2, 4, 4, 7,
    0, 2, 0, 2, 4, 7, 4, 4, 2, 2, 4, 2, 0,
  ];

  // らくがき。長さの単位は羽子板の座標（faces.js）の1
  const INK = { time: 8000, length: 720, thin: 2.6, thick: 7.5 };

  // 進行のテンポ
  const TEMPO = {
    opening: 2400,
    serve: 14000, // サーブをこれだけ待っても打たなければ、代わりに打つ
    stick: 60, // CPU の羽子板に、羽根がくっついている間
    notice: 1150, // 「羽根が ふえた！」を出しておく間
    fallen: 1500, // 落としたことを知らせる間
    idle: 7000, // らくがきを始めるのを、これだけ待つ
    signed: 1400, // できあがった顔を見せる間
    rush: 1.7, // CPU が CPU にらくがきするときの、早送り
    breathe: 800, // ひと休みから戻ったとき、羽根をこれだけ手前にもどす
  };

  // CPU の腕前。sigma は、タイミングのずれの散らばり（ミリ秒）。cunning は、ねらう相手を考えて選ぶ度合い
  const LEVELS = {
    easy: { sigma: 108, cunning: 0.15, smash: 0.15 },
    normal: { sigma: 82, cunning: 0.5, smash: 0.32 },
    hard: { sigma: 60, cunning: 0.85, smash: 0.5 },
  };

  // 飛び方ごとの、落ちてくる瞬間の読みにくさ。ふわりは高く上がるので、読みにくい。
  // 人には、輪をとどく何ミリ秒前から見せるか（SHOW）で、CPU には、ずれの倍率（READ）で差をつける
  const SHOW = { smash: 850, plain: 850, weak: 850, lob: 550 };
  const READ = { smash: 1, plain: 1, weak: 0.8, lob: 1.2 };

  Hane.config = { FLIGHT, SWING, SHOT, FLICK, SPLIT, GAP, TUNE, INK, TEMPO, LEVELS, SHOW, READ };
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
