// お盆（渡す料理の候補）とお膳（渡された料理）。のっている料理の置き場所を受け持つ。
// お盆の板は HTML、料理は stage の絵なので、動かすときは両方をいっしょに動かす。
(function (Gaeshi) {
  'use strict';
  const { DISHES, TABLE } = Gaeshi.config;
  const { EASE } = globalThis.Chabudai;

  /** 重さを●の数で見せる */
  function weightDots(kind) {
    const dots = document.createElement('span');
    dots.className = 'cg-weight';
    for (let i = 0; i < 5; i++) dots.append(Object.assign(document.createElement('i'), { className: i < DISHES[kind].weight ? 'on' : '' }));
    return dots;
  }

  function createTrays({ node, stage, clock }) {
    const labels = Array.from({ length: TABLE.choices }, () => {
      const label = document.createElement('div');
      label.className = 'cg-slot';
      node.append(label);
      return label;
    });
    let layout = null;
    let items = Array(TABLE.choices).fill(null); // お盆の料理。運んでいる最中のものは null
    let hand = null; // お膳の料理
    let holder = 0; // お膳に料理がある人
    let owner = 0; // お盆がある人
    let spot = null; // お盆のいまの場所 { x, y, turn }

    const trayOf = (person) => {
      const { x, y } = layout.people[person].tray;
      return { x, y, turn: layout.people[person].turn };
    };

    /** お盆の n 番目の場所 */
    function slotAt(n) {
      const along = (n - (TABLE.choices - 1) / 2) * layout.tray.slot;
      const across = -layout.label / 2;
      const [cos, sin] = [Math.cos(spot.turn), Math.sin(spot.turn)];
      return { x: spot.x + along * cos - across * sin, y: spot.y + along * sin + across * cos };
    }

    function place() {
      node.style.transform = `translate(${spot.x}px, ${spot.y}px) rotate(${spot.turn}rad)`;
      items.forEach((item, n) => { if (item) Object.assign(item, slotAt(n), { turn: spot.turn }); });
    }

    function put(n, kind, scale) {
      labels[n].replaceChildren(weightDots(kind));
      items[n] = stage.add(kind, { ...slotAt(n), scale, turn: spot.turn });
      return items[n];
    }

    const near = (at, x, y) => Math.hypot(at.x - x, at.y - y);

    /** お膳の真ん中。画面が回転しても、いまの配置から求め直す */
    const onPlate = (person) => {
      const { plate, turn } = layout.people[person];
      return { x: plate.x, y: plate.y, turn };
    };

    async function fadeOut(item) {
      if (!item) return;
      await stage.carry(item, { z: item.z, alpha: 0 }, 180);
      stage.remove(item);
    }

    return {
      resize(next) {
        layout = next;
        const { width, depth, slot } = layout.tray;
        for (const [key, value] of [['--w', width], ['--d', depth], ['--slot', slot], ['--label', layout.label], ['--pad', layout.pad]]) node.style.setProperty(key, `${value}px`);
        spot = trayOf(owner);
        for (const item of items) if (item) item.scale = layout.tray.scale;
        place();
        if (hand) Object.assign(hand, onPlate(holder));
      },

      /** お盆に、つぎの候補をならべる */
      async fill(kinds, person, quick = false) {
        items.forEach((item) => item && stage.remove(item));
        owner = person;
        spot = trayOf(person);
        items = Array(TABLE.choices).fill(null);
        node.classList.add('is-out');
        place();
        for (const [n, kind] of kinds.entries()) {
          const item = put(n, kind, quick ? layout.tray.scale : 0);
          if (!quick) await clock.tween(150, (k) => { item.scale = layout.tray.scale * k; }, EASE.back);
        }
      },
      /** 空いたところに1品たす */
      async refill(n, kind) {
        const item = put(n, kind, 0);
        await clock.tween(260, (k) => { item.scale = layout.tray.scale * k; }, EASE.back);
      },
      /** お盆を、渡す番の人の手元へまわす */
      async moveTo(person) {
        if (person === owner) return;
        owner = person;
        const from = { ...spot };
        const to = trayOf(person);
        const turned = Math.atan2(Math.sin(to.turn - from.turn), Math.cos(to.turn - from.turn));
        // ちゃぶ台を横切らず、外側をまわりこむ
        const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
        const out = { x: middle.x - layout.table.x, y: middle.y - layout.table.y };
        const far = Math.hypot(out.x, out.y);
        const side = far > 1 ? { x: out.x / far, y: out.y / far } : { x: 1, y: 0 };
        const bulge = Math.max(0, layout.table.r * 0.9 - far) * 0.5;
        await clock.tween(520, (k) => {
          const swing = Math.sin(k * Math.PI) * bulge;
          spot = { x: from.x + (to.x - from.x) * k + side.x * swing, y: from.y + (to.y - from.y) * k + side.y * swing, turn: from.turn + turned * k };
          place();
        });
        spot = trayOf(person);
        place();
      },
      /** お盆もお膳の料理も、片づける */
      hide() {
        node.classList.remove('is-out');
        [...items, hand].forEach(fadeOut);
        items = Array(TABLE.choices).fill(null);
        hand = null;
      },

      /** 触れた場所にあるお盆の料理の番号。なければ null */
      giftAt(x, y) {
        let best = null;
        items.forEach((item, n) => {
          if (!item) return;
          const distance = near(item, x, y);
          if (distance < layout.tray.slot * 0.72 && (!best || distance < best.distance)) best = { n, distance };
        });
        return best?.n ?? null;
      },
      /** お盆から取る */
      take(n) {
        const item = items[n];
        items[n] = null;
        labels[n].replaceChildren();
        return item;
      },
      async putBack(n, item) {
        await stage.carry(item, { ...slotAt(n), z: 0, scale: layout.tray.scale, turn: spot.turn }, 220);
        items[n] = item;
        labels[n].replaceChildren(weightDots(item.kind));
        place();
      },
      slotAt,

      /** 料理を person のお膳にのせる */
      async receive(person, item, ms = 260, arc = 0) {
        holder = person;
        hand = item;
        await stage.carry(item, { ...onPlate(person), z: 0, scale: 1 }, ms, { arc });
        Object.assign(item, onPlate(person));
      },
      /** 触れた場所が、お膳の料理か */
      isHandAt: (x, y) => Boolean(hand) && near(layout.people[holder].plate, x, y) < layout.plate * 0.62,
      get hand() { return hand; },
      /** お膳の料理を、台に置いた */
      release() { hand = null; },
    };
  }

  Gaeshi.createTrays = createTrays;
  Gaeshi.weightDots = weightDots;
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
