import type { NextConfig } from "next";

const config: NextConfig = {
  // The contract package ships TypeScript source; Next compiles it with the app.
  transpilePackages: ["@reachable/run"],
  poweredByHeader: false,
  devIndicators: false,
};

export default config;
