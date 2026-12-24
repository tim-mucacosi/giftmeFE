// Cloudinary assets are served under our own paths. Vercel's edge proxies them, not our servers.
// Cloud names come from env so they stay out of the repo and the client bundle.
const coverCloud = process.env.CLOUDINARY_CLOUD_NAME
const invitationCloud = process.env.INVITATION_CLOUDINARY_CLOUD_NAME

if (process.env.VERCEL && (!coverCloud || !invitationCloud)) {
  throw new Error('CLOUDINARY_CLOUD_NAME and INVITATION_CLOUDINARY_CLOUD_NAME must be set')
}

const MEDIA_ROUTES = [
  coverCloud && { path: '/media', origin: `https://res.cloudinary.com/${coverCloud}/image/upload` },
  invitationCloud && { path: '/pozivnica/pregled', origin: `https://res.cloudinary.com/${invitationCloud}/image/private` },
  invitationCloud && { path: '/pozivnica/preuzmi', origin: `https://api.cloudinary.com/v1_1/${invitationCloud}/image/download` },
].filter(Boolean)

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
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
