import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.IWANT_DESKTOP_BUILD === "1" && {
    output: "standalone",
    env: { NEXT_PUBLIC_IWANT_DESKTOP: "1" },
  }),
};

export default nextConfig;
