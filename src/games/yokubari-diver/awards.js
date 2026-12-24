// 試合後の称号。潜水の記録（game.history）から、全員にひとつずつ違うものを選ぶ。
(function (Diver) {
  'use strict';
  const { METERS_PER_STEP } = Diver.config;

  const sum = (list) => list.reduce((a, b) => a + b, 0);

  /** エサのせいで失わせた宝。まいた次の1段で襲撃が起きたぶんだけ数える */
  function baitDamage(dive, i) {
    if (!dive.attackedBy) return 0;
    const guilty = dive.baiters.some(({ depth, who }) => depth === dive.depth - 1 && who.includes(i));
    return guilty ? sum(dive.lost) : 0;
  }

  // [称号, 理由の文, 強さ（0以下なら対象外）]。上にあるものほど優先して配る
  const TITLES = [
    ['エサの黒幕', (m) => `エサで ${m.bait}点を海に沈めた`, (m) => m.bait],
    ['ひとりじめの達人', (m) => `ひとりきりの浮上 ${m.solo}回`, (m) => (m.solo >= 2 ? m.solo : 0)],
    ['よくばり大王', (m) => `あわせて ${m.lost}点を落とした`, (m) => m.lost],
    ['一発大もうけ', (m) => `1回で ${m.best}点を持ち帰った`, (m) => m.best],
    ['深海の主', (m) => `水深${m.deepest * METERS_PER_STEP}mから生還`, (m) => m.deepest],
    ['怪物の大好物', (m) => `${m.attacked}回おそわれた`, (m) => (m.attacked >= 2 ? m.attacked : 0)],
    ['海底の住人', () => 'いちども浮上しなかった', (m) => (m.rises === 0 ? 1 + m.lost / 1000 : 0)],
    ['無傷のダイバー', () => 'いちども おそわれなかった', (m) => (m.attacked === 0 ? 1 + m.deepest / 100 : 0)],
    ['宝さがしの名人', (m) => `見つけた宝は あわせて ${m.found}点`, (m) => m.found],
    ['息ぴったり', (m, names) => `${names[m.buddy]}と ${m.together}回いっしょに浮上`, (m) => (m.together >= 2 ? m.together : 0)],
    ['波うちぎわの番人', (m) => `平均 水深${Math.round(m.average * METERS_PER_STEP)}mで浮上`, (m) => (m.average ? 1 / m.average : 0)],
    ['命綱の常連', (m) => `${m.attacked}回ひきあげられた`, (m) => m.attacked],
  ];
  // 上のどれにも残りがなかった人へ。最大人数の6つあるので、どんな試合でも重複しない
  const ANYONE = [
    ['マイペースな旅人', () => '海はだれのものでもない'],
    ['海のロマンチスト', () => '宝より、冒険'],
    ['未来の大物', () => '本気を出すのは つぎの試合'],
    ['波まかせの詩人', () => '流されるのも わるくない'],
    ['名もなき勇者', () => 'この海は わすれない'],
    ['静かなる観測者', () => 'みんなの海を見守った'],
  ];

  function measure(history, players) {
    return Array.from({ length: players }, (_, i) => {
      const survived = history.filter((d) => d.exitWith[i] !== null);
      const depths = survived.map((d) => d.exitDepth[i]);
      const partners = Array.from({ length: players }, (__, j) => (
        j === i ? 0 : survived.filter((d) => d.exitWith[i].includes(j)).length
      ));
      const together = Math.max(0, ...partners);
      const lost = sum(history.map((d) => d.lost[i]));
      return {
        lost,
        found: lost + sum(history.map((d) => d.gained[i])),
        rises: survived.length,
        best: Math.max(0, ...history.map((d) => d.gained[i])),
        solo: survived.filter((d) => d.solo[i]).length,
        attacked: history.filter((d) => d.exitDepth[i] !== null && d.exitWith[i] === null).length,
        deepest: Math.max(0, ...depths),
        average: depths.length ? sum(depths) / depths.length : 0,
        bait: sum(history.map((d) => baitDamage(d, i))),
        buddy: partners.indexOf(together),
        together,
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
      if (winner >= 0) result[winner] = { title, reason: reason(metrics[winner], names) };
    }
    // 1番になった項目がなかった人には、残りの称号の中でいちばん見劣りしないものを
    for (const i of names.keys()) {
      if (result[i]) continue;
      const used = new Set(result.filter(Boolean).map((r) => r.title));
      const [title, reason] = [...TITLES, ...ANYONE]
        .find(([name, , strength]) => !used.has(name) && (!strength || strength(metrics[i]) > 0));
      result[i] = { title, reason: reason(metrics[i], names) };
    }
    return result;
  }

  Diver.awards = { giveAwards, measure };
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
