// おしくらペンギンの効果音。Chabudai.createAudio の tone / noise を組み合わせて作る。
(function (Penguin) {
  'use strict';

  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51]; // ドレミソラ

  function createSounds(audio) {
    const { tone, noise } = audio;
    let waves = null;

    /** 「クエッ」。鼻にかかった短いひと声 */
    const squawk = ({ freq = 620, gain = 0.1, delay = 0, long = 0.09 } = {}) => {
      tone({ freq: freq * 0.8, to: freq * 1.25, type: 'sawtooth', gain, attack: 0.008, release: long * 0.5, delay });
      tone({ freq: freq * 1.25, to: freq * 0.7, type: 'sawtooth', gain: gain * 0.9, attack: 0.006, release: long, delay: delay + long * 0.55 });
      noise({ filter: 'bandpass', freq: freq * 3, q: 3, gain: gain * 0.5, attack: 0.006, release: long, delay });
    };
    const drum = (freq, delay = 0, gain = 0.5) => {
      tone({ freq, to: freq * 0.55, type: 'sine', gain, attack: 0.003, release: 0.22, delay });
      noise({ filter: 'lowpass', freq: 900, to: 200, gain: gain * 0.35, attack: 0.002, release: 0.07, delay });
    };
    const bell = (freq, delay = 0, gain = 0.14) => {
      for (const [ratio, level, long] of [[1, 1, 0.9], [2.76, 0.35, 0.4], [5.4, 0.15, 0.2]]) tone({ freq: freq * ratio, gain: gain * level, attack: 0.002, release: long, delay });
    };

    return {
      seaStart() { waves = audio.drone({ freq: 420, gain: 0.03 }); },
      seaStop() { waves?.stop(); waves = null; },

      rise() {
        noise({ filter: 'lowpass', freq: 200, to: 1100, gain: 0.35, attack: 0.5, release: 0.6 });
        [392, 523.25, 659.25, 783.99].forEach((freq, i) => bell(freq, 0.25 + i * 0.12, 0.1));
      },
      /** 氷に飛びのった。ペタッ */
      land(i) {
        noise({ filter: 'bandpass', freq: 700 + (i % 5) * 90, q: 1.2, gain: 0.26, attack: 0.002, release: 0.06 });
        squawk({ freq: 520 + (i % 6) * 70, gain: 0.045, delay: 0.03, long: 0.06 });
      },
      touch(i) { tone({ freq: SCALE[i % SCALE.length], type: 'triangle', gain: 0.18, release: 0.16 }); },
      /** ふぶき。風が、seconds の間うなる */
      storm(seconds) {
        noise({ filter: 'bandpass', freq: 420, to: 1500, q: 1.6, gain: 0.34, attack: 0.5, hold: seconds * 0.35, release: seconds * 0.55 });
        noise({ filter: 'bandpass', freq: 1300, to: 600, q: 5, gain: 0.2, attack: seconds * 0.4, release: seconds * 0.5 });
      },
      count(n) {
        drum(n === 1 ? 190 : 150, 0, 0.55);
        tone({ freq: n === 1 ? 880 : 659.25, type: 'triangle', gain: 0.13, release: 0.12 });
      },
      go() {
        drum(120, 0, 0.7);
        drum(120, 0.09, 0.4);
        tone({ freq: 700, to: 1500, type: 'square', gain: 0.07, release: 0.2, delay: 0.02 });
      },
      slide() { noise({ filter: 'bandpass', freq: 2600, to: 700, q: 0.8, gain: 0.3, attack: 0.03, hold: 0.1, release: 1.1 }); },
      hit(power) {
        const k = Math.min(1, power / 5);
        tone({ freq: 210 + k * 120, to: 110, type: 'triangle', gain: 0.24 + k * 0.4, attack: 0.002, release: 0.1 });
        noise({ filter: 'bandpass', freq: 1500, to: 500, q: 1, gain: 0.12 + k * 0.3, attack: 0.002, release: 0.05 });
        if (k > 0.35) squawk({ freq: 480 + Math.random() * 380, gain: 0.05 + k * 0.06, delay: 0.03 });
      },
      splash() {
        noise({ filter: 'lowpass', freq: 2600, to: 280, gain: 0.55, attack: 0.004, hold: 0.03, release: 0.42 });
        tone({ freq: 480, to: 120, type: 'sine', gain: 0.34, attack: 0.004, release: 0.18 });
        [0.2, 0.29, 0.36].forEach((delay, i) => tone({ freq: 320 + i * 150, to: 640 + i * 190, gain: 0.09, release: 0.07, delay }));
      },
      wobble() { for (let i = 0; i < 5; i++) tone({ freq: 560 + (i % 2) * 170, type: 'triangle', gain: 0.1, release: 0.05, delay: i * 0.075 }); },
      /** ひびが入る。ピキピキッ */
      crack() {
        for (let i = 0; i < 9; i++) {
          noise({ filter: 'highpass', freq: 2200 + Math.random() * 2600, gain: 0.2, attack: 0.001, release: 0.018 + Math.random() * 0.03, delay: i * 0.045 + Math.random() * 0.03 });
        }
        tone({ freq: 1900, to: 2700, type: 'triangle', gain: 0.05, release: 0.2, delay: 0.1 });
      },
      breakIce() {
        noise({ filter: 'lowpass', freq: 420, to: 90, q: 1.2, gain: 0.95, attack: 0.008, hold: 0.12, release: 0.7 });
        for (let i = 0; i < 7; i++) noise({ filter: 'bandpass', freq: 900 + Math.random() * 2200, q: 2, gain: 0.34, attack: 0.001, release: 0.05, delay: i * 0.05 });
        noise({ filter: 'lowpass', freq: 1500, to: 300, gain: 0.3, attack: 0.12, release: 0.7, delay: 0.16 });
      },
      point(i = 0) { bell(SCALE[(4 + i) % SCALE.length], 0, 0.16); },
      lie() {
        tone({ freq: 660, to: 990, type: 'square', gain: 0.05, release: 0.08 });
        tone({ freq: 990, to: 560, type: 'square', gain: 0.05, release: 0.16, delay: 0.09 });
      },
      hop(i) {
        tone({ freq: SCALE[i % SCALE.length], to: SCALE[i % SCALE.length] * 1.5, type: 'triangle', gain: 0.2, release: 0.14 });
        bell(SCALE[i % SCALE.length] * 2, 0.08, 0.08);
      },
      nobody() { [311.13, 293.66, 261.63].forEach((freq, i) => tone({ freq, type: 'triangle', gain: 0.17, release: 0.28, delay: i * 0.2 })); },
      sink() { noise({ filter: 'lowpass', freq: 900, to: 160, gain: 0.4, attack: 0.05, hold: 0.2, release: 0.7 }); },
      drumroll(seconds = 1.4) {
        const beats = Math.round(seconds / 0.048);
        for (let i = 0; i < beats; i++) noise({ filter: 'bandpass', freq: 420, q: 0.7, gain: 0.2 + i * 0.014, attack: 0.002, release: 0.05, delay: i * 0.048 });
      },
      rank(i) { tone({ freq: 392 * 2 ** (i / 6), type: 'triangle', gain: 0.22, release: 0.25 }); },
      fanfare() {
        const chord = (notes, at, long) => notes.forEach((freq) => tone({ freq, type: 'sawtooth', gain: 0.07, attack: 0.01, hold: long, release: 0.2, delay: at }));
        chord([523.25, 659.25, 783.99], 0, 0.08);
        chord([523.25, 659.25, 783.99], 0.16, 0.05);
        chord([523.25, 659.25, 783.99], 0.28, 0.05);
        chord([698.46, 880, 1046.5], 0.4, 0.26);
        chord([659.25, 783.99, 1046.5], 0.78, 0.12);
        chord([783.99, 987.77, 1174.66, 1567.98], 1.02, 0.9);
        [0, 0.16, 0.34].forEach((delay, i) => squawk({ freq: 600 + i * 110, gain: 0.09, delay: 2.05 + delay }));
      },
    };
  }

  Penguin.createSounds = createSounds;
})(globalThis.OshikuraPenguin = globalThis.OshikuraPenguin || {});
