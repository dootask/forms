import { getDb } from '#/lib/db'

export interface BotConfig {
  userid: number | null
  token: string | null
  name: string
}

export function getBotConfig(): BotConfig {
  const db = getDb()
  const rows = db
    .prepare(
      `SELECT key, value FROM sys_settings WHERE key IN ('bot_userid', 'bot_token', 'bot_name')`,
    )
    .all() as Array<{ key: string; value: string }>
  const map = new Map(rows.map((r) => [r.key, r.value]))
  const uid = Number(map.get('bot_userid') || 0)
  return {
    userid: Number.isInteger(uid) && uid > 0 ? uid : null,
    token: map.get('bot_token')?.trim() || null,
    name: map.get('bot_name')?.trim() || '表单与问卷',
  }
}

export function setBotConfig(cfg: {
  userid: number
  token: string
  name: string
}): void {
  const db = getDb()
  const upsert = db.prepare(
    `INSERT INTO sys_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  )
  const tx = db.transaction(() => {
    upsert.run('bot_userid', String(cfg.userid))
    upsert.run('bot_token', cfg.token)
    upsert.run('bot_name', cfg.name)
  })
  tx()
}

export function incrementUserUnreadCount(userid: number): number {
  const db = getDb()
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO user_unread_counts (userid, unread_count, updated_at)
     VALUES (?, 1, ?)
     ON CONFLICT(userid) DO UPDATE SET
       unread_count = user_unread_counts.unread_count + 1,
       updated_at = excluded.updated_at`,
  ).run(userid, now)
  const row = db
    .prepare('SELECT unread_count FROM user_unread_counts WHERE userid = ?')
    .get(userid) as { unread_count: number } | undefined
  return row?.unread_count ?? 1
}

export function clearUserUnreadCount(userid: number): void {
  const db = getDb()
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO user_unread_counts (userid, unread_count, updated_at)
     VALUES (?, 0, ?)
     ON CONFLICT(userid) DO UPDATE SET
       unread_count = 0,
       updated_at = excluded.updated_at`,
  ).run(userid, now)
}
