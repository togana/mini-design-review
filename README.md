# mini-design-review (workspace)

- `packages/mini-design-review` — パッケージ本体。使い方は [README](packages/mini-design-review/README.md)
- `examples/vite-spa` — index.html のある Vite + React の例
- `examples/tanstack-start` — TanStack Start (SSR) の例
- `examples/shared` — 両方の例が表示するページ（使い方、早見表）とスタイル。ここを直すと両方の例に反映される

## 開発

pnpm のワークスペースです。node と pnpm の版は `package.json` の `devEngines.runtime` と `packageManager` に書いてあり、[mise](https://mise.jdx.dev/) がそれを読みます。依存の版は `pnpm-workspace.yaml` の `catalog` にまとめ、各 `package.json` には `catalog:` と書きます。

```bash
mise trust        # 初回だけ。mise.toml を読ませる
pnpm install
```

| やること | mise | pnpm |
| --- | --- | --- |
| テスト (Vitest) | `mise run test` | `pnpm --filter mini-design-review test` |
| パッケージをビルド | — | `pnpm --filter mini-design-review run build` |
| パッケージを直しながらビルドし続ける | — | `pnpm --filter mini-design-review run dev` |
| パッケージと両方の例をビルド | `mise run build` | `pnpm --filter "{./examples/*}..." run build` |
| TanStack Start の例 (:3000) | `mise run dev:start` | `pnpm --filter example-tanstack-start run dev` |
| Vite SPA の例 (:5173) | `mise run dev:spa` | `pnpm --filter example-vite-spa run dev` |
| 整形する | `mise run format` | `pnpm exec prettier --write .` |
| 整形の検査 | `mise run check:format` | `pnpm exec prettier --check .` |
| 型の検査 | `mise run check:types` | `pnpm -r run typecheck` |

パッケージは TypeScript で、例は `packages/mini-design-review/dist` を読みます。`dist` は `pnpm install` のときに作られ、mise の `build`・`dev:*`・`check:types` とテストは先にビルドし直します。pnpm のコマンドを直接使うときは、パッケージを直したあとにビルドしてください。

PR と main への push では、整形の検査・型の検査・テストを GitHub Actions が実行します。

整形は Prettier のデフォルトのルールです（設定ファイルなし）。自動生成物、`.claude`、Markdown は `.prettierignore` で対象外にしています。

2 つの例は、ツールの使い方を説明するページを兼ねています。例ごとに持つのはルーティングとヘッダーだけで、TanStack Start の例には読み込み中・エラー・見つからない、の 3 つのページが加わります。

## リリース

[tagpr](https://github.com/Songmu/tagpr) と npm の [Trusted Publishing](https://docs.npmjs.com/trusted-publishers) で出します（`.github/workflows/release.yml`）。

1. main に push すると、tagpr が次のリリースの PR を作ります（あれば更新します）。
2. その PR をマージすると、タグを打って GitHub のリリースを作り、続けて npm に公開します。

- 版は SemVer です。リリース PR に `tagpr:minor` か `tagpr:major` のラベルを付けると上げ幅が変わります（付けなければパッチ）。リリース PR の `packages/mini-design-review/package.json` を直接書き換えても構いません。
- `CHANGELOG.md` は、マージした PR のタイトルから作られます。main に直接 push した変更は載りません。
- 公開に失敗したら、原因を直してから、Actions の release の「Run workflow」でタグを指定してやり直します。もう公開されている版は飛ばします。

### 最初に一度だけ

1. tagpr 用の GitHub App をこのリポジトリに入れ、variables に `TAGPR_APP_CLIENT_ID`、secrets に `TAGPR_APP_PRIVATE_KEY`（.pem の中身）を登録します。
2. 最初の `0.1.0` だけは、リリース PR をマージする前に手元から公開します。Trusted Publishing は、npm にあるパッケージにしか登録できないためです。

   ```bash
   pnpm login
   pnpm --filter @togana/mini-design-review publish
   ```

3. リリース PR をマージします。`v0.1.0` のタグと GitHub のリリースができ、npm への公開は飛ばされます。
4. 次の版を出す直前に、npm のパッケージの設定で Trusted Publisher に GitHub Actions を登録します。ユーザーは `togana`、リポジトリは `mini-design-review`、workflow は `release.yml`、environment は空で、`npm publish` を許可します。登録から 2 日以内に公開が成功しないと、登録が失効します。
