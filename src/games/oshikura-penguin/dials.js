// 席のダイヤル。ねらいは「ダイヤルの真ん中から見た、指の位置」そのもの。
(function (Penguin) {
  'use strict';

  const GRAB = 1.35; // ダイヤルの半径の、何倍まで触れたことにするか

  /** onAim(席番号, { x, y }) に、画面での向きと強さ（いっぱいで長さ1）が届く。onHold(席番号, 触れているか) */
  function createDials(root, { onAim, onHold }) {
    const dials = new Map(); // 席番号 → { x, y, radius }

    const drags = globalThis.Chabudai.createDrags(root, {
      pick(px, py) {
        let best = null;
        for (const [seat, { x, y, radius }] of dials) {
          const far = Math.hypot(px - x, py - y) / radius;
          if (far < GRAB && (!best || far < best.far)) best = { seat, far };
        }
        return best?.seat ?? null;
      },
      onDrag(seat, px, py) {
        const { x, y, radius } = dials.get(seat);
        const [dx, dy] = [(px - x) / radius, (py - y) / radius];
        const long = Math.max(1, Math.hypot(dx, dy));
        onAim(seat, { x: dx / long, y: dy / long });
      },
      onHold,
    });

    return {
      place(seat, dial) { dials.set(seat, dial); },
      setEnabled: drags.setEnabled,
      dispose: drags.dispose,
    };
  }

  Penguin.createDials = createDials;
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
