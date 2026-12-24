// 氷をかこむ海。切り紙を重ねたように、氷のまわりから沖へ向かって1枚ずつ深くなる。
// WebGL2 が使えない端末では CSS の背景色だけになる。
(function (Penguin) {
  'use strict';

  // 浅い所から沖までの5色と、オーロラの映りこみの強さ
  const THEMES = {
    morning: { colors: ['#c9f1f1', '#8edbe3', '#52bcd4', '#2f96bd', '#1f719f'], aurora: 0 },
    sunset: { colors: ['#ffe2bd', '#ffb98a', '#f1846f', '#b8587f', '#6d4384'], aurora: 0 },
    night: { colors: ['#9df0dc', '#3fb3b4', '#22709c', '#1b4680', '#141f52'], aurora: 1 },
  };

  const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uCenter;
uniform vec2 uHalf;      // 氷の大きさ（横と縦の半分）
uniform float uUnit;     // ペンギン1羽の幅（画素）
uniform float uTime;
uniform float uAurora;
uniform vec3 uColors[5];
out vec4 result;

const vec2 LIGHT = vec2(-0.55, 0.83); // 光は左上から

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float waves(vec2 p) { return noise(p) * 0.62 + noise(p * 2.1 + 7.0) * 0.28 + noise(p * 4.3 + 3.0) * 0.1; }

// 氷のふちからの遠さ（ペンギンの幅で数える）に、ゆっくり動くでこぼこを足したもの
float depth(vec2 p) {
  vec2 q = abs(p) / uHalf;
  float round = pow(pow(q.x, 2.5) + pow(q.y, 2.5), 0.4);
  float away = (round - 1.0) * min(uHalf.x, uHalf.y);
  return away + (waves(p * 0.42 + vec2(uTime * 0.035, uTime * 0.022)) - 0.5) * 3.2;
}

// 沖の紙の上に、岸に近い紙を重ねる。d が edge より浅い所がおおわれ、ふちは影を落とす
vec3 paper(vec3 under, vec3 sheet, float edge, float d, float ds, float w) {
  float on = 1.0 - smoothstep(edge - w, edge + w, d);
  float shade = (1.0 - smoothstep(edge - 0.02, edge + 0.42, ds)) * (1.0 - on);
  return mix(under * (1.0 - 0.3 * shade), sheet, on);
}

void main() {
  vec2 p = (gl_FragCoord.xy - uCenter) / uUnit;
  float d = depth(p);
  float ds = depth(p + LIGHT * 0.16);
  float w = 0.9 / uUnit + fwidth(d) * 0.3;
  vec3 c = uColors[4];
  // 夜は、沖の海にオーロラが映る
  float curtain = noise(vec2(p.x * 0.35 + p.y * 0.12 + uTime * 0.05, uTime * 0.04)) * 0.7 + noise(vec2(p.x * 0.9 - uTime * 0.07, 4.0)) * 0.3;
  float glow = smoothstep(0.42, 0.8, curtain) * (0.55 + 0.45 * noise(p * vec2(1.7, 0.25) + uTime * 0.1));
  vec3 aurora = mix(vec3(0.22, 0.95, 0.66), vec3(0.66, 0.38, 0.98), smoothstep(0.35, 0.75, noise(p * 0.22 + 9.0)));
  c = mix(c, aurora, glow * uAurora * 0.5);
  c = paper(c, mix(uColors[3], aurora, glow * uAurora * 0.28), 4.9, d, ds, w);
  c = paper(c, uColors[2], 3.0, d, ds, w);
  c = paper(c, uColors[1], 1.5, d, ds, w);
  c = paper(c, uColors[0], 0.42, d, ds, w);
  // 水面のきらめき。2枚の波が重なった所だけ、細く光る
  float ridge = 1.0 - abs(noise(p * 1.25 + vec2(uTime * 0.16, -uTime * 0.09)) - noise(p * 1.1 - vec2(uTime * 0.12, uTime * 0.05) + 5.0)) * 9.0;
  c += vec3(1.0, 1.0, 0.95) * smoothstep(0.55, 1.0, ridge) * 0.1;
  c *= 0.975 + 0.05 * hash(floor(gl_FragCoord.xy)); // 紙の地合い
  result = vec4(c, 1.0);
}`;

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

  function createSea(canvas) {
    const shader = globalThis.Chabudai.createShader(canvas, FRAGMENT, {
      uCenter: 2, uHalf: 2, uUnit: 1, uTime: 1, uAurora: 1, uColors: 3,
    });
    let ratio = 1;
    let height = 0;
    let target = null;
    let shown = null; // いま画面に出ている色（氷が変わるときは少しずつ近づける）

    return {
      resize(cssWidth, cssHeight, pixelRatio) {
        ratio = Math.min(pixelRatio, 1.5); // 海は少し粗くても目立たない
        height = Math.round(cssHeight * ratio);
        shader?.resize(cssWidth * ratio, cssHeight * ratio);
      },
      setTheme(id, immediately = false) {
        const { colors, aurora } = THEMES[id];
        target = { colors: colors.flatMap(rgb), aurora };
        if (immediately || !shown) shown = { colors: target.colors.slice(), aurora };
        if (!shader) canvas.style.background = colors[2];
      },
      /** center と half は画面の座標での氷の位置と大きさ、unit はペンギンの幅 */
      draw({ dt, time, center, half, unit }) {
        if (!shader || !shown) return;
        const k = 1 - Math.exp(-dt * 1.6);
        shown.colors = shown.colors.map((v, i) => v + (target.colors[i] - v) * k);
        shown.aurora += (target.aurora - shown.aurora) * k;
        shader.draw({
          uCenter: [center.x * ratio, height - center.y * ratio],
          uHalf: [half.x / unit, half.y / unit],
          uUnit: unit * ratio,
          uTime: time,
          uAurora: shown.aurora,
          uColors: shown.colors,
        });
      },
      dispose() { shader?.dispose(); },
    };
  }

  Penguin.createSea = createSea;
  Penguin.THEMES = THEMES;
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
