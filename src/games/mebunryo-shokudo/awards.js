// 試合後の称号。注文ごとの記録（game.history）から、全員にひとつずつ違うものを選ぶ。
(function (Shokudo) {
  'use strict';

  const sum = (list) => list.reduce((a, b) => a + b, 0);

  // 得意だった注文でつける称号。その注文で1位だったうち、いちばんずれが小さかったものから選ぶ
  const SKILLS = {
    cut: ['包丁の名人', '切り分けが いちばん正確'],
    half: ['手ばかりの達人', '重さの 真ん中を 見ぬいた'],
    pour: ['そそぎの名手', '器が ちがっても 量は 同じ'],
    boil: ['歩くストップウォッチ', '体の中に 時計がある'],
    count: ['お豆の会計係', 'ひと目で 数を 言い当てた'],
    pizza: ['ピザの分度器', '角度が ぴたり'],
    noodle: ['めん打ち十段', 'のびた長さが 目に見える'],
    yolk: ['目玉焼きの芸術家', '真ん中を さがしあてた'],
    tea: ['利き茶師', 'こさの ちがいが わかる'],
    bento: ['お弁当の記憶係', '場所を しっかり おぼえていた'],
  };
  // [称号, 理由の文, 強さ（0以下なら対象外）]。上にあるものほど優先して配る
  const TITLES = [
    ['ぴったり職人', (m) => `ぴったり賞を ${m.exact}回 とった`, (m) => (m.exact >= 2 ? m.exact : 0)],
    ['はちまき大将', (m) => `はちまきで ${m.band}点 かせいだ`, (m) => (m.band >= 6 ? m.band : 0)],
    ['どんぶり勘定', (m) => `いちばん 遠かったのが ${m.wild}回`, (m) => (m.wild >= 3 ? m.wild : 0)],
    ['影の実力者', (m) => `2位を ${m.seconds}回 とった`, (m) => (m.seconds >= 3 ? m.seconds : 0)],
  ];
  // 上のどれにも残りがなかった人へ。最大人数の6つあるので、どんな試合でも重複しない
  const ANYONE = [
    ['味で勝負する人', () => '見た目より 味に 自信がある'],
    ['つまみ食いの常連', () => '作りながら 食べていた'],
    ['おおらかな料理人', () => 'こまかいことは 気にしない'],
    ['未来の料理長', () => '本気を出すのは つぎの試合'],
    ['台所のムードメーカー', () => 'いるだけで 楽しい'],
    ['洗い物の守り神', () => 'あとかたづけは まかせて'],
  ];

  function measure(history, players) {
    return Array.from({ length: players }, (_, i) => {
      const mine = history.map(({ id, results }) => ({ id, last: Math.max(...results.map((r) => r.rank)), ...results[i] }));
      return {
        exact: mine.filter((r) => r.exact).length,
        band: sum(mine.filter((r) => r.band).map((r) => r.points)),
        wild: mine.filter((r) => r.rank === r.last && r.rank > 1).length,
        seconds: mine.filter((r) => r.rank === 2).length,
        best: mine.filter((r) => r.rank === 1 && r.miss !== null).sort((p, q) => p.miss - q.miss).map((r) => r.id),
      };
    });
  }

  /** 席順の [{ title, reason }]。同じ称号は2人に出さない */
  function giveAwards(history, players) {
    const metrics = measure(history, players);
    const result = metrics.map(() => null);
    const used = new Set();
    const give = (i, title, reason) => {
      result[i] = { title, reason };
      used.add(title);
    };
    for (const [title, reason, strength] of TITLES) {
      const scores = metrics.map(strength);
      const top = Math.max(...scores);
      const winner = scores.findIndex((s, i) => s === top && s > 0 && !result[i]);
      if (winner >= 0) give(winner, title, reason(metrics[winner]));
    }
    metrics.forEach((m, i) => {
      if (result[i]) return;
      const skill = m.best.find((id) => !used.has(SKILLS[id][0]));
      if (skill) give(i, ...SKILLS[skill]);
    });
    metrics.forEach((_, i) => {
      if (result[i]) return;
      const [title, reason] = ANYONE.find(([name]) => !used.has(name));
      give(i, title, reason());
    });
    return result;
  }

  Shokudo.awards = { giveAwards };
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
