'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useTolgee, useTranslate } from '@tolgee/react'
import { Button } from '@/components/shared/Button'
import { GiftLinkPreview } from '@/components/shared/GiftLinkPreview'
import { useToast } from '@/components/shared/Toast'
import { useCurrentUser } from '@/lib/auth/useCurrentUser'
import { withReturnTo } from '@/lib/auth/returnTo'
import {
  EventApiError,
  getEventById,
  getInvitationDownloadUrl,
  resolveInvitationDownload,
  reserveGift,
  type EventDetail,
  type DetailGift,
} from '@/lib/api/events'
import { usePublishEventViewMode } from '@/lib/state/eventViewMode'
import { getEventEmoji } from '@/lib/utils/eventEmoji'
import { FALLBACK_COVER_IMAGE_URL } from '@/lib/utils/imageUpload'
import { availableUnits, isGiftAvailable } from '@/lib/utils/giftAvailability'
import { copyToClipboard, getAppBaseUrl, shareOrCopy } from '@/lib/utils/appUrl'
import { isPastDate } from '@/lib/validations/eventSchema'
import { trackEvent } from '@/lib/analytics/track'
import { cn } from '@/lib/utils/cn'
import { formatEventDate } from '@/lib/utils/formatDate'
import { downloadAs, fileNamePart } from '@/lib/utils/downloadFile'
import styles from './GuestEvent.module.css'

type Section = 'want' | 'nice'

interface PendingChoice {
  gift: DetailGift
  /** Idempotency token, stable across retries of this one submission. */
  requestToken: string
}

function sortAvailableFirst(gifts: DetailGift[]): DetailGift[] {
  return [...gifts].sort((a, b) => Number(!isGiftAvailable(a)) - Number(!isGiftAvailable(b)))
}

function newRequestToken(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `tok_${Date.now()}_${Math.random().toString(36).slice(2)}`
}

interface Props {
  slug: string
}

const RESERVATIONS_PREFIX = 'poklonimi.guestReservations.'

interface Reservations {
  [key: string]: number
}

function readReservations(slug: string): Reservations {
  if (typeof window === 'undefined') return {}
  try {
    const raw = sessionStorage.getItem(RESERVATIONS_PREFIX + slug)
    if (!raw) return {}
    return JSON.parse(raw) as Reservations
  } catch {
    return {}
  }
}

function writeReservations(slug: string, reservations: Reservations) {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.setItem(RESERVATIONS_PREFIX + slug, JSON.stringify(reservations))
  } catch {
    // ignore quota errors
  }
}

