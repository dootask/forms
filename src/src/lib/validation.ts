import type { FieldCondition, FormField, FormSettings } from '#/lib/types'

export const DEFAULT_FORM_SETTINGS: FormSettings = {
  accessMode: 'public',
  anonymous: false,
  accessPassword: '',
  maxResponses: null,
  deadlineAt: null,
  limitOnePerUser: false,
  successMessage: '',
  notifyUserIds: [],
}

/**
 * 判断某道题目在当前答案下是否可见（条件显示逻辑）。
 */
export function isFieldVisible(
  field: FormField,
  answers: Record<string, unknown>,
  allFields?: Array<FormField>,
): boolean {
  const cond: FieldCondition | null | undefined = field.condition
  if (!cond || !cond.fieldId) return true

  // 防止循环或依赖已隐藏的父题
  if (allFields) {
    const parent = allFields.find((f) => f.id === cond.fieldId)
    if (!parent) return true
    if (parent.id !== field.id && parent.condition) {
      if (!isFieldVisible(parent, answers)) return false
    }
  }

  const raw = answers[cond.fieldId]
  const isEmpty =
    raw === undefined ||
    raw === null ||
    (typeof raw === 'string' && raw.trim() === '') ||
    (Array.isArray(raw) && raw.length === 0)

  // 源题尚未作答时，不触发依赖显示（含 not_equals）
  if (isEmpty) return false

  const target = cond.value ?? ''

  if (cond.operator === 'equals') {
    if (Array.isArray(raw)) return raw.map(String).includes(target)
    return String(raw) === target
  }
  if (cond.operator === 'not_equals') {
    if (Array.isArray(raw)) return !raw.map(String).includes(target)
    return String(raw) !== target
  }
  if (cond.operator === 'includes') {
    if (Array.isArray(raw)) return raw.map(String).includes(target)
    return String(raw).includes(target)
  }
  return true
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_RE = /^[+\d][\d\s\-()]{5,20}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export interface ValidationResult {
  valid: boolean
  errors: Record<string, string>
  sanitizedAnswers: Record<string, unknown>
}

/**
 * 严格校验提交答案：跳过条件隐藏题目，校验必填项与字段类型/选项合法性。
 */
export function validateSubmissionAnswers(
  fields: Array<FormField>,
  rawAnswers: Record<string, unknown>,
): ValidationResult {
  const errors: Record<string, string> = {}
  const sanitizedAnswers: Record<string, unknown> = {}

  for (const field of fields) {
    if (!isFieldVisible(field, rawAnswers, fields)) {
      continue
    }

    const val = rawAnswers[field.id]
    const isEmpty =
      val === undefined ||
      val === null ||
      (typeof val === 'string' && val.trim() === '') ||
      (Array.isArray(val) && val.length === 0)

    if (isEmpty) {
      if (field.required) {
        errors[field.id] = `「${field.title}」为必填项`
      }
      continue
    }

    switch (field.type) {
      case 'text':
      case 'textarea': {
        const str = String(val).trim()
        if (str.length > 5000) {
          errors[field.id] = `「${field.title}」内容过长（最多 5000 字）`
        } else {
          sanitizedAnswers[field.id] = str
        }
        break
      }
      case 'radio':
      case 'select': {
        const str = String(val).trim()
        if (field.options && field.options.length > 0 && !field.options.includes(str)) {
          errors[field.id] = `「${field.title}」包含无效选项`
        } else {
          sanitizedAnswers[field.id] = str
        }
        break
      }
      case 'checkbox': {
        const arr = Array.isArray(val)
          ? val.map((item) => String(item).trim()).filter(Boolean)
          : [String(val).trim()].filter(Boolean)
        if (arr.length === 0) {
          if (field.required) {
            errors[field.id] = `「${field.title}」为必填项`
          }
          break
        }
        if (field.options && field.options.length > 0) {
          const invalid = arr.find((item) => !field.options!.includes(item))
          if (invalid) {
            errors[field.id] = `「${field.title}」包含无效选项`
            break
          }
        }
        sanitizedAnswers[field.id] = Array.from(new Set(arr))
        break
      }
      case 'number': {
        const num = typeof val === 'number' ? val : Number(String(val).trim())
        if (!Number.isFinite(num)) {
          errors[field.id] = `「${field.title}」请输入有效数字`
        } else {
          sanitizedAnswers[field.id] = num
        }
        break
      }
      case 'rating': {
        const max = field.ratingMax === 10 ? 10 : 5
        const num = typeof val === 'number' ? val : Number(String(val).trim())
        if (!Number.isInteger(num) || num < 1 || num > max) {
          errors[field.id] = `「${field.title}」请选择 1 到 ${max} 之间的评分`
        } else {
          sanitizedAnswers[field.id] = num
        }
        break
      }
      case 'date': {
        const str = String(val).trim()
        if (!DATE_RE.test(str)) {
          errors[field.id] = `「${field.title}」日期格式应为 YYYY-MM-DD`
        } else {
          sanitizedAnswers[field.id] = str
        }
        break
      }
      case 'email': {
        const str = String(val).trim()
        if (!EMAIL_RE.test(str)) {
          errors[field.id] = `「${field.title}」请输入有效的邮箱地址`
        } else {
          sanitizedAnswers[field.id] = str
        }
        break
      }
      case 'phone': {
        const str = String(val).trim()
        if (!PHONE_RE.test(str)) {
          errors[field.id] = `「${field.title}」请输入有效的手机号或电话`
        } else {
          sanitizedAnswers[field.id] = str
        }
        break
      }
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitizedAnswers,
  }
}

export function normalizeSettings(input?: Partial<FormSettings> | null): FormSettings {
  const s = input ?? {}
  const accessMode =
    s.accessMode === 'internal' || s.accessMode === 'public' || s.accessMode === 'password'
      ? s.accessMode
      : 'public'
  const maxResponses =
    typeof s.maxResponses === 'number' && Number.isInteger(s.maxResponses) && s.maxResponses > 0
      ? s.maxResponses
      : null
  const deadlineAt =
    typeof s.deadlineAt === 'string' && s.deadlineAt.trim() !== ''
      ? s.deadlineAt.trim()
      : null
  const notifyUserIds = Array.isArray(s.notifyUserIds)
    ? Array.from(
        new Set(
          s.notifyUserIds
            .map((v) => Number(v))
            .filter((n) => Number.isInteger(n) && n > 0),
        ),
      )
    : []

  return {
    accessMode,
    anonymous: Boolean(s.anonymous),
    accessPassword: typeof s.accessPassword === 'string' ? s.accessPassword.trim() : '',
    maxResponses,
    deadlineAt,
    limitOnePerUser: Boolean(s.limitOnePerUser),
    successMessage: typeof s.successMessage === 'string' ? s.successMessage.trim() : '',
    notifyUserIds,
  }
}
