// 海を真上から見た背景。礁湖（ラグーン）の真ん中に、段々に深くなる青い穴があいている。
// 切り紙を重ねたような見た目を、WebGL2 のシェーダー1枚で描く。1段もぐるごとに紙が1枚
// 外へ広がり、奥から次の段が現れる。WebGL2 が使えない端末では CSS の背景色だけになる。
(function (Diver) {
  'use strict';

  // 海ごとの色。lagoon＝水・浅瀬・砂・岩礁・サンゴ、deep＝段の深さ 0,2,4,6,9,13 の色
  const PALETTES = {
    calm: {
      lagoon: ['#2fb9bd', '#6cd6c6', '#f3e0ad', '#1b8f97', '#ff9a7e'],
      deep: ['#1f9db2', '#15799f', '#105582', '#0d3a62', '#09203e', '#040c1b'],
    },
    dark: {
      lagoon: ['#17506d', '#226a80', '#5d8790', '#0e3a54', '#6b6399'],
      deep: ['#0f4867', '#0c3453', '#092540', '#07192e', '#040f1d', '#02060e'],
    },
    rapid: {
      lagoon: ['#2aa3cc', '#83d3e8', '#e6f1e4', '#187aa6', '#ffd166'],
      deep: ['#2193bb', '#1872a9', '#11538d', '#0d3a6c', '#082145', '#030d1f'],
    },
    mermaid: {
      lagoon: ['#58b4c8', '#f6b8b8', '#ffe3c8', '#7f74b8', '#ff8fae'],
      deep: ['#4a92b8', '#4b6caa', '#463f8c', '#2f2768', '#1a1540', '#0a081d'],
    },
    rich: {
      lagoon: ['#3cae97', '#a9d38a', '#f5d56c', '#25745f', '#ef9f48'],
      deep: ['#2a9985', '#1b7976', '#125965', '#0d3e4f', '#082535', '#030f18'],
    },
    last: {
      lagoon: ['#cf5f43', '#ee8a50', '#ffd48c', '#8d3550', '#ffbd74'],
      deep: ['#a5433f', '#7a2b49', '#521f4c', '#351845', '#1d0f2e', '#0a0614'],
    },
  };

  const VERTEX = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

  const SHEETS = 8; // 一度に見えている段の数

  const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uTime;
uniform float uDim;
uniform float uAlarm;
uniform float uFlow;
uniform vec3 uLagoon[5];
uniform vec3 uFloor;             // いちばん手前の段の色
uniform vec3 uSheet[${SHEETS}];  // 奥に重なる段の色と……
uniform vec4 uShape[${SHEETS}];  // 形（半径, でこぼこの強さ, 雑音を読む位置 x, y）
uniform sampler2D uNoise;
out vec4 result;

const vec2 LIGHT = vec2(-0.55, 0.83); // 光は左上から

// 高さ h がしきい値を超えたところに紙を1枚のせる。hs は光の側へずらした高さ（影用）、w はふちの幅
vec3 paper(vec3 under, vec3 sheet, float edge, float h, float hs, float w) {
  float on = smoothstep(edge - w, edge + w, h);
  float shade = smoothstep(edge - 0.015, edge + 0.045, hs) * (1.0 - on);
  return mix(under * (1.0 - 0.26 * shade), sheet, on);
}

vec3 lagoon(vec2 p, float r, vec2 land, vec2 w) {
  float hs = texture(uNoise, p * 0.29 + 0.23 + LIGHT * 0.012).r;
  float gs = texture(uNoise, p * 0.30 + 0.61 + LIGHT * 0.012).g;
  vec3 c = uLagoon[0];
  c = paper(c, mix(uLagoon[0], uLagoon[1], 0.55), 0.50, land.x, hs, w.x);
  c = paper(c, uLagoon[1], 0.62, land.x, hs, w.x);
  c = paper(c, uLagoon[2], 0.76, land.x, hs, w.x);
  c = paper(c, uLagoon[3], 0.71, land.y, gs, w.y);
  c = paper(c, mix(uLagoon[3], uLagoon[4], 0.85), 0.82, land.y, gs, w.y);

  // 水面のゆらめき（2枚の網目が重なったところだけ光る）
  vec2 drift = vec2(uTime * 0.010, uTime * 0.006);
  vec2 rush = vec2(uTime * 0.09 * uFlow, 0.0);
  float w1 = texture(uNoise, p * vec2(0.62 - 0.3 * uFlow, 0.62) + drift + rush).b;
  float w2 = texture(uNoise, p * vec2(0.55 - 0.3 * uFlow, 0.55) - drift.yx + rush + 0.4).b;
  c += vec3(1.0, 1.0, 0.92) * smoothstep(0.82, 0.97, max(w1, w2)) * 0.13;

  // 大きな浮き輪が落とす影
  c *= 1.0 - 0.34 * smoothstep(1.16, 1.06, length(p + LIGHT * 0.05));
  return c * (1.0 - 0.16 * smoothstep(1.2, 2.1, r));
}

vec3 hole(vec2 p, float r, float w) {
  vec2 dir = p / max(r, 1e-4);
  float lit = length(p + LIGHT * 0.045);
  vec3 c = uFloor * (1.0 - 0.45 * smoothstep(0.80, 1.0, lit));
  for (int i = 0; i < ${SHEETS}; i++) {
    vec4 shape = uShape[i];
    if (r > shape.x * 1.25 + 0.03) break;              // これより奥の段は、もっと内側にしかない
    float wobble = texture(uNoise, dir * (0.075 + 0.012 * float(i)) + shape.zw).g - 0.5;
    float edge = shape.x * (1.0 + wobble * shape.y);
    float inside = 1.0 - smoothstep(edge - w, edge + w, r);
    float lip = smoothstep(edge + 0.016, edge + 0.002, r) * (1.0 - inside);
    float shade = smoothstep(edge - 0.11, edge + 0.02, lit);
    c = mix(c + lip * 0.05, uSheet[i] * (1.0 - 0.55 * shade), inside); // lip は紙のふちの明るい線
  }
  // 警報：中心から赤い光がにじむ
  return mix(c, vec3(0.62, 0.05, 0.08), uAlarm * smoothstep(0.95, 0.0, r) * 0.85);
}

void main() {
  vec2 p = (gl_FragCoord.xy - uCenter) / uRadius;
  float r = length(p);
  // 紙のふちをなめらかにする幅。隣の画素との差が要るので、分岐の前に求めておく
  vec2 land = vec2(texture(uNoise, p * 0.29 + 0.23).r, texture(uNoise, p * 0.30 + 0.61).g);
  vec2 w = fwidth(land) * 0.75 + 1e-5;
  vec3 c = r < 1.0 ? hole(p, r, 0.95 / uRadius) : lagoon(p, r, land, w) * (1.0 - uDim);
  c *= 0.97 + 0.06 * texture(uNoise, p * 1.9).a;        // 紙の地合い
  result = vec4(c, 1.0);
}`;

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

  const DEEP_STOPS = [0, 2, 4, 6, 9, 13]; // PALETTES の deep の各色が表す深さ

  /** 深さ d の段の色を、out の at 番目から書きこむ */
  function deepColor(deep, d, out, at) {
    let i = 0;
    while (i < DEEP_STOPS.length - 2 && d > DEEP_STOPS[i + 1]) i += 1;
    const t = Math.min(1, (d - DEEP_STOPS[i]) / (DEEP_STOPS[i + 1] - DEEP_STOPS[i]));
    for (let c = 0; c < 3; c++) out[at + c] = deep[i * 3 + c] + (deep[i * 3 + 3 + c] - deep[i * 3 + c]) * t;
  }

  /** 上下左右がつながる雑音を4枚（地形・岩礁・網目・紙の地合い）、1枚の RGBA に詰める */
  function noisePixels(size) {
    let seed = 7;
    const random = () => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return seed / 4294967296;
    };
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const layer = (periods) => {
      const out = new Float32Array(size * size);
      periods.forEach((period, octave) => {
        // 格子点ごとに向きを持たせる勾配ノイズ（値だけを補間すると格子の線が見えてしまう）
        const angles = Float32Array.from({ length: period * period }, () => random() * Math.PI * 2);
        const gx = angles.map(Math.cos);
        const gy = angles.map(Math.sin);
        const weight = 0.5 ** octave;
        for (let y = 0; y < size; y++) {
          const fy = (y / size) * period;
          const y0 = Math.floor(fy);
          const dy = fy - y0;
          const v = fade(dy);
          const row0 = y0 * period;
          const row1 = ((y0 + 1) % period) * period;
          for (let x = 0; x < size; x++) {
            const fx = (x / size) * period;
            const x0 = Math.floor(fx);
            const x1 = (x0 + 1) % period;
            const dx = fx - x0;
            const u = fade(dx);
            const a = gx[row0 + x0] * dx + gy[row0 + x0] * dy;
            const b = gx[row0 + x1] * (dx - 1) + gy[row0 + x1] * dy;
            const c = gx[row1 + x0] * dx + gy[row1 + x0] * (dy - 1);
            const d = gx[row1 + x1] * (dx - 1) + gy[row1 + x1] * (dy - 1);
            const top = a + (b - a) * u;
            out[y * size + x] += (top + (c + (d - c) * u - top) * v) * weight;
          }
        }
      });
      const mean = out.reduce((a, b) => a + b, 0) / out.length;
      const deviation = Math.sqrt(out.reduce((a, b) => a + (b - mean) ** 2, 0) / out.length);
      return out.map((v) => 0.5 + ((v - mean) / deviation) * 0.18); // 平均0.5・標準偏差0.18 にそろえる
    };
    const ground = layer([4, 8, 16, 32]);
    const reef = layer([6, 12, 24, 48]);
    const net = layer([5, 10]).map((v) => 1 - Math.abs(v - 0.5) * 5); // 0.5 の等高線だけ明るい＝網目
    const grain = layer([128, 256]);
    const pixels = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      [ground, reef, net, grain].forEach((channel, c) => {
        pixels[i * 4 + c] = Math.max(0, Math.min(255, channel[i] * 255));
      });
    }
    return pixels;
  }

  const NOISE_SIZE = 512;
  let noise = null; // 作るのに少し時間がかかるので、1回作ったら使い回す

  function createWater(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    const uniforms = {};

    function compile(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    }

    function build() {
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);

      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const corner = gl.getAttribLocation(program, 'corner');
      gl.enableVertexAttribArray(corner);
      gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

      noise ??= noisePixels(NOISE_SIZE);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, NOISE_SIZE, NOISE_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

      for (const name of ['uCenter', 'uRadius', 'uTime', 'uDim', 'uAlarm', 'uFlow', 'uLagoon', 'uFloor', 'uSheet', 'uShape']) {
        uniforms[name] = gl.getUniformLocation(program, name);
      }
    }

    try {
      if (!gl) throw new Error('WebGL2 が使えません');
      build();
    } catch (error) {
      console.warn('海の絵を描けないので、背景色だけで続けます', error);
      return { ok: false, resize() {}, setArea() {}, draw() {}, dispose() {} };
    }
    // ほかのアプリに切りかえている間に、描画の準備が端末に片づけられることがある。戻ったら作り直す
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      build();
      gl.viewport(0, 0, canvas.width, canvas.height);
    });

    const floor = new Float32Array(3);
    const sheets = new Float32Array(SHEETS * 3);
    const shapes = new Float32Array(SHEETS * 4);
    let ratio = 1;
    let height = 0;
    let shown = null; // いま画面に出ている色（海が変わるときは少しずつ近づける）
    let target = null;

    return {
      ok: true,
      resize(cssWidth, cssHeight, pixelRatio) {
        ratio = pixelRatio;
        canvas.width = Math.round(cssWidth * ratio);
        canvas.height = Math.round(cssHeight * ratio);
        height = canvas.height;
        gl.viewport(0, 0, canvas.width, canvas.height);
      },
      setArea(id, immediately = false) {
        const { lagoon, deep } = PALETTES[id];
        target = { lagoon: lagoon.flatMap(rgb), deep: deep.flatMap(rgb), flow: id === 'rapid' ? 1 : 0 };
        if (immediately || !shown) shown = JSON.parse(JSON.stringify(target));
      },
      draw({ dt, time, hole, depth, dim, alarm }) {
        if (gl.isContextLost()) return;
        const k = 1 - Math.exp(-dt * 2.2);
        for (const key of ['lagoon', 'deep']) {
          for (let i = 0; i < shown[key].length; i++) shown[key][i] += (target[key][i] - shown[key][i]) * k;
        }
        shown.flow += (target.flow - shown.flow) * k;
        gl.uniform2f(uniforms.uCenter, hole.x * ratio, height - hole.y * ratio);
        gl.uniform1f(uniforms.uRadius, hole.r * ratio);
        gl.uniform1f(uniforms.uTime, time);
        gl.uniform1f(uniforms.uDim, dim);
        gl.uniform1f(uniforms.uAlarm, alarm);
        gl.uniform1f(uniforms.uFlow, shown.flow);
        gl.uniform3fv(uniforms.uLagoon, shown.lagoon);
        const first = Math.floor(depth) + 1;
        deepColor(shown.deep, first - 1, floor, 0);
        for (let i = 0; i < SHEETS; i++) {
          const z = first + i - depth; // 目の高さから、この段までの深さ
          const grown = Math.min(1, z) ** 2 * (3 - 2 * Math.min(1, z)); // 通りすぎる直前に、まん丸へ近づける
          deepColor(shown.deep, first + i, sheets, i * 3);
          shapes.set([1 / (1 + 0.2 * z + 0.03 * z * z), 0.42 * grown, (first + i) * 0.173, (first + i) * 0.391], i * 4);
        }
        gl.uniform3fv(uniforms.uFloor, floor);
        gl.uniform3fv(uniforms.uSheet, sheets);
        gl.uniform4fv(uniforms.uShape, shapes);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    };
  }

  Diver.createWater = createWater;
  Diver.PALETTES = PALETTES;
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
