import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { BUILTIN_TEMPLATES } from '#/lib/templates'

const DB_SYMBOL = Symbol.for('forms.db.singleton')

function resolveDbPath(): string {
  if (process.env.FORMS_DB_PATH) {
    return process.env.FORMS_DB_PATH
  }
  const prodDir = '/app/data'
  if (process.env.NODE_ENV === 'production' || fs.existsSync(prodDir)) {
    return path.join(prodDir, 'forms.db')
  }
  return path.join(process.cwd(), 'data', 'forms.db')
}

function initSchema(db: Database.Database): void {
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  db.exec(`
    CREATE TABLE IF NOT EXISTS forms (
      id TEXT PRIMARY KEY,
      share_token TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      fields_json TEXT NOT NULL DEFAULT '[]',
      settings_json TEXT NOT NULL DEFAULT '{}',
      creator_id INTEGER NOT NULL DEFAULT 0,
      creator_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_forms_status_updated
      ON forms(status, updated_at DESC);

    CREATE TABLE IF NOT EXISTS form_responses (
      id TEXT PRIMARY KEY,
      form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
      answers_json TEXT NOT NULL DEFAULT '{}',
      submitter_id INTEGER,
      submitter_name TEXT NOT NULL DEFAULT '',
      submitter_avatar TEXT NOT NULL DEFAULT '',
      is_anonymous INTEGER NOT NULL DEFAULT 0,
      client_fingerprint TEXT,
      linked_task_id INTEGER,
      linked_project_id INTEGER,
      linked_task_title TEXT,
      submitted_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_responses_form_submitted
      ON form_responses(form_id, submitted_at DESC);

    CREATE INDEX IF NOT EXISTS idx_responses_form_submitter
      ON form_responses(form_id, submitter_id);

    CREATE TABLE IF NOT EXISTS sys_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_unread_counts (
      userid INTEGER PRIMARY KEY,
      unread_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS uploaded_files (
      id TEXT PRIMARY KEY,
      form_id TEXT,
      field_id TEXT,
      kind TEXT NOT NULL,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
  `)

  // v0.2.0 幂等迁移：为 form_responses 补充 receipt_code 列与唯一索引
  const respCols = db
    .prepare('PRAGMA table_info(form_responses)')
    .all() as Array<{ name: string }>
  if (!respCols.some((c) => c.name === 'receipt_code')) {
    db.exec('ALTER TABLE form_responses ADD COLUMN receipt_code TEXT')
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_responses_receipt_code
      ON form_responses(receipt_code) WHERE receipt_code IS NOT NULL;
  `)
}

function daysAgoIso(days: number, hourOffset = 10): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  d.setHours(hourOffset, Math.floor((days * 17) % 50), 0, 0)
  return d.toISOString()
}

function seedIfEmpty(db: Database.Database): void {
  if (process.env.FORMS_SKIP_SEED === 'true') return
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM forms').get() as { cnt: number }
  if (row.cnt > 0) return

  const csatTpl = BUILTIN_TEMPLATES.find((t) => t.key === 'customer-csat')!
  const eventTpl = BUILTIN_TEMPLATES.find((t) => t.key === 'team-event')!

  const nowIso = new Date().toISOString()
  const form1Id = 'frm_demo_csat'
  const form2Id = 'frm_demo_event'

  const insertForm = db.prepare(`
    INSERT INTO forms (
      id, share_token, title, description, status,
      fields_json, settings_json, creator_id, creator_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  const insertResp = db.prepare(`
    INSERT INTO form_responses (
      id, form_id, answers_json, submitter_id, submitter_name,
      submitter_avatar, is_anonymous, client_fingerprint,
      linked_task_id, linked_project_id, linked_task_title, submitted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  const tx = db.transaction(() => {
    insertForm.run(
      form1Id,
      'demo-satisfaction',
      '2026 产品体验与客户满意度调研',
      '这是一份开箱即用的对外免登录公开问卷示例，包含星级评分、单选、多选与条件显示题，并预置了多条模拟回复供体验统计图表。',
      'published',
      JSON.stringify(csatTpl.fields),
      JSON.stringify({
        accessMode: 'public',
        anonymous: false,
        accessPassword: '',
        maxResponses: null,
        deadlineAt: null,
        limitOnePerUser: false,
        successMessage: csatTpl.successMessage.zh,
        notifyUserIds: [],
      }),
      1,
      '系统预置',
      daysAgoIso(7, 9),
      nowIso,
    )

    const sampleCsatResponses = [
      {
        id: 'rsp_demo_01',
        name: '林晨',
        days: 6,
        hour: 10,
        answers: {
          f_overall: 5,
          f_channel: '项目与任务协作',
          f_highlights: ['界面简洁易用', '响应速度快', '技术支持及时'],
          f_recommend: '非常愿意',
          f_email: 'linchen@example.com',
        },
      },
      {
        id: 'rsp_demo_02',
        name: '周敏',
        days: 5,
        hour: 14,
        answers: {
          f_overall: 4,
          f_channel: '即时通讯与会议',
          f_highlights: ['界面简洁易用', '移动端体验好'],
          f_recommend: '非常愿意',
          f_email: 'zhoumin@example.com',
        },
      },
      {
        id: 'rsp_demo_03',
        name: '陈宇',
        days: 4,
        hour: 11,
        answers: {
          f_overall: 3,
          f_channel: '审批与人事应用',
          f_highlights: ['性价比高'],
          f_recommend: '可能会考虑',
          f_reason: '希望移动端导出统计报表更加快捷，支持自定义筛选条件。',
          f_email: 'chenyu@example.com',
        },
      },
      {
        id: 'rsp_demo_04',
        name: '王雪',
        days: 3,
        hour: 16,
        answers: {
          f_overall: 5,
          f_channel: '项目与任务协作',
          f_highlights: ['界面简洁易用', '响应速度快', '移动端体验好', '性价比高'],
          f_recommend: '非常愿意',
        },
      },
      {
        id: 'rsp_demo_05',
        name: '张浩',
        days: 2,
        hour: 9,
        answers: {
          f_overall: 4,
          f_channel: '定制插件与集成',
          f_highlights: ['技术支持及时', '响应速度快'],
          f_recommend: '非常愿意',
          f_email: 'zhanghao@example.com',
        },
      },
      {
        id: 'rsp_demo_06',
        name: '赵琳',
        days: 1,
        hour: 15,
        answers: {
          f_overall: 5,
          f_channel: '项目与任务协作',
          f_highlights: ['界面简洁易用', '技术支持及时'],
          f_recommend: '非常愿意',
        },
      },
      {
        id: 'rsp_demo_07',
        name: '刘洋',
        days: 0,
        hour: 9,
        answers: {
          f_overall: 4,
          f_channel: '即时通讯与会议',
          f_highlights: ['移动端体验好', '性价比高'],
          f_recommend: '可能会考虑',
          f_reason: '希望增加更多内置表单模板和通知自定义能力。',
          f_email: 'liuyang@example.com',
        },
      },
      {
        id: 'rsp_demo_08',
        name: '孙悦',
        days: 0,
        hour: 11,
        answers: {
          f_overall: 5,
          f_channel: '定制插件与集成',
          f_highlights: ['界面简洁易用', '响应速度快', '技术支持及时'],
          f_recommend: '非常愿意',
        },
      },
    ]

    for (const r of sampleCsatResponses) {
      insertResp.run(
        r.id,
        form1Id,
        JSON.stringify(r.answers),
        null,
        r.name,
        '',
        0,
        null,
        null,
        null,
        null,
        daysAgoIso(r.days, r.hour),
      )
    }

    insertForm.run(
      form2Id,
      'demo-team-event',
      '季度团队户外徒步与露营报名表',
      '内部成员实名报名示例，支持条件显示餐饮偏好与紧急联系电话。',
      'published',
      JSON.stringify(eventTpl.fields),
      JSON.stringify({
        accessMode: 'internal',
        anonymous: false,
        accessPassword: '',
        maxResponses: 50,
        deadlineAt: null,
        limitOnePerUser: true,
        successMessage: eventTpl.successMessage.zh,
        notifyUserIds: [],
      }),
      1,
      '系统预置',
      daysAgoIso(4, 10),
      nowIso,
    )

    const sampleEventResponses = [
      {
        id: 'rsp_evt_01',
        name: '李明',
        days: 3,
        hour: 11,
        answers: {
          f_name: '李明',
          f_dept: '研发部',
          f_attend: '全程参加',
          f_diet: ['常规餐'],
          f_phone: '13800138001',
          f_note: '可以帮忙带露营桌椅',
        },
      },
      {
        id: 'rsp_evt_02',
        name: '陈静',
        days: 2,
        hour: 15,
        answers: {
          f_name: '陈静',
          f_dept: '产品设计',
          f_attend: '全程参加',
          f_diet: ['素食', '不吃辣'],
          f_phone: '13800138002',
        },
      },
      {
        id: 'rsp_evt_03',
        name: '吴涛',
        days: 0,
        hour: 10,
        answers: {
          f_name: '吴涛',
          f_dept: '市场运营',
          f_attend: '仅参加下午场',
          f_diet: ['常规餐'],
          f_note: '上午有客户会议，下午两点汇合',
        },
      },
    ]

    for (const r of sampleEventResponses) {
      insertResp.run(
        r.id,
        form2Id,
        JSON.stringify(r.answers),
        null,
        r.name,
        '',
        0,
        null,
        null,
        null,
        null,
        daysAgoIso(r.days, r.hour),
      )
    }
  })

  tx()
}

export function getDb(): Database.Database {
  const g = globalThis as unknown as Record<symbol, Database.Database | undefined>
  if (g[DB_SYMBOL]) {
    return g[DB_SYMBOL]!
  }

  const dbPath = resolveDbPath()
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  }

  const db = new Database(dbPath)
  initSchema(db)
  seedIfEmpty(db)

  g[DB_SYMBOL] = db
  return db
}

/** 仅用于单元测试重置内存库 */
export function resetDbForTesting(customDb?: Database.Database): Database.Database {
  const g = globalThis as unknown as Record<symbol, Database.Database | undefined>
  if (g[DB_SYMBOL]) {
    try {
      g[DB_SYMBOL]!.close()
    } catch {
      // ignore
    }
  }
  const db = customDb ?? new Database(':memory:')
  initSchema(db)
  g[DB_SYMBOL] = db
  return db
}
