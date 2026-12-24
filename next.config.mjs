// Cloudinary delivery served under our own paths. Vercel's edge proxies these, not our servers.
const MEDIA_ROUTES = [
  { path: '/media', origin: 'https://res.cloudinary.com/vomwu5pr/image/upload' },
  { path: '/pozivnica/pregled', origin: 'https://res.cloudinary.com/rn6m0ioz/image/private' },
  { path: '/pozivnica/preuzmi', origin: 'https://api.cloudinary.com/v1_1/rn6m0ioz/image/download' },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    MEDIA_ROUTES: JSON.stringify(MEDIA_ROUTES),
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'cdn.tolg.ee' },
    ],
  },
  async rewrites() {
    return MEDIA_ROUTES.flatMap(({ path, origin }) => [
      { source: path, destination: origin },
      { source: `${path}/:path*`, destination: `${origin}/:path*` },
    ])
  },
}

export default nextConfig
