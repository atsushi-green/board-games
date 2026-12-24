import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/table/seats.js';
import '../src/games/chabudai-gaeshi/config.js';
import '../src/games/chabudai-gaeshi/layout.js';

const { computeLayout, distanceToBox, boxGap, boxClearance, MENU } = globalThis.ChabudaiGaeshi.layout;
const { SEAT_COUNT, toScreen } = globalThis.Chabudai.seats;

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const SCREENS = {
  'iPad 横': [1180, 820, { ...NONE, top: 24, bottom: 20 }],
  'iPad 縦': [820, 1180, { ...NONE, top: 24, bottom: 20 }],
  'iPad mini 横': [1024, 768, NONE],
  'iPad Pro 縦': [1024, 1366, NONE],
  'Android 横': [1280, 800, NONE],
  'Android 縦': [800, 1280, NONE],
  'パソコン': [1920, 1080, NONE],
  'スマホ 横': [844, 390, { top: 0, right: 47, bottom: 21, left: 47 }],
  'スマホ 縦': [390, 844, { top: 47, right: 0, bottom: 34, left: 0 }],
  '小さいスマホ 横': [667, 375, NONE],
  '正方形に近い画面': [884, 960, NONE],
};
const PAIRS = [];
for (let a = 0; a < SEAT_COUNT; a++) for (let b = 0; b < SEAT_COUNT; b++) if (a !== b) PAIRS.push([a, b]);

/** 長方形が画面の中に収まっているか */
function inside({ x, y, width, depth, angle }, [screenWidth, screenHeight, insets]) {
  const [w, h] = Math.abs(angle) === 90 ? [depth, width] : [width, depth];
  return x - w / 2 >= insets.left && x + w / 2 <= screenWidth - insets.right
    && y - h / 2 >= insets.top && y + h / 2 <= screenHeight - insets.bottom;
}

for (const [name, screen] of Object.entries(SCREENS)) {
  const [width, height, insets] = screen;

  test(`${name}: お膳・お盆・紙は、画面に収まり、ちゃぶ台にも互いにも重ならない`, () => {
    for (const seats of PAIRS) {
      const { table, people } = computeLayout(width, height, insets, seats);
      const where = `席${seats}`;
      people.forEach((person, i) => {
        const rival = people[1 - i];
        for (const key of ['block', 'tray', 'note']) {
          assert.ok(inside(person[key], screen), `${where}: ${i}の${key}がはみ出す`);
          assert.ok(boxClearance(person[key], table) >= -0.5, `${where}: ${i}の${key}が台に ${boxClearance(person[key], table)}px 重なる`);
        }
        const apart = (a, b, what) => assert.ok(boxGap(a, b) >= -0.5, `${where}: ${i}の${what}が ${boxGap(a, b)}px 重なる`);
        apart(person.block, rival.block, 'お膳どうし');
        apart(person.note, rival.note, '紙どうし');
        for (const { block, note } of people) {
          apart(person.tray, block, 'お盆とお膳');
          apart(person.tray, note, 'お盆と紙');
          apart(person.note, block, '紙とお膳');
        }
      });
    }
  });

  test(`${name}: メニューボタンは、どれにも重ならない`, () => {
    for (const seats of PAIRS) {
      const { table, people, menu } = computeLayout(width, height, insets, seats);
      assert.ok(Math.hypot(menu.x - table.x, menu.y - table.y) > table.r + MENU, `席${seats}: 台に重なる`);
      for (const box of people.flatMap(({ block, tray, note }) => [block, tray, note])) {
        assert.ok(distanceToBox(box, menu.x, menu.y) >= MENU - 0.5, `席${seats}: ${distanceToBox(box, menu.x, menu.y)}px しか離れていない`);
      }
    }
  });
}

test('お膳とお盆は、その人の方を向き、お膳は手の届く側にある', () => {
  for (const seats of PAIRS) {
    const { table, people } = computeLayout(1180, 820, NONE, seats);
    for (const { angle, block, tray, plate } of people) {
      assert.equal(tray.angle, angle);
      const back = toScreen({ x: 0, y: 0, angle }, 0, 1); // その人のいる方
      assert.ok((block.x - table.x) * back.x + (block.y - table.y) * back.y > 0, `席${seats}: お膳が向こう側にある`);
      assert.ok(distanceToBox(block, plate.x, plate.y) === 0);
    }
  }
});

test('向かい合う席なら、お膳もお盆も点対称になる', () => {
  for (const [width, height] of [[1180, 820], [820, 1180]]) {
    for (const seat of [0, 1, 2, 3]) {
      const { table, people } = computeLayout(width, height, NONE, [seat, seat + 4]);
      for (const key of ['block', 'tray', 'note']) {
        const [a, b] = people.map((person) => person[key]);
        assert.ok(Math.hypot(a.x + b.x - 2 * table.x, a.y + b.y - 2 * table.y) < 0.01, `席${seat} の${key}`);
      }
    }
  }
});
