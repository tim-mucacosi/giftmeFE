export function formatDate(iso: string, locale: string = 'sr-RS'): string {
  try {
    const d = new Date(iso)
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(d)
  } catch {
    return iso
  }
}

export function formatDateShort(iso: string, locale: string = 'en-GB'): string {
  try {
    const d = new Date(iso)
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(d)
  } catch {
    return iso
  }
}

/** Intl locale per app language. Serbian is forced to Latin script. */
const DATE_LOCALES: Record<string, string> = {
  sr: 'sr-Latn-RS',
  en: 'en-GB',
  de: 'de-DE',
}

export function dateLocaleFor(lang: string | undefined): string {
  return DATE_LOCALES[lang ?? 'sr'] ?? DATE_LOCALES.sr!
}

const LONG_DATE: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }

// Formats the YYYY-MM-DD part in UTC so the day never shifts. Null if missing.
export function formatEventDate(
  iso: string | null | undefined,
  lang?: string,
  options: Intl.DateTimeFormatOptions = LONG_DATE,
): string | null {
  if (!iso) return null
  const day = iso.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const d = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat(dateLocaleFor(lang), { ...options, timeZone: 'UTC' }).format(d)
}