export function GuestEventClient({ slug }: Props) {
  const { t } = useTranslate()
  const lang = useTolgee(['language']).getLanguage()
  const toast = useToast()
  const { user } = useCurrentUser()

  const [event, setEvent] = useState<EventDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [errorKind, setErrorKind] = useState<'private' | 'expired' | 'generic' | null>(null)

  const [reservations, setReservations] = useState<Reservations>({})
  const [pending, setPending] = useState<PendingChoice | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)

  // Set by the host overview's view button, shown only to signed-in users.
  const fromEventId = useSearchParams().get('from')
  const backHref =
    user && fromEventId && /^[0-9a-f]{24}$/i.test(fromEventId)
      ? `/event/${fromEventId}/overview`
      : null

  // Strips the navbar down to the logo, plus the back link when present.
  usePublishEventViewMode('guest', backHref)

  const cardsRef = useRef<HTMLDivElement>(null)
  const observerRef = useRef<IntersectionObserver | null>(null)

  // Read through a ref so a new `t` after translations load does not refetch.
  const tRef = useRef(t)
  tRef.current = t

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setErrorMessage(null)

    getEventById(slug)
      .then((detail) => {
        if (cancelled) return
        setEvent(detail)
        setReservations(readReservations(slug))
        if (detail) {
          const giftCount = detail.gifts.want.length + detail.gifts.nice.length + detail.gifts.avoid.length
          trackEvent('view_event', { event_type: detail.type, gift_count: giftCount })
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return
        if (err instanceof EventApiError) {
          if (err.status === 403) {
            setErrorKind('private')
            setErrorMessage(tRef.current('host.guest.private.hint'))
            return
          }
          if (err.status === 410) {
            setErrorKind('expired')
            setErrorMessage(tRef.current('host.guest.errors.expired'))
            return
          }
        }
        const message = err instanceof Error ? err.message : tRef.current('common.errors.generic')
        setErrorMessage(message)
        setErrorKind('generic')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [slug])

  useEffect(() => {
    if (!cardsRef.current) return

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          entry.target.classList.toggle(styles.visible, entry.isIntersecting)
        })
      },
      { threshold: 0.1 },
    )
    observerRef.current = observer
    cardsRef.current?.querySelectorAll(`.${styles.giftCard}`).forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [event])

  const openConfirm = (gift: DetailGift) => {
    // One token per confirm dialog: double taps and retries of this
    // submission all reuse it, so the backend records at most one reservation.
    setPending({ gift, requestToken: newRequestToken() })
  }

  const closeConfirm = () => {
    if (submitting) return
    setPending(null)
  }

  const refetchEvent = async () => {
    try {
      const fresh = await getEventById(slug)
      if (fresh) setEvent(fresh)
    } catch {
      // keep the current view; user can reload
    }
  }

  const confirmChoice = async () => {
    if (!pending || submitting) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.error(t('host.guest.errors.offline'))
      return
    }
    setSubmitting(true)
    trackEvent('gift_reserve_start')
    try {
      const result = await reserveGift(slug, pending.gift.id, pending.requestToken)
      if (result.event) setEvent(result.event)

      // Track locally which gifts this guest picked (per browser session).
      const updated = { ...reservations }
      updated[pending.gift.id] = (updated[pending.gift.id] ?? 0) + 1
      setReservations(updated)
      writeReservations(slug, updated)

      trackEvent('gift_reserved')
      setSuccess(pending.gift.name)
      setPending(null)

      // Confetti effect
      launchConfetti()
    } catch (err) {
      if (err instanceof EventApiError) {
        if (err.status === 409) {
          toast.error(t('host.guest.errors.justTaken'))
          setPending(null)
          await refetchEvent()
          return
        }
        if (err.status === 410) {
          toast.error(t('host.guest.errors.expired'))
          setPending(null)
          return
        }
        if (err.code === 'NETWORK') {
          toast.error(t('host.guest.errors.offline'))
          return
        }
      }
      const message = err instanceof Error ? err.message : t('common.errors.generic')
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  const [downloadingInvitation, setDownloadingInvitation] = useState(false)

  // Fetch the signed link first so errors show a toast.
  const downloadInvitation = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    if (downloadingInvitation) return
    setDownloadingInvitation(true)
    try {
      const url = await resolveInvitationDownload(slug)
      trackEvent('invitation_downloaded')
      const namePart = event ? fileNamePart(event.name) : ''
      try {
        await downloadAs(url, namePart ? `pozivnica-${namePart}` : 'pozivnica')
      } catch {
        window.location.assign(url)
      }
    } catch {
      toast.error(t('host.guest.invitation.unavailable', 'Pozivnica trenutno nije dostupna. Pokušaj ponovo malo kasnije.'))
    } finally {
      setDownloadingInvitation(false)
    }
  }

  // Closing is manual: the share actions must not vanish mid-tap.
  const dismissSuccess = () => setSuccess(null)

  // The success modal promotes the app itself ("make your own list"), so
  // both actions share the app's base URL rather than this event's link.
  const copyLink = async () => {
    if (await copyToClipboard(getAppBaseUrl())) {
      trackEvent('event_link_copied', { source: 'guest_page' })
      toast.success(t('common.buttons.copied'))
    } else {
      toast.error(t('common.errors.generic'))
    }
  }

  const shareLink = async () => {
    const result = await shareOrCopy(getAppBaseUrl(), t('common.appName'))
    // A cancelled native sheet is a normal outcome and stays silent.
    if (result === 'shared' || result === 'copied') {
      trackEvent('event_link_shared', { source: 'guest_page' })
    }
    if (result === 'copied') toast.success(t('common.buttons.copied'))
    else if (result === 'failed') toast.error(t('common.errors.generic'))
  }

  const launchConfetti = () => {
    if (typeof document === 'undefined') return
    const container = document.getElementById('confetti-root')
    if (!container) return
    const colors = ['#FF6B6B', '#FFD93D', '#6BCB77', '#74b9ff', '#a29bfe', '#fd79a8', '#fdcb6e']
    const shapes: Array<'square' | 'circle'> = ['square', 'circle']
    for (let i = 0; i < 60; i += 1) {
      const piece = document.createElement('div')
      piece.className = styles.confettiPiece!
      const color = colors[Math.floor(Math.random() * colors.length)] ?? '#FF6B6B'
      const size = 6 + Math.random() * 8
      const left = Math.random() * 100
      const duration = 2 + Math.random() * 2.5
      const delay = Math.random() * 1.5
      const shape = shapes[Math.floor(Math.random() * shapes.length)]
      piece.style.cssText = [
        `left:${left}%`,
        `width:${size}px`,
        `height:${size}px`,
        `background:${color}`,
        `border-radius:${shape === 'circle' ? '50%' : '2px'}`,
        `animation-duration:${duration}s`,
        `animation-delay:${delay}s`,
      ].join(';')
      container.appendChild(piece)
    }
    setTimeout(() => {
      container.innerHTML = ''
    }, 5000)
  }

  // Shared by both the 410-from-fetch path and the isPastDate fallback below
  // so the "ended" state only has one place its markup lives.
  const renderExpiredCard = () => (
    <div className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-gray-light py-16 text-center">
        <span className="text-4xl">📅</span>
        <p className="font-semibold text-dark">{t('host.guest.ended.title')}</p>
        <p className="px-6 text-sm text-dark-light">{t('host.guest.errors.expired')}</p>
      </div>
    </div>
  )

  if (loading) return <GuestSkeleton />

  if (errorMessage) {
    if (errorKind === 'expired') {
      return renderExpiredCard()
    }
    if (errorKind === 'private') {
      return (
        <div className="mx-auto w-full max-w-md px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center gap-4 rounded-3xl border border-gold/40 bg-gold/10 p-8 text-center shadow-card">
            <span className="text-4xl">🔒</span>
            <h1 className="text-xl font-extrabold tracking-tight text-dark">
              {t('host.guest.private.title')}
            </h1>
            <p className="text-sm text-dark-light">{errorMessage}</p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <Link
                href={withReturnTo('/login', `/event/${slug}`)}
                className="rounded-full bg-coral px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-coral-dark"
              >
                {t('nav.login')}
              </Link>
              <Link
                href="/"
                className="rounded-full border-2 border-gray-light bg-white px-4 py-2 text-sm font-semibold text-dark transition-colors hover:border-coral hover:text-coral"
              >
                {t('host.guest.private.home')}
              </Link>
            </div>
          </div>
        </div>
      )
    }
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-red-soft bg-red-soft/10 py-12 text-center">
          <span className="text-3xl">⚠️</span>
          <p className="px-6 text-sm text-dark">{errorMessage}</p>
        </div>
      </div>
    )
  }

  if (!event) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-gray-light py-16 text-center">
          <span className="text-4xl">🔍</span>
          <p className="font-semibold text-dark">
            {t('host.event.notFound.title')}
          </p>
          <p className="px-6 text-sm text-dark-light">
            {t('host.event.notFound.desc')}
          </p>
        </div>
      </div>
    )
  }

  // Defensive fallback: the backend now gates expiration itself (410, above),
  // but this covers the timing edge where a 200 event happens to be
  // stale by the time it renders (e.g. a day boundary right after fetch).
  if (isPastDate(event.date)) {
    return renderExpiredCard()
  }

  const coverUrl = event.backgroundImageUrl || FALLBACK_COVER_IMAGE_URL
  const eventDateLabel = formatEventDate(event.date, lang, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const wantAvailableCount = availableUnits(event.gifts.want)
  const niceAvailableCount = availableUnits(event.gifts.nice)
  const totalReserved = Object.values(reservations).reduce((sum, count) => sum + count, 0)

  return (
    <>
      <div className="bg-bg pb-32">
        {/* Hero */}
        <section className="relative isolate w-full overflow-hidden">
          {/* Same ratio as the crop */}
          <div className={cn('relative aspect-[1200/630] w-full', styles.shimmer)}>
            {/* Gradient base, only visible if the cover fails to load. */}
            <div
              className={styles.heroBg}
              aria-hidden="true"
              style={{ backgroundImage: `url(${coverUrl})` }}
            />
          </div>
          {/* Text sits below the image on small screens. */}
          <div
            className={cn(
              'relative z-[2] px-6 pb-9 pt-6 text-center text-dark md:absolute md:inset-x-0 md:bottom-0 md:pt-8 md:text-white',
              styles.heroContent,
            )}
          >
            <div className={cn('mb-3 text-5xl', styles.heroEmoji)}>
              {getEventEmoji(event.type, event.gender)}
            </div>
            <h1 className="mb-1.5 text-[clamp(1.6rem,4vw,2.5rem)] font-extrabold leading-tight tracking-tight md:[text-shadow:0_2px_12px_rgba(0,0,0,0.3)]">
              {event.name}
            </h1>
            {eventDateLabel ? (
              <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-sm font-bold text-dark shadow-card sm:text-base">
                <span aria-hidden="true">📅</span>
                <time dateTime={event.date.slice(0, 10)}>{eventDateLabel}</time>
              </p>
            ) : null}
            {event.hostName ? (
              <p className="mb-5 text-sm font-medium tracking-wide text-dark-light sm:text-base md:text-inherit md:opacity-85">
                {t('host.event.hostedBy')} {event.hostName}
              </p>
            ) : (
              <div className="mb-5" />
            )}
            <div className="mx-auto mb-5 h-0.5 w-12 rounded-full bg-gray-light md:bg-white/40" />
            <p className="mx-auto max-w-md text-sm italic leading-[1.65] text-dark-light sm:text-base md:text-inherit md:opacity-90 md:[text-shadow:0_1px_8px_rgba(0,0,0,0.2)]">
              {t('host.guest.heroMessage')}
            </p>
          </div>
        </section>

        {/* Welcome message */}
        <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 lg:px-8">
          <div className="relative z-[3] rounded-[20px] border border-white/60 bg-white/90 p-6 shadow-card backdrop-blur-md sm:p-8 md:-mt-8">
            <p className="text-base leading-relaxed text-dark sm:text-lg">
              {event.message || t('host.guest.welcome')}
            </p>
          </div>
        </div>

        {event.hasInvitationCard ? (
          <div className="mx-auto w-full max-w-2xl px-4 pt-4 sm:px-6 lg:px-8">
            <a
              href={getInvitationDownloadUrl(event.slug)}
              rel="noopener"
              onClick={downloadInvitation}
              aria-busy={downloadingInvitation}
              className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-coral bg-white px-5 py-3 text-base font-semibold text-coral-ink shadow-card transition-colors hover:bg-coral hover:text-white aria-busy:opacity-70"
            >
              {downloadingInvitation ? (
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
              ) : (
                <span aria-hidden="true">💌</span>
              )}
              {t('host.guest.invitation.download', 'Preuzmi pozivnicu')}
            </a>
          </div>
        ) : null}

        {/* Gift cards */}
        <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 lg:px-8">
          <div ref={cardsRef} className="mt-8 flex flex-col gap-8">
            {/* Want section */}
            {event.gifts.want.length > 0 ? (
              <SectionBlock
                icon="❤️"
                title={t('host.create.step2.categories.want')}
                tagline={t('host.create.step2.categories.wantTagline')}
                childCount={wantAvailableCount}
                category="want"
              >
                {sortAvailableFirst(event.gifts.want).map((gift, idx) => (
                  <GiftCard
                    key={gift.id || idx}
                    gift={gift}
                    isReserved={!isGiftAvailable(gift)}
                    pickedByMe={(reservations[gift.id] ?? 0) > 0}
                    reservedLabel={t('host.guest.giftCard.reserved')}
                    badge={t('host.guest.giftCard.topWish')}
                    tone="want"
                    onChoose={() => openConfirm(gift)}
                  />
                ))}
              </SectionBlock>
            ) : null}

            {/* Nice section (separator only when both neighbours exist) */}
            {event.gifts.nice.length > 0 ? (
              <>
                {event.gifts.want.length > 0 ? (
                  <SectionSeparator label={t('host.guest.sep.gold')} />
                ) : null}
                <SectionBlock
                  icon="💛"
                  title={t('host.create.step2.categories.nice')}
                  tagline={t('host.create.step2.categories.niceTagline')}
                  childCount={niceAvailableCount}
                  category="nice"
                >
                  {sortAvailableFirst(event.gifts.nice).map((gift, idx) => (
                    <GiftCard
                      key={gift.id || idx}
                      gift={gift}
                      isReserved={!isGiftAvailable(gift)}
                      pickedByMe={(reservations[gift.id] ?? 0) > 0}
                      reservedLabel={t('host.guest.giftCard.reserved')}
                      badge={t('host.guest.giftCard.welcomeToo')}
                      tone="nice"
                      onChoose={() => openConfirm(gift)}
                    />
                  ))}
                </SectionBlock>
              </>
            ) : null}

            {event.gifts.avoid.length > 0 ? (
              <>
                {event.gifts.want.length + event.gifts.nice.length > 0 ? (
                  <SectionSeparator label={t('host.guest.sep.avoid')} />
                ) : null}
                <AvoidSection
                  items={event.gifts.avoid}
                  title={t('host.create.step2.categories.avoid')}
                  tagline={t('host.create.step2.categories.avoidTagline')}
                />
              </>
            ) : null}

            {event.gifts.want.length + event.gifts.nice.length + event.gifts.avoid.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-gray-light bg-white py-14 text-center">
                <span className="text-4xl" aria-hidden="true">🎁</span>
                <p className="px-6 text-sm text-dark-light">{t('host.guest.empty.want')}</p>
              </div>
            ) : null}
          </div>

          {/* Footer */}
          <div className="mt-12 text-center text-xs text-dark-light">
            <p className="text-sm font-semibold text-dark-light">
              {t('host.guest.footer.brand')}
            </p>
            <p className="mt-1 text-dark-light">
              {t('host.guest.footer.tagline')}
            </p>
          </div>
        </div>
      </div>

      {/* Floating reserved badge */}
      {totalReserved > 0 ? (
        <div
          className="fixed bottom-6 right-4 z-[900] flex items-center gap-2 rounded-full border-2 border-coral bg-white px-4 py-2 text-sm font-semibold text-coral shadow-lg sm:bottom-8 sm:right-8"
          role="status"
        >
          <span className={cn('h-2 w-2 rounded-full bg-success', styles.badgeDot)} />
          {t('host.guest.floating.label')}: {totalReserved}
        </div>
      ) : null}

      {/* Confirmation modal */}
      <div
        className={cn(
          'fixed inset-0 z-[950] flex items-center justify-center bg-dark/50 transition-opacity duration-300',
          !pending && 'pointer-events-none opacity-0',
        )}
        onClick={closeConfirm}
      >
        <div
          className={cn(
            'relative w-full max-w-sm rounded-3xl bg-white px-6 py-8 shadow-2xl transition-transform duration-300 sm:px-8',
            !pending && 'scale-95',
          )}
          onClick={(e) => {
            e.stopPropagation()
          }}
        >
          <div className="mx-auto mb-6 h-1 w-10 rounded-full bg-gray-light" />
          <h3 className="mb-2 text-center text-xl font-bold text-dark">
            {t('host.guest.modal.title')}
          </h3>
          <p className="mb-5 text-center text-base font-semibold text-coral">
            {pending?.gift.name}
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              confirmChoice()
            }}
          >
            <Button
              type="submit"
              size="lg"
              fullWidth
              className="mb-3"
              loading={submitting}
              disabled={submitting}
            >
              {t('host.guest.modal.confirm')}
            </Button>
            <Button
              type="button"
              onClick={closeConfirm}
              variant="outline"
              size="lg"
              fullWidth
              disabled={submitting}
            >
              {t('host.guest.modal.cancel')}
            </Button>
          </form>
        </div>
      </div>

      {/* Success overlay */}
      <div
        className={cn(
          'fixed inset-0 z-[1000] flex items-center justify-center bg-dark/40 transition-opacity duration-300',
          !success && 'pointer-events-none opacity-0',
        )}
        onClick={dismissSuccess}
      >
        <div
          className={cn(
            'relative w-full max-w-sm rounded-3xl bg-white px-6 py-12 shadow-2xl transition-transform duration-300 sm:px-8',
            !success && 'scale-95',
          )}
          onClick={(e) => {
            e.stopPropagation()
          }}
        >
          <div className="relative z-[2] max-w-sm text-center">
            <div className={cn('mb-4 text-7xl', styles.successCheck)}>✅</div>
            <h2 className="mb-2 text-3xl font-extrabold text-dark sm:text-4xl">
              {t('host.guest.success.title')}
            </h2>
            <p className="mb-1 text-base text-dark-light sm:text-lg">
              {t('host.guest.success.youChose')}{' '}
              <strong className="font-bold text-coral">{success ?? ''}</strong>
            </p>
            <p className="mb-8 text-sm text-dark-light sm:text-base">
              {t('host.guest.success.notify')}
            </p>
            <div className="mx-auto mb-8 h-0.5 w-12 rounded-full bg-gray-light" />
            <p className="mb-3.5 text-base font-semibold text-dark sm:text-lg">
              {t('host.guest.success.cta')}
            </p>
            <Button href="/" size="md" variant="coral">
              {t('host.guest.success.makeOwn')}
            </Button>
            <div className="mt-8 flex flex-col items-center gap-2 border-t border-gray-light pt-5">
              <p className="text-sm font-bold text-dark">
                {t('host.guest.success.shareTitle')}
              </p>
              <p className="text-xs text-dark-light">
                {t('host.guest.success.shareSub')}
              </p>
              <div className="mt-1 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={copyLink}
                  className="rounded-full border-2 border-gray-light px-3 py-1 text-xs font-semibold text-dark transition-colors hover:border-coral hover:text-coral"
                >
                  📋 {t('common.buttons.copy')}
                </button>
                <button
                  type="button"
                  onClick={shareLink}
                  className="rounded-full border-2 border-coral bg-coral px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-coral-dark"
                >
                  📤 {t('host.event.share')}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={dismissSuccess}
              className="absolute right-6 top-6 text-2xl text-dark-light transition-colors hover:text-dark"
            >
              ✕
            </button>
          </div>
        </div>
      </div>

      <div id="confetti-root" className="pointer-events-none fixed inset-0 z-[1099] overflow-hidden" />
    </>
  )
}

