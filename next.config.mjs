/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      { source: "/help-center", destination: "/help" },
      { source: "/privacy-policy", destination: "/privacy" },
      { source: "/terms-of-use", destination: "/terms" },
      { source: "/cookie-policy", destination: "/cookies" },
      { source: "/all-legal", destination: "/legal" },
    ]
  },
}

export default nextConfig
