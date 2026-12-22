import { defineConfig, devices } from "@playwright/test";

// Ports no dev server of the examples uses, so both can run at once.
const examples = [
  { name: "vite-spa", port: 4301, args: "--strictPort" },
  { name: "tanstack-start", port: 4302, args: "--strictPort" },
  { name: "nextjs", port: 4303, args: "" },
];

/** Serves the examples as `mise run build` left them, with the review UI on. */
export default defineConfig({
  testDir: ".",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    permissions: ["clipboard-read", "clipboard-write"],
    trace: "retain-on-failure",
  },
  projects: examples.map(({ name, port }) => ({
    name,
    use: { baseURL: `http://localhost:${port}` },
  })),
  webServer: examples.map(({ name, port, args }) => ({
    name,
    command: `pnpm run preview --port ${port} ${args}`,
    cwd: `../examples/${name}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
  })),
});
