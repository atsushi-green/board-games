// 試合後の称号。1日ごとの記録（game.history）から、全員にひとつずつ違うものを選ぶ。
(function (Ookami) {
  'use strict';

  const sum = (list) => list.reduce((a, b) => a + b, 0);

  // [称号, 理由の文, 強さ（0以下なら対象外）]。上にあるものほど優先して配る
  const TITLES = [
    ['しらんぷりの達人', (m) => `${m.eaten}ひき食べて、いちども見やぶられず`, (m) => (m.caught === 0 && m.eaten >= 3 ? m.eaten : 0)],
    ['名探偵', (m) => `${m.hits}回 見やぶった`, (m) => (m.hits >= 2 ? m.hits : 0)],
    ['オオカミ少年', (m) => `はずれのふえを ${m.misses}回ふいた`, (m) => m.misses],
    ['夜の大食い王', (m) => `ひと晩で ${m.feast}ひき持ち帰った`, (m) => (m.feast >= 3 ? m.feast : 0)],
    ['羊の救世主', (m) => `おなかの中から ${m.rescued}ひき助けた`, (m) => m.rescued],
    ['バレバレの名役者', (m) => `${m.caught}回 見やぶられた`, (m) => (m.caught >= 2 ? m.caught : 0)],
    ['ゲップの王さま', (m) => `食べすぎて ${m.burps}回ゲフッ`, (m) => m.burps],
    ['うっかり共食い', (m) => `なかまのオオカミに ${m.mistakes}回かみついた`, (m) => (m.mistakes >= 2 ? m.mistakes : 0)],
    ['底なしの胃ぶくろ', (m) => `あわせて ${m.eaten}ひき のみこんだ`, (m) => m.eaten],
    ['悲鳴の歌姫', (m) => `${m.yelps}回かまれて キャンと鳴いた`, (m) => m.yelps],
    ['ぬれぎぬの常連', (m) => `${m.framed}回うたがわれて、人ちがい`, (m) => m.framed],
    ['口をつぐむ者', () => 'いちども ふえをふかなかった', (m) => (m.calls === 0 ? 1 : 0)],
    ['草食オオカミ', (m) => `食べたのは ${m.eaten}ひきだけ`, (m) => 1 / (1 + m.eaten)],
  ];
  // 上のどれにも残りがなかった人へ。最大人数の6つあるので、どんな試合でも重複しない
  const ANYONE = [
    ['羊より羊らしい', () => 'ほんとうに羊だったのかも'],
    ['牧場の昼あんどん', () => '草は おいしかった'],
    ['未来の大オオカミ', () => '本気を出すのは つぎの試合'],
    ['月夜の詩人', () => '遠ぼえなら だれにも負けない'],
    ['群れの人気者', () => 'いつも だれかがそばにいた'],
    ['名もなき一匹', () => 'この牧場は わすれない'],
  ];

  function measure(history, players) {
    return Array.from({ length: players }, (_, i) => {
      const courts = history.flatMap((d) => d.courts);
      const yelps = history.flatMap((d) => d.yelps);
      const calls = courts.filter((c) => c.by === i);
      return {
        eaten: sum(history.map((d) => d.eaten[i])),
        feast: Math.max(0, ...history.map((d) => d.kept[i])),
        caught: sum(history.map((d) => d.caught[i])),
        burps: sum(history.map((d) => d.burps[i])),
        calls: calls.length,
        hits: calls.filter((c) => c.correct).length,
        misses: calls.filter((c) => !c.correct).length,
        rescued: sum(calls.map((c) => c.rescued)),
        framed: courts.filter((c) => c.target === i && !c.correct).length,
        yelps: yelps.filter((y) => y.player === i).length,
        mistakes: yelps.filter((y) => y.by === i).length,
      };
    });
  }

  /** 席順の [{ title, reason }]。ある項目でいちばんの人から順に決め、同じ称号は2人に出さない */
  function giveAwards(history, names) {
    const metrics = measure(history, names.length);
    const result = names.map(() => null);
    for (const [title, reason, strength] of TITLES) {
      const scores = metrics.map((m) => strength(m));
      const top = Math.max(...scores);
      const winner = scores.findIndex((s, i) => s === top && s > 0 && !result[i]);
      if (winner >= 0) result[winner] = { title, reason: reason(metrics[winner]) };
    }
    // 1番になった項目がなかった人には、残りの称号の中でいちばん見劣りしないものを
    for (const i of names.keys()) {
      if (result[i]) continue;
      const used = new Set(result.filter(Boolean).map((r) => r.title));
      const [title, reason] = [...TITLES, ...ANYONE]
        .find(([name, , strength]) => !used.has(name) && (!strength || strength(metrics[i]) > 0));
      result[i] = { title, reason: reason(metrics[i]) };
    }
    return result;
  }

  Ookami.awards = { giveAwards, measure };
})(globalThis.ShiranpuriOokami = globalThis.ShiranpuriOokami || {});