type SectionCategory = 'want' | 'nice'

interface SectionBlockProps {
  icon: string
  title: string
  tagline: string
  childCount: number
  children: React.ReactNode
  category?: SectionCategory
  hasChildren?: boolean
}

function SectionBlock({ icon, title, tagline, childCount, children, category }: SectionBlockProps) {
  const { t } = useTranslate()
  const cardCount = Array.isArray(children) ? children.length : children ? 1 : 0
  const hasChildren = cardCount > 0

  if (!hasChildren) return null

  const isWant = category === 'want'
  const isNice = category === 'nice'

  return (
    <section
      className={cn(
        'rounded-3xl p-4 shadow-card sm:p-5 border-2',
        isWant && 'border-success/50 bg-gradient-to-br from-success/10 to-success/5',
        isNice && 'border-gold/50 bg-gradient-to-br from-gold/10 to-gold/5',
        !isWant && !isNice && 'border-gray-light',
        styles.frame,
      )}
    >
      <header
        className={cn(
          'mb-4 flex flex-wrap items-center gap-y-2 rounded-2xl px-4 py-3 -mx-4 -mt-4 sm:-mx-5 sm:-mt-5',
          isWant && 'bg-gradient-to-r from-success/20 to-success/5',
          isNice && 'bg-gradient-to-r from-gold/20 to-gold/5',
          !isWant && !isNice && 'bg-gray-light/20',
          styles.accent,
        )}
      >
        <h2 className={cn('text-lg font-extrabold leading-tight tracking-tight text-dark', styles.frameTitle)}>
          <span aria-hidden="true">{icon}</span> {title}
        </h2>
        <span
          className={cn(
            'ml-2 rounded-full border px-3 py-1 text-sm font-semibold',
            childCount === 0
              ? 'border-gray-light bg-white text-dark-light'
              : isWant
                ? 'border-success/60 bg-success/20 text-dark'
                : isNice
                  ? 'border-gold/70 bg-gold/20 text-dark'
                  : 'border-gray-light bg-gray-light/30 text-dark',
            styles.pill,
          )}
        >
          {childCount === 0 ? t('host.guest.count.allReserved') : `${childCount} ${t('host.guest.count.available')}`}
        </span>
        <p className="mt-1 w-full text-sm italic text-dark-light">{tagline}</p>
      </header>
      {hasChildren ? (
        <div className={cn('grid grid-cols-1 gap-3', cardCount > 1 && 'lg:grid-cols-2')}>{children}</div>
      ) : (
        <div className={cn('rounded-2xl bg-white py-8 text-center text-sm text-dark-light', styles.empty)}>
          {t('host.guest.empty.want')}
        </div>
      )}
    </section>
  )
}

