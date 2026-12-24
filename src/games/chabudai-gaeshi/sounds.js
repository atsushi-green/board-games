// ちゃぶ台返しの効果音。Chabudai.createAudio の tone / noise を組み合わせて作る。
(function (Gaeshi) {
  'use strict';
  const { DISHES } = Gaeshi.config;

  const YO = [293.66, 329.63, 392, 440, 493.88, 587.33, 659.25, 783.99, 880]; // 和風に聞こえる、レミソラシ

  function createSounds(audio, clock) {
    const { tone, noise } = audio;
    let creaked = 0;

    /** 食器の触れあう音。high は高さ（小さい食器ほど高い） */
    const clink = (high, gain = 0.12, delay = 0) => {
      const freq = 1500 + high * 1900;
      tone({ freq, to: freq * 0.985, type: 'triangle', gain, attack: 0.001, release: 0.09, delay });
      tone({ freq: freq * 2.76, type: 'sine', gain: gain * 0.4, attack: 0.001, release: 0.05, delay });
    };
    /** 木に物が当たる音。weight は 1〜5 */
    const knock = (weight, gain = 0.4, delay = 0) => {
      tone({ freq: 330 - weight * 34, to: 120 - weight * 9, type: 'triangle', gain, attack: 0.002, release: 0.1 + weight * 0.025, delay });
      noise({ filter: 'lowpass', freq: 1500 - weight * 170, to: 260, gain: gain * 0.5, attack: 0.002, release: 0.07 + weight * 0.02, delay });
    };
    const highOf = (kind) => 1 - DISHES[kind].size / 0.3;
    /** 弦をはじいたような音 */
    const pluck = (freq, gain = 0.2, delay = 0) => {
      tone({ freq, type: 'sawtooth', gain: gain * 0.35, attack: 0.002, release: 0.16, delay });
      tone({ freq, type: 'triangle', gain, attack: 0.002, release: 0.42, delay });
    };
    const clap = (delay = 0, gain = 0.4) => { // 拍子木
      tone({ freq: 1180, to: 1120, type: 'square', gain: gain * 0.3, attack: 0.001, release: 0.05, delay });
      tone({ freq: 2050, to: 1980, type: 'triangle', gain, attack: 0.001, release: 0.12, delay });
    };
    const drum = (gain = 0.6, delay = 0) => {
      tone({ freq: 190, to: 78, type: 'triangle', gain, attack: 0.002, release: 0.34, delay });
      noise({ filter: 'lowpass', freq: 700, to: 150, gain: gain * 0.5, attack: 0.002, release: 0.12, delay });
    };

    return {
      meal(id) {
        clap(0, 0.34);
        clap(0.26, 0.4);
        if (id === 'asa') for (const [at, freq] of [[0.7, 3100], [0.82, 3500], [0.94, 3200], [1.3, 3400], [1.42, 3050]]) tone({ freq, to: freq * 1.18, gain: 0.05, attack: 0.01, release: 0.07, delay: at }); // すずめ
        if (id === 'hiru') for (let i = 0; i < 16; i++) noise({ filter: 'bandpass', freq: 4300 + (i % 4) * 240, q: 9, gain: 0.05 + 0.03 * Math.sin(i / 2.5), attack: 0.02, release: 0.05, delay: 0.7 + i * 0.075 }); // せみ
        if (id === 'ban') for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) tone({ freq: 4100, type: 'sine', gain: 0.04, attack: 0.01, release: 0.05, delay: 0.7 + i * 0.36 + j * 0.06 }); // すず虫
      },
      tableLand() {
        drum(0.5);
        knock(5, 0.5);
      },
      slide() { noise({ filter: 'bandpass', freq: 700, to: 1300, q: 1.2, gain: 0.17, attack: 0.06, hold: 0.1, release: 0.2 }); },
      pick(kind) { clink(highOf(kind), 0.17); },
      back() { noise({ filter: 'bandpass', freq: 900, to: 420, q: 1, gain: 0.34, attack: 0.02, release: 0.16 }); },
      give(kind) {
        const { weight } = DISHES[kind];
        noise({ filter: 'bandpass', freq: 520, to: 1100, q: 1, gain: 0.1, attack: 0.03, release: 0.14 });
        knock(weight, 0.26, 0.05);
        [0, 1].forEach((i) => pluck(YO[Math.max(0, 5 - weight) + i * 2], 0.14, 0.1 + i * 0.09)); // 重いほど低い
      },
      place(kind) {
        knock(DISHES[kind].weight, 0.42);
        clink(highOf(kind), 0.1, 0.012);
      },
      safe() { [4, 6].forEach((n, i) => pluck(YO[n], 0.13, i * 0.08)); },
      /** 台のきしみ。pull が進むほど高くなる。続けて呼ばれても鳴らしすぎない */
      creak(pull) {
        if (clock.now - creaked < 90) return;
        creaked = clock.now;
        tone({ freq: 120 + pull * 90, to: 100 + pull * 130, type: 'sawtooth', gain: 0.12 + pull * 0.08, attack: 0.02, release: 0.08 });
      },
      /** ぐらぐら。だんだん速く、大きくなる */
      teeter(ms) {
        const end = ms / 1000;
        for (let t = 0, i = 0; t < end; i++) {
          const k = t / end;
          clink(0.3 + ((i * 7) % 10) / 14, 0.05 + 0.09 * k, t);
          if (i % 3 === 0) tone({ freq: 96 + (i % 2) * 22, to: 84, type: 'sawtooth', gain: 0.07 + 0.09 * k, attack: 0.03, release: 0.16, delay: t });
          t += 0.17 - 0.1 * k;
        }
        for (let t = 0; t < end; t += 0.52) { // 心臓の音
          tone({ freq: 170, to: 70, type: 'triangle', gain: 0.4, release: 0.16, delay: t });
          tone({ freq: 150, to: 62, type: 'triangle', gain: 0.28, release: 0.18, delay: t + 0.17 });
        }
      },
      relief() {
        [2, 4, 5, 7].forEach((n, i) => pluck(YO[n], 0.17, i * 0.085));
        noise({ filter: 'bandpass', freq: 900, to: 500, q: 0.8, gain: 0.08, attack: 0.05, release: 0.4, delay: 0.1 });
      },
      flip() {
        noise({ filter: 'bandpass', freq: 260, to: 1900, q: 0.8, gain: 0.5, attack: 0.12, hold: 0.1, release: 0.4 });
        drum(0.8);
        tone({ freq: 130, to: 420, type: 'sawtooth', gain: 0.16, attack: 0.05, release: 0.35 });
      },
      /** 何かが畳に落ちた。what は 'table' か料理の名前、n は何個目か */
      crash(what, n) {
        if (what === 'table') {
          drum(1);
          noise({ filter: 'lowpass', freq: 3200, to: 180, gain: 0.8, attack: 0.003, hold: 0.05, release: 0.5 });
          return;
        }
        if (n > 13) return; // 重なりすぎると音が割れるので、ほどほどに
        const high = highOf(what);
        noise({ filter: 'highpass', freq: 2400 + high * 1500, gain: 0.26, attack: 0.001, release: 0.12 });
        for (let i = 0; i < 3; i++) clink(high * 0.8 + ((n * 3 + i * 5) % 7) / 16, 0.14, i * 0.035);
        knock(DISHES[what].weight, 0.3);
      },
      /** くるくる回って止まる、最後のお皿 */
      spinDown() {
        for (let t = 0, step = 0.15; step > 0.022; step *= 0.89) {
          clink(0.55, 0.07, t);
          t += step;
        }
      },
      point(n) { tone({ freq: 700 + Math.min(20, n) * 42, type: 'square', gain: 0.11, release: 0.06 }); },
      drumroll() { for (let i = 0; i < 22; i++) drum(0.14 + i * 0.014, i * 0.055); },
      fanfare() {
        [0, 2, 3, 5].forEach((n, i) => pluck(YO[n] * 1, 0.22, i * 0.13));
        [[3, 5, 7], [4, 6, 8]].forEach((chord, i) => chord.forEach((n) => pluck(YO[n], 0.17, 0.62 + i * 0.3)));
        [2, 5, 7, 8].forEach((n) => pluck(YO[n], 0.2, 1.24));
        for (const at of [0, 0.31, 0.62, 0.92, 1.24]) drum(0.42, at);
        clap(1.24, 0.4);
      },
    };
  }

  Gaeshi.createSounds = createSounds;
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
