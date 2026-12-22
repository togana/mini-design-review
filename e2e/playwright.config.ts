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
  use: { trace: "retain-on-failure" },
  projects: [
    ...examples.map(({ name, port }) => ({
      name,
      use: {
        ...devices["Desktop Chrome"],
        // The other browsers have no such permissions, and copy without.
        permissions: ["clipboard-read", "clipboard-write"],
        baseURL: `http://localhost:${port}`,
      },
    })),
    // The review UI is the same in every example, so one is enough to see how
    // the other browsers treat its events, focus and top layer.
    ...["Firefox", "Safari"].map((name) => ({
      name: name.toLowerCase(),
      use: {
        ...devices[`Desktop ${name}`],
        baseURL: `http://localhost:${examples[0].port}`,
      },
    })),
  ],
  webServer: examples.map(({ name, port, args }) => ({
    name,
    command: `pnpm run preview --port ${port} ${args}`,
    cwd: `../examples/${name}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
  })),
});
