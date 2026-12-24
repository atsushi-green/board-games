// しらんぷりオオカミの調整値。遊び心地に関わる数字はすべてここに置く。
// 長さの単位は「羊1匹の体長」、時間は秒。変えたら `npm run simulate:shiranpuri-ookami` で確かめること。
(function (Ookami) {
  'use strict';

  // 牧場の広さ。縦長の画面では、席の並びといっしょに90度まわす
  const FIELD = { width: 16, height: 10 };

  // 羊の数（オオカミもこの中にまぎれる）。scale は席ぎめの画面で選べる「羊の数」
  const flockSize = (players, scale = 1) => Math.round((11 + players * 3) * scale);

  // 顔と毛の色の組み合わせの数。目をはなしても見つけなおせるように、見た目に少しだけ違いをつける
  const COATS = 9;

  // 羊の動き。オオカミも、歩いている間はまったく同じ決まりで動く（歩き方では見分けられない）
  const WALK = {
    speed: 1.15,
    turn: 2.8, // 向きを変える速さ（ラジアン/秒）
    walkFor: [1.3, 4.6], // 歩き続ける時間の幅
    grazeFor: [1, 3.6], // 立ち止まって草を食べる時間の幅
    visit: 0.45, // 歩きだすとき、近くの仲間の方へ向かう割合
    dodge: 0.55, // 前がつかえたとき、横へそれる速さ（ラジアン/秒）
    sizes: 0.07, // 生まれつきの大きさのばらつき
  };

  const BITE = {
    reach: 1.3, // 口がとどく距離（中心どうし）
    angle: 0.8, // 正面とみなす角度の片側（ラジアン）
    gulp: 1.6, // かみついてから、羊が消えるまで。この間に立ち去れる。口がいっぱいなので次は食べられない
    fat: 0.085, // 1匹のみこむごとに太る割合
    heavy: 0.05, // 1匹のみこむごとに足がおそくなる割合
    burp: 5, // この数めの羊からは、のみこむたびにゲップが出て、耳も出てしまう（片端から食べるのが得にならないように）
    slip: 1.2, // オオカミがかまれたときや、ゲップをしたとき、耳が出てしまう時間
  };

  const WHISTLE = {
    perDay: 1, // 1日にふける回数
    bonus: 3, // 見やぶったごほうび（のみこんでいた羊の数に足す）
    lie: 3, // はずれたときに失う点
    limit: 15, // ふいてから指さすまでの持ち時間
  };

  // 1日の長さ。はじめの search の間は、まだだれもかみつけない（自分の羊をさがす時間）
  const DAY = { firstSearch: 12, search: 7, length: 55, lastValue: 2 };

  // 進行のテンポ（ミリ秒）
  const TEMPO = {
    call: 330, // 点呼で、次の席を呼ぶまで
    skipAfter: 8000, // 点呼でこれだけ待っても来ない人がいたら、抜きで始めるボタンを出す
    think: 50, // CPU が考える間隔
  };

  Ookami.config = { FIELD, flockSize, COATS, WALK, BITE, WHISTLE, DAY, TEMPO };
})(globalThis.ShiranpuriOokami = globalThis.ShiranpuriOokami || {});
