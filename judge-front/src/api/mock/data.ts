import type {
  AttemptView,
  AuditEntry,
  CaseMeta,
  Difficulty,
  ExamDraft,
  ExamPublishCheck,
  ExamState,
  ExamSummary,
  JudgePhase,
  Language,
  PaperDetail,
  PaperItem,
  ProblemSummary,
  ProblemVersionDraft,
  Role,
  RunLimits,
  SampleCase,
  SubmissionStatus,
  UserSummary,
  Verdict
} from '../types'
import { hash, iso, minutes, MockError, now } from './helpers'
import { createInitialProblems, DEFAULT_ENV_DIGEST, DEFAULT_LIMITS, makeCase } from './seed'

export { DEFAULT_ENV_DIGEST, DEFAULT_LIMITS, makeCase }

/* ------------------------------- 用户 ------------------------------- */

export interface MockUser extends UserSummary {
  password: string
}

export const users: MockUser[] = [
  { id: '10', username: 'student', displayName: '李同学', role: 'STUDENT', status: 'ACTIVE', password: 'demo1234' },
  { id: '11', username: 'student2', displayName: '赵同学', role: 'STUDENT', status: 'ACTIVE', password: 'demo1234' },
  { id: '12', username: 'student3', displayName: '陈同学', role: 'STUDENT', status: 'ACTIVE', password: 'demo1234' },
  { id: '20', username: 'teacher', displayName: '王老师', role: 'TEACHER', status: 'ACTIVE', password: 'demo1234' },
  { id: '30', username: 'admin', displayName: '平台管理员', role: 'ADMIN', status: 'ACTIVE', password: 'demo1234' }
]

const SESSION_KEY = 'judge.mock.session'
let currentUserId: string | null = localStorage.getItem(SESSION_KEY)

export function setSessionUserId(id: string | null): void {
  currentUserId = id
  if (id) localStorage.setItem(SESSION_KEY, id)
  else localStorage.removeItem(SESSION_KEY)
}

export function currentUser(): MockUser {
  const user = users.find((u) => u.id === currentUserId)
  if (!user) throw new MockError(401, 'UNAUTHENTICATED', '未登录或会话已过期')
  if (user.status === 'DISABLED') throw new MockError(401, 'ACCOUNT_DISABLED', '账户已停用')
  return user
}

export function requireRole(...roles: Role[]): MockUser {
  const user = currentUser()
  if (!roles.includes(user.role)) throw new MockError(403, 'FORBIDDEN', '当前角色无权访问该资源')
  return user
}

export const toPublicUser = (u: MockUser): UserSummary => ({
  id: u.id,
  username: u.username,
  displayName: u.displayName,
  role: u.role,
  status: u.status
})

/* ------------------------------ 题目数据 ----------------------------- */

export interface MockCase extends CaseMeta {
  input: string
  expected: string
}

export interface MockVersion {
  id: string
  problemId: string
  versionNo: number
  status: ProblemVersionDraft['status']
  revision: number
  statementMarkdown: string
  difficulty: Difficulty
  checkerType: 'EXACT' | 'TOKENS'
  limits: RunLimits
  cases: MockCase[]
  contentHash: string | null
  validationSubmissionId: string | null
  validationNote: string | null
  readyAt: string | null
  validatingSince: number | null
}

export interface MockProblem {
  id: string
  title: string
  ownerId: string
  visibility: 'PUBLIC' | 'PRIVATE'
  status: 'ACTIVE' | 'ARCHIVED'
  currentVersionId: string | null
  versions: MockVersion[]
  updatedAt: number
}

export const problems: MockProblem[] = createInitialProblems()

export function findProblem(id: string): MockProblem {
  const p = problems.find((x) => x.id === id)
  if (!p) throw new MockError(404, 'RESOURCE_NOT_FOUND', '题目不存在或不可见')
  return p
}

export function findVersion(id: string): { problem: MockProblem; version: MockVersion } {
  for (const problem of problems) {
    const version = problem.versions.find((v) => v.id === id)
    if (version) return { problem, version }
  }
  throw new MockError(404, 'RESOURCE_NOT_FOUND', '版本不存在')
}

