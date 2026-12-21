import {
  getBotConfig,
  incrementUserUnreadCount,
  setBotConfig,
} from '#/lib/repo/settings'
import type { DooTaskProjectLite, UserLite } from '#/lib/types'

const TOKEN_TTL_MS = 60_000
const DEFAULT_BOT_NAME = '表单与问卷'

function serverUrl(): string {
  return (process.env.DOOTASK_SERVER || 'http://nginx').replace(/\/+$/, '')
}

function appId(): string {
  return process.env.DOOTASK_APP_ID || 'forms'
}

export function normalizeAvatar(raw?: string): string | undefined {
  if (!raw) return undefined
  let s = raw.trim()
  if (!s) return undefined
  s = s.replace(/^\{\{RemoteURL\}\}\/?/, '/')
  const origin = serverUrl().replace(/\/+$/, '')
  if (origin && s.startsWith(origin)) s = s.slice(origin.length)
  s = s.replace(/^https?:\/\/(nginx|localhost|127\.0\.0\.1)(:\d+)?/i, '')
  return s || undefined
}

type DTClient = {
  get: <T = unknown>(api: string, params?: unknown) => Promise<T>
  post: <T = unknown>(api: string, body?: unknown) => Promise<T>
  sendBotMessage: <T = unknown>(message: {
    userid: number
    text: string
    bot_type?: string
    bot_name?: string
    silence?: boolean
  }) => Promise<T>
  setAppBadge: (
    userid: number,
    options: { count?: number; dot?: boolean; menuKey?: string },
  ) => Promise<unknown>
  getUserBasic: (userid: number) => Promise<{
    userid: number
    nickname?: string
    email?: string
    userimg?: string
  }>
  getUserInfo: (noCache?: boolean) => Promise<{
    userid: number
    identity?: Array<string>
    nickname?: string
    email?: string
    userimg?: string
  }>
}

async function makeClient(
  token: string,
  extra?: { appid?: string; secret?: string },
): Promise<DTClient | null> {
  try {
    const mod = await import('@dootask/tools')
    const Ctor = (
      mod as unknown as { DooTaskClient: new (o: unknown) => DTClient }
    ).DooTaskClient
    return new Ctor({
      token,
      server: serverUrl(),
      timeoutMs: 8000,
      ...(extra ?? {}),
    })
  } catch {
    return null
  }
}

export interface VerifiedUser {
  userid: number
  nickname: string
  email?: string
  avatar?: string
  identity: Array<string>
}

interface ServerState {
  tokenCache: Map<string, { value: VerifiedUser; expiresAt: number }>
  userCache: Map<number, UserLite>
  customTokenVerifier: ((token: string) => Promise<VerifiedUser | null>) | null
  customNotifySender:
    | ((userid: number, text: string, operatorToken: string | null) => Promise<boolean>)
    | null
}

const SERVER_STATE_KEY = Symbol.for('forms.server-state')

function serverState(): ServerState {
  const g = globalThis as unknown as Record<symbol, ServerState | undefined>
  return (g[SERVER_STATE_KEY] ??= {
    tokenCache: new Map(),
    userCache: new Map(),
    customTokenVerifier: null,
    customNotifySender: null,
  })
}

export function setTokenVerifierForTesting(
  fn: ((token: string) => Promise<VerifiedUser | null>) | null,
): void {
  const s = serverState()
  s.customTokenVerifier = fn
  s.tokenCache.clear()
}

export function setNotifySenderForTesting(
  fn:
    | ((userid: number, text: string, operatorToken: string | null) => Promise<boolean>)
    | null,
): void {
  serverState().customNotifySender = fn
}

