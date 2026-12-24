// 中央の大きな浮き輪（水深・きけん度の表示）と、真ん中に出る字幕。
// どの席からも読めるように、浮き輪の文字は四方に、字幕は長い辺の両側へ向かい合わせで出す。
// 浮き輪の赤い帯の幅がそのまま「きけん度」で、輪がまっ赤に近づくほど危ない。
(function (Diver) {
  'use strict';
  const SVG = 'http://www.w3.org/2000/svg';
  const BAND_MIN = 7; // きけん度 0% のときの帯の幅（度）
  const BAND_MAX = 88;

  function svg(tag, attributes = {}, ...children) {
    const node = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    node.append(...children);
    return node;
  }

  function createHud(root) {
    const ring = svg('svg', { class: 'yd-ring', 'aria-hidden': 'true' });
    const captions = document.createElement('div');
    captions.className = 'yd-captions';
    captions.setAttribute('aria-live', 'polite');
    captions.innerHTML = '<div class="yd-caption far" aria-hidden="true"></div><div class="yd-caption near"></div>';
    root.append(ring);

    let holeRadius = 0;
    let texts = [];
    let redBand = null;
    let ghostBand = null;
    let shown = { depth: 0, risk: 0, leftover: 0, hidden: false, ghost: 0 };

    function resize({ hole, outer, band, unit, captionAngle }) {
      const size = outer * 2 + 40;
      const c = size / 2;
      const middle = outer - band / 2;
      holeRadius = hole.r;
      const font = band * 0.62;
      ring.setAttribute('viewBox', `0 0 ${size} ${size}`);
      Object.assign(ring.style, {
        width: `${size}px`, height: `${size}px`, left: `${hole.x - c}px`, top: `${hole.y - c}px`,
      });
      const circle = (r, attributes) => svg('circle', { cx: c, cy: c, r, fill: 'none', ...attributes });
      const redCircle = (className) => circle(middle, { class: className, pathLength: 360, 'stroke-width': band });
      ghostBand = redCircle('yd-ring-ghost');
      redBand = redCircle('yd-ring-red');

      // 文字は輪の内側を上にして、四方の席それぞれから正立して見えるように置く
      const baseline = middle + font * 0.35;
      const arc = svg('path', {
        id: 'yd-ring-arc', fill: 'none',
        d: `M ${c - baseline} ${c} A ${baseline} ${baseline} 0 0 0 ${c + baseline} ${c}`,
      });
      texts = [0, 90, 180, 270].map((turn) => {
        const path = svg('textPath', { href: '#yd-ring-arc', startOffset: '50%', 'text-anchor': 'middle' });
        const text = svg('text', { transform: `rotate(${turn} ${c} ${c})`, 'font-size': font }, path);
        return { text, path };
      });
      ring.replaceChildren(
        circle(middle, { class: 'yd-ring-edge', 'stroke-width': band + 5 * unit }),
        circle(middle, { class: 'yd-ring-body', 'stroke-width': band }),
        ghostBand,
        redBand,
        circle(outer - band * 0.2, { class: 'yd-ring-shine', 'stroke-width': band * 0.09 }),
        arc,
        ...texts.map((t) => t.text),
      );
      Object.assign(captions.style, { left: `${hole.x}px`, top: `${hole.y}px`, transform: `rotate(${captionAngle}deg)` });
      captions.style.setProperty('--r', `${hole.r}px`);
      render();
    }

    const bandAngle = (risk) => BAND_MIN + (BAND_MAX - BAND_MIN) * risk;
    const setBand = (node, angle) => {
      node.setAttribute('stroke-dasharray', `${angle} ${90 - angle}`);
      node.setAttribute('stroke-dashoffset', angle / 2 - 45);
    };

    function render() {
      if (!redBand) return;
      const { depth, risk, leftover, hidden, ghost } = shown;
      setBand(redBand, bandAngle(hidden ? 0 : risk));
      setBand(ghostBand, bandAngle(hidden ? 0 : Math.max(risk, ghost)));
      const percent = hidden ? '？？' : Math.round(risk * 100);
      const parts = [['水深', `${depth * Diver.config.METERS_PER_STEP}m`], ['きけん度', `${percent}%`]];
      if (leftover > 0) parts.push(['のこり宝', leftover]);
      for (const { path } of texts) {
        path.replaceChildren(...parts.flatMap(([name, value], i) => [
          svg('tspan', {}, `${i ? '　' : ''}${name} `), svg('tspan', { class: 'num' }, value),
        ]));
      }
      ring.classList.toggle('is-hot', !hidden && risk >= 0.3);
    }

    /** 長い名前が入っても穴からはみ出さないように、入りきらない分だけ文字を縮める */
    function fit(line, width) {
      const natural = line.scrollWidth;
      if (natural > width) line.style.fontSize = `${(parseFloat(getComputedStyle(line).fontSize) * width) / natural}px`;
    }

    const [far, near] = captions.children;
    function caption(main, sub = '', tone = '') {
      for (const side of [far, near]) {
        const big = document.createElement('b');
        big.textContent = main;
        const small = document.createElement('span');
        small.textContent = sub;
        side.replaceChildren(big, ...(sub ? [small] : []));
        side.className = `yd-caption ${side === far ? 'far' : 'near'} ${tone}`;
        fit(big, holeRadius * 1.6);
        if (sub) fit(small, holeRadius * 1.4);
      }
    }

    return {
      captions,
      resize,
      /** depth, risk, leftover, hidden, ghost（エサがまかれたらどこまで上がるか） */
      update(next) {
        shown = { ...shown, ...next };
        render();
      },
      caption,
      clearCaption() {
        for (const side of [far, near]) side.replaceChildren();
      },
    };
  }

  Diver.createHud = createHud;
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
