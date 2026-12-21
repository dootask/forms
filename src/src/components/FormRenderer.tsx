import { Star } from 'lucide-react'
import { useLocale } from '#/lib/i18n'
import type { FormField } from '#/lib/types'
import { isFieldVisible } from '#/lib/validation'

interface FormRendererProps {
  title: string
  description?: string
  fields: Array<FormField>
  answers: Record<string, unknown>
  onChange: (fieldId: string, value: unknown) => void
  errors?: Record<string, string>
  disabled?: boolean
}

export function FormRenderer({
  title,
  description,
  fields,
  answers,
  onChange,
  errors = {},
  disabled = false,
}: FormRendererProps) {
  const { t } = useLocale()
  const visibleFields = fields.filter((f) => isFieldVisible(f, answers, fields))

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-block p-5 md:p-6">
        <div className="h-1.5 w-14 rounded-full bg-brand mb-4" />
        <h1 className="text-xl md:text-2xl font-semibold text-foreground leading-snug">
          {title || t('formTitlePlaceholder')}
        </h1>
        {description ? (
          <p className="mt-2 text-sm text-text-2 whitespace-pre-wrap leading-relaxed">
            {description}
          </p>
        ) : null}
      </div>

      {visibleFields.length === 0 ? (
        <div className="rounded-2xl bg-block p-8 text-center text-sm text-text-3">
          {t('noFieldsYet')}
        </div>
      ) : (
        visibleFields.map((field, index) => {
          const val = answers[field.id]
          const err = errors[field.id]

          return (
            <div
              key={field.id}
              className="rounded-2xl bg-block p-5 space-y-3"
            >
              <div>
                <div className="flex items-start gap-1.5 text-[15px] font-medium text-foreground">
                  <span className="text-text-3 text-xs font-mono mt-1">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="flex-1">
                    {field.title}
                    {field.required ? (
                      <span className="ml-1 text-danger">*</span>
                    ) : null}
                  </span>
                </div>
                {field.description ? (
                  <p className="mt-1 pl-6 text-xs text-text-2 leading-relaxed">
                    {field.description}
                  </p>
                ) : null}
              </div>

              <div className="pl-0 md:pl-6">
                {field.type === 'text' ? (
                  <input
                    type="text"
                    className="fm-input"
                    disabled={disabled}
                    placeholder={field.placeholder || ''}
                    value={String(val ?? '')}
                    onChange={(e) => onChange(field.id, e.target.value)}
                  />
                ) : null}

                {field.type === 'textarea' ? (
                  <textarea
                    className="fm-textarea"
                    disabled={disabled}
                    placeholder={field.placeholder || ''}
                    value={String(val ?? '')}
                    onChange={(e) => onChange(field.id, e.target.value)}
                  />
                ) : null}

                {field.type === 'number' ? (
                  <input
                    type="number"
                    className="fm-input"
                    disabled={disabled}
                    placeholder={field.placeholder || '0'}
                    value={val === undefined || val === null ? '' : String(val)}
                    onChange={(e) => onChange(field.id, e.target.value)}
                  />
                ) : null}

                {field.type === 'date' ? (
                  <input
                    type="date"
                    className="fm-input"
                    disabled={disabled}
                    value={String(val ?? '')}
                    onChange={(e) => onChange(field.id, e.target.value)}
                  />
                ) : null}

                {field.type === 'email' ? (
                  <input
                    type="email"
                    className="fm-input"
                    disabled={disabled}
                    placeholder={field.placeholder || 'name@example.com'}
                    value={String(val ?? '')}
                    onChange={(e) => onChange(field.id, e.target.value)}
                  />
                ) : null}

                {field.type === 'phone' ? (
                  <input
                    type="tel"
                    className="fm-input"
                    disabled={disabled}
                    placeholder={field.placeholder || '138 0000 0000'}
                    value={String(val ?? '')}
                    onChange={(e) => onChange(field.id, e.target.value)}
                  />
                ) : null}

                {field.type === 'select' ? (
                  <select
                    className="fm-input"
                    disabled={disabled}
                    value={String(val ?? '')}
                    onChange={(e) => onChange(field.id, e.target.value)}
                  >
                    <option value="">-- {field.placeholder || '请选择'} --</option>
                    {(field.options ?? []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : null}

                {field.type === 'radio' ? (
                  <div className="space-y-2">
                    {(field.options ?? []).map((opt) => {
                      const checked = val === opt
                      return (
                        <label
                          key={opt}
                          className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm transition-colors cursor-pointer ${
                            checked
                              ? 'bg-primary-soft text-primary-text font-medium'
                              : 'bg-fill text-foreground fm-hover-fill'
                          }`}
                        >
                          <input
                            type="radio"
                            name={field.id}
                            disabled={disabled}
                            checked={checked}
                            onChange={() => onChange(field.id, opt)}
                            className="accent-brand h-4 w-4"
                          />
                          <span>{opt}</span>
                        </label>
                      )
                    })}
                  </div>
                ) : null}

                {field.type === 'checkbox' ? (
                  <div className="space-y-2">
                    {(field.options ?? []).map((opt) => {
                      const arr = Array.isArray(val) ? val.map(String) : []
                      const checked = arr.includes(opt)
                      return (
                        <label
                          key={opt}
                          className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm transition-colors cursor-pointer ${
                            checked
                              ? 'bg-primary-soft text-primary-text font-medium'
                              : 'bg-fill text-foreground fm-hover-fill'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={checked}
                            onChange={() => {
                              const next = checked
                                ? arr.filter((x) => x !== opt)
                                : [...arr, opt]
                              onChange(field.id, next)
                            }}
                            className="accent-brand h-4 w-4"
                          />
                          <span>{opt}</span>
                        </label>
                      )
                    })}
                  </div>
                ) : null}

                {field.type === 'rating' ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {Array.from(
                      { length: field.ratingMax === 10 ? 10 : 5 },
                      (_, i) => i + 1,
                    ).map((score) => {
                      const current = Number(val ?? 0)
                      const active = score <= current
                      return (
                        <button
                          key={score}
                          type="button"
                          disabled={disabled}
                          onClick={() => onChange(field.id, score)}
                          className={`flex h-9 w-9 items-center justify-center rounded-xl text-sm font-medium transition-colors ${
                            active
                              ? 'bg-primary-soft text-primary-text'
                              : 'bg-fill text-text-3 fm-hover-fill'
                          }`}
                          aria-label={`${score}`}
                        >
                          {field.ratingMax === 10 ? (
                            <span>{score}</span>
                          ) : (
                            <Star
                              className="h-4.5 w-4.5"
                              fill={active ? 'currentColor' : 'none'}
                            />
                          )}
                        </button>
                      )
                    })}
                    {Number(val ?? 0) > 0 ? (
                      <span className="ml-2 text-xs font-medium text-primary-text">
                        {String(val)} / {field.ratingMax === 10 ? 10 : 5}
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {err ? (
                  <p className="mt-2 text-xs text-danger-text">{err}</p>
                ) : null}
              </div>
            </div>
          )
        })
      )}
    </div>
  )
}