export function readyVersion(problem: MockProblem): MockVersion | null {
  return problem.versions.find((v) => v.id === problem.currentVersionId) ?? null
}

export const toProblemSummary = (p: MockProblem): ProblemSummary => {
  const v = readyVersion(p)
  return {
    id: p.id,
    title: p.title,
    visibility: p.visibility,
    status: p.status,
    difficulty: v?.difficulty ?? p.versions[p.versions.length - 1].difficulty,
    currentVersionNo: v?.versionNo ?? null,
    ownerName: users.find((u) => u.id === p.ownerId)?.displayName ?? '教师',
    updatedAt: iso(p.updatedAt)
  }
}

export const sampleCases = (v: MockVersion): SampleCase[] =>
  v.cases
    .filter((c) => c.isSample)
    .sort((a, b) => a.ordinal - b.ordinal)
    .map((c) => ({ ordinal: c.ordinal, input: c.input, expectedOutput: c.expected }))

export function toVersionDraft(p: MockProblem, v: MockVersion): ProblemVersionDraft {
  return {
    id: v.id,
    problemId: p.id,
    problemTitle: p.title,
    versionNo: v.versionNo,
    status: v.status,
    revision: v.revision,
    statementMarkdown: v.statementMarkdown,
    difficulty: v.difficulty,
    checkerType: v.checkerType,
    limits: { ...v.limits },
    cases: v.cases.map((c) => ({
      id: c.id,
      ordinal: c.ordinal,
      isSample: c.isSample,
      inputBytes: c.inputBytes,
      expectedBytes: c.expectedBytes,
      inputHash: c.inputHash,
      expectedHash: c.expectedHash
    })),
    contentHash: v.contentHash,
    validationSubmissionId: v.validationSubmissionId,
    validationNote: v.validationNote,
    readyAt: v.readyAt
  }
}

/* ------------------------------- 试卷 ------------------------------- */

export interface MockPaper {
  id: string
  title: string
  ownerId: string
  status: 'DRAFT' | 'SEALED'
  revision: number
  items: PaperItem[]
  updatedAt: number
}

export function toPaperItem(versionId: string, ordinal: number, fullScore: number): PaperItem {
  const { problem, version } = findVersion(versionId)
  return {
    problemVersionId: version.id,
    problemId: problem.id,
    title: problem.title,
    ordinal,
    fullScore,
    versionNo: version.versionNo,
    ready: version.status === 'READY'
  }
}

export const papers: MockPaper[] = [
  {
    id: '6001',
    title: '第一次编程考试试卷（A 卷）',
    ownerId: '20',
    status: 'SEALED',
    revision: 6,
    updatedAt: now() - 86400000 * 2,
    items: [toPaperItem('9001', 1, 40), toPaperItem('9031', 2, 60)]
  },
  {
    id: '6002',
    title: '综合练习卷（草稿）',
    ownerId: '20',
    status: 'DRAFT',
    revision: 2,
    updatedAt: now() - 3600_000 * 8,
    items: [toPaperItem('9011', 1, 50)]
  }
]

export const toPaperDetail = (p: MockPaper): PaperDetail => ({
  id: p.id,
  title: p.title,
  status: p.status,
  revision: p.revision,
  itemCount: p.items.length,
  updatedAt: iso(p.updatedAt),
  items: p.items
})

/* ------------------------------- 考试 ------------------------------- */

export interface MockExam {
  id: string
  title: string
  ownerId: string
  paperId: string
  state: ExamState
  startAt: number
  endAt: number
  allowedLanguages: Language[]
  environmentDigest: string
  feedbackPolicy: 'VERDICT_ONLY'
  members: string[]
  gradesPublishedAt: number | null
  createdAt: number
}

