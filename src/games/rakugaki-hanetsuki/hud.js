// 真ん中に出る字幕。どの席からも読めるように、長い辺の両側へ向かい合わせで出す。
(function (Hane) {
  'use strict';

  const make = (className, parent) => {
    const node = document.createElement('div');
    node.className = className;
    parent.append(node);
    return node;
  };

  function createHud(root) {
    const captions = make('rh-captions', root);
    captions.setAttribute('aria-live', 'polite');
    const far = make('rh-caption far', captions);
    far.setAttribute('aria-hidden', 'true');
    const near = make('rh-caption near', captions);
    let room = 0;
    let shown = null; // いま出している文

    /** 入りきらない分だけ文字を縮める */
    function fit(node) {
      const natural = node.scrollWidth;
      if (natural > room) node.style.fontSize = `${(parseFloat(getComputedStyle(node).fontSize) * room) / natural}px`;
    }

    /** tone: title | serve | oops | split | win */
    function caption(main, sub = '', tone = '') {
      shown = [main, sub, tone];
      for (const side of [far, near]) {
        side.className = `rh-caption ${side === far ? 'far' : 'near'} ${tone}`;
        side.replaceChildren(...[['b', main], ['span', sub]].filter(([, text]) => text).map(([tag, text]) => {
          const node = document.createElement(tag);
          node.textContent = text;
          return node;
        }));
        [...side.children].forEach(fit);
      }
    }

    return {
      caption,
      resize({ circle, captionAngle }) {
        room = circle.radius * 1.86;
        Object.assign(captions.style, { left: `${circle.x}px`, top: `${circle.y}px`, transform: `rotate(${captionAngle}deg)` });
        captions.style.setProperty('--r', `${circle.radius}px`);
        if (shown) caption(...shown);
      },
      clearCaption() {
        shown = null;
        for (const side of [far, near]) side.replaceChildren();
      },
    };
  }

  Hane.createHud = createHud;
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
