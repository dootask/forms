import {
  badRequest,
  notFound,
  readJson,
  requireUser,
  tokenFrom,
} from '#/lib/auth'
import {
  buildOpenFormCard,
  createAutomatedSubmissionTask,
  createDooTaskTask,
  ensureBot,
  ensureBotInDialog,
  ensureBotInProject,
  listDooTaskDialogs,
  listDooTaskProjects,
  notifyUser,
  pushGroupSubmissionCard,
  resolveUsers,
  sendSubmissionNotifications,
  syncUserBadge,
} from '#/lib/dootask-server'
import {
  clearUserUnreadCount,
  getBotConfig,
} from '#/lib/repo/settings'
import {
  createForm,
  createResponseTransactional,
  deleteForm,
  deleteResponse,
  duplicateForm,
  exportResponsesCsv,
  exportResponsesXlsx,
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
import {
  formatOptionDisplay,
  renderTaskTitleTemplate,
  validateSubmissionAnswers,
} from '#/lib/validation'

export async function handleGetMe(request: Request): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const token = tokenFrom(request)
  // 异步发现/缓存「表单与问卷」通知机器人，同时清零当前用户菜单未读角标
  if (token) void ensureBot(token)
  clearUserUnreadCount(auth.userid)
  void syncUserBadge(auth.userid, 0)
  const bot = getBotConfig()
  return Response.json({
    user: auth,
    version: process.env.FORMS_VERSION || '0.3.2',
    botReady: Boolean(bot.token),
    botName: bot.name,
  })
}

export async function handleListDialogs(request: Request): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  try {
    const items = await listDooTaskDialogs(tokenFrom(request))
    return Response.json({ items })
  } catch (err) {
    return Response.json(
      {
        error: err instanceof Error ? err.message : '获取群组列表失败',
        code: 'DOOTASK_ERROR',
      },
      { status: 502 },
    )
  }
}

export async function handleResolveUsers(request: Request): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const body = await readJson<{ userIds?: Array<number> }>(request)
  const ids = Array.isArray(body?.userIds)
    ? body.userIds.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0)
    : []
  const users = await resolveUsers(ids, tokenFrom(request))
  return Response.json({ users })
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

  const token = tokenFrom(request)
  if (token) void ensureBot(token)

  // 默认自动订阅创建人，确保新建表单后即可收到新回复通知
  const defaultNotify =
    body.settings?.notifyUserIds !== undefined
      ? body.settings.notifyUserIds
      : [auth.userid]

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
        notifyUserIds: defaultNotify,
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
    settings: {
      ...body.settings,
      notifyUserIds: defaultNotify,
    },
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

  const token = tokenFrom(request)
  if (token) void ensureBot(token)
  const updated = updateForm(id, body)
  if (!updated) return notFound('表单不存在')

  const automationNotices: Array<string> = []
  if (token) {
    if (
      updated.settings.autoPushGroupEnabled &&
      updated.settings.targetDialogId
    ) {
      const res = await ensureBotInDialog(
        updated.settings.targetDialogId,
        token,
      )
      if (!res.ok && res.message) automationNotices.push(res.message)
    }
    if (
      updated.settings.autoCreateTaskEnabled &&
      updated.settings.targetProjectId
    ) {
      const res = await ensureBotInProject(
        updated.settings.targetProjectId,
        token,
      )
      if (!res.ok && res.message) automationNotices.push(res.message)
    }
  }

  return Response.json({ form: updated, automationNotices })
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
  const token = tokenFrom(request)
  if (token) void ensureBot(token)
  const updated = updateForm(id, { status: body.status })
  if (!updated) return notFound('表单不存在')
  return Response.json({ form: updated })
}

/** 一键订阅或取消订阅指定表单的新回复通知 */
export async function handleToggleSubscription(
  request: Request,
  id: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const form = getFormById(id)
  if (!form) return notFound('表单不存在')

  const body = (await readJson<{ subscribed?: boolean }>(request)) ?? {}
  const current = new Set(form.settings.notifyUserIds ?? [])
  const nextSubscribed =
    typeof body.subscribed === 'boolean'
      ? body.subscribed
      : !current.has(auth.userid)

  if (nextSubscribed) {
    current.add(auth.userid)
    const token = tokenFrom(request)
    if (token) void ensureBot(token)
  } else {
    current.delete(auth.userid)
  }

  const nextIds = Array.from(current)
  const updated = updateForm(id, {
    settings: { notifyUserIds: nextIds },
  })
  return Response.json({
    subscribed: nextSubscribed,
    notifyUserIds: nextIds,
    form: updated,
  })
}

