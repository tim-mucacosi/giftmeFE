// Turns an event name into a safe ASCII file name part, e.g. "Đurđev rođendan" -> "djurdjev-rodjendan".
export function fileNamePart(text: string): string {
  return text
    .replace(/[đĐ]/g, 'dj')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}

// Downloads a same-origin URL under our own file name.
export async function downloadAs(url: string, baseName: string): Promise<void> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Download failed: ${res.status}`)
  const blob = await res.blob()
  const ext = EXTENSIONS[blob.type.split(';')[0]] ?? 'jpg'
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = `${baseName}.${ext}`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}
