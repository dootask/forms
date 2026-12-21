import {
  badRequest,
  notFound,
  readJson,
  requireUser,
  tokenFrom,
} from '#/lib/auth'
import {
  createDooTaskTask,
  listDooTaskProjects,
  sendSubmissionNotifications,
} from '#/lib/dootask-server'
import {
  createForm,
  createResponse,
  deleteForm,
  deleteResponse,
  duplicateForm,
  exportResponsesCsv,
  getFormById,
  getFormStats,
  getResponseById,
  hasSubmittedBefore,
  linkResponseTask,
  listForms,
  listResponses,
  updateForm,
} from '#/lib/repo/forms'
import { BUILTIN_TEMPLATES, getTemplateByKey } from '#/lib/templates'
import type { FormField, FormSettings, FormStatus } from '#/lib/types'
import { validateSubmissionAnswers } from '#/lib/validation'

export async function handleGetMe(request: Request): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  return Response.json({
    user: auth,
    version: process.env.FORMS_VERSION || '0.1.0',
  })
}

export async function handleListTemplates(request: Request): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  return Response.json({ items: BUILTIN_TEMPLATES })
}

export async function handleListProjects(request: Request): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  try {
    const items = await listDooTaskProjects(tokenFrom(request))
    return Response.json({ items })
  } catch (err) {
    return Response.json(
      {
        error: err instanceof Error ? err.message : '获取项目列表失败',
        code: 'DOOTASK_ERROR',
      },
      { status: 502 },
    )
  }
}

export async function handleListForms(request: Request): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const url = new URL(request.url)
  const status = url.searchParams.get('status') || undefined
  const keyword = url.searchParams.get('keyword') || undefined
  const items = listForms({ status, keyword })
  return Response.json({ items, total: items.length })
}

export async function handleCreateForm(request: Request): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const body = await readJson<{
    templateKey?: string
    title?: string
    description?: string
    status?: FormStatus
    fields?: Array<FormField>
    settings?: Partial<FormSettings>
  }>(request)
  if (!body) return badRequest('请求体必须为合法 JSON')

  if (body.templateKey) {
    const tpl = getTemplateByKey(body.templateKey)
    if (!tpl) return badRequest('指定的内置模板不存在', 'TEMPLATE_NOT_FOUND')
    const created = createForm({
      title: body.title?.trim() || tpl.title.zh,
      description: body.description?.trim() ?? tpl.description.zh,
      status: body.status ?? 'draft',
      fields: body.fields ?? tpl.fields,
      settings: {
        accessMode: tpl.defaultAccessMode,
        anonymous: Boolean(tpl.defaultAnonymous),
        successMessage: tpl.successMessage.zh,
        ...body.settings,
      },
      creatorId: auth.userid,
      creatorName: auth.nickname,
    })
    return Response.json({ form: created }, { status: 201 })
  }

  const title = body.title?.trim()
  if (!title) return badRequest('表单标题不能为空', 'TITLE_REQUIRED')

  const created = createForm({
    title,
    description: body.description ?? '',
    status: body.status ?? 'draft',
    fields: Array.isArray(body.fields) ? body.fields : [],
    settings: body.settings,
    creatorId: auth.userid,
    creatorName: auth.nickname,
  })
  return Response.json({ form: created }, { status: 201 })
}

export async function handleGetForm(
  request: Request,
  id: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const form = getFormById(id)
  if (!form) return notFound('表单不存在')
  return Response.json({ form })
}

export async function handleUpdateForm(
  request: Request,
  id: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const body = await readJson<{
    title?: string
    description?: string
    status?: FormStatus
    fields?: Array<FormField>
    settings?: Partial<FormSettings>
  }>(request)
  if (!body) return badRequest('请求体必须为合法 JSON')

  const updated = updateForm(id, body)
  if (!updated) return notFound('表单不存在')
  return Response.json({ form: updated })
}

export async function handleUpdateFormStatus(
  request: Request,
  id: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const body = await readJson<{ status?: FormStatus }>(request)
  if (!body?.status) return badRequest('缺少目标状态 status')
  if (!['draft', 'published', 'paused', 'archived'].includes(body.status)) {
    return badRequest('无效的表单状态，应为 draft / published / paused / archived')
  }
  const updated = updateForm(id, { status: body.status })
  if (!updated) return notFound('表单不存在')
  return Response.json({ form: updated })
}

export async function handleDuplicateForm(
  request: Request,
  id: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const duplicated = duplicateForm(id, auth.userid, auth.nickname)
  if (!duplicated) return notFound('表单不存在')
  return Response.json({ form: duplicated }, { status: 201 })
}

export async function handleDeleteForm(
  request: Request,
  id: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const ok = deleteForm(id)
  if (!ok) return notFound('表单不存在')
  return Response.json({ ok: true })
}

export async function handleListResponses(
  request: Request,
  formId: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const form = getFormById(formId)
  if (!form) return notFound('表单不存在')

  const url = new URL(request.url)
  const keyword = url.searchParams.get('keyword') || undefined
  const page = Number(url.searchParams.get('page') || 1)
  const pageSize = Number(url.searchParams.get('pageSize') || 20)
  const data = listResponses({ formId, keyword, page, pageSize })
  return Response.json(data)
}

