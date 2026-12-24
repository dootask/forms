import { badRequest, notFound, readJson, requireUser, tryResolveUser } from '#/lib/auth'
import {
  exportResponsesCsv,
  exportResponsesXlsx,
  getFormById,
  getFormByShareToken,
} from '#/lib/repo/forms'
import {
  createShortDownloadToken,
  createShortExportToken,
  getUploadedFileRecord,
  readUploadedFileBuffer,
  resolveShortDownloadEntry,
  saveUploadedFile,
} from '#/lib/uploads'

/** 已登录用户上传图片或文件（用于表单预览/内部填写） */
export async function handleAuthUpload(request: Request): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return badRequest('请使用 multipart/form-data 上传文件')
  }

  const file = formData.get('file')
  if (!(file instanceof File)) {
    return badRequest('缺少上传文件 file')
  }

  const kindRaw = String(formData.get('kind') || 'file')
  const kind: 'image' | 'file' = kindRaw === 'image' ? 'image' : 'file'
  const formId = formData.get('formId') ? String(formData.get('formId')) : null
  const fieldId = formData.get('fieldId') ? String(formData.get('fieldId')) : null
  const maxSizeMb = Number(formData.get('maxSizeMb') || 0) || undefined

  try {
    const saved = await saveUploadedFile({
      file,
      kind,
      formId,
      fieldId,
      maxSizeMb,
    })
    return Response.json({ file: saved }, { status: 201 })
  } catch (err) {
    return badRequest(err instanceof Error ? err.message : '文件上传失败', 'UPLOAD_ERROR')
  }
}

/** 外部免登录公开页上传图片或文件（严格校验表单状态、密码、权限及字段定义） */
export async function handlePublicUpload(
  request: Request,
  shareToken: string,
): Promise<Response> {
  const form = getFormByShareToken(shareToken)
  if (!form) return notFound('表单不存在或链接已失效')

  if (form.status !== 'published') {
    return badRequest('该表单当前未开放收集', 'FORM_NOT_ACCEPTING')
  }
  if (
    form.settings.maxResponses &&
    form.responseCount >= form.settings.maxResponses
  ) {
    return badRequest('该表单已达到收集份数上限', 'QUOTA_REACHED')
  }
  if (
    form.settings.deadlineAt &&
    Date.now() > Date.parse(form.settings.deadlineAt)
  ) {
    return badRequest('该表单已超过截止时间', 'DEADLINE_PASSED')
  }

  if (form.settings.accessMode === 'internal') {
    const user = await tryResolveUser(request)
    if (!user) {
      return Response.json(
        { error: '此表单仅限 DooTask 内部成员填写', code: 'INTERNAL_ONLY' },
        { status: 401 },
      )
    }
  } else if (
    form.settings.accessMode === 'password' &&
    form.settings.accessPassword
  ) {
    const pwd = request.headers.get('x-form-password')
    if (pwd !== form.settings.accessPassword) {
      return Response.json(
        { error: '访问密码不正确，无法上传文件', code: 'INVALID_PASSWORD' },
        { status: 403 },
      )
    }
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return badRequest('请使用 multipart/form-data 上传文件')
  }

  const file = formData.get('file')
  const fieldId = String(formData.get('fieldId') || '').trim()
  if (!(file instanceof File)) {
    return badRequest('缺少上传文件 file')
  }
  if (!fieldId) {
    return badRequest('缺少目标题目 fieldId')
  }

  const field = form.fields.find((f) => f.id === fieldId)
  if (!field || (field.type !== 'image' && field.type !== 'file')) {
    return badRequest('目标题目不支持文件上传', 'INVALID_UPLOAD_FIELD')
  }

  try {
    const saved = await saveUploadedFile({
      file,
      kind: field.type,
      formId: form.id,
      fieldId: field.id,
      maxSizeMb: field.maxFileSizeMb,
      allowedExtensions: field.allowedExtensions,
    })
    return Response.json({ file: saved }, { status: 201 })
  } catch (err) {
    return badRequest(err instanceof Error ? err.message : '文件上传失败', 'UPLOAD_ERROR')
  }
}

/** 读取已上传文件（主要用于图片缩略图/灯箱预览） */
export async function handleServeUpload(
  _request: Request,
  id: string,
): Promise<Response> {
  const record = getUploadedFileRecord(id)
  if (!record) return notFound('文件不存在')

  const buf = readUploadedFileBuffer(record)
  if (!buf) return notFound('文件内容不存在')

  const disposition =
    record.kind === 'image'
      ? `inline; filename*=UTF-8''${encodeURIComponent(record.original_name)}`
      : `attachment; filename*=UTF-8''${encodeURIComponent(record.original_name)}`

  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': record.mime_type || 'application/octet-stream',
      'Content-Length': String(buf.length),
      'Content-Disposition': disposition,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=86400',
    },
  })
}

/** 签发 60 秒短时下载链接（供 DooTask download(url) 使用，不暴露应用令牌；支持附件与 Excel/CSV 导出） */
export async function handleSignDownload(request: Request): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth

  const body = await readJson<{
    fileId?: string
    exportFormId?: string
    format?: 'xlsx' | 'csv'
  }>(request)

  if (body?.exportFormId) {
    const form = getFormById(body.exportFormId.trim())
    if (!form) return notFound('表单不存在')
    const fmt: 'xlsx' | 'csv' = body.format === 'csv' ? 'csv' : 'xlsx'
    const token = createShortExportToken(form.id, fmt, 60_000)
    const safeTitle =
      form.title.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40) || 'forms'
    return Response.json({
      downloadUrl: `/apps/forms/api/downloads/${token}`,
      filename: `${safeTitle}_responses.${fmt}`,
      expiresIn: 60,
    })
  }

  const fileId = body?.fileId?.trim()
  if (!fileId) return badRequest('缺少 fileId 或 exportFormId')

  const record = getUploadedFileRecord(fileId)
  if (!record) return notFound('文件不存在')

  const token = createShortDownloadToken(record.id, 60_000)
  return Response.json({
    downloadUrl: `/apps/forms/api/downloads/${token}`,
    filename: record.original_name,
    expiresIn: 60,
  })
}

/** 通过短时下载令牌流式下载附件或导出的 Excel/CSV 报表 */
export async function handleShortDownload(
  _request: Request,
  token: string,
): Promise<Response> {
  const entry = resolveShortDownloadEntry(token)
  if (!entry) {
    return Response.json(
      { error: '下载链接无效或已过期，请重新点击下载', code: 'DOWNLOAD_EXPIRED' },
      { status: 410 },
    )
  }

  if (entry.kind === 'export') {
    if (entry.format === 'xlsx') {
      const exported = await exportResponsesXlsx(entry.formId)
      if (!exported) return notFound('表单不存在')
      return new Response(new Uint8Array(exported.buffer), {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Length': String(exported.buffer.length),
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(exported.filename)}`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        },
      })
    }
    const exported = exportResponsesCsv(entry.formId)
    if (!exported) return notFound('表单不存在')
    return new Response(exported.csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(exported.filename)}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    })
  }

  const record = getUploadedFileRecord(entry.fileId)
  if (!record) return notFound('文件不存在')

  const buf = readUploadedFileBuffer(record)
  if (!buf) return notFound('文件内容不存在')

  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': record.mime_type || 'application/octet-stream',
      'Content-Length': String(buf.length),
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(record.original_name)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  })
}
