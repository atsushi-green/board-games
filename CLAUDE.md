# ちゃぶ台ゲームズ

タブレット1台を2〜6人で囲んで遊ぶミニゲーム集。遊び方・公開手順・ゲームの足し方は README.md。

## 守ること

- **ES modules・ビルド・外部ライブラリを使わない。** `index.html` をダブルクリックしても（file://）動くことが条件。各ファイルは即時関数で包み、`globalThis.Chabudai`（共通）と、ゲームごとに1つのグローバル（`YokubariDiver`、`ShiranpuriOokami`、`ChabudaiGaeshi`、`OshikuraPenguin`、`MebunryoShokudo`、`RakugakiHanetsuki`）に公開する。読み込み順は `index.html` のとおり。
- **ルールと画面を分ける。** `rules.js` は DOM も乱数も直接触らない（乱数は引数）。状態は JSON にできる形に保つ（「つづきから」で保存するため）。
- **ゲーム中の時間は `Chabudai.createClock()` を通す。** `setTimeout` や CSS だけの演出に進行を任せると、一時停止で止まらない。
- **大事な決断は「指をはなす」側に置く。** iPadOS 26 以降は、4〜5本の指がほぼ同時に触れると入力がまとめて打ち切られる。詳しくは `src/table/touch.js` の冒頭。
- **ボタンは `Chabudai.onTap(node, action)` で作る。** ほかの人の指が画面にのっている間、ブラウザは別の指のタップから `click` を作らない。
- 文字はどの席からも読めるように、向かい合わせか四方に出す。
- `alert` / `confirm` / `prompt` は使わない（全画面が解除される）。
- iPadOS 15 の Safari にない機能（`ctx.roundRect`、`Array.at` など）は使わない。古い iPad でも遊べるようにするため。`tests/compat.test.mjs` が見張っている。
- 画面に出る文章とコメントは日本語。

## 直したら

- ルールか `config.js` の数字を変えた → `npm test` と、そのゲームの simulate（よくばりダイバーは `npm run simulate`、ほかは `npm run simulate:<ゲームのID>`）。見る点は、ひとつの作戦だけが勝ちすぎないこと（欲ばり度や度胸ごとの勝率なら、山が中ほどにあること）、きけん度の表示と実測が合うこと。
- 画面の文字を増やした → `uv run tools/build-fonts.py`（ない字は端末のフォントで出る）。
- 見た目を変えた → 横長と縦長、6人着席で確かめる。
