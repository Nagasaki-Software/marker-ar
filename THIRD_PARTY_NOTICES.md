# 他の作者のソフトウェア（Third-party notices）

このリポジトリには、ネットにつながなくても動くように、次の部品を `lib/` フォルダに同梱しています。
同梱した部品は、それぞれのライセンスに従います。（このアプリ本体の Apache License 2.0 は、同梱部品には適用されません。）

| 部品 | 場所 | 使いみち | 作者 | ライセンス |
|---|---|---|---|---|
| three.js r187（本体・GLTFLoader・BufferGeometryUtils） | `lib/three/build/`、`lib/three/examples/jsm/loaders/`、`lib/three/examples/jsm/utils/BufferGeometryUtils.js` | 3Dモデルの表示・GLBの読み込み | three.js authors | MIT（本文：`lib/three/LICENSE`） |
| three.js r184 の SkeletonUtils | `lib/three/examples/jsm/utils/SkeletonUtils.js` | GLTFLoader が使う補助部品 | three.js authors | MIT（本文：`lib/three/LICENSE`） |
| meshoptimizer の meshopt_decoder | `lib/three/examples/jsm/libs/meshopt_decoder.module.js` | 圧縮されたGLB（EXT_meshopt_compression）を読む | Arseny Kapoulkine | MIT（ファイル先頭に表示） |
| OpenCV.js 4.13.0 | `lib/opencv/opencv.js` | カメラ映像から目印（ArUcoマーカー）を見つけ、位置と向きを求める | OpenCV team と貢献者 | Apache License 2.0（本文はこのリポジトリの `LICENSE` と同じ） |

- OpenCV.js は、OpenCV 公式サイト（https://docs.opencv.org/4.13.0/opencv.js ）で配布されているファイルを、変更せずに同梱しています。
  このファイルには Emscripten の実行部分が含まれます（Emscripten：MIT License / University of Illinois/NCSA Open Source License）。
- 各部品の配布元
  - three.js：https://github.com/mrdoob/three.js
  - meshoptimizer：https://github.com/zeux/meshoptimizer
  - OpenCV：https://github.com/opencv/opencv
  - Emscripten：https://github.com/emscripten-core/emscripten

（各部品のライセンスは、それぞれの配布元の表示が正となります。上の表は、確認した時点の表示を写したものです。）

## 見本の3Dモデル

`models/sample-equipment.glb` は、このアプリのために `tools/make_sample_model.py` で作った架空の設備のモデルです（このアプリ本体と同じ Apache License 2.0）。
