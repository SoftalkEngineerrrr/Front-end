import type { JudgeTaskRow, Role } from '../types'
import { audits, currentUser, requireRole, submissions, toPublicUser, users, type MockUser } from './data'
import { asRecord, iso, MockError, now, paginate, uuid, type RouteResult } from './helpers'
import { submissionDetail } from './judge'

export function handleAdminRoute(
  method: string,
  seg: string[],
  query: URLSearchParams,
  body: unknown
): RouteResult {
  const [a, b, c, d] = seg
  if (a !== 'admin') return { handled: false }
  const payload = asRecord(body)

  if (b === 'users' && !c && method === 'GET') {
    requireRole('ADMIN')
    return { handled: true, value: paginate(users.map(toPublicUser), query) }
  }

  if (b === 'users' && !c && method === 'POST') {
    requireRole('ADMIN')
    const username = String(payload.username ?? '').trim()
    if (username.length < 3) throw new MockError(422, 'INVALID_USERNAME', '用户名至少 3 个字符')
    if (users.some((u) => u.username === username)) {
      throw new MockError(409, 'USERNAME_TAKEN', '用户名已存在')
    }
    const user: MockUser = {
      id: String(100 + users.length),
      username,
      displayName: String(payload.displayName ?? username),
      role: (payload.role as Role) ?? 'STUDENT',
      status: 'ACTIVE',
      password: String(payload.initialPassword ?? 'demo1234')
    }
    users.push(user)
    return { handled: true, value: toPublicUser(user) }
  }

  if (b === 'users' && c && d === 'status' && method === 'PATCH') {
    requireRole('ADMIN')
    const user = users.find((u) => u.id === c)
    if (!user) throw new MockError(404, 'RESOURCE_NOT_FOUND', '用户不存在')
    user.status = payload.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE'
    audits.unshift({
      id: uuid(),
      actorName: currentUser().displayName,
      action: user.status === 'DISABLED' ? 'ACCOUNT_DISABLED' : 'ACCOUNT_ENABLED',
      targetType: 'user',
      targetId: user.id,
      detail: user.status === 'DISABLED' ? '停用账户并撤销全部会话' : '启用账户',
      createdAt: iso(now())
    })
    return { handled: true, value: toPublicUser(user) }
  }

  if (b === 'judge' && c === 'tasks' && method === 'GET') {
    const user = requireRole('ADMIN', 'TEACHER')
    const status = query.get('status') ?? ''
    const rows = [...submissions.values()]
      .map((s) => submissionDetail(s, user))
      .filter((detail) => (status ? detail.status === status : detail.status !== 'FINISHED'))
      .sort((x, y) => Date.parse(y.acceptedAt) - Date.parse(x.acceptedAt))
      .map<JudgeTaskRow>((detail) => ({
        submissionId: detail.id,
        problemTitle: detail.problemTitle,
        contextType: detail.contextType,
        status: detail.status,
        phase: detail.phase,
        attemptNo: detail.attempts.length,
        workerId: detail.attempts[0]?.workerId ?? null,
        leaseUntil: detail.attempts[0]?.leaseUntil ?? null,
        verdict: detail.verdict,
        infraErrorCode: detail.attempts[0]?.infraErrorCode ?? null,
        acceptedAt: detail.acceptedAt,
        updatedAt: detail.updatedAt
      }))
    return { handled: true, value: paginate(rows, query) }
  }

  if (b === 'submissions' && c && d === 'recover' && method === 'POST') {
    const user = requireRole('ADMIN')
    const s = submissions.get(c)
    if (!s) throw new MockError(404, 'RESOURCE_NOT_FOUND', '提交不存在')
    if (s.status !== 'FAILED') {
      throw new MockError(409, 'NOT_FAILED', '只有 FAILED 状态允许人工恢复')
    }
    if (!String(payload.reason ?? '').trim()) {
      throw new MockError(422, 'REASON_REQUIRED', '人工恢复必须填写原因')
    }
    s.status = 'QUEUED'
    s.acceptedAtMs = now()
    s.retryCount = 0
    s.verdict = null
    audits.unshift({
      id: uuid(),
      actorName: user.displayName,
      action: 'SUBMISSION_RECOVERED',
      targetType: 'submission',
      targetId: s.id,
      detail: String(payload.reason),
      createdAt: iso(now())
    })
    return { handled: true, value: { submissionId: s.id, attemptNo: s.attempts.length + 1, status: 'QUEUED' } }
  }

  if (b === 'audit' && method === 'GET') {
    requireRole('ADMIN')
    return { handled: true, value: paginate(audits, query) }
  }

  return { handled: false }
}