export const exams: MockExam[] = [
  {
    id: '3001',
    title: '软件工程实验 · 第一次编程考试',
    ownerId: '20',
    paperId: '6001',
    state: 'RUNNING',
    startAt: now() - minutes(25),
    endAt: now() + minutes(35),
    allowedLanguages: ['CPP17', 'C11', 'PY3', 'JAVA17'],
    environmentDigest: DEFAULT_ENV_DIGEST,
    feedbackPolicy: 'VERDICT_ONLY',
    members: ['10', '11', '12'],
    gradesPublishedAt: null,
    createdAt: now() - 86400000 * 2
  },
  {
    id: '3002',
    title: '软件工程实验 · 期中测验（已结束）',
    ownerId: '20',
    paperId: '6001',
    state: 'CLOSED',
    startAt: now() - 86400000 * 5,
    endAt: now() - 86400000 * 5 + minutes(90),
    allowedLanguages: ['CPP17', 'C11', 'PY3', 'JAVA17'],
    environmentDigest: DEFAULT_ENV_DIGEST,
    feedbackPolicy: 'VERDICT_ONLY',
    members: ['10', '11'],
    gradesPublishedAt: now() - 86400000 * 4,
    createdAt: now() - 86400000 * 8
  },
  {
    id: '3003',
    title: '软件工程实验 · 第二次编程考试',
    ownerId: '20',
    paperId: '6001',
    state: 'SCHEDULED',
    startAt: now() + 86400000 * 2,
    endAt: now() + 86400000 * 2 + minutes(60),
    allowedLanguages: ['CPP17', 'C11', 'PY3', 'JAVA17'],
    environmentDigest: DEFAULT_ENV_DIGEST,
    feedbackPolicy: 'VERDICT_ONLY',
    members: ['10', '11', '12'],
    gradesPublishedAt: null,
    createdAt: now() - 3600_000 * 12
  }
]

export function examStateOf(e: MockExam): ExamState {
  if (e.state === 'DRAFT' || e.state === 'CANCELED' || e.state === 'CLOSED') return e.state
  const t = now()
  if (t < e.startAt) return 'SCHEDULED'
  if (t < e.endAt) return 'RUNNING'
  if (e.gradesPublishedAt) return 'CLOSED'
  return 'GRADING'
}

export function findExam(id: string): MockExam {
  const e = exams.find((x) => x.id === id)
  if (!e) throw new MockError(404, 'RESOURCE_NOT_FOUND', '考试不存在或不可见')
  return e
}

export function paperItemsOf(e: MockExam): PaperItem[] {
  return papers.find((p) => p.id === e.paperId)?.items ?? []
}

export const toExamSummary = (e: MockExam, viewer: MockUser): ExamSummary => {
  const paper = papers.find((p) => p.id === e.paperId)
  return {
    id: e.id,
    title: e.title,
    state: examStateOf(e),
    startAt: iso(e.startAt),
    endAt: iso(e.endAt),
    paperTitle: paper?.title ?? '未命名试卷',
    ownerName: users.find((u) => u.id === e.ownerId)?.displayName ?? '教师',
    memberCount: e.members.length,
    isMember: e.members.includes(viewer.id)
  }
}

export interface MockExamRecord {
  examId: string
  userId: string
  joinedAt: number | null
  totalScore: number | null
}

export const examRecords: MockExamRecord[] = [
  { examId: '3001', userId: '10', joinedAt: now() - minutes(24), totalScore: null },
  { examId: '3001', userId: '11', joinedAt: now() - minutes(20), totalScore: null },
  { examId: '3002', userId: '10', joinedAt: now() - 86400000 * 5, totalScore: 40 },
  { examId: '3002', userId: '11', joinedAt: now() - 86400000 * 5, totalScore: 0 }
]

export function examRecordFor(examId: string, userId: string): MockExamRecord | undefined {
  return examRecords.find((r) => r.examId === examId && r.userId === userId)
}

