import { useEffect, useState } from 'react'
import { Check, Copy, ExternalLink, Globe, Lock, Shield, X } from 'lucide-react'
import QRCode from 'qrcode'
import { useBackLayer } from '#/lib/back-intercept'
import { copyToClipboard, showToast } from '#/lib/dootask'
import { useLocale } from '#/lib/i18n'
import type { FormDTO } from '#/lib/types'

interface ShareModalProps {
  form: FormDTO | null
  onClose: () => void
  onPublish?: (form: FormDTO) => Promise<void>
}

export function ShareModal({ form, onClose, onPublish }: ShareModalProps) {
  const { t } = useLocale()
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [copied, setCopied] = useState(false)
  const [publishing, setPublishing] = useState(false)

  useBackLayer(Boolean(form), onClose)

  const shareUrl =
    form && typeof window !== 'undefined'
      ? `${window.location.origin}/apps/forms/f/${form.shareToken}`
      : ''

  useEffect(() => {
    if (!shareUrl) {
      setQrDataUrl('')
      return
    }
    let cancelled = false
    QRCode.toDataURL(shareUrl, {
      width: 220,
      margin: 2,
      color: {
        dark: '#1f2329',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url)
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('')
      })
    return () => {
      cancelled = true
    }
  }, [shareUrl])

  if (!form) return null

  const handleCopy = async () => {
    const ok = await copyToClipboard(shareUrl)
    if (ok) {
      setCopied(true)
      await showToast('success', t('copied'))
      setTimeout(() => setCopied(false), 1800)
    }
  }

  const handlePublishNow = async () => {
    if (!onPublish) return
    setPublishing(true)
    try {
      await onPublish(form)
    } finally {
      setPublishing(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-mask p-4"
      style={{
        paddingTop: 'calc(16px + var(--overlay-top))',
        paddingBottom: 'calc(16px + var(--safe-area-bottom))',
      }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[calc(100dvh-2rem-var(--overlay-top)-var(--safe-area-bottom))] overflow-y-auto rounded-2xl bg-overlay p-5 shadow-[var(--overlay-shadow)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-separator">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-fill text-text-2 fm-hover-fill"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
            <h2 className="text-base font-semibold truncate">{t('shareTitle')}</h2>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-fill px-2.5 py-1 text-xs text-text-2 shrink-0">
            {form.settings.accessMode === 'public' ? (
              <>
                <Globe className="h-3.5 w-3.5 text-primary-text" />
                {t('accessPublic')}
              </>
            ) : form.settings.accessMode === 'password' ? (
              <>
                <Lock className="h-3.5 w-3.5 text-warning-text" />
                {t('accessPassword')}
              </>
            ) : (
              <>
                <Shield className="h-3.5 w-3.5 text-info-text" />
                {t('accessInternal')}
              </>
            )}
          </span>
        </div>

        <div className="mt-4 space-y-4">
          {form.status !== 'published' ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-warning-soft px-3.5 py-2.5 text-xs text-warning-text">
              <span>{t('notPublishedHint')}</span>
              {onPublish ? (
                <button
                  type="button"
                  disabled={publishing}
                  onClick={handlePublishNow}
                  className="shrink-0 rounded-lg bg-brand px-2.5 py-1 text-xs font-medium text-white fm-hover-primary"
                >
                  {t('publishNow')}
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-text-2">
              {t('shareLinkLabel')}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="fm-input flex-1 text-xs font-mono"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex h-10 md:h-9 items-center gap-1.5 rounded-xl md:rounded-lg bg-brand px-3.5 text-xs font-medium text-white shrink-0 fm-hover-primary"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? t('copied') : t('copyLink')}
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-2xl bg-block-2 p-5">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Form QR Code"
                className="h-44 w-44 rounded-xl bg-white p-2"
              />
            ) : (
              <div className="h-44 w-44 rounded-xl bg-fill flex items-center justify-center text-xs text-text-3">
                QR
              </div>
            )}
            <p className="mt-2.5 text-xs text-text-2">{t('qrHint')}</p>
          </div>

          <div className="flex items-center justify-end gap-2">
            <a
              href={shareUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-fill-button px-3.5 text-xs font-medium text-foreground fm-hover-fill"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t('openInNewTab')}
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
