import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";

const config: NextConfig = {
  typedRoutes: false,
  images: { unoptimized: true },
};

export default config;

// Gives `next dev` access to the D1/KV bindings from wrangler.toml.
initOpenNextCloudflareForDev();
