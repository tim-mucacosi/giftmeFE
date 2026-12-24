export function cloudinaryTransform(url: string, transformation: string): string {
  const marker = '/upload/'
  const idx = url.indexOf(marker)
  if (!url.includes('res.cloudinary.com') || idx === -1) return url
  const insertAt = idx + marker.length
  return `${url.slice(0, insertAt)}${transformation}/${url.slice(insertAt)}`
}

const MEDIA_ROUTES: { path: string; origin: string }[] = JSON.parse(process.env.MEDIA_ROUTES ?? '[]')

// Swaps a Cloudinary URL for our own path, see the rewrites in next.config.mjs.
export function toMediaPath<T extends string | undefined>(url: T): T {
  if (!url) return url
  const route = MEDIA_ROUTES.find(
    (r) => url === r.origin || url.startsWith(`${r.origin}/`) || url.startsWith(`${r.origin}?`),
  )
  return (route ? route.path + url.slice(route.origin.length) : url) as T
}
