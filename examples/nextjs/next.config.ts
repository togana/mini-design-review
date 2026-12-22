import type { NextConfig } from "next";
import { PHASE_PRODUCTION_SERVER } from "next/constants";

const config: NextConfig = {
  // The pages live in a workspace package, so Next has to compile them itself.
  transpilePackages: ["example-shared"],
  // No agent here reads an AGENTS.md, and `next dev` writes one for each of
  // these on its own.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

// `next start` reads this file in production, where devDependencies are gone.
// Importing the plugin only outside that phase keeps the server starting.
export default async (phase: string) => {
  if (phase === PHASE_PRODUCTION_SERVER) return config;
  const { withDesignReview } = await import("@togana/mini-design-review/next");
  return withDesignReview(config);
};
