import { MIN_PASSWORD_LENGTH, type JudgeTaskRow, type RecoverSubmissionResponse, type Role } from '../types'
import { audits, exams, examStateOf, requireRole, submissions, toPublicUser, users, type MockUser } from './data'
import { asRecord, iso, MockError, now, paginate, uuid, type RouteResult } from './helpers'
import { submissionDetail } from './judge'

const recoveredKeys = new Map<string, RecoverSubmissionResponse>()

export function handleAdminRoute(
  method: string,
  seg: string[],
  query: URLSearchParams,
  body: unknown,
  headers: Record<string, string> = {}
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
    if (username.length < 3 || username.length > 64) {
      throw new MockError(422, 'INVALID_USERNAME', '用户名需为 3–64 个字符')
    }
    const password = String(payload.initialPassword ?? '')
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new MockError(422, 'INVALID_PASSWORD', `初始密码至少 ${MIN_PASSWORD_LENGTH} 个字符`)
    }
    if (users.some((u) => u.username === username)) {
      throw new MockError(409, 'USERNAME_TAKEN', '用户名已存在')
    }
    const user: MockUser = {
      id: String(100 + users.length),
      username,
      displayName: String(payload.displayName ?? username),
      role: (payload.role as Role) ?? 'STUDENT',
      status: 'ACTIVE',
      password
    }
    users.push(user)
    return { handled: true, value: toPublicUser(user) }
  }

  if (b === 'users' && c && d === 'status' && method === 'PATCH') {
    const actor = requireRole('ADMIN')
    const user = users.find((u) => u.id === c)
    if (!user) throw new MockError(404, 'RESOURCE_NOT_FOUND', '用户不存在')
    const nextStatus = payload.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE'
    if (user.id === actor.id && nextStatus === 'DISABLED') {
      throw new MockError(409, 'CANNOT_DISABLE_SELF', '管理员不允许停用自身账户')
    }
    user.status = nextStatus
    audits.unshift({
      id: uuid(),
      actorName: actor.displayName,
      action: user.status === 'DISABLED' ? 'ACCOUNT_DISABLED' : 'ACCOUNT_ENABLED',
      targetType: 'user',
      targetId: user.id,
      detail: user.status === 'DISABLED' ? '停用账户并撤销全部会话' : '启用账户',
      createdAt: iso(now())
    })
    return { handled: true, value: toPublicUser(user) }
  }

  if (b === 'judge' && c === 'tasks' && method === 'GET') {
    const user = requireRole('ADMIN')
    const status = query.get('status') ?? ''
    const rows = [...submissions.values()]
      .map((s) => ({ raw: s, detail: submissionDetail(s, user) }))
      .filter(({ detail }) => (status ? detail.status === status : true))
      .sort((x, y) => Date.parse(y.detail.acceptedAt) - Date.parse(x.detail.acceptedAt))
      .map<JudgeTaskRow>(({ raw, detail }) => ({
        submissionId: detail.id,
        problemTitle: detail.problemTitle,
        userId: raw.userId,
        contextType: detail.contextType,
        status: detail.status,
        phase: detail.phase,
        attemptNo: detail.attempts.length,
        workerId: detail.attempts[0]?.workerId ?? null,
        leaseUntil: detail.attempts[0]?.leaseUntil ?? null,
        verdict: detail.verdict,
        finalVerdict: detail.verdict,
        retryCount: detail.retryCount,
        activeAttemptId: `${detail.id}-${detail.attempts.length}`,
        attemptStatus: detail.attempts[0]?.status ?? null,
        infraErrorCode: detail.attempts[0]?.infraErrorCode ?? null,
        acceptedAt: detail.acceptedAt,
        updatedAt: detail.updatedAt
      }))
    return { handled: true, value: paginate(rows, query) }
  }

  if (b === 'submissions' && c && d === 'recover' && method === 'POST') {
    const user = requireRole('ADMIN')
    const key = headers['Idempotency-Key']
    if (key) {
      const existing = recoveredKeys.get(`${c}:${key}`)
      if (existing) {
        return { handled: true, value: { ...existing, alreadyRecovered: true } }
      }
    }
    const s = submissions.get(c)
    if (!s) throw new MockError(404, 'RESOURCE_NOT_FOUND', '提交不存在')
    if (s.contextType === 'VALIDATION') {
      throw new MockError(409, 'VALIDATION_NOT_RECOVERABLE', '题目校验提交不支持人工恢复')
    }
    if (s.examId) {
      const exam = exams.find((e) => e.id === s.examId)
      if (exam && examStateOf(exam) === 'CLOSED') {
        throw new MockError(409, 'EXAM_CLOSED', '已关闭考试的提交拒绝恢复')
      }
    }
    if (s.status !== 'FAILED') {
      throw new MockError(409, 'NOT_FAILED', '只有 FAILED 状态允许人工恢复')
    }
    if (!String(payload.reason ?? '').trim()) {
      throw new MockError(422, 'REASON_REQUIRED', '人工恢复必须填写原因')
    }
    const nextAttemptNo = s.attempts.length + 1
    s.status = 'QUEUED'
    s.updatedAtMs = now()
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
    const resp: RecoverSubmissionResponse = {
      submissionId: s.id,
      newAttemptId: `${s.id}-${nextAttemptNo}`,
      attemptNo: nextAttemptNo,
      status: 'QUEUED',
      alreadyRecovered: false
    }
    if (key) recoveredKeys.set(`${c}:${key}`, resp)
    return { handled: true, value: resp }
  }

  if (b === 'audit' && method === 'GET') {
    requireRole('ADMIN')
    return { handled: true, value: paginate(audits, query) }
  }

  return { handled: false }
}