export function publishCheck(exam: MockExam): ExamPublishCheck {
  const issues: ExamPublishCheck['problems'] = []
  const items = paperItemsOf(exam)
  if (items.length === 0) {
    issues.push({ level: 'error', code: 'PAPER_EMPTY', message: '试卷至少包含一道题目' })
  }
  for (const item of items) {
    if (!item.ready) {
      issues.push({ level: 'error', code: 'ITEM_NOT_READY', message: `《${item.title}》的版本不是 READY` })
    }
    if (item.fullScore <= 0) {
      issues.push({ level: 'error', code: 'INVALID_SCORE', message: `《${item.title}》分值必须大于 0` })
    }
  }
  if (exam.members.length === 0) {
    issues.push({ level: 'error', code: 'MEMBERS_EMPTY', message: '考生名单为空' })
  }
  if (!(exam.endAt > exam.startAt)) {
    issues.push({ level: 'error', code: 'INVALID_TIME_RANGE', message: '结束时间必须晚于开始时间' })
  }
  if (exam.endAt - exam.startAt > 8 * 3600_000) {
    issues.push({ level: 'error', code: 'EXAM_TOO_LONG', message: '考试时长不得超过 8 小时' })
  }
  return { ok: issues.filter((i) => i.level === 'error').length === 0, problems: issues }
}

export function toExamDraft(exam: MockExam): ExamDraft {
  const paper = papers.find((p) => p.id === exam.paperId)
  return {
    id: exam.id,
    title: exam.title,
    paperId: exam.paperId,
    paperTitle: paper?.title ?? '',
    state: examStateOf(exam),
    startAt: iso(exam.startAt),
    endAt: iso(exam.endAt),
    allowedLanguages: exam.allowedLanguages,
    environmentDigest: exam.environmentDigest,
    feedbackPolicy: 'VERDICT_ONLY',
    members: exam.members.map((id) => {
      const u = users.find((x) => x.id === id)
      const record = examRecordFor(exam.id, id)
      return {
        userId: id,
        displayName: u?.displayName ?? id,
        username: u?.username ?? id,
        joinedAt: record?.joinedAt ? iso(record.joinedAt) : null
      }
    })
  }
}

/* ------------------------------ 提交与审计 ----------------------------- */

export interface MockSubmission {
  id: string
  userId: string
  problemId: string
  problemVersionId: string
  examId: string | null
  contextType: 'PRACTICE' | 'EXAM' | 'VALIDATION'
  language: Language
  sourceCode: string
  status: SubmissionStatus
  phase: JudgePhase | null
  verdict: Verdict | null
  acceptedAtMs: number
  finishedAtMs: number | null
  updatedAtMs: number
  retryAtMs: number | null
  retryCount: number
  environmentDigest: string
  attempts: AttemptView[]
  compileLog: string | null
  idempotencyKey: string
  requestHash: string
}

export const submissions = new Map<string, MockSubmission>()
let submissionSeq = 5009

export function nextSubmissionId(): string {
  return String(submissionSeq++)
}

export const audits: AuditEntry[] = [
  {
    id: '1',
    actorName: '王老师',
    action: 'EXAM_PUBLISHED',
    targetType: 'exam',
    targetId: '3001',
    detail: '封存试卷 6001，固定环境摘要 gcc:13.2-cpp17，名单 3 人',
    createdAt: iso(now() - 86400000 * 2)
  },
  {
    id: '2',
    actorName: '系统恢复调度器',
    action: 'ATTEMPT_RECOVERED',
    targetType: 'submission',
    targetId: '5007',
    detail: '租约到期自动重试，attempt_no=2；次数用尽后转 SYSTEM_ERROR',
    createdAt: iso(now() - 3600_000 * 2)
  }
]

/** 模拟异步校验：VALIDATING 超过 4 秒自动转 READY。 */
export function tickValidation(): void {
  const t = now()
  for (const p of problems) {
    for (const v of p.versions) {
      if (v.status === 'VALIDATING' && v.validatingSince && t - v.validatingSince > 4000) {
        v.status = 'READY'
        v.validationNote = null
        v.contentHash = hash(`${p.id}:v${v.versionNo}:${v.statementMarkdown.length}`)
        v.readyAt = iso(t)
        v.validatingSince = null
        if (v.validationSubmissionId) {
          const sub = submissions.get(v.validationSubmissionId)
          if (sub) {
            sub.verdict = 'AC'
            sub.status = 'FINISHED'
          }
        }
      }
    }
  }
}
