import { badRequest, notFound, readJson, tokenFrom, tryResolveUser } from '#/lib/auth'
import {
  createAutomatedSubmissionTask,
  pushGroupSubmissionCard,
  sendSubmissionNotifications,
} from '#/lib/dootask-server'
import {
  createResponseTransactional,
  getFormByShareToken,
  hasSubmittedBefore,
  linkResponseTask,
  toPublicFormDTO,
} from '#/lib/repo/forms'
import type { FormField } from '#/lib/types'
import {
  formatOptionDisplay,
  renderTaskTitleTemplate,
  validateSubmissionAnswers,
} from '#/lib/validation'

/**
 * 公开获取表单定义（免 DooTask 登录）：
 * - 返回脱敏后的 PublicFormDTO（绝不泄露 accessPassword 或 notifyUserIds）
 * - password 访问模式前置门禁：未传密码时不返回 fields；传错密码返回 403；密码正确返回完整 fields
 */
export async function handleGetPublicForm(
  request: Request,
  shareToken: string,
): Promise<Response> {
  const form = getFormByShareToken(shareToken)
  if (!form) return notFound('表单不存在或链接已失效')

  const requiresPassword =
    form.settings.accessMode === 'password' && Boolean(form.settings.accessPassword)
  if (requiresPassword) {
    const providedPassword = request.headers.get('x-form-password')
    if (providedPassword === null) {
      return Response.json({ form: toPublicFormDTO(form, false) })
    }
    if (providedPassword !== form.settings.accessPassword) {
      return Response.json(
        { error: '访问密码不正确', code: 'INVALID_PASSWORD' },
        { status: 403 },
      )
    }
    return Response.json({ form: toPublicFormDTO(form, true) })
  }

  return Response.json({ form: toPublicFormDTO(form, true) })
}

/**
 * 公开提交接口（/apps/forms/api/public/:token/submit）：
 * 严格校验表单状态、访问模式（internal 须带有效 Bearer 令牌）、密码、总份数上限、截止时间、限填一次、必填与字段类型。
 */
export async function handleSubmitPublicForm(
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

  const body = await readJson<{
    answers?: Record<string, unknown>
    password?: string
    submitterName?: string
    clientFingerprint?: string
  }>(request)

  if (!body || typeof body.answers !== 'object' || body.answers === null) {
    return badRequest('缺少有效的提交内容 answers')
  }

  const resolvedUser = await tryResolveUser(request)

  // 访问模式校验
  if (form.settings.accessMode === 'internal') {
    if (!resolvedUser) {
      return Response.json(
        {
          error: '此表单仅限 DooTask 内部成员填写，请在 DooTask 内打开',
          code: 'INTERNAL_ONLY',
        },
        { status: 401 },
      )
    }
  } else if (form.settings.accessMode === 'password') {
    if (
      form.settings.accessPassword &&
      body.password !== form.settings.accessPassword
    ) {
      return Response.json(
        { error: '访问密码不正确', code: 'INVALID_PASSWORD' },
        { status: 403 },
      )
    }
  }

  // 限填一次校验
  const fingerprint =
    typeof body.clientFingerprint === 'string'
      ? body.clientFingerprint.trim().slice(0, 128)
      : null
  if (form.settings.limitOnePerUser) {
    if (
      hasSubmittedBefore({
        formId: form.id,
        submitterId: resolvedUser?.userid ?? null,
        clientFingerprint: fingerprint,
      })
    ) {
      return badRequest(
        '该表单限每人/每浏览器填写一次，您已提交过',
        'DUPLICATE_SUBMISSION',
      )
    }
  }

  // 严格校验必填与字段类型（跳过条件隐藏题）
  const validation = validateSubmissionAnswers(form.fields, body.answers)
  if (!validation.valid) {
    return badRequest('部分题目填写有误，请检查后重试', 'VALIDATION_ERROR', validation.errors)
  }

  const isAnonymous =
    form.settings.accessMode === 'internal' && form.settings.anonymous
  const submitterName = isAnonymous
    ? '匿名成员'
    : resolvedUser?.nickname || body.submitterName?.trim() || '外部访客'

  const txRes = createResponseTransactional({
    form,
    answers: validation.sanitizedAnswers,
    submitterId: resolvedUser?.userid ?? null,
    submitterName,
    submitterAvatar: resolvedUser?.avatar,
    isAnonymous,
    clientFingerprint: fingerprint,
  })
  if (!txRes.ok) {
    return badRequest(txRes.error, txRes.code, txRes.errors)
  }

  let finalResponse = txRes.response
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

  // 自动化 1：在指定项目自动创建 DooTask 任务并关联 taskId
  if (
    form.settings.autoCreateTaskEnabled &&
    form.settings.targetProjectId
  ) {
    const taskName = renderTaskTitleTemplate(form.settings.taskTitleTemplate, {
      formTitle: form.title,
      submitter: submitterName,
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
      `<p><strong>提交人：</strong>${submitterName}</p>`,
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

  // 自动化 2：自动推送摘要卡片到目标群组
  if (
    form.settings.autoPushGroupEnabled &&
    form.settings.targetDialogId
  ) {
    void pushGroupSubmissionCard({
      dialogId: form.settings.targetDialogId,
      formId: form.id,
      responseId: finalResponse.id,
      formTitle: form.title,
      submitterName,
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
      submitterName,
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
