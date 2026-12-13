/**
 * 浏览器草稿。
 *
 * 规则（§6.3）：
 * - key 按「用户 + 考试/练习 + 题目版本」隔离，退出登录时清理；
 * - 草稿不等于提交证据，仅用于恢复编辑内容；
 * - 写入做 300ms 防抖，避免每次按键都写 localStorage。
 */

const PREFIX = 'judge.draft'

export interface DraftPayload {
  sourceCode: string
  /** 记住上次选的语言，恢复草稿时一并恢复 */
  language?: string
  updatedAt: number
}

function keyOf(userId: string, contextKey: string, versionId: string): string {
  return `${PREFIX}.${userId}.${contextKey}.${versionId}`
}

export function readDraft(userId: string, contextKey: string, versionId: string): DraftPayload | null {
  try {
    const raw = localStorage.getItem(keyOf(userId, contextKey, versionId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as DraftPayload
    return typeof parsed.sourceCode === 'string' ? parsed : null
  } catch {
    return null
  }
}

export function writeDraft(
  userId: string,
  contextKey: string,
  versionId: string,
  sourceCode: string,
  language?: string
): void {
  try {
    localStorage.setItem(
      keyOf(userId, contextKey, versionId),
      JSON.stringify({ sourceCode, language, updatedAt: Date.now() } satisfies DraftPayload)
    )
  } catch {
    /* 存储已满或被禁用时静默失败：草稿不是关键路径 */
  }
}

export function clearDraft(userId: string, contextKey: string, versionId: string): void {
  try {
    localStorage.removeItem(keyOf(userId, contextKey, versionId))
  } catch {
    /* 存储被禁用时静默跳过，不阻断主流程 */
  }
}

/** 退出登录或会话失效时清理该用户的全部草稿与参考程序缓存（只清本应用前缀）。 */
export function clearAllDrafts(userId: string): void {
  try {
    const prefix = `${PREFIX}.${userId}.`
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.startsWith(prefix)) keys.push(key)
    }
    keys.forEach((k) => localStorage.removeItem(k))
    // 同步清理历史版本可能遗留的全局标程键，防止共享终端泄密
    localStorage.removeItem('judge.referenceSource')
  } catch {
    /* 存储被禁用时静默跳过，不阻断退出登录 */
  }
}

const SESSION_PREFIXES = ['judge.lastSubmission.', 'judge.refSource.']

/** 清理该用户在 sessionStorage 中的提交恢复键与教师标程缓存。 */
export function clearUserSessionStorage(userId: string): void {
  try {
    const keys: string[] = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i)
      if (!key) continue
      if (SESSION_PREFIXES.some((prefix) => key.startsWith(`${prefix}${userId}.`))) {
        keys.push(key)
      }
    }
    keys.forEach((k) => sessionStorage.removeItem(k))
  } catch {
    /* 存储被禁用时静默跳过 */
  }
}
