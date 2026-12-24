import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/table/seats.js';

const { seatFrames, toScreen, toLocal, nextSeat, SEAT_COUNT, SEAT_KEYS, FILL_ORDER } = globalThis.Chabudai.seats;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

const SCREENS = {
  'iPad 横': { x: 0, y: 0, width: 1180, height: 820 },
  'iPad 縦': { x: 0, y: 0, width: 820, height: 1180 },
  'ふちに余白のある画面': { x: 20, y: 30, width: 1000, height: 700 },
};

for (const [name, rect] of Object.entries(SCREENS)) {
  test(`${name}: 席は画面からはみ出さず、互いに重ならない`, () => {
    const w = 230;
    const h = 120;
    const boxes = seatFrames(rect, w, h).map((f) => {
      const sideways = Math.abs(f.angle) === 90;
      const bw = sideways ? h : w;
      const bh = sideways ? w : h;
      return { left: f.x - bw / 2, right: f.x + bw / 2, top: f.y - bh / 2, bottom: f.y + bh / 2 };
    });
    for (const [i, a] of boxes.entries()) {
      assert.ok(a.left >= rect.x - 1e-6 && a.right <= rect.x + rect.width + 1e-6, `席${i} 横`);
      assert.ok(a.top >= rect.y - 1e-6 && a.bottom <= rect.y + rect.height + 1e-6, `席${i} 縦`);
      for (const [j, b] of boxes.entries()) {
        if (j <= i) continue;
        const overlap = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        assert.ok(!overlap, `席${i} と 席${j}`);
      }
    }
  });

  test(`${name}: どの席も手前が画面のふち、奥が画面の中央を向く`, () => {
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    for (const [i, f] of seatFrames(rect, 230, 120).entries()) {
      const front = toScreen(f, 0, -10);
      const back = toScreen(f, 0, 10);
      const far = (p) => Math.hypot(p.x - cx, p.y - cy);
      assert.ok(far(front) < far(back), `席${i}`);
      // end は、席の人から見て中央がある側
      const side = Math.sign(Math.round(toLocal(f, cx, cy).dx));
      assert.equal(side + 0, f.end + 0, `席${i} の end`);
    }
  });
}

test('画面座標と席の座標は行き来できる', () => {
  for (const f of seatFrames(SCREENS['iPad 横'], 230, 120)) {
    const p = toScreen(f, 33, -21);
    const { dx, dy } = toLocal(f, p.x, p.y);
    near(dx, 33);
    near(dy, -21);
  }
});

test('席・キー・埋める順の数がそろっている', () => {
  assert.equal(SEAT_KEYS.length, SEAT_COUNT);
  assert.deepEqual([...FILL_ORDER].sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('2人用のゲームの CPU は、もう1人の向かいに座る', () => {
  const [rect] = Object.values(SCREENS);
  const frames = seatFrames(rect, 230, 120);
  for (let seat = 0; seat < SEAT_COUNT; seat++) {
    assert.equal(Math.abs(frames[nextSeat([seat], 2)].angle - frames[seat].angle), 180, `席${seat} の向かい`);
  }
});

test('CPU は、空いている席を決まった順に埋める', () => {
  const taken = [];
  while (taken.length < SEAT_COUNT) taken.push(nextSeat(taken));
  assert.deepEqual(taken, FILL_ORDER);
  assert.equal(nextSeat([2]), 0);
  assert.equal(nextSeat([0, 4]), 2);
});
