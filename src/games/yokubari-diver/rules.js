// よくばりダイバーのルール。画面にも時間にも触らない純粋なロジックだけを置く。
// 状態はそのまま JSON にできる（途中保存に使う）。乱数は外から渡す。
//
//   startDive → descend →（全員の選択）→ decide → descend → … → だれも潜っていなければ finishDive
//
// 潜っているあいだの carry / leftover は「宝石の数」、bank / gained / lost は「点数」。
// ラストダイブだけ宝石1つが2点になる（海の gemValue）。
(function (Diver) {
  'use strict';
  const { MONSTERS, DECK, TREASURE, PEARL_VALUE, BAIT, AREAS, MIDDLE_AREAS } = Diver.config;

  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const pick = (list, rng) => list[Math.floor(rng() * list.length)];

  function shuffled(list, rng) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /** 潜水ごとの海の並び。最初は素直な海、最後は2倍、あいだは重複なしのくじ。 */
  function planAreas(dives, rng) {
    const middle = shuffled(MIDDLE_AREAS, rng);
    return Array.from({ length: dives }, (_, i) => {
      if (i === 0) return 'calm';
      if (i === dives - 1) return 'last';
      return middle[(i - 1) % middle.length];
    });
  }

  function createGame({ players, dives, rng }) {
    return {
      players,
      areas: planAreas(dives, rng),
      diveIndex: -1,
      bank: Array(players).fill(0),
      baitLeft: Array(players).fill(BAIT.perPlayer),
      dive: null,
      history: [], // 終わった潜水の記録。称号の計算に使う
    };
  }

  /** present[i] が false の人は、この潜水を船の上で休む（席を外しているとき） */
  function startDive(game, present = Array(game.players).fill(true)) {
    game.diveIndex += 1;
    const area = AREAS[game.areas[game.diveIndex]];
    game.dive = {
      depth: 0,
      gemValue: area.gemValue ?? 1,
      deck: {
        treasure: area.treasure ?? DECK.treasure,
        pearl: area.pearl ?? DECK.pearl,
        monsters: Object.fromEntries(MONSTERS.map((m) => [m.id, DECK.perMonster])),
      },
      seen: [], // 影を見た怪物。次に出たら襲われる
      diving: present.slice(),
      carry: Array(game.players).fill(0),
      leftover: 0, // 割り切れずに海に残った宝石
      pearls: 0, // 海に残っている真珠
      baited: 0, // 次の1段に効くエサの数
      // 記録
      exitDepth: Array(game.players).fill(null),
      exitWith: Array(game.players).fill(null),
      gained: Array(game.players).fill(0),
      lost: Array(game.players).fill(0),
      solo: Array(game.players).fill(false),
      baiters: [],
      attackedBy: null,
    };
    return area;
  }

  const currentArea = (game) => AREAS[game.areas[game.diveIndex]];
  const divers = (game) => game.dive.diving.flatMap((d, i) => (d ? [i] : []));
  const isDiveOver = (game) => divers(game).length === 0;
  const isLastDive = (game) => game.diveIndex === game.areas.length - 1;
  const cardsLeft = ({ treasure, pearl, monsters }) => treasure + pearl + sum(Object.values(monsters));

  /** 次の1段で襲われる確率。画面に出す「きけん度」はこの値そのもの。 */
  function risk(game, bait = game.dive.baited) {
    const { deck, seen } = game.dive;
    if (seen.length === 0) return 0;
    const base = sum(seen.map((id) => deck.monsters[id])) / cardsLeft(deck);
    return bait > 0 ? Math.min(BAIT.maxRisk, base + BAIT.riskUp * bait) : base;
  }

  /** 深さ depth で、diverCount 人が見つける宝石の数の期待値 */
  function expectedGems(game, depth, diverCount) {
    const { base, perDepth, crowd, company } = TREASURE;
    return (base + perDepth * depth) * (currentArea(game).gemScale ?? 1)
      * crowd(game.players) * (diverCount / game.players) ** company;
  }

  function findGems(game, rng) {
    const wobble = 1 + (rng() * 2 - 1) * TREASURE.spread;
    return Math.max(1, Math.round(expectedGems(game, game.dive.depth, divers(game).length) * wobble));
  }

  /** 1段もぐって、出てきたものを処理する。 */
  function descend(game, rng) {
    const { dive } = game;
    const { deck } = dive;
    const attacked = rng() < risk(game);
    dive.depth += 1;
    dive.baited = 0;

    if (attacked) {
      // 影を見た怪物の残り枚数に比例して選ぶ
      const cards = dive.seen.flatMap((id) => Array(deck.monsters[id]).fill(id));
      const monster = pick(cards, rng);
      const victims = divers(game);
      for (const i of victims) {
        dive.lost[i] = dive.carry[i] * dive.gemValue;
        dive.exitDepth[i] = dive.depth;
        dive.carry[i] = 0;
        dive.diving[i] = false;
      }
      dive.attackedBy = monster;
      return { type: 'attack', monster, victims, lost: victims.map((i) => dive.lost[i]) };
    }

    const unseen = MONSTERS.map((m) => m.id).filter((id) => !dive.seen.includes(id));
    const cards = [
      ...Array(deck.treasure).fill('treasure'),
      ...Array(deck.pearl).fill('pearl'),
      ...unseen.flatMap((id) => Array(deck.monsters[id]).fill(id)),
    ];
    // 山札が尽きるほど深くまで来た（ほぼ起きない）ときは宝にする
    const card = cards.length ? pick(cards, rng) : 'treasure';

    if (card === 'treasure') {
      if (deck.treasure > 0) deck.treasure -= 1;
      const amount = findGems(game, rng);
      const who = divers(game);
      const share = Math.floor(amount / who.length);
      for (const i of who) dive.carry[i] += share;
      const rest = amount - share * who.length;
      dive.leftover += rest;
      return { type: 'treasure', amount, share, rest, who };
    }
    if (card === 'pearl') {
      deck.pearl -= 1;
      dive.pearls += 1;
      return { type: 'pearl' };
    }
    deck.monsters[card] -= 1;
    dive.seen.push(card);
    return { type: 'shadow', monster: card };
  }

  const canBait = (game, i) =>
    !game.dive.diving[i] && game.baitLeft[i] > 0 && game.dive.seen.length > 0;

  /**
   * カウント0の瞬間に、押していた人（held[i] が true）と離していた人を処理する。
   * 潜っている人：押していた → もぐり続ける／離していた → 浮上
   * 船の上の人　：押していた → エサをまく（残っていれば）
   */
  function decide(game, held) {
    const { dive } = game;
    const before = divers(game);
    const surfaced = before.filter((i) => !held[i]);
    const staying = before.filter((i) => held[i]);

    const share = surfaced.length ? Math.floor(dive.leftover / surfaced.length) : 0;
    dive.leftover -= share * surfaced.length;
    const solo = surfaced.length === 1;
    const pearls = solo ? dive.pearls : 0;
    if (solo) dive.pearls = 0;

    const gains = surfaced.map((i) => {
      const gain = (dive.carry[i] + share + pearls * PEARL_VALUE) * dive.gemValue;
      dive.diving[i] = false;
      dive.carry[i] = 0;
      dive.exitDepth[i] = dive.depth;
      dive.exitWith[i] = surfaced.filter((j) => j !== i);
      dive.gained[i] = gain;
      dive.solo[i] = solo;
      game.bank[i] += gain;
      return gain;
    });

    // いま上がったばかりの人は指を離しているので、エサは前から船にいた人だけ。
    // だれも潜っていないならまく意味がないので使わせない。
    const baiters = staying.length
      ? held.flatMap((h, i) => (h && !before.includes(i) && canBait(game, i) ? [i] : []))
      : [];
    for (const i of baiters) game.baitLeft[i] -= 1;
    dive.baited = baiters.length;
    if (baiters.length) dive.baiters.push({ depth: dive.depth, who: baiters });

    return { surfaced, staying, gains, share, solo, pearls, baiters };
  }

  /** 潜水の記録をしまう。だれも潜っていない状態で呼ぶ。 */
  function finishDive(game) {
    const { dive } = game;
    game.history.push({
      area: game.areas[game.diveIndex],
      depth: dive.depth,
      exitDepth: dive.exitDepth,
      exitWith: dive.exitWith,
      gained: dive.gained,
      lost: dive.lost,
      solo: dive.solo,
      baiters: dive.baiters,
      attackedBy: dive.attackedBy,
    });
  }

  /** 宝の多い順。同点は同じ順位。 */
  function ranking(game) {
    const order = game.bank.map((score, player) => ({ player, score }))
      .sort((a, b) => b.score - a.score || a.player - b.player);
    return order.map((row) => ({ ...row, rank: 1 + order.filter((o) => o.score > row.score).length }));
  }

  /** テストとシミュレーション用の、種を決められる乱数 */
  function seededRng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  Diver.rules = {
    createGame, startDive, descend, decide, finishDive, risk, ranking, divers, isDiveOver, isLastDive,
    currentArea, canBait, expectedGems, planAreas, seededRng,
  };
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
