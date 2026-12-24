// しらんぷりオオカミの効果音。Chabudai.createAudio の tone / noise を組み合わせて作る。
(function (Ookami) {
  'use strict';

  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51]; // ドレミソラ

  function createSounds(audio) {
    const { tone, noise } = audio;
    let wind = null;

    /** 「メェ〜」。細かくふるえる鼻声を、短い音のつなぎ合わせで作る */
    const bleat = ({ freq = 460, beats = 6, gain = 0.09, delay = 0, fall = 0.97 } = {}) => {
      for (let i = 0; i < beats; i++) {
        const f = freq * fall ** i;
        const at = delay + i * 0.052;
        tone({ freq: f * 1.05, to: f * 0.93, type: 'sawtooth', gain, attack: 0.008, hold: 0.018, release: 0.045, delay: at });
        tone({ freq: f * 2.1, to: f * 1.9, type: 'triangle', gain: gain * 0.7, attack: 0.008, hold: 0.018, release: 0.045, delay: at });
      }
    };
    const pop = (freq = 520, delay = 0, gain = 0.2) => tone({ freq, to: freq * 1.9, type: 'sine', gain, release: 0.09, delay });
    const bell = (freq, delay = 0, gain = 0.14) => {
      for (const [ratio, level, length] of [[1, 1, 1.5], [2.76, 0.42, 0.7], [5.4, 0.2, 0.35]]) {
        tone({ freq: freq * ratio, gain: gain * level, attack: 0.002, release: length, delay });
      }
    };
    const chirp = (delay) => {
      for (let i = 0; i < 3; i++) tone({ freq: 2500 + i * 220, to: 3300 - i * 150, gain: 0.028, attack: 0.01, release: 0.06, delay: delay + i * 0.1 });
    };

    return {
      fieldStart() { wind = audio.drone({ freq: 520, gain: 0.018 }); },
      /** 夜は風の音だけが、低く残る */
      fieldNight(night) { wind?.set(night ? { freq: 220, gain: 0.05 } : { freq: 520, gain: 0.018 }); },
      fieldStop() { wind?.stop(); wind = null; },

      morning() {
        [392, 523.25, 659.25, 783.99].forEach((freq, i) => tone({ freq, type: 'triangle', gain: 0.14, attack: 0.02, release: 0.4, delay: i * 0.13 }));
        chirp(0.5);
        chirp(1.1);
        bleat({ freq: 430, delay: 1.4 });
      },
      seat(i) {
        tone({ freq: SCALE[i % SCALE.length], type: 'triangle', gain: 0.22, release: 0.22 });
        noise({ filter: 'bandpass', freq: 900, q: 2, gain: 0.08, release: 0.08 });
      },
      go() { [523.25, 783.99].forEach((freq, i) => tone({ freq, type: 'triangle', gain: 0.2, release: 0.2, delay: i * 0.09 })); },
      open() { [392, 392, 587.33].forEach((freq, i) => tone({ freq, type: 'square', gain: 0.06, release: 0.12, delay: i * 0.1 })); },
      /** だれかがかみついた。どこで鳴いたかは分からない、短いひと声 */
      nip() {
        bleat({ freq: 560, beats: 3, gain: 0.12, fall: 0.94 });
        noise({ filter: 'bandpass', freq: 1700, to: 700, q: 1.4, gain: 0.16, attack: 0.003, release: 0.07 });
      },
      vanish() {
        pop(420, 0, 0.26);
        noise({ filter: 'bandpass', freq: 900, to: 2400, q: 1, gain: 0.16, attack: 0.01, release: 0.12 });
        bell(1760, 0.09, 0.07);
      },
      yelp() {
        tone({ freq: 900, to: 1500, type: 'triangle', gain: 0.24, attack: 0.004, release: 0.08 });
        tone({ freq: 1450, to: 620, type: 'triangle', gain: 0.22, attack: 0.01, release: 0.2, delay: 0.08 });
      },
      /** ゲフッ。低くこもった音をふるわせ、最後に少し息がもれる */
      burp() {
        for (let i = 0; i < 7; i++) {
          tone({ freq: 128 - i * 6, to: 96 - i * 4, type: 'sawtooth', gain: 0.2 - i * 0.014, attack: 0.006, hold: 0.02, release: 0.04, delay: i * 0.05 });
        }
        noise({ filter: 'lowpass', freq: 520, to: 260, gain: 0.26, attack: 0.02, hold: 0.2, release: 0.16 });
        noise({ filter: 'bandpass', freq: 1500, to: 800, q: 1, gain: 0.05, attack: 0.02, release: 0.16, delay: 0.36 });
      },
      whistle() {
        for (let i = 0; i < 13; i++) tone({ freq: i % 2 ? 2350 : 2150, type: 'triangle', gain: 0.17, attack: 0.004, hold: 0.018, release: 0.028, delay: i * 0.042 });
        noise({ filter: 'highpass', freq: 3500, gain: 0.05, attack: 0.02, hold: 0.4, release: 0.15 });
      },
      select() { pop(700, 0, 0.16); },
      aim() {
        tone({ freq: 300, to: 900, type: 'sawtooth', gain: 0.1, release: 0.28 });
        tone({ freq: 196, to: 98, type: 'triangle', gain: 0.4, release: 0.3, delay: 0.26 });
      },
      tick() { tone({ freq: 880, type: 'triangle', gain: 0.18, release: 0.1 }); },
      drumroll(seconds = 1.1) {
        const beats = Math.round(seconds / 0.048);
        for (let i = 0; i < beats; i++) noise({ filter: 'bandpass', freq: 420, q: 0.7, gain: 0.2 + i * 0.016, attack: 0.002, release: 0.05, delay: i * 0.048 });
      },
      caught() {
        noise({ filter: 'lowpass', freq: 3200, to: 300, gain: 0.8, attack: 0.004, hold: 0.04, release: 0.4 });
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => tone({ freq, type: 'sawtooth', gain: 0.09, attack: 0.01, hold: 0.06, release: 0.22, delay: 0.05 + i * 0.09 }));
        tone({ freq: 760, to: 1250, type: 'triangle', gain: 0.2, release: 0.12, delay: 0.5 });
        tone({ freq: 1200, to: 420, type: 'triangle', gain: 0.2, release: 0.3, delay: 0.62 });
      },
      rescue(i) {
        pop(480 + i * 70);
        bleat({ freq: 480 + (i % 4) * 55, beats: 4, gain: 0.07, delay: 0.05 });
      },
      miss() {
        bleat({ freq: 380, beats: 9, gain: 0.12, delay: 0.05, fall: 1.012 });
        [311.13, 293.66, 277.18, 261.63].forEach((freq, i) => tone({ freq, type: 'triangle', gain: 0.17, hold: i === 3 ? 0.3 : 0.05, release: 0.25, delay: 0.65 + i * 0.2 }));
      },
      almost() {
        tone({ freq: 700, to: 1400, type: 'triangle', gain: 0.2, release: 0.1 });
        [440, 415.3, 392].forEach((freq, i) => tone({ freq, type: 'triangle', gain: 0.17, release: 0.25, delay: 0.5 + i * 0.18 }));
      },
      dusk() { [0, 0.55, 1.1].forEach((delay, i) => bell(i === 2 ? 392 : 523.25, delay, 0.2)); },
      unmask() {
        noise({ filter: 'bandpass', freq: 500, to: 2600, q: 1, gain: 0.2, attack: 0.04, release: 0.14 });
        pop(300, 0.04, 0.24);
      },
      count(i) { tone({ freq: SCALE[Math.min(i, SCALE.length - 1)] * (i >= SCALE.length ? 1.12 : 1), type: 'triangle', gain: 0.2, release: 0.16 }); },
      hungry() { [220, 196].forEach((freq, i) => tone({ freq, to: freq * 0.8, type: 'triangle', gain: 0.24, attack: 0.03, release: 0.28, delay: i * 0.22 })); },
      howl() {
        tone({ freq: 330, to: 590, type: 'triangle', gain: 0.2, attack: 0.25, hold: 0.1, release: 0.35 });
        tone({ freq: 590, to: 560, type: 'triangle', gain: 0.2, attack: 0.1, hold: 0.7, release: 0.2, delay: 0.55 });
        tone({ freq: 560, to: 300, type: 'triangle', gain: 0.17, attack: 0.08, release: 0.8, delay: 1.45 });
        tone({ freq: 392, to: 700, type: 'triangle', gain: 0.1, attack: 0.3, hold: 0.7, release: 0.8, delay: 0.9 });
      },
      rank(i) { tone({ freq: 392 * 2 ** (i / 6), type: 'triangle', gain: 0.22, release: 0.25 }); },
      fanfare() {
        const chord = (notes, at, length) => notes.forEach((freq) => tone({ freq, type: 'sawtooth', gain: 0.07, attack: 0.01, hold: length, release: 0.2, delay: at }));
        chord([392, 493.88, 587.33], 0, 0.1);
        chord([392, 493.88, 587.33], 0.18, 0.05);
        chord([523.25, 659.25, 783.99], 0.32, 0.22);
        chord([440, 554.37, 659.25], 0.68, 0.14);
        chord([587.33, 739.99, 880], 0.94, 0.14);
        chord([783.99, 987.77, 1174.66, 1567.98], 1.2, 0.9);
        bleat({ freq: 520, beats: 8, delay: 2.3 });
      },
    };
  }

  Ookami.createSounds = createSounds;
})(globalThis.ShiranpuriOokami = globalThis.ShiranpuriOokami || {});
