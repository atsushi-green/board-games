import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/games/chabudai-gaeshi/config.js';
import '../src/games/chabudai-gaeshi/rules.js';
import '../src/games/chabudai-gaeshi/space.js';
import '../src/games/chabudai-gaeshi/dishes.js';
import '../src/games/chabudai-gaeshi/tumble.js';

const { rules, config, space, createTumble } = globalThis.ChabudaiGaeshi;
const KINDS = Object.keys(config.DISHES);

/** 料理を散らした台を、いろいろな向きに返す */
function flips(count, visit) {
  const rng = rules.seededRng(11);
  for (let n = 0; n < count; n++) {
    const to = rng() * Math.PI * 2;
    const dishes = Array.from({ length: 8 }, () => {
      const [r, a] = [Math.sqrt(rng()) * 0.85, rng() * Math.PI * 2];
      return { kind: KINDS[Math.floor(rng() * KINDS.length)], x: Math.cos(a) * r, y: Math.sin(a) * r, turn: 0 };
    });
    const hits = [];
    const tumble = createTumble({ dishes, dir: { x: Math.cos(to), y: Math.sin(to) }, angle: 0.1 + rng() * 0.3, random: rng, onHit: (what) => hits.push(what) });
    visit(tumble, hits);
  }
}

test('台の表が見えている間は、料理が台の裏に隠れない', () => {
  flips(40, (tumble) => {
    let frames = 0;
    while (tumble.table.turn[8] > 0) {
      assert.ok(tumble.pieces.every((piece) => !tumble.isBehind(piece)));
      tumble.step(1 / 60);
      frames += 1;
    }
    assert.ok(frames > 10);
  });
});

test('返ったあとは、台も料理も一度ずつ畳に落ちて、全部が止まる', () => {
  flips(40, (tumble, hits) => {
    for (let i = 0; i < 600 && !tumble.done; i++) tumble.step(1 / 60);
    assert.ok(tumble.done);
    assert.equal(hits.length, tumble.pieces.length + 1);
    assert.equal(hits.filter((what) => what === 'table').length, 1);
    for (const piece of tumble.pieces) {
      assert.ok(piece.resting);
      assert.ok(piece.z >= space.FLOOR - 0.01, `${piece.kind} が畳にめりこんでいる`);
    }
  });
});
