// 画面いっぱいに、WebGL2 のシェーダーを1枚描くための土台。
(function (Chabudai) {
  'use strict';

  const VERTEX = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

  /**
   * uniforms は { 名前: 成分の数 }。draw({ 名前: 数か配列 }) で描く。
   * WebGL2 が使えない端末では null を返すので、背景色などで済ませること。
   */
  function createShader(canvas, fragment, uniforms) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    const places = {};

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
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const corner = gl.getAttribLocation(program, 'corner');
      gl.enableVertexAttribArray(corner);
      gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
      for (const name of Object.keys(uniforms)) places[name] = gl.getUniformLocation(program, name);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    try {
      if (!gl) throw new Error('WebGL2 が使えません');
      build();
    } catch (error) {
      console.warn('背景の絵を描けないので、背景色だけで続けます', error);
      return null;
    }
    // ほかのアプリに切りかえている間に、描画の準備が端末に片づけられることがある。戻ったら作り直す
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', build);

    return {
      resize(width, height) {
        canvas.width = Math.round(width);
        canvas.height = Math.round(height);
        gl.viewport(0, 0, canvas.width, canvas.height);
      },
      draw(values) {
        if (gl.isContextLost()) return;
        for (const [name, value] of Object.entries(values)) {
          gl[`uniform${uniforms[name]}fv`](places[name], typeof value === 'number' ? [value] : value);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    };
  }

  Chabudai.createShader = createShader;
})(globalThis.Chabudai = globalThis.Chabudai || {});
