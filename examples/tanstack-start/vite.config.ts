import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { defineConfig } from "vite";
import viteReact from "@vitejs/plugin-react";
import { designReview } from "mini-design-review/vite";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  // Enabled by MINI_DESIGN_REVIEW=1; pass { enabled } to tie it to your own
  // preview flag, e.g. process.env.VERCEL_ENV === 'preview'.
  plugins: [designReview(), tanstackStart(), viteReact()],
});