export async function handleSubmitResponseAuthenticated(
  request: Request,
  formId: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const form = getFormById(formId)
  if (!form) return notFound('表单不存在')

  if (form.status !== 'published') {
    return badRequest('该表单当前未在收集中，无法提交', 'FORM_NOT_ACCEPTING')
  }
  if (
    form.settings.maxResponses &&
    form.responseCount >= form.settings.maxResponses
  ) {
    return badRequest('该表单已达到总份数上限', 'QUOTA_REACHED')
  }
  if (
    form.settings.deadlineAt &&
    Date.now() > Date.parse(form.settings.deadlineAt)
  ) {
    return badRequest('该表单已超过截止时间', 'DEADLINE_PASSED')
  }
  if (
    form.settings.limitOnePerUser &&
    hasSubmittedBefore({ formId: form.id, submitterId: auth.userid })
  ) {
    return badRequest('每人限填一次，您已提交过该表单', 'DUPLICATE_SUBMISSION')
  }

  const body = await readJson<{
    answers?: Record<string, unknown>
    password?: string
  }>(request)
  if (!body || typeof body.answers !== 'object' || body.answers === null) {
    return badRequest('缺少 answers 提交内容')
  }

  if (
    form.settings.accessMode === 'password' &&
    form.settings.accessPassword &&
    body.password !== form.settings.accessPassword
  ) {
    return Response.json(
      { error: '访问密码不正确', code: 'INVALID_PASSWORD' },
      { status: 403 },
    )
  }

  const validation = validateSubmissionAnswers(form.fields, body.answers)
  if (!validation.valid) {
    return badRequest('表单校验未通过', 'VALIDATION_ERROR', validation.errors)
  }

  const isAnonymous = form.settings.accessMode === 'internal' && form.settings.anonymous
  const created = createResponse({
    formId: form.id,
    answers: validation.sanitizedAnswers,
    submitterId: auth.userid,
    submitterName: auth.nickname,
    submitterAvatar: auth.avatar,
    isAnonymous,
  })

  if (form.settings.notifyUserIds && form.settings.notifyUserIds.length > 0) {
    const summaryLines = form.fields
      .slice(0, 3)
      .map((f) => {
        const v = validation.sanitizedAnswers[f.id]
        if (v === undefined) return null
        return `- ${f.title}：${Array.isArray(v) ? v.join('、') : String(v)}`
      })
      .filter(Boolean)
      .join('\n')
    void sendSubmissionNotifications({
      notifyUserIds: form.settings.notifyUserIds,
      formTitle: form.title,
      submitterName: isAnonymous ? '匿名成员' : auth.nickname,
      summaryText: summaryLines,
      operatorToken: tokenFrom(request),
    })
  }

  return Response.json(
    {
      response: created,
      successMessage: form.settings.successMessage || '提交成功，感谢您的参与！',
    },
    { status: 201 },
  )
}

export async function handleGetResponse(
  request: Request,
  formId: string,
  responseId: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const resp = getResponseById(formId, responseId)
  if (!resp) return notFound('回复记录不存在')
  return Response.json({ response: resp })
}

export async function handleDeleteResponse(
  request: Request,
  formId: string,
  responseId: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const ok = deleteResponse(formId, responseId)
  if (!ok) return notFound('回复记录不存在')
  return Response.json({ ok: true })
}

export async function handleConvertResponseToTask(
  request: Request,
  formId: string,
  responseId: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const form = getFormById(formId)
  if (!form) return notFound('表单不存在')
  const resp = getResponseById(formId, responseId)
  if (!resp) return notFound('回复记录不存在')

  const body = await readJson<{
    projectId?: number
    title?: string
    content?: string
    ownerIds?: Array<number>
  }>(request)
  if (!body || !Number.isInteger(body.projectId) || (body.projectId ?? 0) <= 0) {
    return badRequest('请选择目标项目 projectId')
  }

  const defaultTitle = `[${form.title}] ${resp.submitterName} 的提交`
  const lines = form.fields.map((f) => {
    const val = resp.answers[f.id]
    const text =
      val === undefined || val === null || val === ''
        ? '（未填写）'
        : Array.isArray(val)
          ? val.join('、')
          : String(val)
    return `<p><strong>${f.title}：</strong>${text}</p>`
  })
  const defaultContent = `<p>来源表单：${form.title}</p><p>提交人：${resp.submitterName}</p><p>提交时间：${resp.submittedAt}</p><hr/>${lines.join('')}`

  try {
    const created = await createDooTaskTask(tokenFrom(request), {
      projectId: body.projectId!,
      name: body.title?.trim() || defaultTitle,
      content: body.content?.trim() || defaultContent,
      ownerIds: Array.isArray(body.ownerIds) ? body.ownerIds : undefined,
    })

    const updated = linkResponseTask({
      formId,
      responseId,
      taskId: created.taskId,
      projectId: body.projectId!,
      taskTitle: created.name,
    })

    return Response.json({
      taskId: created.taskId,
      taskTitle: created.name,
      response: updated,
    })
  } catch (err) {
    return Response.json(
      {
        error: err instanceof Error ? err.message : '创建 DooTask 任务失败',
        code: 'DOOTASK_ERROR',
      },
      { status: 502 },
    )
  }
}

export async function handleGetFormStats(
  request: Request,
  formId: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const url = new URL(request.url)
  const days = Number(url.searchParams.get('days') || 7)
  const stats = getFormStats(formId, days)
  if (!stats) return notFound('表单不存在')
  return Response.json({ stats })
}

export async function handleExportCsv(
  request: Request,
  formId: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const exported = exportResponsesCsv(formId)
  if (!exported) return notFound('表单不存在')
  return new Response(exported.csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(exported.filename)}`,
    },
  })
}