/** 发送一条测试通知到当前用户，验证「表单与问卷」机器人推送通道 */
export async function handleSendTestNotification(
  request: Request,
  id: string,
): Promise<Response> {
  const auth = await requireUser(request)
  if (auth instanceof Response) return auth
  const form = getFormById(id)
  if (!form) return notFound('表单不存在')

  const token = tokenFrom(request)
  await ensureBot(token)
  const text = [
    `**【通知测试】${form.title}**`,
    `- **接收人**：${auth.nickname}`,
    `- **状态**：机器人推送通道已连通，后续收到新回复（含外部免登录填写）将自动推送至此对话。`,
    '',
    buildOpenFormCard({ formId: form.id, tab: 'settings' }, '打开表单设置'),
  ].join('\n')

  const sent = await notifyUser(auth.userid, text, token)
  const bot = getBotConfig()
  if (!sent) {
    return Response.json(
      {
        ok: false,
        botReady: Boolean(bot.token),
        error: '发送测试通知失败，请确认插件已在 DooTask 宿主内运行且已授权机器人接口权限',
      },
      { status: 502 },
    )
  }
  return Response.json({
    ok: true,
    botReady: Boolean(bot.token),
  })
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

  clearUserUnreadCount(auth.userid)
  void syncUserBadge(auth.userid, 0)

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
  const txRes = createResponseTransactional({
    form,
    answers: validation.sanitizedAnswers,
    submitterId: auth.userid,
    submitterName: auth.nickname,
    submitterAvatar: auth.avatar,
    isAnonymous,
  })
  if (!txRes.ok) {
    return badRequest(txRes.error, txRes.code, txRes.errors)
  }

  let finalResponse = txRes.response
  const displaySubmitter = isAnonymous ? '匿名成员' : auth.nickname
  const operatorToken = tokenFrom(request)

  const formatFieldVal = (f: FormField, v: unknown): string => {
    if (f.type === 'consent') return v === true ? '已同意' : '未勾选'
    if (f.type === 'signature') return '已签名'
    if (f.type === 'datetime') return String(v).replace('T', ' ')
    if (Array.isArray(v)) {
      return v
        .map((item) =>
          item && typeof item === 'object' && 'name' in item
            ? String((item as { name: string }).name)
            : formatOptionDisplay(String(item)),
        )
        .join('、')
    }
    return formatOptionDisplay(String(v))
  }

  if (
    form.settings.autoCreateTaskEnabled &&
    form.settings.targetProjectId
  ) {
    const taskName = renderTaskTitleTemplate(form.settings.taskTitleTemplate, {
      formTitle: form.title,
      submitter: displaySubmitter,
      receiptCode: finalResponse.receiptCode,
      answers: validation.sanitizedAnswers,
      fields: form.fields,
    })
    const qaHtml = form.fields
      .filter((f) => f.type !== 'section' && f.type !== 'page_break')
      .map((f) => {
        const v = validation.sanitizedAnswers[f.id]
        const txt = v === undefined ? '（未填写）' : formatFieldVal(f, v)
        return `<p><strong>${f.title}：</strong>${txt}</p>`
      })
      .join('')
    const taskContent = [
      `<p><strong>来源表单：</strong>${form.title}</p>`,
      `<p><strong>回执编号：</strong>${finalResponse.receiptCode ?? ''}</p>`,
      `<p><strong>提交人：</strong>${displaySubmitter}</p>`,
      `<hr/>`,
      qaHtml,
    ].join('')

    const autoTask = await createAutomatedSubmissionTask({
      projectId: form.settings.targetProjectId,
      name: taskName,
      content: taskContent,
      ownerIds: form.settings.taskOwnerIds,
      operatorToken,
    })
    if (autoTask) {
      const linked = linkResponseTask({
        formId: form.id,
        responseId: finalResponse.id,
        taskId: autoTask.taskId,
        projectId: form.settings.targetProjectId,
        taskTitle: autoTask.name,
      })
      if (linked) finalResponse = linked
    }
  }

  const summaryLines = form.fields
    .filter((f) => f.type !== 'section' && f.type !== 'page_break')
    .slice(0, 4)
    .map((f) => {
      const v = validation.sanitizedAnswers[f.id]
      if (v === undefined) return null
      return `- **${f.title}**：${formatFieldVal(f, v)}`
    })
    .filter(Boolean)
    .join('\n')

  if (
    form.settings.autoPushGroupEnabled &&
    form.settings.targetDialogId
  ) {
    void pushGroupSubmissionCard({
      dialogId: form.settings.targetDialogId,
      formId: form.id,
      responseId: finalResponse.id,
      formTitle: form.title,
      submitterName: displaySubmitter,
      receiptCode: finalResponse.receiptCode,
      submittedAt: finalResponse.submittedAt,
      totalResponses: txRes.totalResponses,
      summaryText: summaryLines,
      operatorToken,
    })
  }

  if (form.settings.notifyUserIds && form.settings.notifyUserIds.length > 0) {
    void sendSubmissionNotifications({
      formId: form.id,
      responseId: finalResponse.id,
      notifyUserIds: form.settings.notifyUserIds,
      formTitle: form.title,
      submitterName: displaySubmitter,
      receiptCode: finalResponse.receiptCode,
      submittedAt: finalResponse.submittedAt,
      totalResponses: txRes.totalResponses,
      summaryText: summaryLines,
      operatorToken,
    })
  }

  return Response.json(
    {
      response: finalResponse,
      receiptCode: finalResponse.receiptCode,
      linkedTaskId: finalResponse.linkedTaskId,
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
  const lines = form.fields
    .filter((f) => f.type !== 'section' && f.type !== 'page_break')
    .map((f) => {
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
  const url = new URL(request.url)
  const format = url.searchParams.get('format')?.toLowerCase()
  if (format === 'xlsx') {
    const exported = await exportResponsesXlsx(formId)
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
