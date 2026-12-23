'use client'

import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { useTranslate } from '@tolgee/react'
import { cn } from '@/lib/utils/cn'

export interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: string
  /** Rendered on the label row, e.g. a "forgot password" link. */
  labelAside?: ReactNode
  error?: string
  hint?: string
  containerClassName?: string
}

/** Password field with its own show/hide toggle. Hidden by default. */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput(
  { label, labelAside, error, hint, containerClassName, className, id, ...rest },
  ref,
) {
  const { t } = useTranslate()
  const generatedId = useId()
  const inputId = id ?? generatedId
  const hintId = `${inputId}-hint`
  const [visible, setVisible] = useState(false)
  const toggleLabel = visible ? t('auth.register.hidePassword') : t('auth.register.showPassword')

  return (
    <div className={cn('flex flex-col gap-1.5', containerClassName)}>
      {label ? (
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={inputId} className="text-sm font-semibold text-dark">
            {label}
          </label>
          {labelAside}
        </div>
      ) : null}
      <div className="relative">
        <input
          id={inputId}
          ref={ref}
          type={visible ? 'text' : 'password'}
          aria-describedby={hint && !error ? hintId : undefined}
          className={cn(
            'h-12 min-h-[48px] w-full rounded-xl border-2 border-gray-light bg-white pl-4 pr-14 text-base text-dark',
            'transition-colors duration-200 placeholder:text-gray',
            'focus:border-coral focus:outline-none',
            error && 'border-coral',
            className,
          )}
          {...rest}
        />
        <button
          type="button"
          // Keeps focus (and the caret) in the field while toggling.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setVisible((v) => !v)}
          aria-label={toggleLabel}
          aria-pressed={visible}
          aria-controls={inputId}
          title={toggleLabel}
          className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-dark-light transition-colors hover:bg-gray-light/60 hover:text-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {visible ? (
              <>
                <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                <path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                <path d="M2 2l20 20" />
              </>
            ) : (
              <>
                <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </>
            )}
          </svg>
        </button>
      </div>
      {hint && !error ? (
        <p id={hintId} className="text-xs text-dark-light">
          {hint}
        </p>
      ) : null}
      {error ? <p className="text-sm font-medium text-coral-ink">{error}</p> : null}
    </div>
  )
})
