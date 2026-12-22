# mini-design-review (workspace)

- `packages/mini-design-review` — パッケージ本体。使い方は [README](packages/mini-design-review/README.md)
- `examples/vite-spa` — index.html のある Vite + React の例。[デモ](https://togana.github.io/mini-design-review/)として、リリースのたびに GitHub Pages に公開される
- `examples/tanstack-start` — TanStack Start (SSR) の例
- `examples/nextjs` — Next.js (App Router) の例
- `examples/shared` — すべての例が表示するページ（使い方、早見表）とスタイル。ここを直すとすべての例に反映される
- `e2e` — すべての例をブラウザで開いて操作するテスト (Playwright)

## 開発

pnpm のワークスペースです。node と pnpm の版は `package.json` の `devEngines.runtime` と `packageManager` に書いてあり、[mise](https://mise.jdx.dev/) がそれを読みます。依存の版は `pnpm-workspace.yaml` の `catalog` にまとめ、各 `package.json` には `catalog:` と書きます。

```bash
mise trust        # 初回だけ。mise.toml を読ませる
pnpm install
```

| やること | mise | pnpm |
| --- | --- | --- |
| テスト (Vitest) | `mise run test` | `pnpm --filter mini-design-review test` |
| すべての例をビルドし、ブラウザで動きを確かめる | `mise run e2e` | — |
| パッケージをビルド | — | `pnpm --filter mini-design-review run build` |
| パッケージを直しながらビルドし続ける | — | `pnpm --filter mini-design-review run dev` |
| パッケージとすべての例をビルド | `mise run build` | `pnpm --filter "{./examples/*}..." run build` |
| TanStack Start の例 (:3000) | `mise run dev:start` | `pnpm --filter example-tanstack-start run dev` |
| Next.js の例 (:3001) | `mise run dev:next` | `pnpm --filter example-nextjs run dev --port 3001` |
| Vite SPA の例 (:5173) | `mise run dev:spa` | `pnpm --filter example-vite-spa run dev` |
| GitHub Pages に置くデモをビルド | `mise run build-pages` | — |
| 整形する | `mise run format` | `pnpm exec prettier --write .` |
| 整形の検査 | `mise run check:format` | `pnpm exec prettier --check .` |
| 型の検査 | `mise run check:types` | `pnpm -r run typecheck` |

パッケージは TypeScript で、例は `packages/mini-design-review/dist` を読みます。`dist` は `pnpm install` のときに作られ、mise の `build`・`dev:*`・`check:types` とテストは先にビルドし直します。pnpm のコマンドを直接使うときは、パッケージを直したあとにビルドしてください。

PR と main への push では、整形の検査・型の検査・テスト・ブラウザでの確認を GitHub Actions が実行します。

`mise run e2e` を手元で初めて使うときと、Playwright の版を上げたときは、先に `pnpm --filter e2e exec playwright install --only-shell chromium firefox webkit` でブラウザを入れてください。

整形は Prettier のデフォルトのルールです（設定ファイルなし）。自動生成物、`.claude`、Markdown は `.prettierignore` で対象外にしています。

3 つの例は、ツールの使い方を説明するページを兼ねています。例ごとに持つのはルーティングとヘッダーだけで、TanStack Start と Next.js の例には、読み込み中・エラー・見つからない、の 3 つのページが加わります。
