import type {
  ExamDetail,
  Language,
  MeResponse,
  MyGrade,
  ProblemDetail,
  SubmissionListItem
} from '../types'
import {
  currentUser,
  DEFAULT_ENV_DIGEST,
  examRecordFor,
  examRecords,
  exams,
  examStateOf,
  findExam,
  findProblem,
  nextSubmissionId,
  paperItemsOf,
  problems,
  readyVersion,
  sampleCases,
  setSessionUserId,
  submissions,
  toExamSummary,
  toProblemSummary,
  toPublicUser,
  users,
  type MockSubmission,
  type MockVersion
} from './data'
import { asRecord, hash, iso, MockError, now, paginate, uuid, type RouteResult } from './helpers'
import { submissionDetail } from './judge'

const SUPPORTED_LANGUAGES: Language[] = ['CPP17', 'C11', 'PY3', 'JAVA17']

export function handleStudentRoute(
  method: string,
  seg: string[],
  query: URLSearchParams,
  body: unknown,
  headers: Record<string, string>
): RouteResult {
  const [a, b, c, d] = seg
  const payload = asRecord(body)

  /* ------------------------------ 认证 ------------------------------ */
  if (a === 'auth' && b === 'login' && method === 'POST') {
    const user = users.find((u) => u.username === payload.username)
    if (!user || user.password !== payload.password || user.status === 'DISABLED') {
      throw new MockError(401, 'INVALID_CREDENTIALS', '用户名或密码错误')
    }
    setSessionUserId(user.id)
    const me: MeResponse = { user: toPublicUser(user), serverTime: iso(now()) }
    return { handled: true, value: me }
  }
  if (a === 'auth' && b === 'logout' && method === 'POST') {
    setSessionUserId(null)
    return { handled: true, value: null }
  }
  if (a === 'me' && method === 'GET') {
    const user = currentUser()
    return { handled: true, value: { user: toPublicUser(user), serverTime: iso(now()) } satisfies MeResponse }
  }

  /* ------------------------------ 题目 ------------------------------ */
  if (a === 'problems' && !b && method === 'GET') {
    const user = currentUser()
    const keyword = (query.get('keyword') ?? '').trim()
    const difficulty = query.get('difficulty') ?? ''
    let rows = problems
      .filter((p) => p.visibility === 'PUBLIC' && p.status === 'ACTIVE' && readyVersion(p))
      .filter((p) => (keyword ? p.title.includes(keyword) || p.id.includes(keyword) : true))
      .filter((p) => (difficulty ? readyVersion(p)?.difficulty === difficulty : true))
      .sort((x, y) => y.updatedAt - x.updatedAt)
      .map(toProblemSummary)
    if (user.role !== 'STUDENT') {
      rows = rows.concat(
        problems
          .filter((p) => p.visibility === 'PRIVATE' && p.ownerId === user.id && readyVersion(p))
          .map(toProblemSummary)
      )
    }
    return { handled: true, value: paginate(rows, query) }
  }

  if (a === 'problems' && b && !c && method === 'GET') {
    const user = currentUser()
    const problem = findProblem(b)
    const version = readyVersion(problem)
    if (!version) throw new MockError(409, 'VERSION_NOT_READY', '该题暂无已发布版本')
    if (problem.visibility === 'PRIVATE' && problem.ownerId !== user.id && user.role !== 'ADMIN') {
      throw new MockError(404, 'RESOURCE_NOT_FOUND', '题目不存在或不可见')
    }
    const detail: ProblemDetail = {
      id: problem.id,
      title: problem.title,
      versionId: version.id,
      versionNo: version.versionNo,
      statementMarkdown: version.statementMarkdown,
      difficulty: version.difficulty,
      checkerType: version.checkerType,
      limits: { ...version.limits },
      samples: sampleCases(version),
      language: 'CPP17',
      languages: [...SUPPORTED_LANGUAGES],
      feedbackPolicy: 'FULL',
      hasVisibleCases: version.cases.some((x) => x.isSample),
      ownerName: users.find((u) => u.id === problem.ownerId)?.displayName ?? '教师',
      organization: '软件工程学院',
      fullScore: null
    }
    return { handled: true, value: detail }
  }

  /* ------------------------------ 提交 ------------------------------ */
  if (a === 'submissions' && !b && method === 'POST') {
    const user = currentUser()
    const key = headers['Idempotency-Key']
    if (!key) throw new MockError(422, 'MISSING_IDEMPOTENCY_KEY', '缺少 Idempotency-Key')
    const code = String(payload.sourceCode ?? '')
    if (!code.trim()) throw new MockError(422, 'EMPTY_SOURCE', '代码不能为空')
    if (new TextEncoder().encode(code).length > 65536) {
      throw new MockError(422, 'SOURCE_TOO_LARGE', '代码不得超过 65536 字节')
    }
    const rawLang = payload.language
    const language = (
      typeof rawLang === 'string' && SUPPORTED_LANGUAGES.includes(rawLang as Language) ? rawLang : 'CPP17'
    ) as Language
    if (rawLang !== undefined && !SUPPORTED_LANGUAGES.includes(rawLang as Language)) {
      throw new MockError(422, 'UNSUPPORTED_LANGUAGE', '不支持该语言')
    }
    const requestHash = hash(`${payload.problemId}|${payload.examId ?? ''}|${language}|${code}`)

    for (const s of submissions.values()) {
      if (s.userId === user.id && s.idempotencyKey === key) {
        if (s.requestHash === requestHash) {
          return {
            handled: true,
            value: {
              submissionId: s.id,
              status: s.status,
              acceptedAt: iso(s.acceptedAtMs),
              pollAfterMs: 2000,
              requestId: uuid()
            }
          }
        }
        throw new MockError(409, 'IDEMPOTENCY_CONFLICT', '相同幂等键对应了不同载荷')
      }
    }

    const exam = payload.examId ? findExam(String(payload.examId)) : null
    if (exam) {
      const state = examStateOf(exam)
      if (!exam.members.includes(user.id)) {
        throw new MockError(403, 'NOT_A_MEMBER', '你不在本次考试的名单中')
      }
      if (state === 'SCHEDULED' || state === 'DRAFT') {
        throw new MockError(409, 'EXAM_NOT_STARTED', '考试尚未开始，不能提交')
      }
      if (state === 'CLOSED' || state === 'CANCELED' || state === 'GRADING') {
        throw new MockError(409, 'EXAM_ENDED', '考试已截止，提交被拒绝（以服务端时间为准）')
      }
      if (!exam.allowedLanguages.includes(language)) {
        throw new MockError(422, 'LANGUAGE_NOT_ALLOWED', '本场考试未开放该语言')
      }
    }

    const pending = [...submissions.values()].filter(
      (s) => s.userId === user.id && (s.status === 'QUEUED' || s.status === 'RUNNING' || s.status === 'RETRY_WAIT')
    )
    if (pending.length >= 3) {
      throw new MockError(429, 'USER_QUOTA_EXCEEDED', '你已有 3 个未完成提交，请等待结果', 2000)
    }

    const problem = findProblem(String(payload.problemId))
    if (exam && !paperItemsOf(exam).some((i) => i.problemId === problem.id)) {
      throw new MockError(403, 'NOT_IN_PAPER', '该题不在本次试卷中')
    }
    const version = exam
      ? problem.versions.find(
          (v) => v.id === paperItemsOf(exam).find((i) => i.problemId === problem.id)?.problemVersionId
        ) ?? readyVersion(problem)
      : readyVersion(problem)
    if (!version) throw new MockError(409, 'VERSION_NOT_READY', '题目版本未就绪')

    const id = nextSubmissionId()
    const record: MockSubmission = {
      id,
      userId: user.id,
      problemId: problem.id,
      problemVersionId: version.id,
      examId: exam?.id ?? null,
      contextType: exam ? 'EXAM' : 'PRACTICE',
      language,
      sourceCode: code,
      status: 'QUEUED',
      phase: null,
      verdict: null,
      acceptedAtMs: now(),
      finishedAtMs: null,
      updatedAtMs: now(),
      retryAtMs: null,
      retryCount: 0,
      environmentDigest: exam?.environmentDigest ?? DEFAULT_ENV_DIGEST,
      attempts: [],
      compileLog: null,
      idempotencyKey: key,
      requestHash
    }
    submissions.set(id, record)

    const examRecord = exam ? examRecordFor(exam.id, user.id) : null
    if (exam && !examRecord) {
      examRecords.push({ examId: exam.id, userId: user.id, joinedAt: now(), totalScore: null })
    }

    return {
      handled: true,
      value: {
        submissionId: id,
        status: 'QUEUED',
        acceptedAt: iso(record.acceptedAtMs),
        pollAfterMs: 2000,
        requestId: uuid()
      }
    }
  }

  if (a === 'submissions' && !b && method === 'GET') {
    const user = currentUser()
    const context = query.get('context') ?? ''
    const statusFilter = query.get('status') ?? ''
    const verdictFilter = query.get('verdict') ?? ''
    const problemIdFilter = query.get('problemId') ?? ''
    const examIdFilter = query.get('examId') ?? ''
    const ownedExamIds = new Set(exams.filter((e) => e.ownerId === user.id).map((e) => e.id))
    const rows = [...submissions.values()]
      .filter((s) => {
        if (user.role === 'ADMIN') return true
        if (user.role === 'TEACHER') return s.userId === user.id || (s.examId !== null && ownedExamIds.has(s.examId))
        return s.userId === user.id
      })
      .filter((s) => (context ? s.contextType === context : true))
      .filter((s) => (problemIdFilter ? s.problemId === problemIdFilter : true))
      .filter((s) => (examIdFilter ? s.examId === examIdFilter : true))
      .sort((x, y) => y.acceptedAtMs - x.acceptedAtMs)
      .map<SubmissionListItem>((s) => {
        const detail = submissionDetail(s, user)
        return {
          id: s.id,
          problemId: s.problemId,
          problemTitle: detail.problemTitle,
          examTitle: detail.examTitle,
          contextType: s.contextType,
          status: detail.status,
          verdict: detail.verdict,
          acceptedAt: detail.acceptedAt,
          language: s.language
        }
      })
      .filter((item) => (statusFilter ? item.status === statusFilter : true))
      .filter((item) => (verdictFilter ? item.verdict === verdictFilter : true))
    return { handled: true, value: paginate(rows, query) }
  }

  if (a === 'submissions' && b && method === 'GET') {
    const user = currentUser()
    const s = submissions.get(b)
    if (!s) throw new MockError(404, 'RESOURCE_NOT_FOUND', '提交不存在或不可见')
    return { handled: true, value: submissionDetail(s, user) }
  }

  /* ------------------------------ 考试 ------------------------------ */
  if (a === 'exams' && !b && method === 'GET') {
    const user = currentUser()
    const rows = exams
      .filter((e) => {
        if (e.ownerId === user.id || user.role === 'ADMIN') return true
        return e.members.includes(user.id) && examStateOf(e) !== 'DRAFT'
      })
      .map((e) => toExamSummary(e, user))
      .sort((x, y) => Date.parse(y.startAt) - Date.parse(x.startAt))
    return { handled: true, value: paginate(rows, query) }
  }

  if (a === 'exams' && b && !c && method === 'GET') {
    const user = currentUser()
    const exam = findExam(b)
    const state = examStateOf(exam)
    const isOwner = exam.ownerId === user.id || user.role === 'ADMIN'
    if (!isOwner && (!exam.members.includes(user.id) || state === 'DRAFT')) {
      throw new MockError(404, 'RESOURCE_NOT_FOUND', '考试不存在或不可见')
    }
    const visible = isOwner || state === 'RUNNING' || state === 'GRADING' || state === 'CLOSED'
    const items = paperItemsOf(exam)
    const record = examRecordFor(exam.id, user.id)
    const detail: ExamDetail = {
      ...toExamSummary(exam, user),
      state,
      serverTime: iso(now()),
      feedbackPolicy: 'VERDICT_ONLY',
      allowedLanguages: exam.allowedLanguages,
      environmentDigest: exam.environmentDigest,
      maxScore: items.reduce((sum, i) => sum + i.fullScore, 0),
      problems: visible
        ? items.map((i) => ({
            problemId: i.problemId,
            ordinal: i.ordinal,
            fullScore: i.fullScore,
            title: i.title,
            versionNo: i.versionNo,
            difficulty: problems.find((p) => p.id === i.problemId)?.versions[0].difficulty ?? 'EASY',
            submissionCount: [...submissions.values()].filter(
              (s) => s.examId === exam.id && s.userId === user.id && s.problemId === i.problemId
            ).length
          }))
        : [],
      myScore: record?.totalScore ?? null,
      gradesPublishedAt: exam.gradesPublishedAt ? iso(exam.gradesPublishedAt) : null,
      entered: Boolean(record)
    }
    return { handled: true, value: detail }
  }

  if (a === 'exams' && b && c === 'enter' && method === 'POST') {
    const user = currentUser()
    const exam = findExam(b)
    if (!exam.members.includes(user.id)) {
      throw new MockError(403, 'NOT_A_MEMBER', '你不在本次考试的名单中')
    }
    const state = examStateOf(exam)
    if (state !== 'RUNNING') {
      throw new MockError(409, 'EXAM_NOT_RUNNING', '仅进行中的考试允许进入')
    }
    let record = examRecordFor(exam.id, user.id)
    if (!record) {
      record = { examId: exam.id, userId: user.id, joinedAt: now(), totalScore: null }
      examRecords.push(record)
    }
    return { handled: true, value: { examRecordId: `${exam.id}-${user.id}`, serverTime: iso(now()), state } }
  }

  if (a === 'exams' && b && c === 'problems' && d && method === 'GET') {
    const user = currentUser()
    const exam = findExam(b)
    if (!exam.members.includes(user.id) && exam.ownerId !== user.id) {
      throw new MockError(404, 'RESOURCE_NOT_FOUND', '考试不存在或不可见')
    }
    const state = examStateOf(exam)
    if (state !== 'RUNNING' && state !== 'CLOSED' && state !== 'GRADING' && exam.ownerId !== user.id) {
      throw new MockError(409, 'EXAM_NOT_STARTED', '考试尚未开始，题面不可读取')
    }
    const item = paperItemsOf(exam).find((i) => i.problemId === d)
    if (!item) throw new MockError(404, 'RESOURCE_NOT_FOUND', '该题不在本次试卷中')
    const problem = findProblem(item.problemId)
    const version = problem.versions.find((v) => v.id === item.problemVersionId) as MockVersion
    const detail: ProblemDetail = {
      id: problem.id,
      title: problem.title,
      versionId: version.id,
      versionNo: version.versionNo,
      statementMarkdown: version.statementMarkdown,
      difficulty: version.difficulty,
      checkerType: version.checkerType,
      limits: { ...version.limits },
      samples: sampleCases(version),
      language: exam.allowedLanguages[0] ?? 'CPP17',
      languages: exam.allowedLanguages,
      feedbackPolicy: 'VERDICT_ONLY',
      hasVisibleCases: true,
      ownerName: users.find((u) => u.id === exam.ownerId)?.displayName ?? '教师',
      organization: '软件工程学院',
      fullScore: item.fullScore
    }
    return { handled: true, value: detail }
  }

  if (a === 'exams' && b && c === 'my-grade' && method === 'GET') {
    const user = currentUser()
    const exam = findExam(b)
    const state = examStateOf(exam)
    if (state === 'DRAFT' || (!exam.members.includes(user.id) && exam.ownerId !== user.id && user.role !== 'ADMIN')) {
      throw new MockError(404, 'RESOURCE_NOT_FOUND', '考试不存在或不可见')
    }
    const published = Boolean(exam.gradesPublishedAt)
    const record = examRecordFor(exam.id, user.id)
    const paperItems = paperItemsOf(exam)
    const items = published
      ? paperItems.map<MyGrade['items'][number]>((item) => {
          const subs = [...submissions.values()]
            .filter((s) => s.examId === exam.id && s.userId === user.id && s.problemId === item.problemId)
            .sort((x, y) => y.acceptedAtMs - x.acceptedAtMs)
          const best = subs.find((s) => {
            const detail = submissionDetail(s, user)
            return detail.status === 'FINISHED' && detail.verdict === 'AC'
          })
          const latest = subs[0]
          const verdict = latest ? submissionDetail(latest, user).verdict : null
          return {
            problemId: item.problemId,
            title: item.title,
            ordinal: item.ordinal,
            fullScore: item.fullScore,
            score: best ? item.fullScore : 0,
            verdict,
            submissionId: latest?.id ?? null
          }
        })
      : []
    return {
      handled: true,
      value: {
        examId: exam.id,
        examTitle: exam.title,
        totalScore: published ? (record?.totalScore ?? 0) : null,
        maxScore: paperItems.reduce((sum, i) => sum + i.fullScore, 0),
        publishedAt: exam.gradesPublishedAt ? iso(exam.gradesPublishedAt) : null,
        published,
        items
      } satisfies MyGrade
    }
  }

  return { handled: false }
}
