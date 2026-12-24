import crypto from 'node:crypto'
import { getDb } from '#/lib/db'
import type {
  FieldStatDTO,
  FormDTO,
  FormField,
  FormResponseDTO,
  FormSettings,
  FormStatsDTO,
  FormStatus,
  PublicFormDTO,
} from '#/lib/types'
import {
  extractOtherOptionText,
  formatOptionDisplay,
  generateReceiptCode,
  isOtherOptionValue,
  normalizeSettings,
  validateOptionQuotas,
} from '#/lib/validation'

interface FormRow {
  id: string
  share_token: string
  title: string
  description: string
  status: string
  fields_json: string
  settings_json: string
  creator_id: number
  creator_name: string
  response_count?: number
  created_at: string
  updated_at: string
}

interface ResponseRow {
  id: string
  form_id: string
  answers_json: string
  submitter_id: number | null
  submitter_name: string
  submitter_avatar: string
  is_anonymous: number
  client_fingerprint: string | null
  receipt_code?: string | null
  linked_task_id: number | null
  linked_project_id: number | null
  linked_task_title: string | null
  submitted_at: string
}

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`
}

function genShareToken(): string {
  return crypto.randomBytes(9).toString('base64url')
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function rowToForm(row: FormRow): FormDTO {
  return {
    id: row.id,
    shareToken: row.share_token,
    title: row.title,
    description: row.description,
    status: row.status as FormStatus,
    fields: safeParseJson<Array<FormField>>(row.fields_json, []),
    settings: normalizeSettings(safeParseJson<Partial<FormSettings>>(row.settings_json, {})),
    creatorId: row.creator_id,
    creatorName: row.creator_name,
    responseCount: Number(row.response_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function rowToResponse(row: ResponseRow): FormResponseDTO {
  return {
    id: row.id,
    formId: row.form_id,
    answers: safeParseJson<Record<string, unknown>>(row.answers_json, {}),
    submitterId: row.submitter_id,
    submitterName: row.submitter_name,
    submitterAvatar: row.submitter_avatar || undefined,
    isAnonymous: Boolean(row.is_anonymous),
    receiptCode: row.receipt_code ?? null,
    linkedTaskId: row.linked_task_id,
    linkedProjectId: row.linked_project_id,
    linkedTaskTitle: row.linked_task_title,
    submittedAt: row.submitted_at,
  }
}

export function listForms(params?: {
  status?: string
  keyword?: string
}): Array<FormDTO> {
  const db = getDb()
  const where: Array<string> = []
  const args: Array<unknown> = []

  if (
    params?.status &&
    ['draft', 'published', 'paused', 'archived'].includes(params.status)
  ) {
    where.push('f.status = ?')
    args.push(params.status)
  }

  if (params?.keyword && params.keyword.trim()) {
    const kw = `%${params.keyword.trim()}%`
    where.push('(f.title LIKE ? OR f.description LIKE ?)')
    args.push(kw, kw)
  }

  const sql = `
    SELECT f.*, COUNT(r.id) AS response_count
    FROM forms f
    LEFT JOIN form_responses r ON r.form_id = f.id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    GROUP BY f.id
    ORDER BY f.updated_at DESC
  `
  const rows = db.prepare(sql).all(...args) as Array<FormRow>
  return rows.map(rowToForm)
}

/** 统计指定表单下各选项已被选择次数，用于选项名额上限实时展示与强校验 */
export function computeOptionUsage(
  formId: string,
  fields: Array<FormField>,
): Record<string, Record<string, number>> {
  const quotaFields = fields.filter(
    (f) =>
      f.type === 'radio' || f.type === 'checkbox' || f.type === 'select',
  )
  if (quotaFields.length === 0) return {}

  const db = getDb()
  const rows = db
    .prepare('SELECT answers_json FROM form_responses WHERE form_id = ?')
    .all(formId) as Array<{ answers_json: string }>

  const usage: Record<string, Record<string, number>> = {}
  for (const f of quotaFields) {
    usage[f.id] = {}
  }

  for (const r of rows) {
    const answers = safeParseJson<Record<string, unknown>>(r.answers_json, {})
    for (const f of quotaFields) {
      const val = answers[f.id]
      if (val === undefined || val === null || val === '') continue
      const selected = Array.isArray(val) ? val.map(String) : [String(val)]
      for (const opt of selected) {
        if (isOtherOptionValue(opt)) continue
        usage[f.id][opt] = (usage[f.id][opt] ?? 0) + 1
      }
    }
  }
  return usage
}

export function getFormById(id: string): FormDTO | null {
  const db = getDb()
  const row = db
    .prepare(
      `SELECT f.*, (SELECT COUNT(*) FROM form_responses r WHERE r.form_id = f.id) AS response_count
       FROM forms f WHERE f.id = ?`,
    )
    .get(id) as FormRow | undefined
  if (!row) return null
  const form = rowToForm(row)
  form.optionUsage = computeOptionUsage(form.id, form.fields)
  return form
}

export function getFormByShareToken(token: string): FormDTO | null {
  const db = getDb()
  const row = db
    .prepare(
      `SELECT f.*, (SELECT COUNT(*) FROM form_responses r WHERE r.form_id = f.id) AS response_count
       FROM forms f WHERE f.share_token = ?`,
    )
    .get(token) as FormRow | undefined
  if (!row) return null
  const form = rowToForm(row)
  form.optionUsage = computeOptionUsage(form.id, form.fields)
  return form
}

export function toPublicFormDTO(form: FormDTO, passwordUnlocked = false): PublicFormDTO {
  let closedReason: PublicFormDTO['closedReason'] = null
  if (form.status === 'draft') closedReason = 'not_published'
  else if (form.status === 'paused') closedReason = 'paused'
  else if (form.status === 'archived') closedReason = 'archived'
  else if (
    form.settings.maxResponses &&
    form.responseCount >= form.settings.maxResponses
  ) {
    closedReason = 'quota_reached'
  } else if (
    form.settings.deadlineAt &&
    Date.now() > Date.parse(form.settings.deadlineAt)
  ) {
    closedReason = 'deadline_passed'
  }

  const requiresPassword =
    form.settings.accessMode === 'password' && Boolean(form.settings.accessPassword)
  const unlocked = !requiresPassword || passwordUnlocked

  return {
    id: form.id,
    shareToken: form.shareToken,
    title: form.title,
    description: form.description,
    status: form.status,
    fields: unlocked ? form.fields : [],
    accessMode: form.settings.accessMode,
    requiresPassword,
    passwordUnlocked: unlocked,
    anonymous: form.settings.anonymous,
    maxResponses: form.settings.maxResponses ?? null,
    deadlineAt: form.settings.deadlineAt ?? null,
    limitOnePerUser: form.settings.limitOnePerUser,
    successMessage:
      form.settings.successMessage || '提交成功，感谢您的参与！',
    responseCount: form.responseCount,
    optionUsage: unlocked ? (form.optionUsage ?? {}) : {},
    acceptingResponses: closedReason === null,
    closedReason,
  }
}

export function createForm(input: {
  title: string
  description?: string
  status?: FormStatus
  fields?: Array<FormField>
  settings?: Partial<FormSettings>
  creatorId: number
  creatorName: string
}): FormDTO {
  const db = getDb()
  const id = genId('frm')
  const shareToken = genShareToken()
  const now = new Date().toISOString()
  const status: FormStatus =
    input.status && ['draft', 'published', 'paused', 'archived'].includes(input.status)
      ? input.status
      : 'draft'
  const fields = Array.isArray(input.fields) ? input.fields : []
  const settings = normalizeSettings(input.settings)

  db.prepare(
    `INSERT INTO forms (
      id, share_token, title, description, status,
      fields_json, settings_json, creator_id, creator_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    shareToken,
    input.title.trim(),
    (input.description ?? '').trim(),
    status,
    JSON.stringify(fields),
    JSON.stringify(settings),
    input.creatorId,
    input.creatorName,
    now,
    now,
  )

  return getFormById(id)!
}