// One tone per section, matching its frame.
const CARD_TONE: Record<SectionCategory, { frame: string; badge: string; cta: string }> = {
  want: {
    frame: 'border-success/40 bg-gradient-to-br from-success/15 to-success/5 hover:border-success focus-within:ring-success',
    badge: 'bg-success/25 text-dark',
    cta: 'bg-success text-dark hover:brightness-95',
  },
  nice: {
    frame: 'border-gold/50 bg-gradient-to-br from-gold/20 to-gold/5 hover:border-gold focus-within:ring-gold',
    badge: 'bg-gold/25 text-dark',
    cta: 'bg-gold text-dark hover:brightness-95',
  },
}

interface GiftCardProps {
  gift: DetailGift
  isReserved: boolean
  pickedByMe?: boolean
  reservedLabel: string
  badge: string
  tone: SectionCategory
  onChoose: () => void
}

function GiftCard({ gift, isReserved, pickedByMe, reservedLabel, badge, tone, onChoose }: GiftCardProps) {
  const { t } = useTranslate()
  const isUnlimited = gift.unlimited
  const remaining = Math.max(0, gift.quantity - gift.reservedQuantity)
  const palette = CARD_TONE[tone]

  if (isReserved) {
    return (
      <div
        className={cn(
          'flex min-h-[100px] min-w-0 flex-col justify-between rounded-2xl border-2 border-red-soft/60 bg-red-soft/15 p-4 text-dark sm:p-5',
          styles.giftCard,
        )}
      >
        <div className="flex items-center gap-2 text-base font-bold text-dark-light line-through">
          <span aria-hidden="true">✅</span>
          <span className="min-w-0 break-words">{gift.name}</span>
        </div>
        <div className="mt-1">
          <p className="text-sm font-medium text-dark-light">
            {reservedLabel}
            {pickedByMe ? ` · ${t('host.guest.giftCard.pickedByYou')}` : ''}
          </p>
          {/* Kept once taken: whoever reserved it still has to buy it. */}
          {gift.whereToBuy ? (
            <GiftLinkPreview url={gift.whereToBuy} className="mt-1.5" />
          ) : null}
        </div>
      </div>
    )
  }

  return (
    // Frame is a div so the link can sit next to the button, not inside it.
    <div
      className={cn(
        'group relative flex min-h-[100px] min-w-0 flex-col rounded-2xl border-2 p-4 transition-all hover:shadow-lg focus-within:ring-2 sm:p-5',
        palette.frame,
        styles.giftCard,
      )}
    >
      <button
        onClick={onChoose}
        className="flex w-full min-w-0 flex-1 flex-col justify-between text-left focus-visible:outline-none"
      >
        <div className="w-full min-w-0">
          <span
            className={cn(
              'mb-2 inline-flex rounded-full px-2 py-0.5 text-xs font-bold',
              palette.badge,
              styles.badge,
            )}
          >
            {isUnlimited ? t('host.guest.giftCard.unlimited') : badge}
          </span>
          <span className="mb-3 mt-1 block break-words text-lg font-bold text-dark sm:text-xl">
            {gift.name}
          </span>
          {gift.description && (
            <p className="break-words text-sm text-dark-light">{gift.description}</p>
          )}
          {!isUnlimited && gift.quantity > 1 && (
            <p className="mt-1 text-sm font-semibold text-dark-light">
              {t('host.guest.giftCard.remaining')}: {remaining}/{gift.quantity}
            </p>
          )}
        </div>

        <span
          className={cn(
            'mt-3 inline-flex w-fit rounded-full px-4 py-2 text-sm font-semibold transition-all',
            palette.cta,
            styles.cta,
          )}
        >
          {t('host.guest.giftCard.cta')}
        </span>
      </button>

      {gift.whereToBuy ? (
        <GiftLinkPreview url={gift.whereToBuy} className="mt-2 self-start" />
      ) : null}
    </div>
  )
}

