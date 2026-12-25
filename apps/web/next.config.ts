import type { NextConfig } from "next";

const config: NextConfig = {
  // The contract package ships TypeScript source; Next compiles it with the app.
  transpilePackages: ["@reachable/run"],
  poweredByHeader: false,
  devIndicators: false,
  // This repo has its own AGENTS.md; without this, `next dev` writes another one here.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
