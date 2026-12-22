import { start } from "./runtime/index.js";
import type { StartOptions } from "./runtime/types.js";

// Injected through `instrumentationClientInject`, so it runs in the browser
// before hydration. withDesignReview() puts the options in `env`, which Next
// inlines here as a literal.
const options: StartOptions = JSON.parse(
  process.env.MINI_DESIGN_REVIEW_OPTIONS || "{}",
);

start(options);
