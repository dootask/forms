import { getDb } from '#/lib/db'
import type { DooTaskProjectLite } from '#/lib/types'

const TOKEN_TTL_MS = 60_000
const DEFAULT_BOT_NAME = '表单与问卷'

function serverUrl(): string {
  return (process.env.DOOTASK_SERVER || 'http://nginx').replace(/\/+$/, '')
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
  getUserInfo: (noCache?: boolean) => Promise<{
    userid: number
    identity?: Array<string>
    nickname?: string
    email?: string
    userimg?: string
  }>
}

async function makeClient(token: string): Promise<DTClient | null> {
  try {
    const mod = await import('@dootask/tools')
    const Ctor = (
      mod as unknown as { DooTaskClient: new (o: unknown) => DTClient }
    ).DooTaskClient
    return new Ctor({ token, server: serverUrl(), timeoutMs: 8000 })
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
  customTokenVerifier: ((token: string) => Promise<VerifiedUser | null>) | null
}

const SERVER_STATE_KEY = Symbol.for('forms.server-state')

function serverState(): ServerState {
  const g = globalThis as unknown as Record<symbol, ServerState | undefined>
  return (g[SERVER_STATE_KEY] ??= {
    tokenCache: new Map(),
    customTokenVerifier: null,
  })
}

export function setTokenVerifierForTesting(
  fn: ((token: string) => Promise<VerifiedUser | null>) | null,
): void {
  const s = serverState()
  s.customTokenVerifier = fn
  s.tokenCache.clear()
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
    return value
  } catch {
    return null
  }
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

function getCachedBotToken(): string | null {
  try {
    const db = getDb()
    const row = db
      .prepare('SELECT value FROM sys_settings WHERE key = ?')
      .get('bot_token') as { value: string } | undefined
    return row?.value || null
  } catch {
    return null
  }
}

/**
 * 可选提交通知：若表单配置了 notifyUserIds，则尝试通过已缓存机器人 token 或当前操作者 token 发送私信通知。
 * 任何失败静默忽略，绝不阻断表单提交。
 */
export async function sendSubmissionNotifications(params: {
  notifyUserIds: Array<number>
  formTitle: string
  submitterName: string
  summaryText: string
  operatorToken?: string | null
}): Promise<void> {
  if (!params.notifyUserIds.length) return
  const botToken = getCachedBotToken()
  const token = botToken || params.operatorToken
  if (!token) return

  const text = `📋 **${params.formTitle}** 收到新回复\n提交人：${params.submitterName}\n${params.summaryText}`

  try {
    const client = await makeClient(token)
    if (!client) return

    for (const userid of params.notifyUserIds.slice(0, 10)) {
      try {
        if (botToken) {
          await client.sendBotMessage({
            userid,
            text,
            bot_name: DEFAULT_BOT_NAME,
          })
        } else {
          const dlg = await client.post<{ id?: number }>('/api/dialog/open/user', {
            userid,
          })
          if (dlg?.id) {
            await client.post('/api/dialog/msg/sendtext', {
              dialog_id: dlg.id,
              text,
            })
          }
        }
      } catch {
        // 静默容错
      }
    }
  } catch {
    // 静默容错
  }
}
