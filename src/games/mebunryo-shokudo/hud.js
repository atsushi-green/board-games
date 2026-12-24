// 真ん中に出る注文と字幕。どの席からも読めるように、長い辺の両側へ向かい合わせで出す。
(function (Shokudo) {
  'use strict';

  const make = (className, parent) => {
    const node = document.createElement('div');
    node.className = className;
    parent.append(node);
    return node;
  };

  function createHud(root) {
    const captions = make('ms-captions', root);
    captions.setAttribute('aria-live', 'polite');
    const far = make('ms-caption far', captions);
    far.setAttribute('aria-hidden', 'true');
    const near = make('ms-caption near', captions);
    let room = 0;
    let shown = null; // いま出している文

    /** 入りきらない分だけ文字を縮める */
    function fit(line) {
      const natural = line.scrollWidth;
      if (natural > room) line.style.fontSize = `${(parseFloat(getComputedStyle(line).fontSize) * room) / natural}px`;
    }

    /** tone: order | title | memo | stop | win。tag は sub の左に、赤い札で添える */
    function caption(main, sub = '', tone = '', tag = '') {
      shown = [main, sub, tone, tag];
      for (const side of [far, near]) {
        side.className = `ms-caption ${side === far ? 'far' : 'near'} ${tone}`;
        side.replaceChildren();
        const write = (name, text, parent) => {
          const node = document.createElement(name);
          node.textContent = text;
          parent.append(node);
          return node;
        };
        fit(write('b', main, side));
        if (!sub && !tag) continue;
        const row = write('div', '', side);
        if (tag) write('i', tag, row);
        if (sub) write('span', sub, row);
        fit(row);
      }
    }

    return {
      caption,
      resize({ center, captionAngle }) {
        const sideways = Math.abs(captionAngle) === 90;
        const [w, h] = sideways ? [center.height, center.width] : [center.width, center.height];
        room = w * 0.97;
        Object.assign(captions.style, { left: `${center.x}px`, top: `${center.y}px`, transform: `rotate(${captionAngle}deg)` });
        captions.style.setProperty('--w', `${w}px`);
        captions.style.setProperty('--h', `${Math.min(h, w * 0.6)}px`);
        if (shown) caption(...shown); // 画面を回したら、新しい幅に合わせて書きなおす
      },
      clearCaption() {
        shown = null;
        for (const side of [far, near]) side.replaceChildren();
      },
    };
  }

  Shokudo.createHud = createHud;
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
