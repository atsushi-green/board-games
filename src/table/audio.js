// 音の土台。音声ファイルは使わず、すべてその場で合成する。
// 各ゲームは tone（音程のある音）と noise（ざわめき・水音・衝撃）を組み合わせて効果音を作る。
(function (Chabudai) {
  'use strict';
  const { store } = Chabudai;

  const LOUDNESS = 1.7; // みんなで話していても聞こえる大きさ
  const TAIL = 0.04; // 余韻の最後をすっと消す時間（急に切ると「プツッ」と鳴る）

  function createAudio() {
    let ctx = null;
    let master = null;
    let hiss = null; // noise の素材
    let muted = store.load('muted', false);

    /** 音を出せる状態にする。ブラウザの決まりで、必ず画面に触れたときの処理の中から呼ぶ */
    function unlock() {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return;
      if (!ctx) {
        // iPad/iPhone の消音スイッチが入っていても鳴らす（音量は画面の「音」で消せる）
        if (navigator.audioSession) navigator.audioSession.type = 'playback';
        ctx = new AudioContext();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : LOUDNESS;
        // 音が重なって割れそうなときだけ抑える
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -8;
        limiter.knee.value = 6;
        limiter.ratio.value = 16;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.12;
        master.connect(limiter).connect(ctx.destination);
        hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const data = hiss.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    }

    const ready = () => ctx && ctx.state === 'running';

    function envelope(gain, attack, hold, release, at) {
      const node = ctx.createGain();
      const end = at + attack + hold + release;
      node.gain.setValueAtTime(0, at);
      node.gain.linearRampToValueAtTime(gain, at + attack);
      node.gain.setValueAtTime(gain, at + attack + hold);
      node.gain.exponentialRampToValueAtTime(gain * 0.02, end);
      node.gain.linearRampToValueAtTime(0, end + TAIL);
      node.connect(master);
      return node;
    }

    /** 音程のある音。to を渡すと freq から to へ滑らかに変わる */
    function tone({ freq, to = freq, type = 'sine', gain = 0.2, attack = 0.005, hold = 0, release = 0.2, delay = 0 }) {
      if (!ready()) return;
      const at = ctx.currentTime + delay;
      const end = at + attack + hold + release;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, at);
      osc.frequency.exponentialRampToValueAtTime(to, end);
      osc.connect(envelope(gain, attack, hold, release, at));
      osc.start(at);
      osc.stop(end + TAIL);
    }

    /** 雑音をフィルターに通した音。水音・衝撃・うなりに使う */
    function noise({ filter = 'lowpass', freq = 800, to = freq, q = 1, gain = 0.2, attack = 0.01, hold = 0, release = 0.3, delay = 0 }) {
      if (!ready()) return;
      const at = ctx.currentTime + delay;
      const end = at + attack + hold + release;
      const source = ctx.createBufferSource();
      source.buffer = hiss;
      source.loop = true;
      const biquad = ctx.createBiquadFilter();
      biquad.type = filter;
      biquad.Q.value = q;
      biquad.frequency.setValueAtTime(freq, at);
      biquad.frequency.exponentialRampToValueAtTime(to, end);
      source.connect(biquad).connect(envelope(gain, attack, hold, release, at));
      source.start(at, Math.random());
      source.stop(end + TAIL);
    }

    /** 鳴らし続ける環境音。返り値の set で音色と音量を、stop で停止を操作する */
    function drone({ freq = 400, gain = 0.05 } = {}) {
      if (!ctx) return { set() {}, stop() {} };
      const source = ctx.createBufferSource();
      source.buffer = hiss;
      source.loop = true;
      const biquad = ctx.createBiquadFilter();
      biquad.type = 'lowpass';
      biquad.frequency.value = freq;
      const level = ctx.createGain();
      level.gain.value = 0.0001;
      level.gain.setTargetAtTime(gain, ctx.currentTime, 0.8);
      // ゆっくり寄せては返す波
      const swell = ctx.createOscillator();
      const swellDepth = ctx.createGain();
      swell.frequency.value = 0.13;
      swellDepth.gain.value = gain * 0.45;
      swell.connect(swellDepth).connect(level.gain);
      source.connect(biquad).connect(level).connect(master);
      source.start();
      swell.start();
      return {
        set(next) {
          biquad.frequency.setTargetAtTime(next.freq, ctx.currentTime, 0.4);
          level.gain.setTargetAtTime(next.gain, ctx.currentTime, 0.4);
        },
        stop() {
          level.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
          source.stop(ctx.currentTime + 1);
          swell.stop(ctx.currentTime + 1);
        },
      };
    }

    return {
      unlock,
      tone,
      noise,
      drone,
      get muted() { return muted; },
      setMuted(value) {
        muted = value;
        store.save('muted', value);
        if (master) master.gain.setTargetAtTime(value ? 0 : LOUDNESS, ctx.currentTime, 0.03);
      },
      suspend() { ctx?.suspend().catch(() => {}); },
      resume() { ctx?.resume().catch(() => {}); },
    };
  }

  Chabudai.createAudio = createAudio;
})(globalThis.Chabudai = globalThis.Chabudai || {});
