// さくの札（何日目か・残りの羊の数）と、牧場の上に出る字幕。
// どの席からも読めるように、札は四方に、字幕は長い辺の両側へ向かい合わせで出す。
(function (Ookami) {
  'use strict';

  const SHEEP_ICON = `<svg viewBox="0 0 30 21" aria-hidden="true"><path d="M7 4a5 5 0 0 1 8-1.5a5 5 0 0 1 6.5 2.5a5 5 0 0 1 0 9.5a5 5 0 0 1-6.5 3a5 5 0 0 1-8-.5a5.5 5.5 0 0 1 0-13Z" fill="#fff" stroke="#b9a07a" stroke-width="1.8"/>
    <ellipse cx="24" cy="10.5" rx="5" ry="4" fill="#3b2b2a"/></svg>`;

  const make = (className, parent) => {
    const node = document.createElement('div');
    node.className = className;
    parent.append(node);
    return node;
  };

  function createHud(root) {
    const plates = make('so-plates', root);
    plates.setAttribute('aria-hidden', 'true');
    // [横の位置, 縦の位置, 向き]。さくの4辺の真ん中で、それぞれの辺の外側に座る人を向く
    const SIDES = [[0.5, 1, 0], [0.5, 0, 180], [0, 0.5, 90], [1, 0.5, -90]];
    const signs = SIDES.map(() => make('so-plate', plates));
    const captions = make('so-captions', root);
    captions.setAttribute('aria-live', 'polite');
    const far = make('so-caption far', captions);
    far.setAttribute('aria-hidden', 'true');
    const near = make('so-caption near', captions);
    let field = null;

    function resize(layout) {
      ({ field } = layout);
      signs.forEach((sign, i) => {
        const [sx, sy, angle] = SIDES[i];
        const x = field.x + field.width * sx + (sx - 0.5) * field.fence * (sx === 0.5 ? 0 : 1);
        const y = field.y + field.height * sy + (sy - 0.5) * field.fence * (sy === 0.5 ? 0 : 1);
        sign.style.transform = `translate(${x}px, ${y}px) rotate(${angle}deg) translate(-50%, -50%)`;
        sign.style.fontSize = `${field.fence * 0.62}px`;
      });
      Object.assign(captions.style, {
        left: `${field.center.x}px`, top: `${field.center.y}px`, transform: `rotate(${layout.captionAngle}deg)`,
      });
      captions.style.setProperty('--w', `${Math.max(field.width, field.height)}px`);
      captions.style.setProperty('--h', `${Math.min(field.width, field.height)}px`);
    }

    /** 長い名前が入っても牧場からはみ出さないように、入りきらない分だけ文字を縮める */
    function fit(line, width) {
      const natural = line.scrollWidth;
      if (natural > width) line.style.fontSize = `${(parseFloat(getComputedStyle(line).fontSize) * width) / natural}px`;
    }

    return {
      resize,
      /** title は「2日目」など、count は残っている羊の数（0 以下なら出さない） */
      setPlate(title, count = 0) {
        for (const sign of signs) {
          const day = document.createElement('b');
          day.textContent = title;
          const rest = document.createElement('span');
          rest.innerHTML = `${SHEEP_ICON}のこり <b>${count}</b>ひき`;
          sign.replaceChildren(day, ...(count > 0 ? [rest] : []));
        }
      },
      /** tone: title | last | search | hint | whistle | good | bad | night | count | win */
      caption(main, sub = '', tone = '') {
        for (const side of [far, near]) {
          const big = document.createElement('b');
          big.textContent = main;
          const small = document.createElement('span');
          small.textContent = sub;
          side.replaceChildren(big, ...(sub ? [small] : []));
          side.className = `so-caption ${side === far ? 'far' : 'near'} ${tone}`;
          const room = Math.max(field.width, field.height) * 0.92;
          fit(big, room);
          if (sub) fit(small, room);
        }
      },
      clearCaption() {
        for (const side of [far, near]) side.replaceChildren();
      },
    };
  }

  Ookami.createHud = createHud;
})(globalThis.ShiranpuriOokami = globalThis.ShiranpuriOokami || {});
