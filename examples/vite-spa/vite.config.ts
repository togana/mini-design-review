import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { designReview } from "@togana/mini-design-review/vite";

export default defineConfig({
  plugins: [
    // localStorage は同じオリジンの全ページで共有される。デモを置く GitHub Pages では
    // ほかのリポジトリのページとも共有になるので、キーを分ける
    designReview({ storageKey: "mini-design-review:example-vite-spa" }),
    react(),
  ],
});
