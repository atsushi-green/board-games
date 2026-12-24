// 端末に覚えておくもの（席・音の設定など）。プライベートブラウズ等で保存できなくても動き続ける。
(function (Chabudai) {
  'use strict';
  const PREFIX = 'chabudai-games:'; // GitHub Pages では、同じ人のほかのアプリと保存場所が共通なので、名前で分ける

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch { /* 保存できない環境では覚えないだけ */ }
  }

  function remove(key) {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch { /* 同上 */ }
  }

  Chabudai.store = { load, save, remove };
})(globalThis.Chabudai = globalThis.Chabudai || {});
