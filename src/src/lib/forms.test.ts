import { beforeEach, describe, expect, it } from 'vitest'
import { resetDbForTesting } from '#/lib/db'
import {
  buildOpenFormCard,
  setTokenVerifierForTesting,
} from '#/lib/dootask-server'
import {
  buildEmbedIframeCode,
  buildEmbedUrl,
  parseEmbedSearchParams,
} from '#/lib/embed'
import {
  handleCreateForm,
  handleExportCsv,
  handleGetFormStats,
  handleListForms,
  handleToggleSubscription,
  handleUpdateFormStatus,
} from '#/lib/handlers/forms'
import {
  handleShortDownload,
  handleSignDownload,
} from '#/lib/handlers/uploads'
import { normalizeLocale } from '#/lib/i18n'
import {
  SUBMIT_PAGE_TARGET,
  popPageHistory,
  resolveNextPage,
  splitFormIntoPages,
} from '#/lib/pagination'
import {
  handleGetPublicForm,
  handleSubmitPublicForm,
} from '#/lib/handlers/public'
import { exportResponsesCsv, exportResponsesXlsx } from '#/lib/repo/forms'
import type { FormField } from '#/lib/types'
import {
  generateReceiptCode,
  isFieldVisible,
  makeOtherOptionValue,
  renderTaskTitleTemplate,
  validateOptionQuotas,
  validateSubmissionAnswers,
} from '#/lib/validation'

