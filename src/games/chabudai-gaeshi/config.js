// ちゃぶ台返しの調整値。遊び心地に関わる数字はすべてここに置く。
// 重さ・大きさ・傾きを変えたら `npm run simulate:chabudai-gaeshi` でバランスを確かめること。
(function (Gaeshi) {
  'use strict';

  // 料理。size＝お皿の半径（ちゃぶ台の半径を 1 とする）、weight＝重さ 1〜5（画面の●の数）
  const DISHES = {
    gohan: { name: 'ごはん', size: 0.145, weight: 3 },
    miso: { name: 'みそ汁', size: 0.15, weight: 3 },
    shake: { name: '焼きざけ', size: 0.2, weight: 2 },
    natto: { name: 'なっとう', size: 0.11, weight: 1 },
    ocha: { name: 'お茶', size: 0.1, weight: 2 },
    ohitsu: { name: 'おひつ', size: 0.24, weight: 4 },
    ramen: { name: 'ラーメン', size: 0.19, weight: 4 },
    gyoza: { name: 'ぎょうざ', size: 0.19, weight: 2 },
    curry: { name: 'カレー', size: 0.22, weight: 3 },
    onigiri: { name: 'おにぎり', size: 0.13, weight: 2 },
    mugicha: { name: 'むぎ茶', size: 0.09, weight: 1 },
    suika: { name: 'すいか', size: 0.21, weight: 5 },
    nabe: { name: 'なべ', size: 0.27, weight: 5 },
    sashimi: { name: 'さしみ', size: 0.23, weight: 2 },
    edamame: { name: 'えだまめ', size: 0.13, weight: 1 },
    umeboshi: { name: 'うめぼし', size: 0.09, weight: 2 },
    ishi: { name: 'つけもの石', size: 0.12, weight: 5 },
  };

  // 食卓。1回ごとに朝→昼→晩と進み、また朝に戻る。dishes は山に入っている枚数。
  // 朝は軽くて長く、晩は重くて短い（だんだん怖くなる）
  const MEALS = [
    {
      id: 'asa', name: '朝ごはん', note: 'まずは軽めに',
      dishes: { gohan: 4, miso: 3, shake: 3, natto: 3, ocha: 3, ohitsu: 2 },
    },
    {
      id: 'hiru', name: '昼ごはん', note: 'どんぶりは重い',
      dishes: { ramen: 4, gyoza: 3, curry: 3, onigiri: 3, mugicha: 3, suika: 2 },
    },
    {
      id: 'ban', name: '晩ごはん', note: 'なべが来る。真ん中あけて！',
      dishes: { nabe: 2, gohan: 3, sashimi: 3, edamame: 3, umeboshi: 3, ishi: 2 },
    },
  ];

  const TABLE = {
    // 傾きの強さ＝「重さ×中心からの距離」を向きごとに足し合わせたもの。ここまでなら絶対に返らない
    limit: 1.1,
    flipAt: 3.5, // limit の何倍で必ず返るか。1倍からここまで、比例して危なくなる
    overhang: 0.6, // お皿は、半径のこの割合までふちからはみ出してよい
    start: 2, // はじめからのっているお皿
    hollow: 0.4, // はじめのお皿は、中心からこれだけ離して置く（真ん中は空けておく）
    choices: 3, // 渡す料理の候補の数
  };

  // ひっくり返した人の相手に入る点＝のっていたお皿の数×倍率
  const POINTS = { flip: 1, accident: 2 };

  // 進行のテンポ（ミリ秒）
  const TEMPO = {
    title: 2100,
    settle: 420, // 安全に置いたあとの、ひと揺れ
    teeterMin: 1100, // 赤い所に置いたあと、返るかどうかが決まるまで
    teeterMax: 2300,
    aftermath: 1500,
  };

  Gaeshi.config = { DISHES, MEALS, TABLE, POINTS, TEMPO };
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
