import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  /**
   * Uploaded media lives on the API host, which answers every file with
   * `Cross-Origin-Resource-Policy: same-origin`. A page on any other origin
   * (areisco.com included) gets every <img> blocked. Serving the files through
   * this origin under /media keeps the API's policy as it is.
   */
  async rewrites() {
    const media = (process.env.NEXT_PUBLIC_MEDIA_URL ?? "https://api.areisco.com").replace(/\/$/, "");
    return [{ source: "/media/:path*", destination: `${media}/:path*` }];
  },

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
