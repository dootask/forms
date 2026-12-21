import type {
  FieldCondition,
  FormField,
  FormSettings,
  UploadedFileRef,
} from '#/lib/types'

export const OTHER_OPTION_PREFIX = '__other__:'

export function isOtherOptionValue(v: unknown): v is string {
  return typeof v === 'string' && v.startsWith(OTHER_OPTION_PREFIX)
}

export function makeOtherOptionValue(text: string): string {
  return `${OTHER_OPTION_PREFIX}${text}`
}

export function extractOtherOptionText(v: string): string {
  return v.startsWith(OTHER_OPTION_PREFIX)
    ? v.slice(OTHER_OPTION_PREFIX.length)
    : v
}

export function formatOptionDisplay(v: string): string {
  if (isOtherOptionValue(v)) {
    const txt = extractOtherOptionText(v).trim()
    return txt ? `其他：${txt}` : '其他'
  }
  return v
}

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
    if (!parent || parent.type === 'section') return true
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
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/
const MAX_SIGNATURE_DATA_URL_LEN = 2 * 1024 * 1024

export interface ValidationResult {
  valid: boolean
  errors: Record<string, string>
  sanitizedAnswers: Record<string, unknown>
}

function sanitizeUploadedFiles(
  val: unknown,
  expectedKind: 'image' | 'file',
  maxFiles: number,
): Array<UploadedFileRef> | null {
  if (!Array.isArray(val)) return null
  if (val.length > maxFiles) return null
  const out: Array<UploadedFileRef> = []
  for (const item of val) {
    if (!item || typeof item !== 'object') return null
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id.trim() : ''
    const name = typeof rec.name === 'string' ? rec.name.trim() : ''
    const url = typeof rec.url === 'string' ? rec.url.trim() : ''
    const mimeType =
      typeof rec.mimeType === 'string' ? rec.mimeType.trim() : 'application/octet-stream'
    const size = Number(rec.size)
    if (!id || !name || !url || !Number.isFinite(size) || size < 0) return null
    out.push({
      id,
      name,
      size,
      mimeType,
      url,
      kind: expectedKind,
    })
  }
  return out
}

/**
 * 严格校验提交答案：跳过分节说明题与条件隐藏题目，校验必填项与字段类型/选项合法性。
 */
export function validateSubmissionAnswers(
  fields: Array<FormField>,
  rawAnswers: Record<string, unknown>,
): ValidationResult {
  const errors: Record<string, string> = {}
  const sanitizedAnswers: Record<string, unknown> = {}

  for (const field of fields) {
    // 分节标题/说明文案纯展示，不收集答案、不参与校验
    if (field.type === 'section') {
      continue
    }

    if (!isFieldVisible(field, rawAnswers, fields)) {
      continue
    }

    const val = rawAnswers[field.id]

    // 条款同意/确认勾选单独处理布尔语义
    if (field.type === 'consent') {
      const agreed = val === true || val === 'true' || val === 1
      if (field.required && !agreed) {
        errors[field.id] = `请勾选同意「${field.consentText || field.title}」`
      } else {
        sanitizedAnswers[field.id] = agreed
      }
      continue
    }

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
      case 'radio': {
        const str = String(val).trim()
        if (isOtherOptionValue(str)) {
          if (!field.allowOther) {
            errors[field.id] = `「${field.title}」未开启其他补充项`
            break
          }
          const otherText = extractOtherOptionText(str).trim()
          if (!otherText) {
            errors[field.id] = `「${field.title}」选择「其他」时请填写具体内容`
            break
          }
          if (otherText.length > 500) {
            errors[field.id] = `「${field.title}」其他补充内容过长`
            break
          }
          sanitizedAnswers[field.id] = makeOtherOptionValue(otherText)
        } else if (field.options && field.options.length > 0 && !field.options.includes(str)) {
          errors[field.id] = `「${field.title}」包含无效选项`
        } else {
          sanitizedAnswers[field.id] = str
        }
        break
      }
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
        const cleaned: Array<string> = []
        let failed = false
        for (const item of arr) {
          if (isOtherOptionValue(item)) {
            if (!field.allowOther) {
              errors[field.id] = `「${field.title}」未开启其他补充项`
              failed = true
              break
            }
            const otherText = extractOtherOptionText(item).trim()
            if (!otherText) {
              errors[field.id] = `「${field.title}」勾选「其他」时请填写具体内容`
              failed = true
              break
            }
            cleaned.push(makeOtherOptionValue(otherText.slice(0, 500)))
          } else if (
            field.options &&
            field.options.length > 0 &&
            !field.options.includes(item)
          ) {
            errors[field.id] = `「${field.title}」包含无效选项`
            failed = true
            break
          } else {
            cleaned.push(item)
          }
        }
        if (!failed) {
          sanitizedAnswers[field.id] = Array.from(new Set(cleaned))
        }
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
      case 'datetime': {
        const str = String(val).trim()
        if (!DATETIME_RE.test(str)) {
          errors[field.id] = `「${field.title}」日期时间格式应为 YYYY-MM-DD HH:mm`
        } else {
          sanitizedAnswers[field.id] = str.replace(' ', 'T').slice(0, 16)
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
      case 'url': {
        const str = String(val).trim()
        try {
          const parsed = new URL(str)
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            errors[field.id] = `「${field.title}」仅支持 http:// 或 https:// 网址`
          } else {
            sanitizedAnswers[field.id] = str
          }
        } catch {
          errors[field.id] = `「${field.title}」请输入以 http:// 或 https:// 开头的有效网址`
        }
        break
      }
      case 'image': {
        const max = Math.min(9, Math.max(1, field.maxFiles ?? 5))
        const files = sanitizeUploadedFiles(val, 'image', max)
        if (!files) {
          errors[field.id] = `「${field.title}」图片列表格式无效或超出最多 ${max} 张上限`
        } else if (files.length === 0 && field.required) {
          errors[field.id] = `「${field.title}」请至少上传 1 张图片`
        } else if (files.length > 0) {
          sanitizedAnswers[field.id] = files
        }
        break
      }
      case 'file': {
        const max = Math.min(10, Math.max(1, field.maxFiles ?? 3))
        const files = sanitizeUploadedFiles(val, 'file', max)
        if (!files) {
          errors[field.id] = `「${field.title}」附件列表格式无效或超出最多 ${max} 个上限`
        } else if (files.length === 0 && field.required) {
          errors[field.id] = `「${field.title}」请至少上传 1 个文件`
        } else if (files.length > 0) {
          sanitizedAnswers[field.id] = files
        }
        break
      }
      case 'signature': {
        const str = String(val).trim()
        if (
          !str.startsWith('data:image/png;base64,') &&
          !str.startsWith('/apps/forms/api/uploads/')
        ) {
          errors[field.id] = `「${field.title}」签名数据无效，请重新手写签名`
        } else if (str.length > MAX_SIGNATURE_DATA_URL_LEN) {
          errors[field.id] = `「${field.title}」签名图片体积过大`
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
