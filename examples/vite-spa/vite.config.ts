import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { designReview } from "mini-design-review/vite";

// An app with an index.html needs nothing else: the comment UI is injected.
export default defineConfig({
  plugins: [designReview(), react()],
});
