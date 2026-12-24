// よくばりダイバーの効果音。Chabudai.createAudio の tone / noise を組み合わせて作る。
(function (Diver) {
  'use strict';

  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98]; // ドレミソラ

  function createSounds(audio) {
    const { tone, noise } = audio;
    let sea = null;

    const splash = (delay = 0, gain = 0.22) => {
      noise({ filter: 'bandpass', freq: 1800, to: 420, q: 0.8, gain: gain * 1.7, attack: 0.01, release: 0.45, delay });
      for (let i = 0; i < 4; i++) {
        tone({ freq: 340 + i * 130, to: 700 + i * 190, gain: 0.05, release: 0.09, delay: delay + 0.12 + i * 0.06 });
      }
    };

    return {
      seaStart() { sea = audio.drone({ freq: 900, gain: 0.05 }); },
      /** 深いほど音がこもり、低いうなりが増す */
      seaDepth(depth) { sea?.set({ freq: Math.max(110, 900 * 0.74 ** depth), gain: 0.05 + Math.min(0.09, depth * 0.011) }); },
      seaStop() { sea?.stop(); sea = null; },

      seat(i) {
        tone({ freq: SCALE[i % SCALE.length], type: 'triangle', gain: 0.22, release: 0.22 });
        noise({ filter: 'bandpass', freq: 900, q: 2, gain: 0.08, release: 0.08 });
      },
      splash,
      descend() {
        noise({ filter: 'lowpass', freq: 900, to: 220, gain: 0.26, attack: 0.15, hold: 0.2, release: 0.5 });
        for (let i = 0; i < 6; i++) tone({ freq: 260 + (i % 3) * 90, to: 480 + (i % 3) * 120, gain: 0.03, release: 0.08, delay: 0.1 + i * 0.09 });
      },
      treasure(amount) {
        const steps = Math.min(6, 2 + Math.floor(amount / 5));
        for (let i = 0; i < steps; i++) tone({ freq: SCALE[i + 1], type: 'triangle', gain: 0.17, release: 0.28, delay: i * 0.07 });
      },
      coin(i) { tone({ freq: 1500 + (i % 6) * 130, type: 'square', gain: 0.085, release: 0.07 }); },
      pearl() {
        [659.25, 830.61, 987.77, 1318.51, 1661.22].forEach((freq, i) => tone({ freq, gain: 0.1, attack: 0.02, release: 0.9, delay: i * 0.11 }));
      },
      shadow() {
        tone({ freq: 72, to: 46, type: 'sawtooth', gain: 0.24, attack: 0.25, hold: 0.25, release: 0.9 });
        tone({ freq: 108, to: 66, type: 'sine', gain: 0.3, attack: 0.2, hold: 0.3, release: 0.8 });
        noise({ filter: 'lowpass', freq: 240, to: 90, gain: 0.16, attack: 0.4, release: 0.9 });
      },
      tick(secondsLeft) {
        tone({ freq: secondsLeft <= 1 ? 1046.5 : 784, type: 'triangle', gain: 0.24, release: 0.12 });
        // 残り3秒は心臓の音。タブレットのスピーカーは 100Hz より下がほとんど出ないので、高めに作る
        if (secondsLeft <= 3) {
          tone({ freq: 170, to: 70, type: 'triangle', gain: 0.55, release: 0.17, delay: 0.1 });
          tone({ freq: 150, to: 62, type: 'triangle', gain: 0.4, release: 0.2, delay: 0.32 });
        }
      },
      lock() {
        tone({ freq: 196, to: 98, type: 'triangle', gain: 0.4, release: 0.3 });
        noise({ filter: 'lowpass', freq: 1400, to: 200, gain: 0.25, release: 0.2 });
      },
      surface(solo) {
        noise({ filter: 'bandpass', freq: 300, to: 1700, q: 1.2, gain: 0.12, attack: 0.3, release: 0.35 });
        splash(0.75, 0.2);
        const notes = solo ? [523.25, 659.25, 783.99, 1046.5, 1318.51] : [523.25, 659.25, 783.99];
        notes.forEach((freq, i) => tone({ freq, type: 'triangle', gain: 0.18, release: 0.3, delay: 0.85 + i * 0.085 }));
      },
      bait() {
        splash(0, 0.26);
        [392, 370, 349, 330].forEach((freq, i) => tone({ freq, type: 'sawtooth', gain: 0.07, release: 0.18, delay: 0.2 + i * 0.13 }));
      },
      phew() { tone({ freq: 880, to: 440, gain: 0.12, attack: 0.05, release: 0.4 }); },
      hush() { noise({ filter: 'lowpass', freq: 700, to: 90, gain: 0.3, attack: 0.02, release: 0.8 }); },
      bite(monster) {
        noise({ filter: 'lowpass', freq: 3800, to: 260, gain: 1, attack: 0.004, hold: 0.08, release: 0.7 });
        tone({ freq: 260, to: 42, type: 'sawtooth', gain: 0.6, release: 0.8 });
        tone({ freq: 58, to: 30, gain: 0.7, release: 0.9 });
        if (monster === 'jelly') {
          for (let i = 0; i < 9; i++) tone({ freq: 900 + (i * 577) % 1900, to: 160, type: 'square', gain: 0.1, release: 0.07, delay: i * 0.055 });
        } else {
          noise({ filter: 'bandpass', freq: 800, to: 260, q: 2, gain: 0.9, attack: 0.03, hold: 0.15, release: 0.5, delay: 0.06 });
        }
      },
      sink() { [330, 277.18, 233.08, 185].forEach((freq, i) => tone({ freq, type: 'triangle', gain: 0.16, release: 0.4, delay: i * 0.17 })); },
      rank(i) { tone({ freq: 392 * 2 ** (i / 6), type: 'triangle', gain: 0.22, release: 0.25 }); },
      drumroll() { for (let i = 0; i < 26; i++) noise({ filter: 'bandpass', freq: 420, q: 0.7, gain: 0.2 + i * 0.016, attack: 0.002, release: 0.05, delay: i * 0.05 }); },
      fanfare() {
        const chord = (notes, at, length) => notes.forEach((freq) => tone({ freq, type: 'sawtooth', gain: 0.07, attack: 0.01, hold: length, release: 0.2, delay: at }));
        chord([523.25, 659.25, 783.99], 0, 0.1);
        chord([523.25, 659.25, 783.99], 0.2, 0.06);
        chord([523.25, 659.25, 783.99], 0.34, 0.06);
        chord([587.33, 739.99, 880], 0.5, 0.2);
        chord([659.25, 830.61, 987.77], 0.82, 0.2);
        chord([783.99, 987.77, 1174.66, 1567.98], 1.14, 0.9);
      },
    };
  }

  Diver.createSounds = createSounds;
})(globalThis.YokubariDiver = globalThis.YokubariDiver || {});
