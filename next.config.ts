import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next's dev-only error badge: bottom-right, so it does not sit on the navy side menu.
  devIndicators: { position: "bottom-right" },
};

export default nextConfig;
