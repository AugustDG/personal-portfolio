/** @type {import('next').NextConfig} */
let cmsPattern = null;

try {
  if (process.env.CMS_URL) {
    const u = new URL(process.env.CMS_URL);
    cmsPattern = {
      protocol: u.protocol.replace(":", ""),
      hostname: u.hostname,
    };
  }
} catch {
  /* ignore malformed env */
}

const nextConfig = {
  images: {
    loader: "custom",
    loaderFile: "./lib/image-loader.ts",
    remotePatterns: [
      { protocol: "https", hostname: "**.augustopinheiro.com" },
      ...(cmsPattern ? [cmsPattern] : []),
    ],
  },
};

export default nextConfig;
