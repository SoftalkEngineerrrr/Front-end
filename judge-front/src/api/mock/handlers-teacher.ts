import {
  MAX_ITEM_SCORE,
  MAX_MEMORY_LIMIT_KB,
  MAX_OUTPUT_LIMIT_BYTES,
  MAX_PAPER_ITEMS,
  MAX_PAPER_TOTAL_SCORE,
  MAX_TIME_LIMIT_MS,
  MAX_WALL_LIMIT_MS,
  MIN_MEMORY_LIMIT_KB,
  MIN_OUTPUT_LIMIT_BYTES,
  MIN_TIME_LIMIT_MS,
  MIN_WALL_LIMIT_MS,
  type CheckerType,
  type Difficulty,
  type ExamSummary,
  type PaperSummary,
  type ProblemVisibility,
  type RunLimits
} from '../types'
import {
  audits,
  currentUser,
  DEFAULT_ENV_DIGEST,
  DEFAULT_LIMITS,
  examRecordFor,
  examRecords,
  exams,
  examStateOf,
  findExam,
  findProblem,
  findVersion,
  makeCase,
  nextSubmissionId,
  papers,
  problems,
  publishCheck,
  requireRole,
  submissions,
  toExamDraft,
  toExamSummary,
  toPaperDetail,
  toPaperItem,
  toProblemSummary,
  toPublicUser,
  toVersionDraft,
  users,
  type MockExam,
  type MockPaper,
  type MockProblem,
  type MockVersion
} from './data'
import { asRecord, hash, iso, MockError, now, paginate, uuid, type RouteResult } from './helpers'
import { gradeSummary } from './judge'

