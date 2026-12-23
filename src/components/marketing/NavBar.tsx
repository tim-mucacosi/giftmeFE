'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useTranslate } from '@tolgee/react'
import { LanguageSwitcher } from '@/components/shared/LanguageSwitcher'
import { UserMenu } from '@/components/shared/UserMenu'
import { useCurrentUser } from '@/lib/auth/useCurrentUser'
import { RETURN_TO_PARAM, safeReturnTo, withReturnTo } from '@/lib/auth/returnTo'
import { useEventBackHref, useEventViewMode } from '@/lib/state/eventViewMode'
import { cn } from '@/lib/utils/cn'
import styles from './Navbar.module.css'

interface NavItem {
  href: string
  labelKey: string
  icon: string
}

const BASE_ITEMS: NavItem[] = [
  { href: '/', labelKey: 'nav.home', icon: '🏠' },
  { href: '/create', labelKey: 'nav.create', icon: '✨' },
  { href: '/dashboard', labelKey: 'nav.dashboard', icon: '📋' },
  // { href: '/event/svadba-marka-i-ane', labelKey: 'nav.demo', icon: '👁️' },
]


export function Navbar() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { t } = useTranslate()
  const { user, ready, logout } = useCurrentUser()
  const eventViewMode = useEventViewMode()
  const eventBackHref = useEventBackHref()

  const highlightPath =
    pathname === '/login' ? safeReturnTo(searchParams.get(RETURN_TO_PARAM)) : pathname

  // Highlight rules:
  //  - Home only on the exact "/" path.
  //  - Other items match their prefix.
  //  - Event detail pages (`/event/<id>`) and the edit wizard (`/edit`) live
  //    under "My events", so /dashboard stays selected there. "New wishlist"
  //    is only for /create.
  const isActive = (href: string) => {
    if (href === '/') return highlightPath === '/'
    if (href === '/dashboard') {
      return (
        !!highlightPath?.startsWith('/dashboard') ||
        !!highlightPath?.startsWith('/event/') ||
        !!highlightPath?.startsWith('/edit')
      )
    }
    return highlightPath?.startsWith(href)
  }

  const showLanguageSwitcher =
    eventViewMode !== 'guest' && eventViewMode !== 'viewer'

  // The guest page shows only the logo and an optional back link.
  const isGuestView = eventViewMode === 'guest'

  const mobileItems = BASE_ITEMS

  const logo = (size: 'base' | 'lg') => (
    <Link
      href="/"
      className={cn(
        'flex shrink-0 items-center gap-2 font-extrabold tracking-tight',
        size === 'lg' ? 'text-lg' : 'text-base',
      )}
    >
      <span className={styles.logoEmoji} aria-hidden="true">🎁</span>
      <span>{t('common.appName')}</span>
    </Link>
  )

  // Circular icon button on narrow screens, pill with the label from `sm` up.
  const backLink = eventBackHref ? (
    <Link
      href={eventBackHref}
      aria-label={t('host.guest.backToEvent', 'Nazad na event')}
      title={t('host.guest.backToEvent', 'Nazad na event')}
      className="group -ml-2 inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 rounded-full border border-gray-light bg-white text-sm font-semibold text-dark shadow-sm transition-all hover:border-coral/60 hover:bg-coral/5 hover:text-coral focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2 sm:w-auto sm:px-4 lg:-ml-4"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5"
      >
        <path d="M15 5l-7 7 7 7" />
      </svg>
      <span className="hidden sm:inline">{t('host.guest.backToEvent', 'Nazad na event')}</span>
    </Link>
  ) : null

  // Return to the current page after signing in; the default is the homepage.
  const loginHref = withReturnTo('/login', pathname === '/' ? null : pathname)

  return (
    <>
      {/* Mobile top bar */}
      <header className={styles.mobileTopBar} aria-label="Mobile top bar">
        {isGuestView ? (
          <>
            <div className="flex min-w-0 flex-1 items-center justify-start">{backLink}</div>
            {logo('base')}
            <div className="flex min-w-0 flex-1" aria-hidden="true" />
          </>
        ) : (
          logo('base')
        )}
        {isGuestView ? null : (
          <div className="flex items-center gap-2">
            {showLanguageSwitcher ? <LanguageSwitcher /> : null}
            {!ready ? (
              <div className="h-9 w-20 animate-pulse rounded-pill bg-gray-light" />
            ) : user ? (
              <UserMenu user={user} onLogout={logout} />
            ) : (
              // Same spot as the avatar when signed in.
              <Link
                href={loginHref}
                className="inline-flex min-h-[36px] shrink-0 items-center rounded-pill border-2 border-coral/30 bg-coral/10 px-4 text-sm font-semibold text-coral transition-colors hover:border-coral hover:bg-coral/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2"
              >
                {t('nav.login')}
              </Link>
            )}
          </div>
        )}
      </header>

      {/* Desktop top nav */}
      <header className={styles.topNav} aria-label="Primary navigation">
        {/* Full width so the back link sits at the left edge. */}
        <div
          className={cn(
            'mx-auto flex w-full items-center justify-between gap-6 px-6 py-4 lg:px-8',
            !isGuestView && 'max-w-container',
          )}
        >
          {isGuestView ? (
            <>
              <div className="flex min-w-0 flex-1 items-center justify-start">{backLink}</div>
              {logo('lg')}
              <div className="flex min-w-0 flex-1" aria-hidden="true" />
            </>
          ) : (
            logo('lg')
          )}
          {isGuestView ? null : (
            <nav className="hidden items-center gap-1 lg:flex">
              {BASE_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  className={cn(
                    'rounded-full px-4 py-2 text-sm font-semibold transition-colors',
                    isActive(item.href) ? 'bg-coral/10 text-coral' : 'text-dark hover:bg-gray-light/60',
                  )}
                >
                  {t(item.labelKey)}
                </Link>
              ))}
            </nav>
          )}
          {isGuestView ? null : (
            <div className="flex items-center gap-2">
              {showLanguageSwitcher ? <LanguageSwitcher /> : null}
              {!ready ? (
                <div className="hidden h-9 w-[120px] animate-pulse rounded-full bg-gray-light lg:block" />
              ) : user ? (
                <UserMenu user={user} onLogout={logout} />
              ) : (
                <>
                  <Link
                    href={loginHref}
                    className="hidden rounded-full px-4 py-2 text-sm font-semibold text-dark transition-colors hover:text-coral lg:inline-flex"
                  >
                    {t('nav.login')}
                  </Link>
                  <Link
                    href={withReturnTo('/register', pathname === '/' ? null : pathname)}
                    className="hidden rounded-full bg-dark px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-dark-light lg:inline-flex"
                  >
                    {t('auth.register.signUp')}
                  </Link>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Mobile bottom nav */}
      {isGuestView ? null : (
        <nav className={styles.bottomNav} aria-label="Primary navigation">
          <ul
            className={styles.bottomList}
            style={{ gridTemplateColumns: `repeat(${mobileItems.length}, 1fr)` }}
          >
            {mobileItems.map((item) => {
              const active = isActive(item.href)
              return (
                <li key={item.href + item.labelKey} className={styles.bottomItem}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    className={cn(styles.bottomLink, active && styles.bottomLinkActive)}
                  >
                    {active ? <span className={styles.activeIndicator} aria-hidden="true" /> : null}
                    <span className={styles.bottomIcon} aria-hidden="true">{item.icon}</span>
                    <span className={styles.bottomLabel}>{t(item.labelKey)}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      )}
    </>
  )
}
