// めぶんりょう食堂の効果音。Chabudai.createAudio の tone / noise を組み合わせて作る。
(function (Shokudo) {
  'use strict';

  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51]; // ドレミソラ

  function createSounds(audio) {
    const { tone, noise } = audio;

    /** 木を打つ「トン」 */
    const wood = (freq = 520, delay = 0, gain = 0.4) => {
      tone({ freq, to: freq * 0.7, type: 'triangle', gain, attack: 0.001, release: 0.07, delay });
      noise({ filter: 'bandpass', freq: freq * 3, q: 1.5, gain: gain * 0.5, attack: 0.001, release: 0.03, delay });
    };
    const bell = (freq, delay = 0, gain = 0.14) => {
      for (const [ratio, level, long] of [[1, 1, 0.9], [2.76, 0.35, 0.4], [5.4, 0.15, 0.2]]) tone({ freq: freq * ratio, gain: gain * level, attack: 0.002, release: long, delay });
    };

    return {
      welcome() {
        [659.25, 783.99, 1046.5].forEach((freq, i) => bell(freq, i * 0.12, 0.13));
        [0.5, 0.62].forEach((delay) => wood(380, delay, 0.4));
      },
      /** 注文が入った。お店の呼び鈴 */
      order() {
        bell(1318.51, 0, 0.13);
        bell(1046.5, 0.16, 0.12);
        wood(300, 0.34, 0.3);
      },
      last() {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => bell(freq, i * 0.1, 0.13));
        for (let i = 0; i < 6; i++) wood(260, 0.5 + i * 0.07, 0.24 + i * 0.03);
      },
      touch(i) { tone({ freq: SCALE[i % SCALE.length], type: 'triangle', gain: 0.15, release: 0.12 }); },
      /** 動かしている手ごたえ。k は 0〜1 */
      tick(k) { tone({ freq: 380 + k * 520, type: 'triangle', gain: 0.045, attack: 0.001, release: 0.025 }); },
      band() {
        noise({ filter: 'bandpass', freq: 900, to: 2600, q: 1.4, gain: 0.3, attack: 0.02, release: 0.16 });
        wood(420, 0.16, 0.5);
        wood(420, 0.28, 0.5);
      },
      open() {
        wood(360, 0, 0.3);
        tone({ freq: 440, to: 880, type: 'sine', gain: 0.12, release: 0.2 });
      },
      close() { wood(240, 0.2, 0.5); },
      drop() {
        tone({ freq: 700, to: 180, gain: 0.3, attack: 0.003, release: 0.16 });
        noise({ filter: 'lowpass', freq: 1800, to: 400, gain: 0.3, attack: 0.004, release: 0.2 });
        [0.2, 0.28, 0.35].forEach((delay, i) => tone({ freq: 340 + i * 140, to: 620 + i * 160, gain: 0.07, release: 0.06, delay }));
      },
      second() { wood(880, 0, 0.16); },
      lift(i) {
        tone({ freq: SCALE[i % SCALE.length], to: SCALE[i % SCALE.length] * 1.5, type: 'triangle', gain: 0.2, release: 0.12 });
        noise({ filter: 'lowpass', freq: 1500, to: 500, gain: 0.18, attack: 0.004, release: 0.14 });
      },
      hurry() { wood(700, 0, 0.3); },
      stop() {
        for (const freq of [196, 293.66, 440]) tone({ freq, type: 'triangle', gain: 0.16, attack: 0.004, release: 0.7 });
        noise({ filter: 'bandpass', freq: 3200, q: 0.7, gain: 0.16, attack: 0.002, release: 0.4 });
      },
      measure(seconds) { for (let i = 0; i < 14; i++) tone({ freq: 330 + i * 34, type: 'triangle', gain: 0.07, release: 0.05, delay: (i / 14) * seconds }); },
      stamp(rank) {
        wood(rank === 1 ? 330 : 260, 0, 0.5);
        noise({ filter: 'lowpass', freq: 500, gain: 0.3, attack: 0.002, release: 0.06 });
        if (rank === 1) [783.99, 1046.5, 1318.51].forEach((freq, i) => bell(freq, 0.05 + i * 0.08, 0.13));
      },
      exact() { [1046.5, 1318.51, 1567.98, 2093].forEach((freq, i) => bell(freq, 0.12 + i * 0.07, 0.12)); },
      drumroll(seconds = 1.4) {
        const beats = Math.round(seconds / 0.048);
        for (let i = 0; i < beats; i++) noise({ filter: 'bandpass', freq: 420, q: 0.7, gain: 0.2 + i * 0.014, attack: 0.002, release: 0.05, delay: i * 0.048 });
      },
      rank(i) { tone({ freq: 392 * 2 ** (i / 6), type: 'triangle', gain: 0.22, release: 0.25 }); },
      fanfare() {
        const chord = (notes, at, long) => notes.forEach((freq) => tone({ freq, type: 'sawtooth', gain: 0.07, attack: 0.01, hold: long, release: 0.2, delay: at }));
        chord([392, 523.25, 659.25], 0, 0.1);
        chord([440, 587.33, 698.46], 0.2, 0.1);
        chord([493.88, 587.33, 783.99], 0.4, 0.1);
        chord([523.25, 659.25, 783.99, 1046.5], 0.62, 1);
        [0, 0.12, 0.24, 0.36].forEach((delay) => wood(620, 1.7 + delay, 0.35));
      },
    };
  }

  Shokudo.createSounds = createSounds;
})(globalThis.MebunryoShokudo = globalThis.MebunryoShokudo || {});