describe('Forms core logic', () => {
  beforeEach(() => {
    resetDbForTesting()
    setTokenVerifierForTesting(async (token) => {
      if (token === 'valid-token') {
        return {
          userid: 10,
          nickname: '测试成员',
          email: 'member@test.local',
          identity: ['admin'],
        }
      }
      return null
    })
  })

  it('evaluates conditional field visibility accurately', () => {
    const fields: Array<FormField> = [
      {
        id: 'q1',
        type: 'radio',
        title: '是否参加',
        required: true,
        options: ['参加', '不参加'],
      },
      {
        id: 'q2',
        type: 'text',
        title: '同行人数',
        required: true,
        condition: { fieldId: 'q1', operator: 'equals', value: '参加' },
      },
      {
        id: 'q3',
        type: 'text',
        title: '未选参加时的补充说明',
        required: false,
        condition: { fieldId: 'q1', operator: 'not_equals', value: '参加' },
      },
    ]

    // When source field is unanswered, BOTH equals and not_equals MUST stay hidden
    expect(isFieldVisible(fields[1], {}, fields)).toBe(false)
    expect(isFieldVisible(fields[2], {}, fields)).toBe(false)
    expect(isFieldVisible(fields[2], { q1: '' }, fields)).toBe(false)

    expect(isFieldVisible(fields[1], { q1: '参加' }, fields)).toBe(true)
    expect(isFieldVisible(fields[2], { q1: '参加' }, fields)).toBe(false)
    expect(isFieldVisible(fields[1], { q1: '不参加' }, fields)).toBe(false)
    expect(isFieldVisible(fields[2], { q1: '不参加' }, fields)).toBe(true)

    // Hidden required field should NOT trigger validation error
    const resHidden = validateSubmissionAnswers(fields, { q1: '不参加' })
    expect(resHidden.valid).toBe(true)
    expect(resHidden.sanitizedAnswers).toEqual({ q1: '不参加' })

    // Visible required field MUST trigger validation error when empty
    const resVisibleMissing = validateSubmissionAnswers(fields, { q1: '参加' })
    expect(resVisibleMissing.valid).toBe(false)
    expect(resVisibleMissing.errors.q2).toBeDefined()
  })

  it('validates field types (rating, email, phone, date, checkbox)', () => {
    const fields: Array<FormField> = [
      { id: 'r', type: 'rating', title: '评分', required: true, ratingMax: 5 },
      { id: 'e', type: 'email', title: '邮箱', required: true },
      { id: 'p', type: 'phone', title: '手机', required: true },
      { id: 'd', type: 'date', title: '日期', required: true },
      {
        id: 'c',
        type: 'checkbox',
        title: '多选',
        required: true,
        options: ['A', 'B'],
      },
    ]

    const bad = validateSubmissionAnswers(fields, {
      r: 8,
      e: 'not-an-email',
      p: 'abc',
      d: '2026/12/21',
      c: ['C'],
    })
    expect(bad.valid).toBe(false)
    expect(Object.keys(bad.errors)).toEqual(['r', 'e', 'p', 'd', 'c'])

    const good = validateSubmissionAnswers(fields, {
      r: 5,
      e: 'ok@example.com',
      p: '13800138000',
      d: '2026-12-21',
      c: ['A', 'B'],
    })
    expect(good.valid).toBe(true)
    expect(good.sanitizedAnswers.r).toBe(5)
  })

  it('enforces public form lifecycle, password, quota, limit-one, stats, and CSV export', async () => {
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer valid-token',
    }

    // 1. Create from built-in template
    const createRes = await handleCreateForm(
      new Request('http://localhost/apps/forms/api/forms', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          templateKey: 'customer-csat',
          settings: {
            accessMode: 'password',
            accessPassword: 'secret',
            maxResponses: 2,
            limitOnePerUser: true,
          },
        }),
      }),
    )
    expect(createRes.status).toBe(201)
    const { form } = (await createRes.json()) as {
      form: { id: string; shareToken: string; status: string }
    }
    expect(form.status).toBe('draft')

    // 2. Public GET hides password & fields before unlock (pre-gate)
    const pubDraftRes = await handleGetPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}`),
      form.shareToken,
    )
    const pubDraft = (await pubDraftRes.json()) as {
      form: {
        acceptingResponses: boolean
        requiresPassword: boolean
        passwordUnlocked: boolean
        fields: Array<unknown>
        accessPassword?: string
      }
    }
    expect(pubDraft.form.acceptingResponses).toBe(false)
    expect(pubDraft.form.requiresPassword).toBe(true)
    expect(pubDraft.form.passwordUnlocked).toBe(false)
    expect(pubDraft.form.fields).toEqual([])
    expect(pubDraft.form.accessPassword).toBeUndefined()

    // 2b. Wrong password on GET returns 403; correct password returns full fields
    const pubGetWrong = await handleGetPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}`, {
        headers: { 'X-Form-Password': 'wrong' },
      }),
      form.shareToken,
    )
    expect(pubGetWrong.status).toBe(403)

    const pubGetOk = await handleGetPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}`, {
        headers: { 'X-Form-Password': 'secret' },
      }),
      form.shareToken,
    )
    expect(pubGetOk.status).toBe(200)
    const pubUnlocked = (await pubGetOk.json()) as {
      form: { passwordUnlocked: boolean; fields: Array<unknown> }
    }
    expect(pubUnlocked.form.passwordUnlocked).toBe(true)
    expect(pubUnlocked.form.fields.length).toBeGreaterThan(0)

    // 3. Publish form
    const pubStatusRes = await handleUpdateFormStatus(
      new Request(`http://localhost/apps/forms/api/forms/${form.id}/status`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ status: 'published' }),
      }),
      form.id,
    )
    expect(pubStatusRes.status).toBe(200)

    // 4. Wrong password rejected (403)
    const wrongPwd = await handleSubmitPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: 'wrong',
          answers: {
            f_overall: 5,
            f_channel: '项目与任务协作',
            f_recommend: '非常愿意',
          },
        }),
      }),
      form.shareToken,
    )
    expect(wrongPwd.status).toBe(403)

    // 5. Valid submission succeeds
    const okSub1 = await handleSubmitPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: 'secret',
          clientFingerprint: 'fp-browser-1',
          submitterName: '访客甲',
          answers: {
            f_overall: 5,
            f_channel: '项目与任务协作',
            f_highlights: ['界面简洁易用'],
            f_recommend: '非常愿意',
          },
        }),
      }),
      form.shareToken,
    )
    expect(okSub1.status).toBe(201)

    // 6. Duplicate browser fingerprint blocked
    const dupSub = await handleSubmitPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: 'secret',
          clientFingerprint: 'fp-browser-1',
          answers: {
            f_overall: 4,
            f_channel: '项目与任务协作',
            f_recommend: '非常愿意',
          },
        }),
      }),
      form.shareToken,
    )
    expect(dupSub.status).toBe(400)

    // 7. Second distinct visitor succeeds, third hits quota (maxResponses: 2)
    const okSub2 = await handleSubmitPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: 'secret',
          clientFingerprint: 'fp-browser-2',
          submitterName: '访客乙',
          answers: {
            f_overall: 3,
            f_channel: '即时通讯与会议',
            f_recommend: '可能会考虑',
          },
        }),
      }),
      form.shareToken,
    )
    expect(okSub2.status).toBe(201)

    const quotaHit = await handleSubmitPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: 'secret',
          clientFingerprint: 'fp-browser-3',
          answers: {
            f_overall: 5,
            f_channel: '项目与任务协作',
            f_recommend: '非常愿意',
          },
        }),
      }),
      form.shareToken,
    )
    expect(quotaHit.status).toBe(400)

    // 8. Stats & CSV export & List forms
    const statsRes = await handleGetFormStats(
      new Request(`http://localhost/apps/forms/api/forms/${form.id}/stats?days=7`, {
        headers: authHeaders,
      }),
      form.id,
    )
    expect(statsRes.status).toBe(200)
    const { stats } = (await statsRes.json()) as {
      stats: { totalResponses: number; fields: Array<{ fieldId: string; average?: number }> }
    }
    expect(stats.totalResponses).toBe(2)
    const ratingField = stats.fields.find((f) => f.fieldId === 'f_overall')
    expect(ratingField?.average).toBe(4)

    const csv = exportResponsesCsv(form.id)
    expect(csv?.csv).toContain('访客甲')
    expect(csv?.csv).toContain('访客乙')

    const listRes = await handleListForms(
      new Request('http://localhost/apps/forms/api/forms?status=published', {
        headers: authHeaders,
      }),
    )
    const listData = (await listRes.json()) as { total: number }
    expect(listData.total).toBe(1)
  })

  it('auto-subscribes creator on form creation and supports one-click subscription toggle', async () => {
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer valid-token',
    }

    // Create form without explicit notifyUserIds -> defaults to [creator.userid] (10)
    const createRes = await handleCreateForm(
      new Request('http://localhost/apps/forms/api/forms', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ title: '默认订阅测试表单' }),
      }),
    )
    expect(createRes.status).toBe(201)
    const { form } = (await createRes.json()) as {
      form: { id: string; settings: { notifyUserIds?: Array<number> } }
    }
    expect(form.settings.notifyUserIds).toEqual([10])

    // Toggle off
    const offRes = await handleToggleSubscription(
      new Request(`http://localhost/apps/forms/api/forms/${form.id}/subscription`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({}),
      }),
      form.id,
    )
    expect(offRes.status).toBe(200)
    const offData = (await offRes.json()) as {
      subscribed: boolean
      notifyUserIds: Array<number>
    }
    expect(offData.subscribed).toBe(false)
    expect(offData.notifyUserIds).toEqual([])

    // Toggle back on
    const onRes = await handleToggleSubscription(
      new Request(`http://localhost/apps/forms/api/forms/${form.id}/subscription`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({}),
      }),
      form.id,
    )
    expect(onRes.status).toBe(200)
    const onData = (await onRes.json()) as {
      subscribed: boolean
      notifyUserIds: Array<number>
    }
    expect(onData.subscribed).toBe(true)
    expect(onData.notifyUserIds).toEqual([10])

    // Language fallback: zh-CHT -> zh -> en
    expect(normalizeLocale('zh-CHT')).toBe('zh')
    expect(normalizeLocale('zh-TW')).toBe('zh')
    expect(normalizeLocale('zh-CN')).toBe('zh')
    expect(normalizeLocale('en-US')).toBe('en')
    expect(normalizeLocale('fr-FR')).toBe('en')
  })

  it('validates all 7 new field types, allowOther, section skip, and consent required', () => {
    const fields: Array<FormField> = [
      { id: 'sec1', type: 'section', title: '分节标题', required: true },
      {
        id: 'rad',
        type: 'radio',
        title: '来源渠道',
        required: true,
        options: ['朋友推荐', '搜索引擎'],
        allowOther: true,
      },
      {
        id: 'chk',
        type: 'checkbox',
        title: '偏好',
        required: true,
        options: ['A', 'B'],
        allowOther: true,
      },
      { id: 'dt', type: 'datetime', title: '发生时间', required: true },
      { id: 'link', type: 'url', title: '复现网址', required: true },
      {
        id: 'img',
        type: 'image',
        title: '截图',
        required: true,
        maxFiles: 2,
      },
      {
        id: 'att',
        type: 'file',
        title: '日志附件',
        required: true,
        maxFiles: 2,
      },
      { id: 'sig', type: 'signature', title: '签名', required: true },
      {
        id: 'agree',
        type: 'consent',
        title: '须知',
        consentText: '我已阅读并同意',
        required: true,
      },
    ]

    // Invalid inputs for each new field type (section should NEVER error even with required: true)
    const bad = validateSubmissionAnswers(fields, {
      rad: makeOtherOptionValue('   '), // empty other text
      chk: ['A', makeOtherOptionValue('')],
      dt: 'not-a-datetime',
      link: 'ftp://invalid.example.com',
      img: [],
      att: 'not-an-array',
      sig: 'invalid-signature',
      agree: false,
    })
    expect(bad.valid).toBe(false)
    expect(bad.errors.sec1).toBeUndefined()
    expect(Object.keys(bad.errors).sort()).toEqual([
      'agree',
      'att',
      'chk',
      'dt',
      'img',
      'link',
      'rad',
      'sig',
    ])

    // Valid inputs for all 7 new field types + allowOther
    const good = validateSubmissionAnswers(fields, {
      rad: makeOtherOptionValue('线下大会'),
      chk: ['A', makeOtherOptionValue('自定义偏好')],
      dt: '2026-12-21T14:30',
      link: 'https://www.dootask.com/docs',
      img: [
        {
          id: 'upl_0123456789abcdef0123',
          name: 'shot.png',
          size: 1024,
          mimeType: 'image/png',
          url: '/apps/forms/api/uploads/upl_0123456789abcdef0123',
          kind: 'image',
        },
      ],
      att: [
        {
          id: 'upl_abcdef0123456789abcd',
          name: 'report.pdf',
          size: 2048,
          mimeType: 'application/pdf',
          url: '/apps/forms/api/uploads/upl_abcdef0123456789abcd',
          kind: 'file',
        },
      ],
      sig: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      agree: true,
    })
    expect(good.valid).toBe(true)
    expect(good.sanitizedAnswers.sec1).toBeUndefined()
    expect(good.sanitizedAnswers.rad).toBe('__other__:线下大会')
    expect(good.sanitizedAnswers.chk).toEqual(['A', '__other__:自定义偏好'])
    expect(good.sanitizedAnswers.agree).toBe(true)
  })

  it('builds .open-micro-app card markup with DOOTASK_APP_ID and detail key', () => {
    const prev = process.env.DOOTASK_APP_ID
    try {
      process.env.DOOTASK_APP_ID = 'community_kuaifan_forms'
      const card = buildOpenFormCard(
        { formId: 'frm_demo_csat', responseId: 'rsp_demo_01', tab: 'responses' },
        '查看回复详情',
      )
      expect(card).toContain('class="open-micro-app"')
      expect(card).toContain('data-app-id="community_kuaifan_forms"')
      expect(card).toContain('data-app-key="detail"')
      expect(card).toContain(
        `data-app-query='{"formId":"frm_demo_csat","responseId":"rsp_demo_01","tab":"responses"}'`,
      )
      expect(card).toContain('>查看回复详情</div>')
    } finally {
      if (prev === undefined) delete process.env.DOOTASK_APP_ID
      else process.env.DOOTASK_APP_ID = prev
    }
  })

  it('enforces per-option quotas transactionally, generates receipt codes, and renders task title templates', async () => {
    // 1. Receipt code format (no confusing 0/O/1/I)
    const code = generateReceiptCode(new Date('2026-12-22T08:00:00Z'))
    expect(code).toMatch(/^FM-20261222-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/)

    // 2. Task title template variable substitution
    const fields: Array<FormField> = [
      {
        id: 'f_slot',
        type: 'radio',
        title: '活动场次',
        required: true,
        options: ['上午场', '下午场'],
        optionQuotas: { 上午场: 1 },
      },
      { id: 'f_topic', type: 'text', title: '主题', required: true },
    ]
    const rendered = renderTaskTitleTemplate(
      '[{{form_title}}] {{submitter}} - {{field:f_topic}} ({{receipt_code}})',
      {
        formTitle: '技术沙龙报名',
        submitter: '张三',
        receiptCode: 'FM-20261222-A7K9',
        answers: { f_slot: '上午场', f_topic: 'AI 工程化' },
        fields,
      },
    )
    expect(rendered).toBe('[技术沙龙报名] 张三 - AI 工程化 (FM-20261222-A7K9)')

    // 3. Direct validateOptionQuotas unit check
    const qErrs = validateOptionQuotas(
      fields,
      { f_slot: '上午场' },
      { f_slot: { 上午场: 1 } },
    )
    expect(qErrs.f_slot).toContain('名额已满')

    // 4. Transactional public submission quota enforcement + receiptCode + CSV
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer valid-token',
    }
    const createRes = await handleCreateForm(
      new Request('http://localhost/apps/forms/api/forms', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          title: '名额限报测试',
          status: 'published',
          fields,
          settings: { accessMode: 'public', notifyUserIds: [] },
        }),
      }),
    )
    expect(createRes.status).toBe(201)
    const { form } = (await createRes.json()) as {
      form: { id: string; shareToken: string }
    }

    // First submission for 上午场 (quota = 1) succeeds and returns receiptCode
    const sub1 = await handleSubmitPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submitterName: '报名者1',
          answers: { f_slot: '上午场', f_topic: '主题1' },
        }),
      }),
      form.shareToken,
    )
    expect(sub1.status).toBe(201)
    const sub1Data = (await sub1.json()) as { receiptCode: string }
    expect(sub1Data.receiptCode).toMatch(/^FM-\d{8}-[A-Z0-9]{4}$/)

    // Public GET now reports optionUsage.f_slot['上午场'] === 1
    const pubGet = await handleGetPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}`),
      form.shareToken,
    )
    const pubData = (await pubGet.json()) as {
      form: { optionUsage: Record<string, Record<string, number>> }
    }
    expect(pubData.form.optionUsage.f_slot['上午场']).toBe(1)

    // Second submission for 上午场 MUST be rejected with 400 VALIDATION_ERROR
    const sub2 = await handleSubmitPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submitterName: '报名者2',
          answers: { f_slot: '上午场', f_topic: '主题2' },
        }),
      }),
      form.shareToken,
    )
    expect(sub2.status).toBe(400)
    const sub2Data = (await sub2.json()) as {
      code: string
      details: Record<string, string>
    }
    expect(sub2Data.code).toBe('VALIDATION_ERROR')
    expect(sub2Data.details.f_slot).toContain('名额已满')

    // Unlimited option 下午场 still succeeds
    const sub3 = await handleSubmitPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submitterName: '报名者3',
          answers: { f_slot: '下午场', f_topic: '主题3' },
        }),
      }),
      form.shareToken,
    )
    expect(sub3.status).toBe(201)

    // CSV export includes receipt code
    const csv = exportResponsesCsv(form.id)
    expect(csv?.csv).toContain('回执编号')
    expect(csv?.csv).toContain(sub1Data.receiptCode)
  })

  it('supports multi-page splitting, empty-page skipping, conditional page jumps, and back history stack', () => {
    // 1. Single-page form (no page_break) stays 1 page with zero intrusion
    const singleFields: Array<FormField> = [
      { id: 'q1', type: 'text', title: '姓名', required: true },
      { id: 'q2', type: 'text', title: '部门', required: false },
    ]
    const singlePages = splitFormIntoPages(singleFields)
    expect(singlePages).toHaveLength(1)
    expect(singlePages[0].fields.map((f) => f.id)).toEqual(['q1', 'q2'])

    // 2. Multi-page form with page_break, conditional hidden page, and pageJump
    const multiFields: Array<FormField> = [
      {
        id: 'q_role',
        type: 'radio',
        title: '您的身份',
        required: true,
        options: ['内部员工', '外部客户', '跳过全部'],
      },
      {
        id: 'pb_2',
        type: 'page_break',
        title: '第二页 · 内部补充',
        description: '仅内部员工填写',
        required: false,
        pageJump: {
          fieldId: 'q_role',
          operator: 'equals',
          value: '跳过全部',
          targetPageId: SUBMIT_PAGE_TARGET,
        },
      },
      {
        id: 'q_emp_id',
        type: 'text',
        title: '工号',
        required: true,
        condition: { fieldId: 'q_role', operator: 'equals', value: '内部员工' },
      },
      {
        id: 'pb_3',
        type: 'page_break',
        title: '第三页 · 联系方式',
        description: '',
        required: false,
      },
      {
        id: 'q_contact',
        type: 'text',
        title: '联系备注',
        required: true,
      },
    ]

    const pages = splitFormIntoPages(multiFields)
    expect(pages).toHaveLength(3)
    expect(pages[0].fields.map((f) => f.id)).toEqual(['q_role'])
    expect(pages[1].id).toBe('pb_2')
    expect(pages[1].title).toBe('第二页 · 内部补充')
    expect(pages[2].id).toBe('pb_3')

    // Case A: 内部员工 -> Page 2 is NOT empty, goes to index 1 -> then index 2 -> then submit
    const navEmp1 = resolveNextPage(pages, 0, { q_role: '内部员工' }, multiFields)
    expect(navEmp1).toEqual({ action: 'goto', pageIndex: 1 })
    const navEmp2 = resolveNextPage(pages, 1, { q_role: '内部员工', q_emp_id: 'E001' }, multiFields)
    expect(navEmp2).toEqual({ action: 'goto', pageIndex: 2 })
    const navEmp3 = resolveNextPage(pages, 2, { q_role: '内部员工', q_emp_id: 'E001', q_contact: 'OK' }, multiFields)
    expect(navEmp3).toEqual({ action: 'submit' })

    // Case B: 外部客户 -> Page 2's only question (q_emp_id) is hidden -> auto-skip Page 2 straight to Page 3 (index 2)!
    const navExt = resolveNextPage(pages, 0, { q_role: '外部客户' }, multiFields)
    expect(navExt).toEqual({ action: 'goto', pageIndex: 2 })

    // Back history stack restores exact previous page (index 0, not skipped index 1)
    const back = popPageHistory([0, 2])
    expect(back).toEqual({ stack: [0], currentIndex: 0 })

    // Case C: 跳过全部 -> hits pageJump targetPageId === '__submit__' -> direct submit!
    const navSkip = resolveNextPage(pages, 0, { q_role: '跳过全部' }, multiFields)
    expect(navSkip).toEqual({ action: 'submit' })

    // Full-form validation respects jump rule: q_contact on skipped Page 3 must NOT fail validation!
    const validSkipped = validateSubmissionAnswers(multiFields, { q_role: '跳过全部' })
    expect(validSkipped.valid).toBe(true)
    expect(validSkipped.sanitizedAnswers).toEqual({ q_role: '跳过全部' })

    // Whereas for 外部客户, Page 3 IS reached so q_contact IS required!
    const invalidExt = validateSubmissionAnswers(multiFields, { q_role: '外部客户' })
    expect(invalidExt.valid).toBe(false)
    expect(invalidExt.errors.q_contact).toBeDefined()
    expect(invalidExt.errors.q_emp_id).toBeUndefined()
  })

  it('generates valid Excel (.xlsx) buffer with PK zip header, auto widths, and 60s signed download', async () => {
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer valid-token',
    }

    const createRes = await handleCreateForm(
      new Request('http://localhost/apps/forms/api/forms', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          title: 'Excel导出测试表',
          status: 'published',
          fields: [
            { id: 'sec_1', type: 'section', title: '分节不导出', required: false },
            { id: 'f_name', type: 'text', title: '姓名', required: true },
            { id: 'pb_1', type: 'page_break', title: '分页不导出', required: false },
            { id: 'f_score', type: 'rating', title: '评分', required: true, ratingMax: 5 },
            {
              id: 'f_source',
              type: 'radio',
              title: '来源',
              required: true,
              options: ['官网'],
              allowOther: true,
            },
          ],
          settings: { accessMode: 'public', notifyUserIds: [] },
        }),
      }),
    )
    expect(createRes.status).toBe(201)
    const { form } = (await createRes.json()) as {
      form: { id: string; shareToken: string }
    }

    const sub = await handleSubmitPublicForm(
      new Request(`http://localhost/apps/forms/api/public/${form.shareToken}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submitterName: '李四',
          answers: {
            f_name: '李四测试',
            f_score: 5,
            f_source: makeOtherOptionValue('线下活动'),
          },
        }),
      }),
      form.shareToken,
    )
    expect(sub.status).toBe(201)

    // 1. Direct exportResponsesXlsx returns valid PK zip buffer
    const exported = await exportResponsesXlsx(form.id)
    expect(exported).not.toBeNull()
    expect(exported!.filename).toContain('.xlsx')
    expect(exported!.buffer[0]).toBe(0x50) // 'P'
    expect(exported!.buffer[1]).toBe(0x4b) // 'K'

    // Parse back with SheetJS to verify headers, rows, and filtered layout fields
    const mod = (await import('xlsx')) as unknown as Record<string, unknown>
    const XLSX = (mod.default ?? mod) as typeof import('xlsx')
    const wb = XLSX.read(exported!.buffer, { type: 'buffer' })
    const ws = wb.Sheets[wb.SheetNames[0]]
    const aoa = XLSX.utils.sheet_to_json<Array<unknown>>(ws, { header: 1 })
    expect(aoa[0]).toEqual(['回执编号', '提交时间', '提交人', '关联任务ID', '姓名', '评分', '来源'])
    expect(aoa[1][2]).toBe('李四')
    expect(aoa[1][4]).toBe('李四测试')
    expect(aoa[1][5]).toBe(5)
    expect(aoa[1][6]).toBe('其他：线下活动')

    // 2. HTTP ?format=xlsx endpoint returns proper Content-Type
    const httpRes = await handleExportCsv(
      new Request(`http://localhost/apps/forms/api/forms/${form.id}/export?format=xlsx`, {
        headers: authHeaders,
      }),
      form.id,
    )
    expect(httpRes.status).toBe(200)
    expect(httpRes.headers.get('Content-Type')).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )

    // 3. 60s signed download link works without Bearer token
    const signRes = await handleSignDownload(
      new Request('http://localhost/apps/forms/api/downloads/sign', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ exportFormId: form.id, format: 'xlsx' }),
      }),
    )
    expect(signRes.status).toBe(200)
    const signData = (await signRes.json()) as {
      downloadUrl: string
      filename: string
    }
    expect(signData.downloadUrl).toMatch(/^\/apps\/forms\/api\/downloads\//)
    const shortToken = signData.downloadUrl.split('/').pop()!
    const dlRes = await handleShortDownload(
      new Request(`http://localhost${signData.downloadUrl}`),
      shortToken,
    )
    expect(dlRes.status).toBe(200)
    const dlBuf = Buffer.from(await dlRes.arrayBuffer())
    expect(dlBuf[0]).toBe(0x50)
    expect(dlBuf[1]).toBe(0x4b)
  })

  it('builds iframe embed URLs, HTML snippets, and parses embed search params accurately', () => {
    expect(buildEmbedUrl('https://demo.dootask.com/', 'tok123')).toBe(
      'https://demo.dootask.com/apps/forms/f/tok123?embed=1',
    )

    expect(
      buildEmbedUrl('https://demo.dootask.com', 'tok123', {
        hideHeader: true,
        theme: 'dark',
        lang: 'en',
      }),
    ).toBe(
      'https://demo.dootask.com/apps/forms/f/tok123?embed=1&hideHeader=1&theme=dark&lang=en',
    )

    // theme: 'auto' is omitted from URL
    expect(
      buildEmbedUrl('http://localhost:2222', 'demo-satisfaction', {
        hideHeader: false,
        theme: 'auto',
      }),
    ).toBe('http://localhost:2222/apps/forms/f/demo-satisfaction?embed=1')

    const html = buildEmbedIframeCode('http://localhost:2222', 'tok123', {
      hideHeader: true,
      theme: 'light',
    })
    expect(html).toBe(
      '<iframe src="http://localhost:2222/apps/forms/f/tok123?embed=1&hideHeader=1&theme=light" width="100%" height="640" frameborder="0" style="border:0;border-radius:12px;color-scheme:light;"></iframe>',
    )
    expect(
      buildEmbedIframeCode('http://localhost:2222', 'tok123', {
        theme: 'dark',
      }),
    ).toContain('color-scheme:dark;')

    expect(parseEmbedSearchParams('')).toEqual({
      embed: false,
      hideHeader: false,
      theme: null,
      lang: null,
    })

    expect(
      parseEmbedSearchParams('?embed=1&hideHeader=1&theme=dark&lang=en-US'),
    ).toEqual({
      embed: true,
      hideHeader: true,
      theme: 'dark',
      lang: 'en',
    })

    expect(
      parseEmbedSearchParams('?embed=1&theme=invalid&lang=zh-CN'),
    ).toEqual({
      embed: true,
      hideHeader: false,
      theme: null,
      lang: 'zh',
    })
  })
})