export function updateForm(
  id: string,
  patch: {
    title?: string
    description?: string
    status?: FormStatus
    fields?: Array<FormField>
    settings?: Partial<FormSettings>
  },
): FormDTO | null {
  const existing = getFormById(id)
  if (!existing) return null

  const db = getDb()
  const nextTitle =
    typeof patch.title === 'string' && patch.title.trim()
      ? patch.title.trim()
      : existing.title
  const nextDesc =
    typeof patch.description === 'string'
      ? patch.description.trim()
      : existing.description
  const nextStatus =
    patch.status && ['draft', 'published', 'paused', 'archived'].includes(patch.status)
      ? patch.status
      : existing.status
  const nextFields = Array.isArray(patch.fields) ? patch.fields : existing.fields
  const nextSettings = patch.settings
    ? normalizeSettings({ ...existing.settings, ...patch.settings })
    : existing.settings
  const now = new Date().toISOString()

  db.prepare(
    `UPDATE forms
     SET title = ?, description = ?, status = ?, fields_json = ?, settings_json = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    nextTitle,
    nextDesc,
    nextStatus,
    JSON.stringify(nextFields),
    JSON.stringify(nextSettings),
    now,
    id,
  )

  return getFormById(id)
}

export function duplicateForm(
  id: string,
  creatorId: number,
  creatorName: string,
): FormDTO | null {
  const existing = getFormById(id)
  if (!existing) return null
  return createForm({
    title: `${existing.title}（副本）`,
    description: existing.description,
    status: 'draft',
    fields: existing.fields,
    settings: existing.settings,
    creatorId,
    creatorName,
  })
}

export function deleteForm(id: string): boolean {
  const db = getDb()
  const res = db.prepare('DELETE FROM forms WHERE id = ?').run(id)
  return res.changes > 0
}

export function hasSubmittedBefore(params: {
  formId: string
  submitterId?: number | null
  clientFingerprint?: string | null
}): boolean {
  const db = getDb()
  if (params.submitterId && params.submitterId > 0) {
    const row = db
      .prepare(
        'SELECT 1 FROM form_responses WHERE form_id = ? AND submitter_id = ? LIMIT 1',
      )
      .get(params.formId, params.submitterId)
    if (row) return true
  }
  if (params.clientFingerprint && params.clientFingerprint.trim()) {
    const row = db
      .prepare(
        'SELECT 1 FROM form_responses WHERE form_id = ? AND client_fingerprint = ? LIMIT 1',
      )
      .get(params.formId, params.clientFingerprint.trim())
    if (row) return true
  }
  return false
}

function allocateUniqueReceiptCode(): string {
  const db = getDb()
  for (let i = 0; i < 10; i++) {
    const code = generateReceiptCode()
    const hit = db
      .prepare('SELECT 1 FROM form_responses WHERE receipt_code = ? LIMIT 1')
      .get(code)
    if (!hit) return code
  }
  return `${generateReceiptCode()}${crypto.randomBytes(1).toString('hex').toUpperCase()}`
}

export function createResponse(input: {
  formId: string
  answers: Record<string, unknown>
  submitterId?: number | null
  submitterName: string
  submitterAvatar?: string
  isAnonymous: boolean
  clientFingerprint?: string | null
}): FormResponseDTO {
  const db = getDb()
  const id = genId('rsp')
  const receiptCode = allocateUniqueReceiptCode()
  const now = new Date().toISOString()

  db.prepare(
    `INSERT INTO form_responses (
      id, form_id, answers_json, submitter_id, submitter_name,
      submitter_avatar, is_anonymous, client_fingerprint, receipt_code,
      linked_task_id, linked_project_id, linked_task_title, submitted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?)`,
  ).run(
    id,
    input.formId,
    JSON.stringify(input.answers),
    input.isAnonymous ? null : (input.submitterId ?? null),
    input.isAnonymous ? '匿名成员' : input.submitterName,
    input.isAnonymous ? '' : (input.submitterAvatar ?? ''),
    input.isAnonymous ? 1 : 0,
    input.clientFingerprint?.trim() || null,
    receiptCode,
    now,
  )

  return getResponseById(input.formId, id)!
}

/**
 * 事务级安全提交：在 SQLite 事务内实时重算总份数上限与选项名额上限，
 * 严防并发超报，成功后返回新回复及最新累计份数。
 */
export function createResponseTransactional(input: {
  form: FormDTO
  answers: Record<string, unknown>
  submitterId?: number | null
  submitterName: string
  submitterAvatar?: string
  isAnonymous: boolean
  clientFingerprint?: string | null
}):
  | { ok: true; response: FormResponseDTO; totalResponses: number }
  | {
      ok: false
      code: 'QUOTA_REACHED' | 'VALIDATION_ERROR'
      error: string
      errors?: Record<string, string>
    } {
  const db = getDb()
  const runTx = db.transaction(() => {
    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM form_responses WHERE form_id = ?')
      .get(input.form.id) as { cnt: number }
    const currentCount = countRow.cnt

    if (
      input.form.settings.maxResponses &&
      currentCount >= input.form.settings.maxResponses
    ) {
      return {
        ok: false as const,
        code: 'QUOTA_REACHED' as const,
        error: '该表单已达到收集份数上限',
      }
    }

    const usage = computeOptionUsage(input.form.id, input.form.fields)
    const quotaErrors = validateOptionQuotas(
      input.form.fields,
      input.answers,
      usage,
    )
    if (Object.keys(quotaErrors).length > 0) {
      return {
        ok: false as const,
        code: 'VALIDATION_ERROR' as const,
        error: '部分选项名额已满，请重新选择',
        errors: quotaErrors,
      }
    }

    const response = createResponse({
      formId: input.form.id,
      answers: input.answers,
      submitterId: input.submitterId,
      submitterName: input.submitterName,
      submitterAvatar: input.submitterAvatar,
      isAnonymous: input.isAnonymous,
      clientFingerprint: input.clientFingerprint,
    })

    return {
      ok: true as const,
      response,
      totalResponses: currentCount + 1,
    }
  })

  return runTx()
}

export function listResponses(params: {
  formId: string
  keyword?: string
  page?: number
  pageSize?: number
}): { items: Array<FormResponseDTO>; total: number; page: number; pageSize: number } {
  const db = getDb()
  const page = Math.max(1, params.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20))
  const offset = (page - 1) * pageSize

  const where: Array<string> = ['form_id = ?']
  const args: Array<unknown> = [params.formId]

  if (params.keyword && params.keyword.trim()) {
    const kw = `%${params.keyword.trim()}%`
    where.push('(submitter_name LIKE ? OR answers_json LIKE ? OR receipt_code LIKE ?)')
    args.push(kw, kw, kw)
  }

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM form_responses WHERE ${where.join(' AND ')}`)
    .get(...args) as { cnt: number }

  const rows = db
    .prepare(
      `SELECT * FROM form_responses
       WHERE ${where.join(' AND ')}
       ORDER BY submitted_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...args, pageSize, offset) as Array<ResponseRow>

  return {
    items: rows.map(rowToResponse),
    total: totalRow.cnt,
    page,
    pageSize,
  }
}

export function getResponseById(
  formId: string,
  responseId: string,
): FormResponseDTO | null {
  const db = getDb()
  const row = db
    .prepare('SELECT * FROM form_responses WHERE form_id = ? AND id = ?')
    .get(formId, responseId) as ResponseRow | undefined
  return row ? rowToResponse(row) : null
}

export function deleteResponse(formId: string, responseId: string): boolean {
  const db = getDb()
  const res = db
    .prepare('DELETE FROM form_responses WHERE form_id = ? AND id = ?')
    .run(formId, responseId)
  return res.changes > 0
}

export function linkResponseTask(params: {
  formId: string
  responseId: string
  taskId: number
  projectId: number
  taskTitle: string
}): FormResponseDTO | null {
  const db = getDb()
  db.prepare(
    `UPDATE form_responses
     SET linked_task_id = ?, linked_project_id = ?, linked_task_title = ?
     WHERE form_id = ? AND id = ?`,
  ).run(
    params.taskId,
    params.projectId,
    params.taskTitle,
    params.formId,
    params.responseId,
  )
  return getResponseById(params.formId, params.responseId)
}

function localDateKey(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function getFormStats(formId: string, trendDays = 7): FormStatsDTO | null {
  const form = getFormById(formId)
  if (!form) return null

  const days = trendDays === 14 ? 14 : 7
  const db = getDb()
  const rows = db
    .prepare(
      'SELECT answers_json, submitted_at FROM form_responses WHERE form_id = ? ORDER BY submitted_at DESC',
    )
    .all(formId) as Array<{ answers_json: string; submitted_at: string }>

  const todayKey = localDateKey(new Date().toISOString())
  const trendMap = new Map<string, number>()
  const trendDates: Array<string> = []

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const key = localDateKey(d.toISOString())
    trendDates.push(key)
    trendMap.set(key, 0)
  }

  let todayResponses = 0
  const parsedAnswers: Array<Record<string, unknown>> = []

  for (const r of rows) {
    const dayKey = localDateKey(r.submitted_at)
    if (dayKey === todayKey) todayResponses += 1
    if (trendMap.has(dayKey)) {
      trendMap.set(dayKey, (trendMap.get(dayKey) ?? 0) + 1)
    }
    parsedAnswers.push(safeParseJson<Record<string, unknown>>(r.answers_json, {}))
  }

  const fieldStats: Array<FieldStatDTO> = form.fields
    .filter((field) => field.type !== 'section' && field.type !== 'page_break')
    .map((field) => {
      const vals = parsedAnswers
        .map((a) => a[field.id])
        .filter(
          (v) =>
            v !== undefined &&
            v !== null &&
            v !== '' &&
            !(Array.isArray(v) && v.length === 0),
        )

      const base: FieldStatDTO = {
        fieldId: field.id,
        title: field.title,
        type: field.type,
        answeredCount: vals.length,
      }

      if (field.type === 'radio' || field.type === 'select' || field.type === 'checkbox') {
        const counts = new Map<string, number>()
        for (const opt of field.options ?? []) {
          counts.set(opt, 0)
        }
        const otherTexts: Array<string> = []
        if (field.allowOther) {
          counts.set('其他', 0)
        }

        for (const v of vals) {
          const items = Array.isArray(v) ? v : [v]
          for (const item of items) {
            const str = String(item)
            if (isOtherOptionValue(str)) {
              counts.set('其他', (counts.get('其他') ?? 0) + 1)
              const txt = extractOtherOptionText(str).trim()
              if (txt) otherTexts.push(txt)
            } else {
              counts.set(str, (counts.get(str) ?? 0) + 1)
            }
          }
        }
        const denom = Math.max(1, vals.length)
        base.options = Array.from(counts.entries()).map(([option, count]) => ({
          option,
          count,
          percentage: Math.round((count / denom) * 100),
        }))
        if (otherTexts.length > 0) {
          base.otherTexts = otherTexts.slice(0, 10)
        }
      } else if (field.type === 'consent') {
        let agreed = 0
        let disagreed = 0
        for (const v of vals) {
          if (v === true || v === 'true' || v === 1) agreed += 1
          else disagreed += 1
        }
        base.agreedCount = agreed
        base.disagreedCount = disagreed
        const denom = Math.max(1, vals.length)
        base.options = [
          { option: '已同意', count: agreed, percentage: Math.round((agreed / denom) * 100) },
          { option: '未勾选', count: disagreed, percentage: Math.round((disagreed / denom) * 100) },
        ]
      } else if (field.type === 'rating' || field.type === 'number') {
        const nums = vals.map(Number).filter((n) => Number.isFinite(n))
        if (nums.length > 0) {
          const sum = nums.reduce((a, b) => a + b, 0)
          base.average = Math.round((sum / nums.length) * 100) / 100
          base.min = Math.min(...nums)
          base.max = Math.max(...nums)
        }
        if (field.type === 'rating') {
          const maxScore = field.ratingMax === 10 ? 10 : 5
          base.ratingMax = maxScore
          const dist = new Map<number, number>()
          for (let s = 1; s <= maxScore; s++) dist.set(s, 0)
          for (const n of nums) {
            if (dist.has(n)) dist.set(n, (dist.get(n) ?? 0) + 1)
          }
          base.ratingDistribution = Array.from(dist.entries()).map(([score, count]) => ({
            score,
            count,
          }))
        }
      } else if (field.type === 'image' || field.type === 'file') {
        base.recentValues = vals.slice(0, 5).map((v) => {
          if (Array.isArray(v)) {
            const names = v
              .map((item) =>
                item && typeof item === 'object' && 'name' in item
                  ? String((item as { name: string }).name)
                  : '',
              )
              .filter(Boolean)
            return names.length > 0
              ? names.join('、')
              : `${v.length} 个${field.type === 'image' ? '图片' : '文件'}`
          }
          return String(v)
        })
      } else if (field.type === 'signature') {
        base.recentValues = vals.length > 0 ? [`已收集 ${vals.length} 份手写签名`] : []
      } else if (field.type === 'datetime') {
        base.recentValues = vals.slice(0, 5).map((v) => String(v).replace('T', ' '))
      } else {
        base.recentValues = vals.slice(0, 5).map((v) => String(v))
      }

      return base
    })

  return {
    formId: form.id,
    title: form.title,
    status: form.status,
    totalResponses: rows.length,
    todayResponses,
    trendDays: days,
    trend: trendDates.map((date) => ({
      date,
      count: trendMap.get(date) ?? 0,
    })),
    fields: fieldStats,
  }
}

function escapeCsvCell(value: unknown): string {
  const str = Array.isArray(value)
    ? value.join('; ')
    : value === null || value === undefined
      ? ''
      : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function formatCsvAnswer(field: FormField, value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  if (field.type === 'consent') {
    return value === true || value === 'true' || value === 1 ? '已同意' : '未勾选'
  }
  if (field.type === 'signature') {
    return '已签名'
  }
  if (field.type === 'datetime') {
    return String(value).replace('T', ' ')
  }
  if (field.type === 'image' || field.type === 'file') {
    if (Array.isArray(value)) {
      return value
        .map((item) =>
          item && typeof item === 'object' && 'name' in item
            ? String((item as { name: string }).name)
            : String(item),
        )
        .join('; ')
    }
    return String(value)
  }
  if (Array.isArray(value)) {
    return value.map((item) => formatOptionDisplay(String(item))).join('; ')
  }
  return formatOptionDisplay(String(value))
}

export function exportResponsesCsv(formId: string): { filename: string; csv: string } | null {
  const form = getFormById(formId)
  if (!form) return null

  const db = getDb()
  const rows = db
    .prepare(
      'SELECT * FROM form_responses WHERE form_id = ? ORDER BY submitted_at DESC',
    )
    .all(formId) as Array<ResponseRow>

  const answerFields = form.fields.filter(
    (f) => f.type !== 'section' && f.type !== 'page_break',
  )

  const headers = [
    '回复ID',
    '回执编号',
    '提交时间',
    '提交人',
    '关联任务ID',
    ...answerFields.map((f) => f.title),
  ]

  const lines = [headers.map(escapeCsvCell).join(',')]
  for (const r of rows) {
    const answers = safeParseJson<Record<string, unknown>>(r.answers_json, {})
    const rowCells = [
      r.id,
      r.receipt_code ?? '',
      r.submitted_at,
      r.is_anonymous ? '匿名成员' : r.submitter_name,
      r.linked_task_id ?? '',
      ...answerFields.map((f) => formatCsvAnswer(f, answers[f.id])),
    ]
    lines.push(rowCells.map(escapeCsvCell).join(','))
  }

  const safeTitle = form.title.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40) || 'forms'
  return {
    filename: `${safeTitle}_responses.csv`,
    csv: `\uFEFF${lines.join('\r\n')}`,
  }
}

function formatExportDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function displayWidth(val: unknown): number {
  const str = val === null || val === undefined ? '' : String(val)
  let width = 0
  for (const ch of str) {
    width += ch.charCodeAt(0) > 0x7f ? 2 : 1
  }
  return width
}

function formatXlsxCell(field: FormField, value: unknown): string | number {
  if (value === null || value === undefined || value === '') return ''
  if (field.type === 'number' || field.type === 'rating') {
    const num = Number(value)
    if (Number.isFinite(num)) return num
  }
  return formatCsvAnswer(field, value)
}

/**
 * 后端动态加载 SheetJS 生成真 Excel（.xlsx）Buffer：
 * - 自动过滤 section / page_break 布局项
 * - 自动按内容长度计算每列合适列宽（!cols），中文原生 UTF-8 无乱码
 */
export async function exportResponsesXlsx(
  formId: string,
): Promise<{ filename: string; buffer: Buffer } | null> {
  const form = getFormById(formId)
  if (!form) return null

  const db = getDb()
  const rows = db
    .prepare(
      'SELECT * FROM form_responses WHERE form_id = ? ORDER BY submitted_at DESC',
    )
    .all(formId) as Array<ResponseRow>

  const answerFields = form.fields.filter(
    (f) => f.type !== 'section' && f.type !== 'page_break',
  )

  const headers: Array<string> = [
    '回执编号',
    '提交时间',
    '提交人',
    '关联任务ID',
    ...answerFields.map((f) => f.title),
  ]

  const aoa: Array<Array<string | number>> = [headers]
  for (const r of rows) {
    const answers = safeParseJson<Record<string, unknown>>(r.answers_json, {})
    aoa.push([
      r.receipt_code ?? '',
      formatExportDateTime(r.submitted_at),
      r.is_anonymous ? '匿名成员' : r.submitter_name,
      r.linked_task_id ?? '',
      ...answerFields.map((f) => formatXlsxCell(f, answers[f.id])),
    ])
  }

  // 动态加载 xlsx（支持 CJS default 互操作）
  const mod = (await import('xlsx')) as unknown as Record<string, unknown>
  const XLSX = (mod.default ?? mod) as typeof import('xlsx')

  const ws = XLSX.utils.aoa_to_sheet(aoa)

  // 自动按内容显示宽度计算每列列宽
  const colWidths = headers.map((h, colIdx) => {
    let maxW = displayWidth(h)
    for (let rIdx = 1; rIdx < aoa.length; rIdx++) {
      const cellW = displayWidth(aoa[rIdx][colIdx])
      if (cellW > maxW) maxW = cellW
    }
    return { wch: Math.min(50, Math.max(10, maxW + 3)) }
  })
  ws['!cols'] = colWidths

  const wb = XLSX.utils.book_new()
  const sheetName =
    form.title.replace(/[\\/?*[\]:]/g, '').trim().slice(0, 31) || '回复记录'
  XLSX.utils.book_append_sheet(wb, ws, sheetName)

  const out = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer
  const safeTitle = form.title.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40) || 'forms'
  return {
    filename: `${safeTitle}_responses.xlsx`,
    buffer: Buffer.from(out),
  }
}
