// 氷の上に出る字幕。どの席からも読めるように、長い辺の両側へ向かい合わせで出す。
(function (Penguin) {
  'use strict';

  const make = (className, parent) => {
    const node = document.createElement('div');
    node.className = className;
    parent.append(node);
    return node;
  };

  function createHud(root) {
    const captions = make('op-captions', root);
    captions.setAttribute('aria-live', 'polite');
    const far = make('op-caption far', captions);
    far.setAttribute('aria-hidden', 'true');
    const near = make('op-caption near', captions);
    let room = 0;

    /** 長い名前が入ってもはみ出さないように、入りきらない分だけ文字を縮める */
    function fit(line) {
      const natural = line.scrollWidth;
      if (natural > room) line.style.fontSize = `${(parseFloat(getComputedStyle(line).fontSize) * room) / natural}px`;
    }

    return {
      resize({ field, captionAngle, hintAt }) {
        const [long, short] = [Math.max(field.width, field.height), Math.min(field.width, field.height)];
        room = long * 0.94;
        Object.assign(captions.style, { left: `${field.center.x}px`, top: `${field.center.y}px`, transform: `rotate(${captionAngle}deg)` });
        captions.style.setProperty('--w', `${long}px`);
        captions.style.setProperty('--h', `${short}px`);
        captions.style.setProperty('--hint', hintAt);
      },
      /** tone: title | last | hint | storm | count | go | good | win */
      caption(main, sub = '', tone = '') {
        for (const side of [far, near]) {
          const big = document.createElement('b');
          big.textContent = main;
          const small = document.createElement('span');
          small.textContent = sub;
          side.replaceChildren(big, ...(sub ? [small] : []));
          side.className = `op-caption ${side === far ? 'far' : 'near'} ${tone}`;
          fit(big);
          if (sub) fit(small);
        }
      },
      clearCaption() { for (const side of [far, near]) side.replaceChildren(); },
    };
  }

  Penguin.createHud = createHud;
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
