// 試合後の称号。「せーの！」1回ごとの記録（game.history）から、全員にひとつずつ違うものを選ぶ。
(function (Penguin) {
  'use strict';

  const sum = (list) => list.reduce((a, b) => a + b, 0);

  // [称号, 理由の文, 強さ（0以下なら対象外）]。上にあるものほど優先して配る
  const TITLES = [
    ['押し出しの横綱', (m) => `あわせて ${m.knocks}羽 海に落とした`, (m) => (m.knocks >= 5 ? m.knocks : 0)],
    ['うそつき矢印', (m) => `ふぶきの中で ${m.lies}回 ねらいを変えた`, (m) => (m.lies >= 3 ? m.lies : 0)],
    ['氷の主', (m) => `さいごまで ${m.left}羽 のこした`, (m) => (m.left >= 4 ? m.left : 0)],
    ['一石三鳥', (m) => `いちどに ${m.combo}羽 落とした`, (m) => (m.combo >= 3 ? m.combo : 0)],
    ['ロケットペンギン', (m) => `海から ${m.leaps}回 飛びのった`, (m) => (m.leaps >= 5 ? m.leaps : 0)],
    ['ひとりでドボン', (m) => `だれにも さわられずに ${m.slips}回 落ちた`, (m) => (m.slips >= 3 ? m.slips : 0)],
    ['まっすぐな心', () => 'いちども 矢印で だまさなかった', (m) => (m.lies === 0 ? 1 : 0)],
    ['いつも全力', (m) => `${m.full}回 いっぱいに引いた`, (m) => (m.full >= 4 ? m.full : 0)],
    ['寒中水泳の達人', (m) => `${m.falls}回 海に落ちた`, (m) => (m.falls >= 5 ? m.falls : 0)],
    ['氷山のような落ちつき', (m) => `${m.stays}回 じっとしていた`, (m) => (m.stays >= 2 ? m.stays : 0)],
    ['すべらない足', (m) => `落ちたのは ${m.falls}回だけ`, (m) => 1 / (1 + m.falls)],
  ];
  // 上のどれにも残りがなかった人へ。最大人数の6つあるので、どんな試合でも重複しない
  const ANYONE = [
    ['毛糸の帽子が似合う', () => 'かぶりこなしは いちばん'],
    ['魚より友だち', () => 'みんなと くっつくのが すき'],
    ['南極の語りべ', () => 'きょうの試合は 語りつがれる'],
    ['よちよち歩きの天才', () => 'すべるより 歩くほうが とくい'],
    ['未来の皇帝ペンギン', () => '本気を出すのは つぎの試合'],
    ['氷上のダンサー', () => '落ちるすがたも 美しい'],
  ];

  function measure(history, players) {
    const turns = history.flatMap((floe) => floe.turns);
    return Array.from({ length: players }, (_, i) => {
      const falls = turns.flatMap((turn) => turn.falls.filter((f) => f.player === i));
      const count = (key) => sum(turns.map((turn) => (turn[key]?.[i] ? 1 : 0)));
      return {
        knocks: sum(turns.map((turn) => turn.falls.filter((f) => f.by === i).length)),
        combo: Math.max(0, ...turns.map((turn) => turn.falls.filter((f) => f.by === i).length)),
        falls: falls.length,
        slips: falls.filter((f) => f.by === null).length,
        left: sum(history.map((floe) => floe.left?.[i] ?? 0)),
        leaps: sum(turns.map((turn) => turn.leaps?.[i] ?? 0)),
        lies: count('lies'),
        stays: count('stays'),
        full: count('full'),
      };
    });
  }

  /** 席順の [{ title, reason }]。ある項目でいちばんの人から順に決め、同じ称号は2人に出さない */
  function giveAwards(history, players) {
    const metrics = measure(history, players);
    const result = metrics.map(() => null);
    for (const [title, reason, strength] of TITLES) {
      const scores = metrics.map(strength);
      const top = Math.max(...scores);
      const winner = scores.findIndex((s, i) => s === top && s > 0 && !result[i]);
      if (winner >= 0) result[winner] = { title, reason: reason(metrics[winner]) };
    }
    // 1番になった項目がなかった人には、残りの称号の中で当てはまるものを
    metrics.forEach((m, i) => {
      if (result[i]) return;
      const used = new Set(result.filter(Boolean).map((r) => r.title));
      const [title, reason] = [...TITLES, ...ANYONE].find(([name, , strength]) => !used.has(name) && (!strength || strength(m) > 0));
      result[i] = { title, reason: reason(m) };
    });
    return result;
  }

  Penguin.awards = { giveAwards, measure };
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