export function handleTeacherRoute(
  method: string,
  seg: string[],
  query: URLSearchParams,
  body: unknown
): RouteResult {
  const [a, b, c, d, e] = seg
  if (a !== 'teacher') return { handled: false }
  const payload = asRecord(body)

  if (b === 'problems' && !c && method === 'GET') {
    const user = requireRole('TEACHER', 'ADMIN')
    const rows = problems
      .filter((p) => p.ownerId === user.id || user.role === 'ADMIN')
      .map((p) => ({
        ...toProblemSummary(p),
        latestVersionId: p.versions[p.versions.length - 1].id
      }))
      .sort((x, y) => Date.parse(y.updatedAt) - Date.parse(x.updatedAt))
    return { handled: true, value: paginate(rows, query) }
  }

  if (b === 'ready-versions' && method === 'GET') {
    const user = requireRole('TEACHER', 'ADMIN')
    return {
      handled: true,
      value: problems
        .filter((p) => user.role === 'ADMIN' || p.ownerId === user.id || p.visibility === 'PUBLIC')
        .flatMap((p) =>
          p.versions
            .filter((v) => v.status === 'READY')
            .map((v) => ({
              versionId: v.id,
              problemId: p.id,
              title: p.title,
              versionNo: v.versionNo,
              difficulty: v.difficulty
            }))
        )
    }
  }

  if (b === 'students' && method === 'GET') {
    requireRole('TEACHER', 'ADMIN')
    return { handled: true, value: users.filter((u) => u.role === 'STUDENT').map(toPublicUser) }
  }

  if (b === 'problems' && !c && method === 'POST') {
    const user = requireRole('TEACHER', 'ADMIN')
    const id = String(1100 + problems.length)
    const versionId = String(9100 + problems.length)
    const problem: MockProblem = {
      id,
      title: String(payload.title ?? '新题目'),
      ownerId: user.id,
      visibility: (payload.visibility as ProblemVisibility) ?? 'PUBLIC',
      status: 'ACTIVE',
      currentVersionId: null,
      updatedAt: now(),
      versions: [
        {
          id: versionId,
          problemId: id,
          versionNo: 1,
          status: 'DRAFT',
          revision: 0,
          statementMarkdown: String(payload.statementMarkdown ?? '## 题目描述\n\n（待填写）'),
          difficulty: (payload.difficulty as Difficulty) ?? 'EASY',
          checkerType: 'TOKENS',
          limits: { ...DEFAULT_LIMITS },
          cases: [],
          contentHash: null,
          validationSubmissionId: null,
          validationNote: null,
          readyAt: null,
          validatingSince: null
        }
      ]
    }
    problems.push(problem)
    return { handled: true, value: toVersionDraft(problem, problem.versions[0]) }
  }

  if (b === 'problems' && c && d === 'versions' && method === 'POST') {
    const user = requireRole('TEACHER', 'ADMIN')
    const problem = findProblem(c)
    if (user.role !== 'ADMIN' && problem.ownerId !== user.id) {
      throw new MockError(404, 'RESOURCE_NOT_FOUND', '题目不存在或不可见')
    }
    const base = problem.versions[problem.versions.length - 1]
    const version: MockVersion = {
      ...base,
      id: String(9200 + problem.versions.length + Number(problem.id)),
      versionNo: base.versionNo + 1,
      status: 'DRAFT',
      revision: 0,
      contentHash: null,
      validationSubmissionId: null,
      validationNote: null,
      readyAt: null,
      validatingSince: null,
      cases: base.cases.map((x) => ({ ...x }))
    }
    problem.versions.push(version)
    problem.updatedAt = now()
    return { handled: true, value: toVersionDraft(problem, version) }
  }

  if (b === 'problem-versions' && c && !d && method === 'GET') {
    const user = requireRole('TEACHER', 'ADMIN')
    const { problem, version } = findVersion(c)
    if (user.role !== 'ADMIN' && problem.ownerId !== user.id) {
      throw new MockError(404, 'RESOURCE_NOT_FOUND', '版本不存在')
    }
    return { handled: true, value: toVersionDraft(problem, version) }
  }

  if (b === 'problem-versions' && c && !d && method === 'PUT') {
    const user = requireRole('TEACHER', 'ADMIN')
    const { problem, version } = findVersion(c)
    if (user.role !== 'ADMIN' && problem.ownerId !== user.id) {
      throw new MockError(404, 'RESOURCE_NOT_FOUND', '版本不存在')
    }
    if (version.status === 'VALIDATING') {
      throw new MockError(409, 'VERSION_VALIDATING', '校验中的版本禁止编辑')
    }
    if (version.status === 'READY') {
      throw new MockError(409, 'VERSION_READY', 'READY 版本不可原地修改，请创建新版本')
    }
    if (Number(payload.revision) !== version.revision) {
      throw new MockError(409, 'STALE_REVISION', '页面数据已过期（revision 不一致），请重新加载草稿')
    }
    if (payload.limits && typeof payload.limits === 'object') {
      const nextLimits: RunLimits = { ...version.limits, ...(payload.limits as Partial<RunLimits>) }
      if (
        nextLimits.timeLimitMs < MIN_TIME_LIMIT_MS ||
        nextLimits.timeLimitMs > MAX_TIME_LIMIT_MS ||
        nextLimits.wallLimitMs < MIN_WALL_LIMIT_MS ||
        nextLimits.wallLimitMs > MAX_WALL_LIMIT_MS ||
        nextLimits.wallLimitMs < nextLimits.timeLimitMs ||
        nextLimits.memoryLimitKb < MIN_MEMORY_LIMIT_KB ||
        nextLimits.memoryLimitKb > MAX_MEMORY_LIMIT_KB ||
        nextLimits.outputLimitBytes < MIN_OUTPUT_LIMIT_BYTES ||
        nextLimits.outputLimitBytes > MAX_OUTPUT_LIMIT_BYTES
      ) {
        throw new MockError(422, 'INVALID_LIMITS', '评测资源限制超出合法范围')
      }
      version.limits = nextLimits
    }
    if (typeof payload.statementMarkdown === 'string') version.statementMarkdown = payload.statementMarkdown
    if (payload.difficulty) version.difficulty = payload.difficulty as Difficulty
    if (payload.checkerType) version.checkerType = payload.checkerType as CheckerType
    version.revision += 1
    problem.updatedAt = now()
    return { handled: true, value: toVersionDraft(problem, version) }
  }

  if (b === 'problem-versions' && c && d === 'cases' && method === 'POST') {
    requireRole('TEACHER', 'ADMIN')
    const { problem, version } = findVersion(c)
    if (version.status !== 'DRAFT') {
      throw new MockError(409, 'VERSION_FROZEN', '只有草稿版本可以修改测试点')
    }
    const ordinal = Number(payload.ordinal)
    if (!Number.isInteger(ordinal) || ordinal < 1 || ordinal > 10) {
      throw new MockError(422, 'INVALID_ORDINAL', '测试点序号必须在 1—10 之间')
    }
    const content = String(payload.content ?? '')
    const bytes = new TextEncoder().encode(content).length
    if (bytes > 1048576) throw new MockError(422, 'FILE_TOO_LARGE', '单个文件不得超过 1 MB')
    let target = version.cases.find((x) => x.ordinal === ordinal)
    if (!target) {
      target = makeCase(ordinal, Boolean(payload.isSample), '', '')
      target.input = ''
      target.expected = ''
      version.cases.push(target)
    }
    if (payload.kind === 'input') {
      target.input = content
      target.inputBytes = bytes
      target.inputHash = hash(content)
    } else {
      target.expected = content
      target.expectedBytes = bytes
      target.expectedHash = hash(content)
    }
    if (typeof payload.isSample === 'boolean') target.isSample = payload.isSample
    version.cases.sort((x, y) => x.ordinal - y.ordinal)
    problem.updatedAt = now()
    return { handled: true, value: toVersionDraft(problem, version) }
  }

  if (b === 'problem-versions' && c && d === 'validate' && method === 'POST') {
    requireRole('TEACHER', 'ADMIN')
    const { problem, version } = findVersion(c)
    if (version.status === 'VALIDATING') {
      throw new MockError(409, 'ALREADY_VALIDATING', '校验任务已在进行中')
    }
    if (version.cases.length === 0) {
      throw new MockError(422, 'NO_TEST_CASES', '至少需要一个测试点才能校验')
    }
    if (!version.cases.some((x) => x.isSample) || !version.cases.some((x) => !x.isSample)) {
      throw new MockError(422, 'CASE_KIND_REQUIRED', '至少各需要一个公开样例与一个隐藏测试点')
    }
    const reference = String(payload.referenceSource ?? '')
    if (!reference.trim()) throw new MockError(422, 'REFERENCE_REQUIRED', '请提供参考程序源码')
    version.status = 'VALIDATING'
    version.validatingSince = now()
    const submissionId = nextSubmissionId()
    version.validationSubmissionId = submissionId
    submissions.set(submissionId, {
      id: submissionId,
      userId: currentUser().id,
      problemId: problem.id,
      problemVersionId: version.id,
      examId: null,
      contextType: 'VALIDATION',
      language: 'CPP17',
      sourceCode: reference,
      status: 'QUEUED',
      phase: null,
      verdict: null,
      acceptedAtMs: now(),
      finishedAtMs: null,
      updatedAtMs: now(),
      retryAtMs: null,
      retryCount: 0,
      environmentDigest: DEFAULT_ENV_DIGEST,
      attempts: [],
      compileLog: null,
      idempotencyKey: uuid(),
      requestHash: hash(reference)
    })
    return {
      handled: true,
      value: { submissionId, validationSubmissionId: submissionId, status: 'VALIDATING' }
    }
  }

  if (b === 'problems' && c && d === 'publish' && method === 'POST') {
    requireRole('TEACHER', 'ADMIN')
    const problem = findProblem(c)
    const { version } = findVersion(String(payload.versionId))
    if (version.problemId !== problem.id) {
      throw new MockError(422, 'VERSION_MISMATCH', '该版本不属于此题目')
    }
    if (version.status !== 'READY') {
      throw new MockError(409, 'VERSION_NOT_READY', '只有 READY 版本才能作为公开入口')
    }
    problem.currentVersionId = version.id
    problem.visibility = (payload.visibility as ProblemVisibility) ?? 'PUBLIC'
    problem.updatedAt = now()
    return { handled: true, value: { problemId: problem.id, currentVersionId: version.id } }
  }

  if (b === 'papers' && !c && method === 'GET') {
    const user = requireRole('TEACHER', 'ADMIN')
    const rows = papers
      .filter((p) => p.ownerId === user.id || user.role === 'ADMIN')
      .map<PaperSummary>((p) => ({
        id: p.id,
        title: p.title,
        status: p.status,
        revision: p.revision,
        itemCount: p.items.length,
        updatedAt: iso(p.updatedAt)
      }))
    return { handled: true, value: paginate(rows, query) }
  }

  if (b === 'papers' && !c && method === 'POST') {
    const user = requireRole('TEACHER', 'ADMIN')
    const paper: MockPaper = {
      id: String(6100 + papers.length),
      title: String(payload.title ?? '新试卷'),
      ownerId: user.id,
      status: 'DRAFT',
      revision: 0,
      items: [],
      updatedAt: now()
    }
    papers.push(paper)
    return { handled: true, value: toPaperDetail(paper) }
  }

  if (b === 'papers' && c && d === 'items' && method === 'PUT') {
    const user = requireRole('TEACHER', 'ADMIN')
    const paper = papers.find((p) => p.id === c)
    if (!paper || (user.role !== 'ADMIN' && paper.ownerId !== user.id)) {
      throw new MockError(404, 'RESOURCE_NOT_FOUND', '试卷不存在')
    }
    if (paper.status === 'SEALED') {
      throw new MockError(409, 'PAPER_SEALED', '已封存试卷不可修改，请复制为新试卷')
    }
    if (Number(payload.revision) !== paper.revision) {
      throw new MockError(409, 'STALE_REVISION', '试卷已被修改，请刷新后重试')
    }
    const incoming = Array.isArray(payload.items) ? payload.items : []
    if (incoming.length === 0 || incoming.length > MAX_PAPER_ITEMS) {
      throw new MockError(422, 'INVALID_ITEMS', `试卷题数需在 1–${MAX_PAPER_ITEMS} 之间`)
    }
    const seenProblems = new Set<string>()
    let totalScore = 0
    const items = incoming.map((raw, index) => {
      const item = asRecord(raw)
      const { problem, version } = findVersion(String(item.problemVersionId))
      if (user.role !== 'ADMIN' && problem.ownerId !== user.id && problem.visibility !== 'PUBLIC') {
        throw new MockError(404, 'RESOURCE_NOT_FOUND', '题目版本不存在或无权引用')
      }
      if (version.status !== 'READY') {
        throw new MockError(422, 'VERSION_NOT_READY', `《${problem.title}》的版本未就绪`)
      }
      if (seenProblems.has(problem.id)) {
        throw new MockError(422, 'DUPLICATE_PROBLEM', '同一道题的不同版本不能同时放入试卷')
      }
      seenProblems.add(problem.id)
      const fullScore = Number(item.fullScore)
      if (!Number.isFinite(fullScore) || fullScore <= 0 || fullScore > MAX_ITEM_SCORE) {
        throw new MockError(422, 'INVALID_SCORE', `单题分值必须在 (0, ${MAX_ITEM_SCORE}] 之间`)
      }
      totalScore += fullScore
      return toPaperItem(version.id, index + 1, fullScore)
    })
    if (totalScore > MAX_PAPER_TOTAL_SCORE) {
      throw new MockError(422, 'TOTAL_SCORE_EXCEEDED', `试卷总分不得超过 ${MAX_PAPER_TOTAL_SCORE}`)
    }
    paper.items = items
    paper.revision += 1
    paper.updatedAt = now()
    return { handled: true, value: toPaperDetail(paper) }
  }

  if (b === 'papers' && c && !d && method === 'GET') {
    const user = requireRole('TEACHER', 'ADMIN')
    const paper = papers.find((p) => p.id === c)
    if (!paper || (user.role !== 'ADMIN' && paper.ownerId !== user.id)) {
      throw new MockError(404, 'RESOURCE_NOT_FOUND', '试卷不存在')
    }
    return { handled: true, value: toPaperDetail(paper) }
  }

  if (b === 'exams' && !c && method === 'GET') {
    const user = requireRole('TEACHER', 'ADMIN')
    const rows = exams
      .filter((ex) => ex.ownerId === user.id || user.role === 'ADMIN')
      .map<ExamSummary>((ex) => toExamSummary(ex, user))
    return { handled: true, value: paginate(rows, query) }
  }

  if (b === 'exams' && !c && method === 'POST') {
    const user = requireRole('TEACHER', 'ADMIN')
    const paper = papers.find((p) => p.id === payload.paperId)
    if (!paper) throw new MockError(422, 'PAPER_REQUIRED', '请选择试卷')
    const startAt = Date.parse(String(payload.startAt ?? ''))
    const endAt = Date.parse(String(payload.endAt ?? ''))
    if (!Number.isFinite(startAt) || !Number.isFinite(endAt)) {
      throw new MockError(422, 'INVALID_TIME', '开始与结束时间必填')
    }
    if (endAt <= startAt) {
      throw new MockError(422, 'INVALID_TIME_RANGE', '结束时间必须晚于开始时间')
    }
    const exam: MockExam = {
      id: String(3100 + exams.length),
      title: String(payload.title ?? '新考试'),
      ownerId: user.id,
      paperId: paper.id,
      state: 'DRAFT',
      startAt,
      endAt,
      allowedLanguages: ['CPP17', 'C11', 'PY3', 'JAVA17'],
      environmentDigest: DEFAULT_ENV_DIGEST,
      feedbackPolicy: 'VERDICT_ONLY',
      members: [],
      gradesPublishedAt: null,
      createdAt: now()
    }
    exams.push(exam)
    return { handled: true, value: toExamDraft(exam) }
  }

  if (b === 'exams' && c && !d && method === 'GET') {
    requireRole('TEACHER', 'ADMIN')
    return { handled: true, value: toExamDraft(findExam(c)) }
  }

  if (b === 'exams' && c && d === 'members' && method === 'PUT') {
    requireRole('TEACHER', 'ADMIN')
    const exam = findExam(c)
    if (examStateOf(exam) !== 'DRAFT') {
      throw new MockError(409, 'EXAM_SEALED', '发布后名单冻结，不可修改')
    }
    const ids = Array.isArray(payload.userIds) ? payload.userIds.map(String) : []
    for (const id of ids) {
      if (!users.some((u) => u.id === id && u.role === 'STUDENT')) {
        throw new MockError(422, 'INVALID_MEMBER', `用户 ${id} 不是有效考生账户`)
      }
    }
    exam.members = ids
    return { handled: true, value: toExamDraft(exam) }
  }

  if (b === 'exams' && c && d === 'publish-check' && method === 'GET') {
    requireRole('TEACHER', 'ADMIN')
    return { handled: true, value: publishCheck(findExam(c)) }
  }

  if (b === 'exams' && c && d === 'publish' && method === 'POST') {
    requireRole('TEACHER', 'ADMIN')
    const exam = findExam(c)
    const check = publishCheck(exam)
    if (!check.ok) {
      throw new MockError(422, 'PUBLISH_CHECK_FAILED', check.problems[0]?.message ?? '发布校验未通过')
    }
    exam.state = 'SCHEDULED'
    const paper = papers.find((p) => p.id === exam.paperId)
    if (paper) paper.status = 'SEALED'
    audits.unshift({
      id: uuid(),
      actorName: currentUser().displayName,
      action: 'EXAM_PUBLISHED',
      targetType: 'exam',
      targetId: exam.id,
      detail: `封存试卷 ${exam.paperId}，固定环境摘要，名单 ${exam.members.length} 人`,
      createdAt: iso(now())
    })
    return { handled: true, value: check }
  }

  if (b === 'exams' && c && d === 'cancel' && method === 'POST') {
    requireRole('TEACHER', 'ADMIN')
    const exam = findExam(c)
    if (now() >= exam.startAt) {
      throw new MockError(409, 'EXAM_STARTED', '考试已开始，不允许取消（P0 规则）')
    }
    if (!String(payload.reason ?? '').trim()) {
      throw new MockError(422, 'REASON_REQUIRED', '取消原因必填')
    }
    exam.state = 'CANCELED'
    audits.unshift({
      id: uuid(),
      actorName: currentUser().displayName,
      action: 'EXAM_CANCELED',
      targetType: 'exam',
      targetId: exam.id,
      detail: String(payload.reason),
      createdAt: iso(now())
    })
    return { handled: true, value: toExamDraft(exam) }
  }

  if (b === 'exams' && c && d === 'grades' && !e && method === 'GET') {
    requireRole('TEACHER', 'ADMIN')
    return { handled: true, value: gradeSummary(findExam(c)) }
  }

  if (b === 'exams' && c && d === 'grades' && e === 'publish' && method === 'POST') {
    const user = requireRole('TEACHER', 'ADMIN')
    const exam = findExam(c)
    if (user.role !== 'ADMIN' && exam.ownerId !== user.id) {
      throw new MockError(404, 'RESOURCE_NOT_FOUND', '考试不存在或不可见')
    }
    if (examStateOf(exam) !== 'GRADING') {
      throw new MockError(409, 'EXAM_NOT_GRADING', '仅考试结束后的阅卷阶段允许发布成绩')
    }
    const summary = gradeSummary(exam)
    if (summary.blockers.length > 0) {
      throw new MockError(
        409,
        'GRADES_BLOCKED',
        `仍有 ${summary.pendingTasks} 个待处理任务、${summary.systemErrors} 个系统故障，不能发布成绩`
      )
    }
    exam.gradesPublishedAt = now()
    exam.state = 'CLOSED'
    for (const row of summary.rows) {
      const record = examRecordFor(exam.id, row.userId)
      if (record) {
        record.totalScore = row.totalScore ?? 0
      } else {
        examRecords.push({
          examId: exam.id,
          userId: row.userId,
          joinedAt: null,
          totalScore: row.totalScore ?? 0
        })
      }
    }
    audits.unshift({
      id: uuid(),
      actorName: user.displayName,
      action: 'GRADES_PUBLISHED',
      targetType: 'exam',
      targetId: exam.id,
      detail: `发布 ${summary.rows.length} 名考生成绩，总分上限 ${summary.maxScore}`,
      createdAt: iso(now())
    })
    return { handled: true, value: gradeSummary(exam) }
  }

  return { handled: false }
}
