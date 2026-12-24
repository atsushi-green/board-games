// 部屋の絵：畳と、丸いちゃぶ台。大きさが変わったときに1回だけ描く。
(function (Chabudai) {
  'use strict';
  const TAU = Math.PI * 2;

  function fit(canvas, width, height) {
    const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return ctx;
  }

  /** 毎回同じ木目・畳目になる乱数 */
  function dice(seed) {
    let a = seed;
    return () => {
      a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
      return a / 4294967296;
    };
  }

  /** 四畳半。半畳（ちゃぶ台の下）を、4枚の畳が風車のように囲む */
  function drawTatami(canvas, width, height) {
    const ctx = fit(canvas, width, height);
    const random = dice(11);
    const a = Math.min(width, height) * 0.62; // 半畳の一辺
    ctx.fillStyle = '#b9b37d';
    ctx.fillRect(0, 0, width, height);
    ctx.translate(width / 2, height / 2);

    const mats = [
      [-0.5, -0.5, 1, 1, true],
      [-1.5, -1.5, 2, 1, true], [0.5, -1.5, 1, 2, false], [-0.5, 0.5, 2, 1, true], [-1.5, -0.5, 1, 2, false],
      [-3.5, -1.5, 2, 1, true], [-3.5, -0.5, 2, 1, true], [-3.5, 0.5, 2, 1, true],
      [1.5, -1.5, 2, 1, true], [1.5, -0.5, 2, 1, true], [1.5, 0.5, 2, 1, true],
      [-1.5, -3.5, 1, 2, false], [-0.5, -3.5, 1, 2, false], [0.5, -3.5, 1, 2, false],
      [-1.5, 1.5, 1, 2, false], [-0.5, 1.5, 1, 2, false], [0.5, 1.5, 1, 2, false],
    ];
    const tones = ['#bdb781', '#b4ae76', '#c0ba86', '#b8b27b'];
    mats.forEach(([mx, my, mw, mh, flat], n) => {
      const [x, y, w, h] = [mx * a, my * a, mw * a, mh * a];
      if (x > width / 2 || x + w < -width / 2 || y > height / 2 || y + h < -height / 2) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.fillStyle = tones[n % tones.length];
      ctx.fillRect(x, y, w, h);
      // 畳の目。へりと直角に走る
      ctx.lineWidth = 1;
      for (let i = 0; i < (flat ? w : h); i += 4) {
        ctx.strokeStyle = i % 8 ? `rgba(84,78,36,${0.1 + random() * 0.07})` : `rgba(255,252,214,${0.1 + random() * 0.12})`;
        ctx.beginPath();
        if (flat) { ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + h); } else { ctx.moveTo(x, y + i); ctx.lineTo(x + w, y + i); }
        ctx.stroke();
      }
      // へり
      const edge = a * 0.045;
      const strips = flat ? [[x, y, w, edge], [x, y + h - edge, w, edge]] : [[x, y, edge, h], [x + w - edge, y, edge, h]];
      for (const [sx, sy, sw, sh] of strips) {
        ctx.fillStyle = '#22443f';
        ctx.fillRect(sx, sy, sw, sh);
        ctx.fillStyle = 'rgba(214,186,110,.55)';
        const length = Math.max(sw, sh);
        for (let i = edge * 0.6; i < length; i += edge * 1.25) {
          const [cx, cy] = sw > sh ? [sx + i, sy + sh / 2] : [sx + sw / 2, sy + i];
          ctx.beginPath();
          ctx.moveTo(cx, cy - edge * 0.2);
          ctx.lineTo(cx + edge * 0.2, cy);
          ctx.lineTo(cx, cy + edge * 0.2);
          ctx.lineTo(cx - edge * 0.2, cy);
          ctx.fill();
        }
      }
      ctx.restore();
    });

    // 障子ごしの光
    ctx.save();
    ctx.rotate(-0.32);
    ctx.fillStyle = 'rgba(255,248,214,.17)';
    const pane = a * 0.34;
    for (let i = -4; i < 1; i++) {
      for (let j = -3; j < 4; j++) ctx.fillRect(i * pane * 1.08, j * pane * 1.4, pane, pane * 1.3);
    }
    ctx.restore();
    const dusk = ctx.createLinearGradient(-width / 2, -height / 2, width / 2, height / 2);
    dusk.addColorStop(0.35, 'rgba(40,28,8,0)');
    dusk.addColorStop(1, 'rgba(40,28,8,.34)');
    ctx.fillStyle = dusk;
    ctx.fillRect(-width / 2, -height / 2, width, height);
  }

  /** ちゃぶ台の天板。canvas は正方形で、半径はその半分の 0.92 倍（まわりは影のための余白） */
  function drawTableTop(canvas, size, { shadow = true } = {}) {
    const ctx = fit(canvas, size, size);
    const random = dice(5);
    const c = size / 2;
    const r = c * 0.92;
    ctx.translate(c, c);
    ctx.fillStyle = 'rgba(38,26,8,.2)';
    for (const [dx, dy, grow] of shadow ? [[14, 20, 1.03], [9, 13, 1.015], [5, 7, 1.004]] : []) {
      ctx.beginPath();
      ctx.arc((dx * c) / 300, (dy * c) / 300, r * grow, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#5b2a14';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(-1, -2, r * 0.982, 0, TAU);
    ctx.clip();
    const boards = ['#a85c30', '#b06436', '#a15629', '#ad6034', '#a65a2d', '#b2683a'];
    const boardWidth = (r * 2) / boards.length;
    boards.forEach((tone, b) => {
      const top = -r + b * boardWidth;
      ctx.save();
      ctx.beginPath();
      ctx.rect(-r, top, r * 2, boardWidth + 1);
      ctx.clip();
      ctx.fillStyle = tone;
      ctx.fillRect(-r, top, r * 2, boardWidth + 1);
      // 木目。板ごとに山の位置と高さを変えた、ゆるい曲線の束
      const peak = (random() - 0.5) * r;
      const height = boardWidth * (0.7 + random() * 1.6);
      const spread = r * (0.35 + random() * 0.5);
      for (let i = 0; i < 26; i++) {
        const y0 = top - height + i * (boardWidth + height * 1.6) / 26 + random() * 4;
        ctx.strokeStyle = random() < 0.78 ? `rgba(78,34,12,${0.1 + random() * 0.17})` : `rgba(255,205,150,${0.1 + random() * 0.12})`;
        ctx.lineWidth = 0.8 + random() * 2.2;
        ctx.beginPath();
        for (let x = -r; x <= r; x += r / 22) {
          const y = y0 + height * Math.exp(-(((x - peak) / spread) ** 2)) + Math.sin(x * 0.02 + i) * 1.6;
          ctx[x === -r ? 'moveTo' : 'lineTo'](x, y);
        }
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(60,24,8,.5)';
      ctx.fillRect(-r, top, r * 2, 1.4);
      ctx.restore();
    });
    const gloss = ctx.createLinearGradient(-r, -r, r, r);
    gloss.addColorStop(0, 'rgba(255,232,196,.3)');
    gloss.addColorStop(0.45, 'rgba(255,232,196,0)');
    gloss.addColorStop(1, 'rgba(50,18,4,.28)');
    ctx.fillStyle = gloss;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();

    ctx.lineWidth = r * 0.012;
    ctx.strokeStyle = 'rgba(255,216,168,.5)';
    ctx.beginPath();
    ctx.arc(-1, -2, r * 0.955, Math.PI * 0.85, Math.PI * 1.75);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(66,28,10,.45)';
    ctx.beginPath();
    ctx.arc(-1, -2, r * 0.955, -Math.PI * 0.15, Math.PI * 0.75);
    ctx.stroke();
  }

  /** 座布団。色は CSS 変数 --c */
  const CUSHION = `<svg viewBox="-70 -62 140 124" aria-hidden="true">
    <path class="shadow" d="M-58-50Q0-43 58-50 52 0 60 51 0 45-56 51-51 0-58-50Z" transform="translate(5 7)"/>
    <path class="cloth" d="M-58-50Q0-43 58-50 52 0 60 51 0 45-56 51-51 0-58-50Z"/>
    <path class="weave" d="M-45-39Q0-34 45-39 41 0 47 40 0 35-44 40-40 0-45-39Z"/>
    <path class="light" d="M-52-45Q0-39 52-45L50-37Q0-31-50-37Z"/>
    <g class="tassel"><path d="M-58-50l-8-7M58-50l8-7M60 51l7 7M-56 51l-8 7"/></g>
  </svg>`;

  // ちゃぶ台の小物（100×100、円形）
  const PROPS = {
    tea: `<svg viewBox="-50 -50 100 100" aria-hidden="true"><circle cx="5" cy="7" r="38" fill="rgba(40,16,4,.32)"/><circle r="38" fill="#2f5d73"/><circle r="38" fill="none" stroke="#1f4256" stroke-width="3"/><circle r="31" fill="#e9e3d0"/><circle r="27.5" fill="#8f9f36"/><path d="M-19-15A24 24 0 0 1 8-23" fill="none" stroke="#c9d47a" stroke-width="4" stroke-linecap="round"/><path d="M6 8l9 4" stroke="#6b7a22" stroke-width="3.5" stroke-linecap="round"/></svg>`,
    mikan: `<svg viewBox="-50 -50 100 100" aria-hidden="true"><circle cx="5" cy="7" r="44" fill="rgba(40,16,4,.32)"/><circle r="44" fill="#8a5a2b"/><circle r="37" fill="#6b421c"/><circle r="44" fill="none" stroke="#b98348" stroke-width="5" stroke-dasharray="7 5"/>${[[-14, -9, 17], [15, -12, 16], [1, 14, 18]].map(([x, y, r]) => `<circle cx="${x + 1.5}" cy="${y + 2}" r="${r}" fill="#b4500c"/><circle cx="${x}" cy="${y}" r="${r}" fill="#f28a1c"/><path d="M${x - r * 0.55} ${y - r * 0.35}a${r * 0.65} ${r * 0.65} 0 0 1 ${r * 0.6}-${r * 0.35}" fill="none" stroke="#ffc371" stroke-width="3" stroke-linecap="round"/><path d="M${x + 2} ${y - 1}l3-4 1 4 4 1-4 1.500-1 4-2-3.500-4 0z" fill="#3f7a34"/>`).join('')}</svg>`,
  };

  Chabudai.room = { drawTatami, drawTableTop, CUSHION, PROPS };
})(globalThis.Chabudai = globalThis.Chabudai || {});
