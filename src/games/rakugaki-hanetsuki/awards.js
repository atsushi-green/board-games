// 試合後の称号。ラリーごとの記録（game.history）から、全員にひとつずつ違うものを選ぶ。
(function (Hane) {
  'use strict';

  const sum = (list) => list.reduce((a, b) => a + b, 0);

  // [称号, 理由の文, 強さ（0以下なら対象外）]。上にあるものほど優先して配る
  const TITLES = [
    ['魔よけは ばっちり', () => 'すみは もともと 魔よけの おまじない', (m) => (m.ink >= m.limit ? 1 : 0)],
    ['つるつるほっぺ', () => 'さいごまで いちども ぬられなかった', (m) => (m.ink === 0 ? 1 : 0)],
    ['らくがき画伯', (m) => `筆を ${m.aces}回も にぎった`, (m) => (m.aces >= 2 ? m.aces : 0)],
    ['羽子板名人', (m) => `ぴったりが ${m.perfect}回`, (m) => (m.perfect >= 5 ? m.perfect : 0)],
    ['じたばた王', (m) => `ぬられながら ${m.squirm}回 あばれた`, (m) => (m.squirm >= 8 ? m.squirm : 0)],
    ['せっかちさん', (m) => `早すぎる 空振りが ${m.early}回`, (m) => (m.early >= 2 ? m.early : 0)],
    ['のんびりさん', (m) => `羽根に ${m.late}回 見とれていた`, (m) => (m.late >= 2 ? m.late : 0)],
    ['バシッと番長', (m) => `強い羽根を ${m.smash}回 打った`, (m) => (m.smash >= 5 ? m.smash : 0)],
    ['ふんわり仙人', (m) => `やさしい羽根を ${m.lob}回 打った`, (m) => (m.lob >= 3 ? m.lob : 0)],
    ['みんなの人気者', (m) => `羽根が ${m.aimed}回も とんできた`, (m) => (m.aimed >= 12 ? m.aimed : 0)],
    ['ラリーの守り神', (m) => `${m.hits}回 打ち返した`, (m) => (m.hits >= 10 ? m.hits : 0)],
  ];
  // 上のどれにも残りがなかった人へ。最大人数の6つあるので、どんな試合でも重複しない
  const ANYONE = [
    ['初日の出', () => '本気を出すのは これから'],
    ['おぞうに係', () => 'おもちの 数を 考えていた'],
    ['絵になる人', () => 'どんな らくがきも よく にあう'],
    ['風まかせ', () => '羽根は 風に まかせている'],
    ['お年玉ねらい', () => 'ほかに ねらいが あった'],
    ['こたつの主', () => '半分は こたつの中に いた'],
  ];

  function measure({ history, ink, aces, limit, players }) {
    return Array.from({ length: players }, (_, i) => {
      const total = (key) => sum(history.map((r) => r.tally[i][key]));
      const lost = history.filter((r) => r.loser === i);
      return {
        limit, ink: ink[i], aces: aces[i], hits: total('hits'), perfect: total('perfect'), smash: total('smash'), lob: total('lob'), aimed: total('aimed'),
        early: lost.filter((r) => r.why === 'early').length, late: lost.filter((r) => r.why === 'late').length, squirm: sum(lost.map((r) => r.squirm ?? 0)),
      };
    });
  }

  /** 席順の [{ title, reason }]。同じ称号は2人に出さない */
  function giveAwards(game) {
    const metrics = measure(game);
    const result = metrics.map(() => null);
    for (const [title, reason, strength] of TITLES) {
      const scores = metrics.map((m, i) => (result[i] ? 0 : strength(m)));
      const top = Math.max(...scores);
      if (top <= 0) continue;
      const winner = scores.indexOf(top);
      result[winner] = { title, reason: reason(metrics[winner]) };
    }
    const rest = ANYONE.slice();
    return result.map((award) => {
      if (award) return award;
      const [title, reason] = rest.shift();
      return { title, reason: reason() };
    });
  }

  Hane.awards = { giveAwards };
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