function SectionSeparator({ label }: { label: string }) {
  return (
    <div className="my-2 flex items-center gap-3 px-1" role="separator" aria-label={label}>
      <div className="h-px flex-1 border-t-2 border-dashed border-gray" />
      <span className="whitespace-nowrap rounded-full border border-gray-light bg-white px-4 py-1.5 text-sm font-semibold text-dark-light shadow-sm">
        {label}
      </span>
      <div className="h-px flex-1 border-t-2 border-dashed border-gray" />
    </div>
  )
}

interface AvoidSectionProps {
  items: DetailGift[]
  title: string
  tagline: string
}

// Like SectionBlock, but items cannot be reserved.
function AvoidSection({ items, title, tagline }: AvoidSectionProps) {
  const { t } = useTranslate()
  return (
    <section
      className={cn(
        'rounded-3xl border-2 border-red-soft/70 bg-gradient-to-br from-red-soft/15 to-red-soft/5 p-4 shadow-card sm:p-5',
        styles.frame,
      )}
    >
      <header
        className={cn(
          'mb-4 flex flex-wrap items-center gap-y-2 rounded-2xl bg-gradient-to-r from-red-soft/30 to-red-soft/5 px-4 py-3 -mx-4 -mt-4 sm:-mx-5 sm:-mt-5',
          styles.accent,
        )}
      >
        <h2 className={cn('text-lg font-extrabold leading-tight tracking-tight text-dark', styles.frameTitle)}>
          <span aria-hidden="true">⛔</span> {title}
        </h2>
        <span className="ml-2 rounded-full border border-red-soft bg-red-soft/25 px-3 py-1 text-sm font-semibold text-dark">
          {t('host.guest.count.avoidItems', {
            count: items.length,
            defaultValue: '{count, plural, one {# stavka} few {# stavke} other {# stavki}}',
          })}
        </span>
        <p className="mt-1 w-full text-sm italic text-dark-light">{tagline}</p>
      </header>
      <ul className={cn('grid grid-cols-1 gap-3', items.length > 1 && 'lg:grid-cols-2')}>
        {items.map((gift, idx) => (
          <li
            key={gift.id || idx}
            className="flex min-w-0 flex-col rounded-2xl border-2 border-red-soft/60 bg-gradient-to-br from-red-soft/20 to-red-soft/5 p-4 sm:p-5"
          >
            <span className="mb-2 inline-flex w-fit rounded-full bg-red-soft/40 px-2 py-0.5 text-xs font-bold text-dark">
              {t('host.guest.giftCard.avoidBadge', 'Izbegavati')}
            </span>
            <span className="break-words text-lg font-bold text-dark sm:text-xl">{gift.name}</span>
            {gift.description ? (
              <p className="mt-1 break-words text-sm text-dark-light">{gift.description}</p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}

function GuestSkeleton() {
  return (
    <div className="bg-bg pb-32">
      <div className="relative aspect-[1200/630] w-full overflow-hidden bg-gradient-to-br from-coral/40 via-coral/30 to-gold/30">
        <div className="absolute inset-x-0 bottom-8 mx-auto flex max-w-md flex-col items-center gap-3 px-6">
          <div className="h-12 w-12 animate-pulse rounded-full bg-white/40" />
          <div className="h-7 w-3/4 animate-pulse rounded bg-white/40" />
          <div className="h-3 w-1/2 animate-pulse rounded bg-white/30" />
        </div>
      </div>
      <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 lg:px-8">
        <div className="mt-4 rounded-[20px] border border-white/40 bg-white/75 p-6 shadow-card backdrop-blur-md md:-mt-8">
          <div className="h-4 w-3/4 animate-pulse rounded bg-gray-light" />
          <div className="mt-2 h-4 w-1/2 animate-pulse rounded bg-gray-light" />
        </div>
        <div className="mt-8 space-y-6">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="rounded-2xl border border-gray-light bg-white p-5 shadow-card">
              <div className="h-5 w-1/3 animate-pulse rounded bg-gray-light" />
              <div className="mt-3 h-4 w-2/3 animate-pulse rounded bg-gray-light" />
              <div className="mt-4 h-12 w-full animate-pulse rounded-2xl bg-gray-light/70" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
