'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslate } from '@tolgee/react'
import { Button } from '@/components/shared/Button'
import { Input } from '@/components/shared/Input'
import { PasswordInput } from '@/components/shared/PasswordInput'
import { useToast } from '@/components/shared/Toast'
import { GoogleAuthButton } from '@/components/shared/GoogleAuthButton'
import { loginSchema, type LoginSchema } from '@/lib/validations/authSchema'
import { loginUser } from '@/lib/api/auth'
import { saveSession } from '@/lib/auth/session'
import { RETURN_TO_PARAM, safeReturnTo, withReturnTo } from '@/lib/auth/returnTo'
import { AuthError } from '@/types/auth'
import { trackEvent } from '@/lib/analytics/track'

export default function LoginPage() {
  const { t } = useTranslate()
  const router = useRouter()
  const searchParams = useSearchParams()
  const next = safeReturnTo(searchParams.get(RETURN_TO_PARAM))
  const toast = useToast()
  const [formError, setFormError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginSchema>({
    resolver: zodResolver(loginSchema),
    mode: 'onBlur',
    defaultValues: { email: '', password: '' },
  })

  const onSubmit = async (values: LoginSchema) => {
    setFormError(null)
    try {
      const response = await loginUser({
        email: values.email.trim(),
        password: values.password,
      })
      saveSession(response)
      trackEvent('login', { method: 'email' })
      toast.success(t('host.login.successToast'));
      router.push(next)
      router.refresh()
    } catch (err) {
      if (err instanceof AuthError) {
        if (err.fieldErrors) {
          for (const [field, message] of Object.entries(err.fieldErrors)) {
            if (field === 'email' || field === 'password') {
              setError(field, { type: 'server', message })
            }
          }
        }
        if (err.status === 401 || err.status === 400) {
          setFormError(t('auth.errors.invalidCredentials'))
          return
        }
        if (err.code === 'NETWORK') {
          setFormError(t('auth.errors.network'))
          return
        }
        setFormError(err.message || t('common.errors.generic'))
        return
      }
      setFormError(t('common.errors.generic'))
    }
  }

  return (
    <div className="flex min-h-[80vh] items-center justify-center px-4 py-12">
      <div className="w-full max-w-[420px] rounded-3xl bg-white p-7 shadow-card sm:p-8">
        <div className="mb-6 text-center">
          <div className="mb-2 text-4xl" aria-hidden="true">
            🎁
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-dark">
            {t('host.login.title')}
          </h1>
          <p className="mt-2 text-sm text-dark-light">{t('host.login.subtitle')}</p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          <GoogleAuthButton mode="login" next={next} onError={(msg) => setFormError(msg)} />

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-gray-light" />
            <span className="text-xs font-medium text-dark-light">{t('auth.google.orDivider')}</span>
            <div className="h-px flex-1 bg-gray-light" />
          </div>

          <Input
            type="email"
            label={t('host.login.emailLabel')}
            placeholder={t('host.login.emailPlaceholder')}
            autoComplete="email"
            inputMode="email"
            aria-invalid={!!errors.email}
            error={errors.email?.message ? t(errors.email.message) : undefined}
            {...register('email')}
          />

          <PasswordInput
            id="login-password"
            label={t('host.login.passwordLabel')}
            labelAside={
              <Link
                href="/forgot-password"
                className="text-sm font-semibold text-coral hover:text-coral-dark"
              >
                {t('host.login.forgotPassword')}
              </Link>
            }
            placeholder={t('host.login.passwordPlaceholder')}
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            error={errors.password?.message ? t(errors.password.message) : undefined}
            {...register('password')}
          />

          {formError ? (
            <div
              role="alert"
              className="rounded-xl border border-coral/40 bg-coral/10 px-3 py-2 text-sm font-medium text-coral"
            >
              {formError}
            </div>
          ) : null}

          <Button type="submit" fullWidth loading={isSubmitting} disabled={isSubmitting}>
            {t('host.login.submit')}
          </Button>
        </form>

        <div className="mt-6 border-t border-gray-light pt-5 text-center text-sm text-dark-light">
          {t('auth.register.noAccount')}{' '}
          <Link
            href={withReturnTo('/register', next)}
            className="font-semibold text-coral hover:text-coral-dark"
          >
            {t('auth.register.signUp')}
          </Link>
        </div>

        <div className="mt-4 text-center">
          <Link href="/" className="text-sm font-semibold text-dark-light hover:text-coral">
            ← {t('host.login.backToHome')}
          </Link>
        </div>
      </div>
    </div>
  )
}
