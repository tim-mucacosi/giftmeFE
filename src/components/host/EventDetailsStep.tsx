'use client'

import { useMemo, useRef, useState } from 'react'
import { useTranslate } from '@tolgee/react'
import { Input } from '@/components/shared/Input'
import { DatePicker } from '@/components/shared/DatePicker'
import { Textarea } from '@/components/shared/Textarea'
import { Button } from '@/components/shared/Button'
import { ImageCropModal } from './ImageCropModal'
import { ACCEPTED_IMAGE_TYPES, COVER_PRESETS, isCoverPreset, validateImageFile } from '@/lib/utils/imageUpload'
import { todayIsoDate } from '@/lib/validations/eventSchema'
import { cn } from '@/lib/utils/cn'
import { toMediaPath } from '@/lib/utils/cloudinaryUrl'
import type { EventType, EventGender } from '@/types/event'

export interface EventDetailsData {
  type: EventType
  gender?: EventGender
  name: string
  date: string
  message: string
  backgroundImageUrl?: string
  /** An invitation is attached, either stored or newly picked. */
  hasInvitation?: boolean
  /** Blob URL of a newly picked invitation, or the server preview when editing. */
  invitationPreviewUrl?: string
}

const TYPES: { key: EventType; icon: string }[] = [
  { key: 'wedding', icon: '💍' },
  { key: 'birthday', icon: '🎂' },
  { key: 'baptism', icon: '👶' },
  { key: 'baby_shower', icon: '🍼' },
  { key: 'anniversary', icon: '💞' },
  { key: 'house_warming', icon: '🏡' },
  { key: 'graduation', icon: '🎓' },
  { key: 'patrons_day', icon: '🕯️' },
  { key: 'other', icon: '✨' },
]

interface Props {
  value: EventDetailsData
  onChange: (v: EventDetailsData) => void
  onImageFileChange?: (file: File | undefined) => void
  /** Called with the picked file, or undefined when the host removes it. */
  onInvitationFileChange?: (file: File | undefined) => void
  onNext: () => void
  errors?: Partial<Record<keyof EventDetailsData, string>>
}

