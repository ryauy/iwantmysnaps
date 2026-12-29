import type { NextConfig } from "next";

const statsUrl = process.env.IWANT_STATS_URL || "";
if (statsUrl && !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+\/v1$/.test(statsUrl)) {
  throw new Error("Use an HTTPS stats endpoint with a /v1 path.");
}

const nextConfig: NextConfig = {
  ...(process.env.IWANT_DESKTOP_BUILD === "1" && {
    output: "standalone",
    env: {
      NEXT_PUBLIC_IWANT_DESKTOP: "1",
      NEXT_PUBLIC_IWANT_REPORTS: statsUrl ? "1" : "0",
      IWANT_STATS_URL: statsUrl,
    },
  }),
};

export default nextConfig;
