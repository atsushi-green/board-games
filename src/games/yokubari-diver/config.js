// よくばりダイバーの調整値。遊び心地に関わる数字はすべてここに置く。
// 出現率や宝の量を変えたら `npm run simulate` でバランスを確かめること。
(function (Diver) {
  'use strict';

  const MONSTERS = [
    { id: 'shark', name: 'サメ' },
    { id: 'octopus', name: '大ダコ' },
    { id: 'moray', name: 'ウツボ' },
    { id: 'jelly', name: 'デンキクラゲ' },
    { id: 'angler', name: 'アンコウ' },
  ];

  // 1回の潜水で引く「山札」。1段もぐるごとに1枚出る。
  const DECK = {
    treasure: 18,
    pearl: 2,
    perMonster: 3, // 1枚目＝影（警告）、2枚目＝襲撃。3枚目は確率を上げるためだけにいる
  };

  // 1段で見つかる宝石の数 = (base + perDepth × 深さ) × ばらつき × 人数補正
  const TREASURE = {
    base: 5,
    perDepth: 2.2,
    spread: 0.4,
    // 人数が多いほど山分けで薄まるので、4人を1として少しだけ増やす
    crowd: (players) => 0.55 + players * 0.1125,
    // 潜っている人が減ると見つかる宝も少し減る（0＝減らない、1＝1人あたり一定）。
    // 0 だと最後まで残った1人の総取りだけで優勝が決まってしまうため。
    company: 0.6,
  };

  const PEARL_VALUE = 10; // 宝石いくつぶんか

  // エサ：船に上がった人が、ゲーム中に1回だけまける。次の1段だけ襲撃の確率が上がる。
  const BAIT = { perPlayer: 1, riskUp: 0.2, maxRisk: 0.95 };

  // 潜水ごとの海。最初は素直な海、最後は必ず2倍、あいだはくじ引き。
  // gemValue＝宝石1つの点数、gemScale＝見つかる宝石の数の倍率、countdown＝秒数の上書き
  const AREAS = {
    calm: { name: 'おだやかな海', note: 'まずは小手しらべ' },
    dark: { name: 'やみ夜の海', note: 'きけん度が見えない', hideRisk: true },
    rapid: { name: '急流の海', note: 'カウントがはやい', countdown: 3 },
    mermaid: { name: '人魚の海', note: '真珠がよく出る', pearl: 6 },
    rich: { name: '沈没船の海', note: 'お宝も怪物も多い', gemScale: 1.5, treasure: 13 },
    last: { name: 'ラストダイブ', note: 'お宝ぜんぶ2倍', gemValue: 2 },
  };
  const MIDDLE_AREAS = ['dark', 'rapid', 'mermaid', 'rich'];

  // 進行のテンポ（ミリ秒）
  const TEMPO = {
    firstCountdown: 8, // 最初の1回だけ、ルールを確かめ合えるように長め（秒）
    descend: 850,
    reveal: 1000,
    split: 750,
    surface: 1150,
    lockHold: 450,
    refingerLimit: 5000, // 指が途切れたとき、置きなおしを待つ上限
  };

  const METERS_PER_STEP = 10;

  Diver.config = {
    MONSTERS, DECK, TREASURE, PEARL_VALUE, BAIT, AREAS, MIDDLE_AREAS, TEMPO, METERS_PER_STEP,
  };
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