export async function verifyUserToken(
  token: string | null,
): Promise<VerifiedUser | null> {
  if (!token) return null
  const s = serverState()
  if (s.customTokenVerifier) {
    return s.customTokenVerifier(token)
  }

  const now = Date.now()
  const hit = s.tokenCache.get(token)
  if (hit && hit.expiresAt > now) {
    return hit.value
  }

  try {
    const client = await makeClient(token)
    if (!client) return null
    const info = await client.getUserInfo(true)
    const userid = Number(info.userid)
    if (!Number.isFinite(userid) || userid <= 0) return null

    const value: VerifiedUser = {
      userid,
      nickname: info.nickname?.trim() || `用户#${userid}`,
      email: info.email || undefined,
      avatar: normalizeAvatar(info.userimg),
      identity: Array.isArray(info.identity) ? info.identity : [],
    }
    s.tokenCache.set(token, { value, expiresAt: now + TOKEN_TTL_MS })
    s.userCache.set(userid, {
      userid,
      nickname: value.nickname,
      email: value.email,
      avatar: value.avatar,
    })
    return value
  } catch {
    return null
  }
}

/** 批量解析 DooTask 用户基本信息（昵称、头像）并短缓存 */
export async function resolveUsers(
  userIds: Array<number>,
  operatorToken?: string | null,
): Promise<Record<number, UserLite>> {
  const s = serverState()
  const result: Record<number, UserLite> = {}
  const missing: Array<number> = []

  for (const rawId of userIds) {
    const id = Number(rawId)
    if (!Number.isInteger(id) || id <= 0) continue
    const cached = s.userCache.get(id)
    if (cached) result[id] = cached
    else if (!missing.includes(id)) missing.push(id)
  }

  const effectiveToken = operatorToken || getBotConfig().token
  if (missing.length > 0 && effectiveToken) {
    const client = await makeClient(effectiveToken)
    if (client) {
      await Promise.all(
        missing.map(async (id) => {
          try {
            const u = await client.getUserBasic(id)
            const lite: UserLite = {
              userid: id,
              nickname: u.nickname?.trim() || `用户#${id}`,
              email: u.email,
              avatar: normalizeAvatar(u.userimg),
            }
            s.userCache.set(id, lite)
            result[id] = lite
          } catch {
            result[id] = { userid: id, nickname: `用户#${id}` }
          }
        }),
      )
    }
  }

  for (const id of missing) {
    if (!(id in result)) {
      result[id] = { userid: id, nickname: `用户#${id}` }
    }
  }
  return result
}

/** 列出当前用户可访问的 DooTask 项目列表（用于回复一键转任务） */
export async function listDooTaskProjects(
  token: string | null,
): Promise<Array<DooTaskProjectLite>> {
  if (!token) {
    if (process.env.NODE_ENV !== 'production') {
      return [
        { id: 101, name: '产品需求与迭代（演示项目）', desc: '本地演示项目' },
        { id: 102, name: '客户反馈跟进（演示项目）', desc: '本地演示项目' },
      ]
    }
    return []
  }

  const client = await makeClient(token)
  if (!client) return []

  const res = await client.get<{
    data?: Array<{ id?: number; name?: string; desc?: string; personal?: number }>
    list?: Array<{ id?: number; name?: string; desc?: string; personal?: number }>
  }>('/api/project/lists', {
    archived: 'no',
    getstatistics: 'no',
    pagesize: 100,
  })

  const rawList = Array.isArray(res?.data)
    ? res.data
    : Array.isArray(res?.list)
      ? res.list
      : Array.isArray(res)
        ? (res as Array<{ id?: number; name?: string; desc?: string; personal?: number }>)
        : []

  return rawList
    .filter((p) => Number(p.id) > 0 && p.name)
    .map((p) => ({
      id: Number(p.id),
      name: String(p.name),
      desc: p.desc ? String(p.desc) : undefined,
      personal: typeof p.personal === 'number' ? p.personal : undefined,
    }))
}

