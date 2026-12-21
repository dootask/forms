import { createContext, useContext, useEffect, useState } from 'react'

export type Locale = 'zh' | 'en'

const MESSAGES: Record<Locale, Record<string, string>> = {
  zh: {
    appTitle: '表单与问卷',
    searchPlaceholder: '搜索表单标题或描述...',
    newBlankForm: '新建空白表单',
    fromTemplate: '从模板创建',
    templatesTitle: '内置实用模板',
    templatesSubtitle: '选择模板一键创建，支持继续可视化编辑题目与条件逻辑',
    useTemplate: '使用此模板',
    statusAll: '全部',
    statusDraft: '草稿',
    statusPublished: '收集中',
    statusPaused: '已暂停',
    statusArchived: '已归档',
    accessPublic: '公开免登录',
    accessInternal: '仅内部成员',
    accessPassword: '密码访问',
    responsesUnit: '份回复',
    emptyForms: '暂无符合条件的表单',
    emptyFormsHint: '点击右上角新建空白表单，或从下方内置模板快速开始',
    actionDesign: '设计',
    actionResponses: '回复与统计',
    actionShare: '分享',
    actionPublish: '发布收集',
    actionPause: '暂停收集',
    actionArchive: '归档',
    actionDuplicate: '复制',
    actionDelete: '删除',
    confirmDeleteForm: '确定删除表单「{title}」？该操作将同时删除所有已收集回复且不可恢复。',
    confirmDeleteResponse: '确定删除这条回复记录？',
    tabDesign: '表单设计',
    tabSettings: '收集与分发',
    tabResponses: '回复列表',
    tabAnalytics: '统计看板',
    save: '保存',
    saving: '保存中...',
    saved: '已保存',
    preview: '实时预览',
    exitPreview: '返回编辑',
    desktopPreview: '桌面预览',
    mobilePreview: '手机预览',
    backToList: '返回列表',
    formTitlePlaceholder: '输入表单标题',
    formDescPlaceholder: '输入表单说明或填写引导（可选）',
    addFieldTitle: '添加题目',
    fieldText: '单行文本',
    fieldTextarea: '多行文本',
    fieldRadio: '单选题',
    fieldCheckbox: '多选题',
    fieldSelect: '下拉选择',
    fieldNumber: '数字',
    fieldRating: '星级评分',
    fieldDate: '日期',
    fieldEmail: '邮箱',
    fieldPhone: '手机号',
    required: '必填',
    fieldTitlePlaceholder: '请输入题目标题',
    fieldDescPlaceholder: '题目补充说明（可选）',
    fieldPlaceholderLabel: '占位提示语',
    addOption: '添加选项',
    ratingScale: '评分制',
    rating5: '1–5 星',
    rating10: '1–10 分',
    conditionLogic: '条件显示逻辑',
    conditionNone: '始终显示（无条件）',
    conditionWhen: '当题目',
    conditionEquals: '等于',
    conditionNotEquals: '不等于',
    conditionIncludes: '包含',
    conditionValuePlaceholder: '匹配选项或值',
    noFieldsYet: '还没有题目，点击左侧题型卡片开始添加',
    settingsAccessMode: '访问模式',
    settingsAccessPublicDesc: '任何人可通过链接免登录填写',
    settingsAccessInternalDesc: '仅限 DooTask 成员填写',
    settingsAccessPasswordDesc: '公开链接，但需输入访问密码后提交',
    settingsAnonymous: '内部匿名收集',
    settingsAnonymousDesc: '开启后不记录提交人的 DooTask 姓名与账号',
    settingsPassword: '访问密码',
    settingsPasswordPlaceholder: '设置填写访问密码',
    settingsMaxResponses: '总份数上限',
    settingsMaxResponsesPlaceholder: '不填表示不限制',
    settingsDeadline: '收集截止时间',
    settingsLimitOne: '限填一次',
    settingsLimitOneDesc: '限制同一成员或同一浏览器仅可提交一次',
    settingsSuccessMsg: '提交成功提示文案',
    settingsSuccessMsgPlaceholder: '提交成功，感谢您的参与！',
    settingsNotifyUsers: '订阅与新提交通知人',
    settingsNotifyUsersDesc: '收到新回复（含外部免登录填写）时通过「表单与问卷」机器人自动推送并更新未读角标',
    pickUsers: '选择成员',
    clearUsers: '清空',
    subscribe: '订阅通知',
    subscribed: '已订阅',
    subscribedToast: '已订阅该表单的新回复通知',
    unsubscribedToast: '已取消订阅该表单的新回复通知',
    botStatusReady: '机器人通知通道已就绪',
    botStatusPending: '机器人将在首次发送或保存后自动初始化',
    sendTestNotify: '发送测试通知',
    sendingTestNotify: '发送中...',
    testNotifySent: '测试通知已发送至您的 DooTask 对话',
    shareTitle: '分享与二维码',
    shareLinkLabel: '填写链接',
    copyLink: '复制链接',
    copied: '已复制链接',
    openInNewTab: '新窗口打开',
    qrHint: '微信 / 浏览器扫码即可直接填写',
    notPublishedHint: '当前表单尚未发布，发布后访客才能提交。',
    publishNow: '立即发布',
    searchResponsesPlaceholder: '搜索提交人或回复内容...',
    exportCsv: '导出 CSV',
    noResponsesYet: '暂无回复数据',
    submitter: '提交人',
    submittedAt: '提交时间',
    linkedTask: '关联任务',
    responseDetail: '回复详情',
    convertToTask: '一键转 DooTask 任务',
    selectProject: '选择目标项目',
    taskTitleLabel: '任务标题',
    taskAssigneesLabel: '负责人（可选）',
    createTaskBtn: '生成 DooTask 任务',
    creatingTask: '正在创建...',
    openLinkedTask: '在 DooTask 中打开任务',
    taskCreatedSuccess: '已成功创建 DooTask 任务',
    statsTotal: '总回收数',
    statsToday: '今日新增',
    statsFields: '题目数',
    statsTrend: '提交趋势',
    days7: '近 7 天',
    days14: '近 14 天',
    answeredCount: '有效填写 {n} 人',
    avgScore: '平均分',
    publicSubmit: '提交表单',
    publicSubmitting: '提交中...',
    publicReset: '再填一份',
    publicPasswordRequired: '此表单受密码保护，请输入访问密码解锁题目',
    unlockForm: '验证并打开表单',
    unlocking: '验证中...',
    projectsLoadFailed: '加载项目列表失败',
    retry: '重试',
    publicClosedNotPublished: '该表单尚未发布',
    publicClosedPaused: '该表单已暂停收集',
    publicClosedArchived: '该表单已归档',
    publicClosedQuota: '该表单已达到收集份数上限',
    publicClosedDeadline: '该表单已超过截止时间',
    publicInternalOnly: '此表单仅限 DooTask 内部成员填写，请在 DooTask 应用内打开。',
    publicGuestName: '您的称呼（选填）',
    publicGuestNamePlaceholder: '选填，便于联系或区分记录',
    loading: '加载中...',
  },
  en: {
    appTitle: 'Forms',
    searchPlaceholder: 'Search form title or description...',
    newBlankForm: 'New Form',
    fromTemplate: 'Templates',
    templatesTitle: 'Built-in Templates',
    templatesSubtitle: 'Start from a ready-made template and customize fields & conditional logic',
    useTemplate: 'Use Template',
    statusAll: 'All',
    statusDraft: 'Draft',
    statusPublished: 'Collecting',
    statusPaused: 'Paused',
    statusArchived: 'Archived',
    accessPublic: 'Public',
    accessInternal: 'Internal Only',
    accessPassword: 'Password',
    responsesUnit: 'responses',
    emptyForms: 'No forms found',
    emptyFormsHint: 'Create a blank form or start quickly from a template',
    actionDesign: 'Design',
    actionResponses: 'Responses',
    actionShare: 'Share',
    actionPublish: 'Publish',
    actionPause: 'Pause',
    actionArchive: 'Archive',
    actionDuplicate: 'Duplicate',
    actionDelete: 'Delete',
    confirmDeleteForm: 'Delete form "{title}"? All collected responses will also be deleted permanently.',
    confirmDeleteResponse: 'Delete this response record?',
    tabDesign: 'Designer',
    tabSettings: 'Distribution',
    tabResponses: 'Responses',
    tabAnalytics: 'Analytics',
    save: 'Save',
    saving: 'Saving...',
    saved: 'Saved',
    preview: 'Preview',
    exitPreview: 'Edit',
    desktopPreview: 'Desktop',
    mobilePreview: 'Mobile',
    backToList: 'Back',
    formTitlePlaceholder: 'Enter form title',
    formDescPlaceholder: 'Form description or instructions (optional)',
    addFieldTitle: 'Add Field',
    fieldText: 'Short Text',
    fieldTextarea: 'Long Text',
    fieldRadio: 'Single Choice',
    fieldCheckbox: 'Multiple Choice',
    fieldSelect: 'Dropdown',
    fieldNumber: 'Number',
    fieldRating: 'Star Rating',
    fieldDate: 'Date',
    fieldEmail: 'Email',
    fieldPhone: 'Phone',
    required: 'Required',
    fieldTitlePlaceholder: 'Question title',
    fieldDescPlaceholder: 'Helper description (optional)',
    fieldPlaceholderLabel: 'Placeholder',
    addOption: 'Add option',
    ratingScale: 'Scale',
    rating5: '1–5 Stars',
    rating10: '1–10 Scale',
    conditionLogic: 'Conditional Visibility',
    conditionNone: 'Always visible',
    conditionWhen: 'Show when',
    conditionEquals: 'equals',
    conditionNotEquals: 'not equals',
    conditionIncludes: 'includes',
    conditionValuePlaceholder: 'Target value',
    noFieldsYet: 'No questions yet. Pick a field type on the left to begin.',
    settingsAccessMode: 'Access Mode',
    settingsAccessPublicDesc: 'Anyone with the link can fill without logging in',
    settingsAccessInternalDesc: 'Restricted to DooTask workspace members',
    settingsAccessPasswordDesc: 'Public link protected by an access password',
    settingsAnonymous: 'Anonymous Internal Mode',
    settingsAnonymousDesc: 'Hide DooTask submitter name and ID on responses',
    settingsPassword: 'Access Password',
    settingsPasswordPlaceholder: 'Set access password',
    settingsMaxResponses: 'Response Limit',
    settingsMaxResponsesPlaceholder: 'Leave empty for unlimited',
    settingsDeadline: 'Deadline',
    settingsLimitOne: 'Limit to 1 response',
    settingsLimitOneDesc: 'Allow each user or browser to submit only once',
    settingsSuccessMsg: 'Success Message',
    settingsSuccessMsgPlaceholder: 'Thank you for your submission!',
    settingsNotifyUsers: 'Subscribers & Submission Notifications',
    settingsNotifyUsersDesc: 'Push instant DooTask bot notifications and update menu badge on every new response',
    pickUsers: 'Select Members',
    clearUsers: 'Clear',
    subscribe: 'Subscribe',
    subscribed: 'Subscribed',
    subscribedToast: 'Subscribed to new response notifications',
    unsubscribedToast: 'Unsubscribed from new response notifications',
    botStatusReady: 'Bot notification channel ready',
    botStatusPending: 'Bot initializes automatically on first use',
    sendTestNotify: 'Send Test Notification',
    sendingTestNotify: 'Sending...',
    testNotifySent: 'Test notification sent to your DooTask chat',
    shareTitle: 'Share & QR Code',
    shareLinkLabel: 'Form URL',
    copyLink: 'Copy Link',
    copied: 'Link copied',
    openInNewTab: 'Open Link',
    qrHint: 'Scan to open and submit directly',
    notPublishedHint: 'This form is not published yet. Publish it to accept responses.',
    publishNow: 'Publish Now',
    searchResponsesPlaceholder: 'Search submitter or answer...',
    exportCsv: 'Export CSV',
    noResponsesYet: 'No responses yet',
    submitter: 'Submitter',
    submittedAt: 'Submitted At',
    linkedTask: 'Linked Task',
    responseDetail: 'Response Detail',
    convertToTask: 'Convert to DooTask Task',
    selectProject: 'Target Project',
    taskTitleLabel: 'Task Title',
    taskAssigneesLabel: 'Assignees (Optional)',
    createTaskBtn: 'Create DooTask Task',
    creatingTask: 'Creating...',
    openLinkedTask: 'Open Task in DooTask',
    taskCreatedSuccess: 'DooTask task created',
    statsTotal: 'Total Responses',
    statsToday: 'Today',
    statsFields: 'Questions',
    statsTrend: 'Submission Trend',
    days7: 'Last 7 days',
    days14: 'Last 14 days',
    answeredCount: '{n} answered',
    avgScore: 'Average',
    publicSubmit: 'Submit',
    publicSubmitting: 'Submitting...',
    publicReset: 'Submit Another',
    publicPasswordRequired: 'This form is password protected. Enter the password to unlock.',
    unlockForm: 'Unlock Form',
    unlocking: 'Verifying...',
    projectsLoadFailed: 'Failed to load projects',
    retry: 'Retry',
    publicClosedNotPublished: 'This form is not published yet',
    publicClosedPaused: 'This form is currently paused',
    publicClosedArchived: 'This form has been archived',
    publicClosedQuota: 'This form has reached its response limit',
    publicClosedDeadline: 'The deadline for this form has passed',
    publicInternalOnly: 'This form is only available to DooTask members. Please open it inside DooTask.',
    publicGuestName: 'Your Name (Optional)',
    publicGuestNamePlaceholder: 'Optional display name',
    loading: 'Loading...',
  },
}

