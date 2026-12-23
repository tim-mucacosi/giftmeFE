'use client'

import { useTranslate } from '@tolgee/react'
import { Button } from '@/components/shared/Button'
import { useCurrentUser } from '@/lib/auth/useCurrentUser'
import { trackEvent } from '@/lib/analytics/track'
import styles from './HeroBanner.module.css'

export function HeroBanner() {
  const { t } = useTranslate()
  const { user } = useCurrentUser()
  const firstName = user?.name?.trim().split(/\s+/)[0]

  return (
    <section className={styles.hero}>
      <div className={styles.glow1} aria-hidden="true" />
      <div className={styles.glow2} aria-hidden="true" />
      <div className="mx-auto w-full max-w-container px-4 sm:px-6 lg:flex lg:items-center lg:gap-16 lg:px-8">
        <div className={styles.content}>
          {user ? (
            <p className="mb-3 text-lg font-semibold text-dark">
              {firstName
                ? t('landing.hero.greeting', { name: firstName, defaultValue: 'Zdravo, {name}! 👋' })
                : t('landing.hero.greetingNoName', 'Zdravo! 👋')}
            </p>
          ) : null}
          <h1 className={styles.headline}>{t('landing.hero.headline')}</h1>
          <p className={styles.subheadline}>{t('landing.hero.subheadline')}</p>
          <div className={styles.ctaWrap}>
            <Button
              href="/create"
              size="lg"
              fullWidth
              className="sm:w-auto"
              onClick={() => trackEvent('cta_click', { location: 'hero_banner' })}
            >
              {t('landing.hero.cta')}
            </Button>
            {user ? (
              <Button href="/dashboard" size="lg" variant="outline" fullWidth className="sm:w-auto">
                {t('nav.dashboard')}
              </Button>
            ) : null}
          </div>
          {user ? null : <p className={styles.note}>{t('landing.hero.note')}</p>}
        </div>
        <div className={styles.visual} aria-hidden="true">
          <div className={styles.phone}>
            <div className={styles.phoneScreen}>
              <div className={styles.phoneHeader}>
                <span>🎁</span>
                <span className={styles.phoneTitle}>{t('common.appName')}</span>
              </div>
              <div className={styles.phoneCardWant}>
                <div className={styles.phoneDot} />
                <div className={styles.phoneBars}>
                  <div className={styles.phoneBar} style={{ width: '70%' }} />
                  <div className={styles.phoneBar} style={{ width: '45%' }} />
                </div>
              </div>
              <div className={styles.phoneCardNice}>
                <div className={styles.phoneDotGold} />
                <div className={styles.phoneBars}>
                  <div className={styles.phoneBar} style={{ width: '60%' }} />
                  <div className={styles.phoneBar} style={{ width: '40%' }} />
                </div>
              </div>
              <div className={styles.phoneCTA}>✓ {t('landing.hero.reserved')}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
