# simeis512-links

コトンのリンク集ページ（静的サイト。ビルド不要）。

## ファイル

- `index.html` / `style.css` … ページ本体
- `js/main.js` … 背景、カバーの開閉、「―・―」の丸の物理
- `js/ar.js` … クリア後に開く AR モード（three.js を CDN から読み込み）
- `js/icons.js` … サービスアイコン（simple-icons, CC0。Booth / VRoid は簡易グリフ）
- `assets/chara/*.svg` … ミニキャラ（いまは仮の絵）

## ミニキャラの差し替え

`assets/chara/` の同名ファイル（`x`, `vrchat`, `note`, `github`, `soundcloud`, `youtube`, `booth`, `vroid`）を差し替えてください。
PNG にする場合は `index.html` の `<img class="chara" src="...">` の拡張子も変えてください。背景透過・縦長（100:120 くらい）がおすすめです。

## カバーの位置

各ボタンの `data-win="左端,右端"`（ボタン幅に対する割合）と `data-hinge="l|r"`（ピンの位置）で、
すりガラスの窓の位置と開く向きが決まります。丸の通り道もこの値から計算されるので、
変えると仕掛けの答えも変わります。
