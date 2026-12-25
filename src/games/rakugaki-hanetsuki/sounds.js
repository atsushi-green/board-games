// らくがき羽根つきの効果音。Chabudai.createAudio の tone / noise を組み合わせて作る。
// 打つたびに『お正月』が1音ずつ進むので、ラリーが続くと曲になる。
(function (Hane) {
  'use strict';
  const { TUNE } = Hane.config;

  const TONIC = 523.25; // 主音（ド）
  const note = (n) => TONIC * 2 ** (n / 12);

  function createSounds(audio) {
    const { tone, noise } = audio;

    /** 羽子板で打つ「カン」 */
    const clack = (freq = 1150, gain = 0.4, delay = 0) => {
      tone({ freq, to: freq * 0.86, type: 'triangle', gain, attack: 0.001, release: 0.06, delay });
      tone({ freq: freq * 2.32, type: 'sine', gain: gain * 0.4, attack: 0.001, release: 0.035, delay });
      noise({ filter: 'bandpass', freq: 3400, q: 1.2, gain: gain * 0.6, attack: 0.001, release: 0.02, delay });
    };
    /** 琴の音 */
    const koto = (freq, gain = 0.2, delay = 0, long = 0.7) => {
      tone({ freq: freq * 1.012, to: freq, type: 'triangle', gain, attack: 0.003, release: long, delay });
      tone({ freq: freq * 2, type: 'sine', gain: gain * 0.4, attack: 0.002, release: long * 0.5, delay });
      tone({ freq: freq * 3.01, type: 'sine', gain: gain * 0.16, attack: 0.002, release: long * 0.25, delay });
      noise({ filter: 'bandpass', freq: 4200, q: 1.5, gain: gain * 0.3, attack: 0.001, release: 0.012, delay });
    };
    /** つづみの「ポンッ」。音がすっと上がる */
    const pon = (delay = 0, gain = 0.5) => {
      tone({ freq: 290, to: 430, type: 'sine', gain, attack: 0.002, release: 0.22, delay });
      noise({ filter: 'bandpass', freq: 1500, q: 0.9, gain: gain * 0.35, attack: 0.001, release: 0.025, delay });
    };
    const drum = (delay = 0, gain = 0.6, freq = 118) => {
      tone({ freq, to: freq * 0.55, type: 'sine', gain, attack: 0.003, release: 0.3, delay });
      noise({ filter: 'lowpass', freq: 700, to: 180, gain: gain * 0.4, attack: 0.002, release: 0.07, delay });
    };

    return {
      opening() {
        // 琴の「コロリンシャン」と、つづみ
        [12, 7, 4, 2, 0, -5].forEach((n, i) => koto(note(n), 0.15, i * 0.075, 0.9));
        [-5, 0, 4, 7, 12].forEach((n) => koto(note(n), 0.1, 0.62, 1.3));
        pon(1.05);
        pon(1.5, 0.6);
      },
      /** 羽根を投げ上げる */
      toss() { tone({ freq: 380, to: 760, type: 'sine', gain: 0.1, attack: 0.02, release: 0.22 }); },
      /** 羽子板に当たった。曲を1音すすめる（n は何回目か） */
      hit(n) {
        clack(1150, 0.4);
        koto(note(TUNE[n % TUNE.length]), 0.24);
      },
      /** 飛びだすときの、打ち方ごとの音 */
      shot(n, kind, grade) {
        if (grade === 'perfect') koto(note(TUNE[n % TUNE.length] + 12), 0.13, 0.03, 0.5);
        if (kind === 'smash') {
          noise({ filter: 'bandpass', freq: 2600, to: 700, q: 0.8, gain: 0.5, attack: 0.002, release: 0.22 });
          tone({ freq: 210, to: 70, type: 'sine', gain: 0.5, attack: 0.002, release: 0.16 });
        }
        if (kind === 'lob') tone({ freq: 520, to: 1040, type: 'sine', gain: 0.08, attack: 0.04, release: 0.4 });
        if (kind === 'weak') tone({ freq: 620, to: 330, type: 'triangle', gain: 0.1, attack: 0.02, release: 0.35 });
      },
      /** 空振り */
      whiff() { noise({ filter: 'bandpass', freq: 700, to: 1900, q: 1.6, gain: 0.24, attack: 0.03, release: 0.12 }); },
      split() {
        [0, 4, 7, 12, 16].forEach((n, i) => koto(note(n), 0.14, i * 0.05, 0.5));
        drum(0, 0.6);
        drum(0.16, 0.45);
      },
      /** 羽根が落ちた */
      miss() {
        tone({ freq: 980, to: 240, type: 'sine', gain: 0.2, attack: 0.004, release: 0.34 });
        noise({ filter: 'lowpass', freq: 1500, to: 200, gain: 0.6, attack: 0.003, release: 0.16, delay: 0.3 }); // べちゃっ
        [[3, 0.62], [2, 0.84], [-2, 1.06]].forEach(([n, delay]) => koto(note(n) / 2, 0.24, delay, 0.5));
      },
      /** 顔が、真ん中に出てくる */
      easel() {
        noise({ filter: 'bandpass', freq: 500, to: 1500, q: 1.2, gain: 0.25, attack: 0.12, release: 0.3 });
        pon(0.5);
      },
      /** 筆が紙をこする。width は線の太さ */
      brush(width) { noise({ filter: 'bandpass', freq: 1500 + (8 - width) * 420, q: 1.1, gain: 0.05 + width * 0.008, attack: 0.02, release: 0.09 }); },
      squirm() {
        const freq = 300 + Math.random() * 240;
        tone({ freq, to: freq * 1.7, type: 'sine', gain: 0.2, attack: 0.004, release: 0.08 });
      },
      /** らくがきが、できあがった */
      sign() {
        noise({ filter: 'lowpass', freq: 500, gain: 0.5, attack: 0.002, release: 0.06 });
        pon(0.02, 0.6);
        [7, 12].forEach((n, i) => koto(note(n), 0.13, 0.16 + i * 0.09));
      },
      drumroll(seconds = 1.4) {
        const beats = Math.round(seconds / 0.075);
        for (let i = 0; i < beats; i++) drum(i * 0.075, 0.16 + (i / beats) * 0.32, 104 + i);
      },
      rank(i) { koto(note([0, 2, 4, 7, 9, 12][Math.min(5, i)]), 0.24); },
      fanfare() {
        // さいごのフレーズを、速めに
        [[0, 0], [2, 0.34], [0, 0.5], [2, 0.6], [4, 0.7], [7, 0.88], [4, 1.06], [4, 1.24], [2, 1.42], [2, 1.6], [4, 1.78], [2, 1.96], [0, 2.16]].forEach(([n, delay]) => {
          koto(note(n + 12), 0.14, delay, 0.6);
          koto(note(n), 0.12, delay, 0.6);
        });
        [0, 0.7, 1.42, 2.16].forEach((delay) => drum(delay, 0.5));
        pon(2.5, 0.6);
        pon(2.8, 0.7);
      },
    };
  }

  Hane.createSounds = createSounds;
})(globalThis.RakugakiHanetsuki = globalThis.RakugakiHanetsuki || {});
