import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { defineConfig } from "vite";
import viteReact from "@vitejs/plugin-react";
import { designReview } from "@togana/mini-design-review/vite";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [designReview(), tanstackStart(), viteReact()],
});
