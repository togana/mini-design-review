# mini-design-review

画面の要素に直接コメントを付け、ソースの位置つきのプロンプトとしてコーディングエージェントに渡せます。Vite、TanStack Start、Next.js で使えます。

[デモ](https://togana.github.io/mini-design-review/)ですぐに試せます。

## 導入

```bash
npm install -D @togana/mini-design-review
```

### Vite

Vite 8 が必要です。

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { designReview } from '@togana/mini-design-review/vite'

export default defineConfig({
  plugins: [designReview(), react()],
})
```

### TanStack Start

Vite と同じように `designReview()` を `plugins` の先頭に足し、ルートルートに 1 行足します。

```tsx
// src/routes/__root.tsx
import '@togana/mini-design-review/client'
```

### Next.js

Next.js 16.3 以降の 16 系が必要です。

```ts
// next.config.ts
import type { NextConfig } from 'next'
import { PHASE_PRODUCTION_SERVER } from 'next/constants'

const config: NextConfig = {}

export default async (phase: string) => {
  // 本番サーバーには devDependencies がないので、読み込まない
  if (phase === PHASE_PRODUCTION_SERVER) return config
  const { withDesignReview } = await import('@togana/mini-design-review/next')
  return withDesignReview(config)
}
```

## 有効にする

環境変数 `MINI_DESIGN_REVIEW=1` を付けて、開発サーバーかビルドを実行します。

```bash
MINI_DESIGN_REVIEW=1 npm run build
```

付けなければ、出力には何も入りません。有効にすると HTML にソースの相対パスが入るので、公開する本番のビルドには付けないでください。

## 使い方

1. `C` を押し、要素をクリックしてコメントを書く。`⌘/Ctrl + Enter` で投稿する
2. `P` を押すと、未解決のコメントがまとめてコピーされる。コーディングエージェントに貼り付けて修正を頼む
3. 直ったら、コメント一覧の「報告を貼る」に、エージェントの報告を貼り付ける。直したと書かれたコメントに印が付くので、確かめてからまとめて解決済みにする。1 件ずつなら、ピンを開いて解決済みにする

開いたメニューやモーダルの中にも付けられます。先に開いておき、`C` かツールバーのボタンを押してから、要素をクリックします。閉じるとピンも隠れ、開き直すと戻ります。マウスを乗せている間だけ開くものには付けられません。

コメントした後にソースが変わっても、ピンは同じ文字の要素を探して付いていきます。同じ要素か決められない時は、ピンに `?` が付きます。

ほかの操作は[早見表](https://togana.github.io/mini-design-review/reference)にあります。

コメントはブラウザの localStorage に、オリジンごとに保存されます。ほかの人とは共有されません。

## オプション

`designReview()` の引数か、`withDesignReview()` の 2 つ目の引数に渡します。

| 名前 | 既定値 | 内容 |
| --- | --- | --- |
| `enabled` | `MINI_DESIGN_REVIEW=1` のとき `true` | 有効にするかどうか |
| `shortcuts` | `true` | `C` や `P` など 1 文字のショートカットを使うかどうか |
| `extensions` | `['jsx', 'tsx']` | ソースの位置を付けるファイルの拡張子 |
| `root` | リポジトリのルート | ソースの位置の基準にするディレクトリ |
| `storageKey` | `'mini-design-review:v1'` | localStorage のキー |
| `sourceQueries` | `[]` | 元のソースとして扱うクエリ名の追加（Vite だけ） |
