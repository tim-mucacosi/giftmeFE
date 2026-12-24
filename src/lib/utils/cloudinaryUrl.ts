// Adds a Cloudinary transformation to a Cloudinary URL or a /media path.
export function cloudinaryTransform(url: string, transformation: string): string {
  const marker = url.startsWith('/media/') ? '/media/' : '/upload/'
  const idx = url.indexOf(marker)
  if (idx === -1 || (marker === '/upload/' && !url.includes('res.cloudinary.com'))) return url
  const insertAt = idx + marker.length
  return `${url.slice(0, insertAt)}${transformation}/${url.slice(insertAt)}`
}