export function EventDetailsStep({
  value,
  onChange,
  onImageFileChange,
  onInvitationFileChange,
  onNext,
  errors,
}: Props) {
  const { t } = useTranslate()
  const [imageError, setImageError] = useState<string | null>(null)
  const [invitationError, setInvitationError] = useState<string | null>(null)
  // Show the placeholder if the preview fails to load.
  const [failedPreview, setFailedPreview] = useState<string | null>(null)
  const invitationInputRef = useRef<HTMLInputElement>(null)
  // Object URL of a just-picked file, pending crop confirmation.
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const hasCustomImage = !!value.backgroundImageUrl && !isCoverPreset(value.backgroundImageUrl)
  // Picker floor; manual entry and restored state are re-checked on submit.
  const minDate = useMemo(() => todayIsoDate(), [])

  const closeCrop = () => {
    if (cropSrc) URL.revokeObjectURL(cropSrc)
    setCropSrc(null)
    // Allows re picking the same file (browsers dont fire onChange again
    // for an unchanged selection unless the input is cleared first).
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight text-dark sm:text-3xl">
          {t('host.create.step1.title')}
        </h2>
      </div>

      <div className="flex flex-col gap-3">
        <label className="text-sm font-semibold text-dark">
          {t('host.create.step1.typeLabel')}
        </label>
        <div className="flex flex-wrap gap-2">
          {TYPES.map((tp) => (
            <button
              key={tp.key}
              type="button"
              onClick={() => onChange({ ...value, type: tp.key })}
              className={cn(
                'inline-flex min-h-[44px] items-center gap-2 rounded-full border-2 px-4 py-2 text-sm font-semibold transition-all',
                value.type === tp.key
                  ? 'border-coral bg-coral text-white shadow-cta'
                  : 'border-gray-light bg-white text-dark hover:border-coral hover:text-coral',
              )}
            >
              <span aria-hidden="true">{tp.icon}</span>
              {t(`host.create.step1.types.${tp.key}`)}
            </button>
          ))}
        </div>
      </div>

      <Input
        label={t('host.create.step1.nameLabel')}
        placeholder={t('host.create.step1.namePlaceholder')}
        value={value.name}
        onChange={(e) => onChange({ ...value, name: e.target.value })}
        error={errors?.name}
      />

      <DatePicker
        label={t('host.create.step1.dateLabel')}
        min={minDate}
        value={value.date}
        onChange={(iso) => onChange({ ...value, date: iso })}
        error={errors?.date}
      />

      <Textarea
        label={t('host.create.step1.messageLabel')}
        placeholder={t('host.create.step1.messagePlaceholder')}
        value={value.message}
        onChange={(e) => onChange({ ...value, message: e.target.value })}
        rows={4}
      />

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-dark">{t('host.create.step1.imageLabel')}</span>
          <p className="text-sm text-dark-light">
            {t('host.create.step1.imageHelp', 'Izaberi jednu od ponuđenih ili otpremi svoju fotografiju.')}
          </p>
        </div>

        {/* Presets and the upload tile */}
        <div className="grid grid-cols-4 gap-2 sm:gap-3" role="group" aria-label={t('host.create.step1.presetsLabel')}>
          {COVER_PRESETS.map((preset) => {
            const selected = value.backgroundImageUrl === preset.url
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  onChange({ ...value, backgroundImageUrl: preset.url })
                  onImageFileChange?.(undefined)
                  setImageError(null)
                }}
                className={cn(
                  'relative h-20 overflow-hidden rounded-xl border-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2 sm:h-24',
                  selected ? 'border-coral shadow-cta' : 'border-gray-light hover:border-coral/60',
                )}
              >
                {/* Static bundled asset; next/image adds no value here. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={preset.url}
                  alt={t(`host.create.step1.presets.${preset.id}`)}
                  className="h-full w-full object-cover"
                />
                {selected ? <SelectedMark /> : null}
              </button>
            )
          })}

          <label
            htmlFor="bg-image"
            className={cn(
              'relative flex h-20 cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border-2 px-1 text-center transition-all focus-within:ring-2 focus-within:ring-coral focus-within:ring-offset-2 sm:h-24',
              hasCustomImage
                ? 'border-coral shadow-cta'
                : 'border-dashed border-dark-light/50 bg-white text-dark hover:border-coral hover:bg-coral/5 hover:text-coral',
            )}
          >
            {hasCustomImage ? (
              <>
                {/* Local blob/data-URL preview; next/image cannot optimize these. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={toMediaPath(value.backgroundImageUrl)} alt="" className="absolute inset-0 h-full w-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-dark/70 py-1 text-xs font-semibold text-white sm:text-sm">
                  {t('host.create.step1.imageChange', 'Promeni')}
                </span>
                <SelectedMark />
              </>
            ) : (
              <>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-6 w-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <path d="M17 8l-5-5-5 5" />
                  <path d="M12 3v12" />
                </svg>
                <span className="text-xs font-semibold leading-tight sm:text-sm">
                  {t('host.create.step1.imageUpload', 'Otpremi sliku')}
                </span>
              </>
            )}
            <input
              id="bg-image"
              ref={fileInputRef}
              type="file"
              // validateImageFile checks again after picking.
              accept={ACCEPTED_IMAGE_TYPES.join(',')}
              aria-label={t('host.create.step1.imageUpload', 'Otpremi sliku')}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (!file) return
                const problem = validateImageFile(file)
                if (problem) {
                  setImageError(
                    problem === 'type'
                      ? t('host.create.step1.imageErrorType')
                      : t('host.create.step1.imageErrorSize'),
                  )
                  e.target.value = ''
                  return
                }
                setImageError(null)
                // The file is only accepted after the crop is confirmed.
                setCropSrc(URL.createObjectURL(file))
              }}
            />
          </label>
        </div>

        {imageError ? (
          <p className="text-sm font-medium text-coral" role="alert">
            {imageError}
          </p>
        ) : null}

        {value.backgroundImageUrl ? (
          <figure className="flex flex-col gap-2">
            {/* Same ratio as the guest page cover. */}
            <div className="aspect-[1200/630] w-full overflow-hidden rounded-xl border-2 border-gray-light bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={toMediaPath(value.backgroundImageUrl)}
                alt={t('host.create.step1.imagePreviewAlt', 'Pregled naslovne fotografije')}
                className="h-full w-full object-cover"
              />
            </div>
            <figcaption className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-dark-light">
                {t('host.create.step1.imagePreviewCaption', 'Ovako će naslovna fotografija izgledati gostima.')}
              </span>
              <button
                type="button"
                onClick={() => {
                  onChange({ ...value, backgroundImageUrl: undefined })
                  onImageFileChange?.(undefined)
                  setImageError(null)
                }}
                className={SMALL_ACTION}
              >
                🗑 {t('host.create.step1.imageRemove')}
              </button>
            </figcaption>
          </figure>
        ) : null}
      </div>

      {/* Invitation card */}
      <div className="flex flex-col gap-2">
        <label className="text-sm font-semibold text-dark" htmlFor="invitation-image">
          {t('host.create.step1.invitationLabel', 'Pozivnica (opciono)')}
        </label>
        <p className="text-sm text-dark-light">
          {t(
            'host.create.step1.invitationHelp',
            'Gosti će moći da preuzmu pozivnicu sa strane za goste.',
          )}
        </p>

        <label
          htmlFor="invitation-image"
          className="relative flex min-h-[160px] cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-dark-light/50 bg-white p-2 transition-colors hover:border-coral hover:bg-coral/5"
        >
          {value.invitationPreviewUrl && value.invitationPreviewUrl !== failedPreview ? (
            // next/image cannot optimize blob or signed URLs.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={toMediaPath(value.invitationPreviewUrl)}
              alt={t('host.create.step1.invitationLabel', 'Pozivnica (opciono)')}
              className="max-h-[480px] w-auto max-w-full rounded-lg object-contain"
              onError={() => {
                setFailedPreview(value.invitationPreviewUrl ?? null)
                setInvitationError(
                  t('host.create.step1.invitationLoadFailed', 'Pozivnicu nije moguće prikazati.'),
                )
              }}
            />
          ) : (
            <div className="flex w-full flex-col items-center justify-center gap-2 p-6 text-center">
              <span className="text-3xl" aria-hidden="true">
                💌
              </span>
              <span className="text-sm font-semibold text-dark-light">
                {value.hasInvitation
                  ? t('host.create.step1.invitationStored', 'Pozivnica je dodata.')
                  : t('host.create.step1.invitationHint', 'Klikni da dodaš sliku pozivnice')}
              </span>
            </div>
          )}
          <input
            id="invitation-image"
            ref={invitationInputRef}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES.join(',')}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (!file) return
              const problem = validateImageFile(file)
              if (problem) {
                setInvitationError(
                  problem === 'type'
                    ? t('host.create.step1.imageErrorType')
                    : t('host.create.step1.imageErrorSize'),
                )
                e.target.value = ''
                return
              }
              setInvitationError(null)
              onInvitationFileChange?.(file)
              // Lets the same file be picked again after a remove.
              e.target.value = ''
            }}
          />
        </label>

        {invitationError ? (
          <p className="text-sm font-medium text-coral" role="alert">
            {invitationError}
          </p>
        ) : null}

        {value.hasInvitation ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => invitationInputRef.current?.click()}
              className={SMALL_ACTION}
            >
              🔄 {t('host.create.step1.invitationReplace', 'Zameni pozivnicu')}
            </button>
            <button
              type="button"
              onClick={() => {
                onInvitationFileChange?.(undefined)
                setInvitationError(null)
              }}
              className={SMALL_ACTION}
            >
              🗑 {t('host.create.step1.invitationRemove', 'Ukloni pozivnicu')}
            </button>
          </div>
        ) : null}
      </div>

      <div className="flex justify-end">
        <Button onClick={onNext} size="md" fullWidth className="sm:w-auto">
          {t('common.buttons.next')} →
        </Button>
      </div>

      {cropSrc ? (
        <ImageCropModal
          imageSrc={cropSrc}
          onCancel={closeCrop}
          onApply={(file, previewUrl) => {
            closeCrop()
            onChange({ ...value, backgroundImageUrl: previewUrl })
            onImageFileChange?.(file)
          }}
        />
      ) : null}
    </div>
  )
}

const SMALL_ACTION =
  'inline-flex min-h-[40px] items-center gap-1.5 rounded-full border-2 border-gray-light bg-white px-4 py-1.5 text-sm font-semibold text-dark transition-colors hover:border-coral hover:text-coral focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral'

function SelectedMark() {
  return (
    <span
      className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-coral text-sm font-bold text-white shadow"
      aria-hidden="true"
    >
      ✓
    </span>
  )
}
