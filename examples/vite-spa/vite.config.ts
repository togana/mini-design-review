import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { designReview } from "mini-design-review/vite";

export default defineConfig({
  plugins: [designReview(), react()],
});