/** 将表单回复转为 DooTask 任务 */
export async function createDooTaskTask(
  token: string | null,
  input: {
    projectId: number
    name: string
    content: string
    ownerIds?: Array<number>
  },
): Promise<{ taskId: number; name: string }> {
  if (!token && process.env.NODE_ENV !== 'production') {
    return {
      taskId: Math.floor(10000 + Math.random() * 90000),
      name: input.name,
    }
  }
  if (!token) {
    throw new Error('缺少 DooTask 应用令牌，无法创建任务')
  }

  const client = await makeClient(token)
  if (!client) {
    throw new Error('无法初始化 DooTask 客户端')
  }

  const payload: Record<string, unknown> = {
    project_id: input.projectId,
    name: input.name,
    content: input.content,
  }
  if (input.ownerIds && input.ownerIds.length > 0) {
    payload.owner = input.ownerIds
  }

  const created = await client.post<{ id?: number; name?: string }>(
    '/api/project/task/add',
    payload,
  )
  const taskId = Number(created?.id)
  if (!Number.isFinite(taskId) || taskId <= 0) {
    throw new Error('主程序未返回有效的任务 ID')
  }

  return {
    taskId,
    name: created?.name ? String(created.name) : input.name,
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

async function fetchBotToken(
  client: DTClient,
  botUserId: number,
): Promise<string | null> {
  try {
    const dlg = await client.post<{ id?: number }>('/api/dialog/open/user', {
      userid: botUserId,
    })
    const dialogId = Number(dlg.id) || null
    if (!dialogId) return null

    await client.post('/api/dialog/msg/sendtext', {
      dialog_id: dialogId,
      text: '/token',
    })

    for (let i = 0; i < 6; i++) {
      await delay(1500)
      const res = await client.get<{
        list?: Array<{
          type?: string
          msg?: { type?: string; data?: { token?: string } }
        }>
      }>('/api/dialog/msg/list', { dialog_id: dialogId, take: 10 })
      const list = Array.isArray(res.list) ? res.list : []
      for (const m of list) {
        if (
          m.type === 'template' &&
          m.msg?.type === '/token' &&
          m.msg.data?.token
        ) {
          return String(m.msg.data.token)
        }
      }
    }
    return null
  } catch (e) {
    console.error('[forms] fetchBotToken failed:', (e as Error).message)
    return null
  }
}

let ensureBotInFlight: Promise<{ userid: number | null; token: string } | null> | null =
  null

/**
 * 查找或创建「表单与问卷」通知机器人并缓存其 token 到 sys_settings.bot_token。
 * 并发触发时合并为单次发现流程；失败返回 null 不阻断主业务。
 */
export async function ensureBot(
  operatorToken: string | null,
): Promise<{ userid: number | null; token: string } | null> {
  const cached = getBotConfig()
  if (cached.token) {
    return { userid: cached.userid, token: cached.token }
  }
  if (!operatorToken) return null

  if (ensureBotInFlight) return ensureBotInFlight

  ensureBotInFlight = (async () => {
    try {
      const client = await makeClient(operatorToken)
      if (!client) return null
      const name = cached.name || DEFAULT_BOT_NAME

      let botId: number | null = null
      try {
        const list = await client.get<{
          list?: Array<{ id?: number; name?: string }>
        }>('/api/users/bot/list')
        const found = (list.list ?? []).find((b) => b.name === name)
        if (found) botId = Number(found.id) || null
      } catch {
        /* 列表查询失败则走新建 */
      }

      if (!botId) {
        const created = await client.post<{ id?: number }>(
          '/api/users/bot/edit',
          { name },
        )
        botId = Number(created.id) || null
      }
      if (!botId) return null

      const token = await fetchBotToken(client, botId)
      if (!token) return null

      setBotConfig({ userid: botId, token, name })
      return { userid: botId, token }
    } catch (e) {
      console.error('[forms] ensureBot failed:', (e as Error).message)
      return null
    } finally {
      ensureBotInFlight = null
    }
  })()

  return ensureBotInFlight
}

/**
 * 以「表单与问卷」机器人身份向目标用户发送 Markdown 私信通知。
 * 优先复用缓存的 bot_token（支持外部免登录游客提交时无人值守推送）。
 */
export async function notifyUser(
  userid: number,
  text: string,
  operatorToken: string | null = null,
): Promise<boolean> {
  if (!userid || userid <= 0 || !text) return false
  const s = serverState()
  if (s.customNotifySender) {
    return s.customNotifySender(userid, text, operatorToken)
  }

  try {
    const bot = await ensureBot(operatorToken)
    if (bot?.token) {
      const client = await makeClient(bot.token)
      if (client) {
        const dlg = await client.post<{ id?: number }>(
          '/api/dialog/open/user',
          { userid },
        )
        const dialogId = Number(dlg.id) || null
        if (dialogId) {
          await client.post('/api/dialog/msg/sendtext', {
            dialog_id: dialogId,
            text,
            text_type: 'md',
          })
          return true
        }
      }
    }

    if (operatorToken) {
      const client = await makeClient(operatorToken)
      if (client) {
        await client.sendBotMessage({
          userid,
          text,
          bot_name: DEFAULT_BOT_NAME,
        })
        return true
      }
    }

    return false
  } catch (e) {
    console.error('[forms] notifyUser failed:', (e as Error).message)
    return false
  }
}

/** 同步目标用户在 DooTask 菜单上的未读角标 */
export async function syncUserBadge(userid: number, count: number): Promise<void> {
  const secret = process.env.APP_SECRET?.trim()
  if (!secret || !userid || userid <= 0) return
  try {
    const client = await makeClient('', { appid: appId(), secret })
    if (!client) return
    if (count > 0) {
      await client.setAppBadge(userid, { count, menuKey: 'home' })
    } else {
      await client.setAppBadge(userid, { count: 0, dot: false, menuKey: 'home' })
    }
  } catch (e) {
    console.error('[forms] syncUserBadge failed:', (e as Error).message)
  }
}

function formatLocalTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 构造 DooTask 聊天卡片内的 open-micro-app 按钮，点击直达表单/回复详情（menu key = detail） */
export function buildOpenFormCard(
  query: Record<string, string>,
  label: string,
): string {
  const id = process.env.DOOTASK_APP_ID?.trim() || 'forms'
  const encoded = JSON.stringify(query)
  return `> <div class="open-micro-app" data-app-id="${id}" data-app-key="detail" data-app-query='${encoded}'>${label}</div>`
}

/**
 * 表单收到新回复后，向所有订阅者发送机器人 Markdown 通知并更新未读角标。
 * 任何异常仅记日志，绝不阻断提交主流程。
 */
export async function sendSubmissionNotifications(params: {
  formId: string
  responseId: string
  notifyUserIds: Array<number>
  formTitle: string
  submitterName: string
  submittedAt: string
  totalResponses: number
  summaryText: string
  operatorToken?: string | null
}): Promise<void> {
  if (!params.notifyUserIds.length) return

  const lines = [
    `**【表单新回复】${params.formTitle}**`,
    `- **提交人**：${params.submitterName}`,
    `- **提交时间**：${formatLocalTime(params.submittedAt)}`,
    `- **累计回复**：第 ${params.totalResponses} 份`,
  ]
  if (params.summaryText.trim()) {
    lines.push('', params.summaryText.trim())
  }
  lines.push(
    '',
    buildOpenFormCard(
      {
        formId: params.formId,
        responseId: params.responseId,
        tab: 'responses',
      },
      '查看回复详情',
    ),
  )
  const mdText = lines.join('\n')

  for (const userid of params.notifyUserIds.slice(0, 20)) {
    try {
      await notifyUser(userid, mdText, params.operatorToken ?? null)
      const unread = incrementUserUnreadCount(userid)
      await syncUserBadge(userid, unread)
    } catch (e) {
      console.error(
        `[forms] sendSubmissionNotifications failed for uid=${userid}:`,
        (e as Error).message,
      )
    }
  }
}
