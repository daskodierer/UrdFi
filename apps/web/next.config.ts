import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const nextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  output: "export",
  trailingSlash: true,
  turbopack: {
    root: workspaceRoot,
  },
  images: {
    unoptimized: true,
  },
} satisfies NextConfig;

export default nextConfig;