let currentLocale: Locale = 'zh'
const listeners = new Set<(l: Locale) => void>()

/** 支持 zh-CHT / zh-TW / zh-HK -> zh -> en 回退 */
export function normalizeLocale(raw?: string | null): Locale {
  if (!raw) return 'zh'
  const lower = raw.trim().toLowerCase()
  if (lower.startsWith('zh')) return 'zh'
  if (lower.startsWith('en')) return 'en'
  return 'en'
}

export function getAppLocale(): Locale {
  return currentLocale
}

export function setAppLocale(next: Locale): void {
  if (currentLocale === next) return
  currentLocale = next
  for (const fn of listeners) fn(next)
}

export function translate(key: string, vars?: Record<string, string | number>): string {
  let msg = MESSAGES[currentLocale][key] ?? MESSAGES.zh[key] ?? key
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      msg = msg.replaceAll(`{${k}}`, String(v))
    }
  }
  return msg
}

interface LocaleContextValue {
  locale: Locale
  setLocale: (l: Locale) => void
  t: (key: string, vars?: Record<string, string | number>) => string
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: 'zh',
  setLocale: () => {},
  t: (k) => k,
})

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLoc] = useState<Locale>('zh')

  useEffect(() => {
    const qp = new URLSearchParams(window.location.search).get('lang')
    const initial = qp
      ? normalizeLocale(qp)
      : normalizeLocale(navigator.language)
    currentLocale = initial
    setLoc(initial)

    const onChange = (next: Locale) => setLoc(next)
    listeners.add(onChange)
    return () => {
      listeners.delete(onChange)
    }
  }, [])

  return (
    <LocaleContext.Provider
      value={{
        locale,
        setLocale: setAppLocale,
        t: (key, vars) => {
          let msg = MESSAGES[locale][key] ?? MESSAGES.zh[key] ?? key
          if (vars) {
            for (const [k, v] of Object.entries(vars)) {
              msg = msg.replaceAll(`{${k}}`, String(v))
            }
          }
          return msg
        },
      }}
    >
      {children}
    </LocaleContext.Provider>
  )
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext)
}
