import type { FormTemplate } from '#/lib/types'

export const BUILTIN_TEMPLATES: Array<FormTemplate> = [
  {
    key: 'team-event',
    category: 'event',
    title: {
      zh: '团队活动报名',
      en: 'Team Event Registration',
    },
    description: {
      zh: '快速收集成员参与意向、交通与饮食偏好，适合团建、培训与内部沙龙。',
      en: 'Collect attendance, transportation, and dietary preferences for team events and workshops.',
    },
    defaultAccessMode: 'internal',
    defaultAnonymous: false,
    successMessage: {
      zh: '报名成功！活动前一天将通过 DooTask 通知具体集合时间。',
      en: 'Registration confirmed! Details will be shared in DooTask before the event.',
    },
    fields: [
      {
        id: 'f_name',
        type: 'text',
        title: '姓名 / 昵称',
        placeholder: '请输入您的姓名',
        required: true,
      },
      {
        id: 'f_dept',
        type: 'select',
        title: '所属部门',
        required: true,
        options: ['研发部', '产品设计', '市场运营', '客户成功', '职能支持'],
      },
      {
        id: 'f_attend',
        type: 'radio',
        title: '是否参加本次活动',
        required: true,
        options: ['全程参加', '仅参加下午场', '暂不参加'],
      },
      {
        id: 'f_diet',
        type: 'checkbox',
        title: '餐饮偏好（可多选）',
        required: false,
        options: ['常规餐', '素食', '清真', '不吃辣', '海鲜过敏'],
        condition: {
          fieldId: 'f_attend',
          operator: 'not_equals',
          value: '暂不参加',
        },
      },
      {
        id: 'f_phone',
        type: 'phone',
        title: '紧急联系电话',
        placeholder: '便于活动当天联系',
        required: false,
        condition: {
          fieldId: 'f_attend',
          operator: 'not_equals',
          value: '暂不参加',
        },
      },
      {
        id: 'f_note',
        type: 'textarea',
        title: '其他备注或期望',
        placeholder: '如需要携带家属、拼车需求等',
        required: false,
      },
    ],
  },
  {
    key: 'customer-csat',
    category: 'survey',
    title: {
      zh: '客户满意度调研',
      en: 'Customer Satisfaction Survey',
    },
    description: {
      zh: '对外公开问卷，收集客户整体评分、核心亮点与改进建议，自动生成统计图表。',
      en: 'Public survey to measure customer satisfaction, top features, and improvement ideas.',
    },
    defaultAccessMode: 'public',
    defaultAnonymous: false,
    successMessage: {
      zh: '感谢您的宝贵反馈！您的每一条建议都将帮助我们持续进步。',
      en: 'Thank you for your feedback! Every response helps us improve.',
    },
    fields: [
      {
        id: 'f_overall',
        type: 'rating',
        title: '您对我们产品与服务的整体满意度如何？',
        description: '1 分表示非常不满意，5 分表示非常满意',
        required: true,
        ratingMax: 5,
      },
      {
        id: 'f_channel',
        type: 'radio',
        title: '您主要使用我们的哪项服务？',
        required: true,
        options: ['项目与任务协作', '即时通讯与会议', '审批与人事应用', '定制插件与集成'],
      },
      {
        id: 'f_highlights',
        type: 'checkbox',
        title: '以下哪些方面让您比较满意？（可多选）',
        required: false,
        options: ['界面简洁易用', '响应速度快', '移动端体验好', '技术支持及时', '性价比高'],
      },
      {
        id: 'f_recommend',
        type: 'radio',
        title: '您是否愿意向同行或朋友推荐我们？',
        required: true,
        options: ['非常愿意', '可能会考虑', '暂时不会'],
      },
      {
        id: 'f_reason',
        type: 'textarea',
        title: '有哪些地方最需要我们改进？',
        placeholder: '请告诉我们遇到的问题或期待的功能',
        required: false,
        condition: {
          fieldId: 'f_recommend',
          operator: 'not_equals',
          value: '非常愿意',
        },
      },
      {
        id: 'f_email',
        type: 'email',
        title: '联系邮箱（选填，便于回访）',
        placeholder: 'name@company.com',
        required: false,
      },
    ],
  },
  {
    key: 'bug-intake',
    category: 'intake',
    title: {
      zh: '需求与故障提报',
      en: 'Feature & Bug Intake',
    },
    description: {
      zh: '统一收集产品需求、线上故障与客户工单，支持在回复详情中一键转为 DooTask 任务。',
      en: 'Collect bug reports and feature requests, and convert any submission into a DooTask task in one click.',
    },
    defaultAccessMode: 'public',
    defaultAnonymous: false,
    successMessage: {
      zh: '提报已收到！团队将尽快评估并安排跟进。',
      en: 'Submission received! Our team will triage and follow up shortly.',
    },
    fields: [
      {
        id: 'f_kind',
        type: 'radio',
        title: '提报类型',
        required: true,
        options: ['线上故障 / Bug', '新功能需求', '体验优化建议'],
      },
      {
        id: 'f_title',
        type: 'text',
        title: '一句话标题',
        placeholder: '例如：移动端导出 CSV 时文件名乱码',
        required: true,
      },
      {
        id: 'f_priority',
        type: 'select',
        title: '紧急程度',
        required: true,
        options: ['P0 阻断业务', 'P1 高优先级', 'P2 常规排期', 'P3 低优先级'],
      },
      {
        id: 'f_repro',
        type: 'textarea',
        title: '复现步骤 / 详细描述',
        placeholder: '请描述操作步骤、预期结果与实际现象',
        required: true,
      },
      {
        id: 'f_date',
        type: 'date',
        title: '期望解决日期',
        required: false,
      },
      {
        id: 'f_contact',
        type: 'email',
        title: '提报人邮箱',
        placeholder: '便于同步处理进度',
        required: false,
      },
    ],
  },
  {
    key: 'anonymous-box',
    category: 'feedback',
    title: {
      zh: '内部匿名意见箱',
      en: 'Anonymous Suggestion Box',
    },
    description: {
      zh: '仅限 DooTask 内部成员匿名提交建议与反馈，不记录提交人身份，畅所欲言。',
      en: 'Internal-only anonymous feedback box for DooTask members without recording submitter identity.',
    },
    defaultAccessMode: 'internal',
    defaultAnonymous: true,
    successMessage: {
      zh: '您的匿名建议已安全投递，感谢坦诚反馈！',
      en: 'Your anonymous suggestion has been submitted. Thank you!',
    },
    fields: [
      {
        id: 'f_topic',
        type: 'radio',
        title: '建议归属主题',
        required: true,
        options: ['团队协作流程', '办公环境与福利', '工具与效率', '管理与文化', '其他'],
      },
      {
        id: 'f_mood',
        type: 'rating',
        title: '近期工作体验评分（1-10）',
        required: true,
        ratingMax: 10,
      },
      {
        id: 'f_content',
        type: 'textarea',
        title: '您想反馈的具体内容',
        placeholder: '本问卷已开启匿名收集，不会记录您的姓名和账号',
        required: true,
      },
      {
        id: 'f_expect',
        type: 'textarea',
        title: '您期望的改进方案（选填）',
        placeholder: '如果有具体落地建议，欢迎补充',
        required: false,
      },
    ],
  },
]

export function getTemplateByKey(key: string): FormTemplate | undefined {
  return BUILTIN_TEMPLATES.find((t) => t.key === key)
}
