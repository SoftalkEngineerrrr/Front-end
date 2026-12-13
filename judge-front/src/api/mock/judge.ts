import type {
  AttemptView,
  CaseResultView,
  ExamGradeSummary,
  JudgePhase,
  Language,
  StudentGradeRow,
  SubmissionDetail,
  SubmissionStatus,
  Verdict
} from '../types'
import { VERDICT_LABEL } from '../types'
import {
  DEFAULT_ENV_DIGEST,
  examRecordFor,
  exams,
  examStateOf,
  findProblem,
  paperItemsOf,
  readyVersion,
  submissions,
  users,
  type MockExam,
  type MockProblem,
  type MockSubmission,
  type MockUser,
  type MockVersion
} from './data'
import { hash, iso, minutes, MockError, now, uuid } from './helpers'

export function judgeTimeline(ms: number): { status: SubmissionStatus; phase: JudgePhase | null } {
  if (ms < 1200) return { status: 'QUEUED', phase: null }
  if (ms < 2600) return { status: 'RUNNING', phase: 'COMPILING' }
  if (ms < 4200) return { status: 'RUNNING', phase: 'RUNNING' }
  if (ms < 5000) return { status: 'RUNNING', phase: 'REPORTING' }
  return { status: 'FINISHED', phase: null }
}

export interface MockJudgeOutcome {
  verdict: Verdict
  cases: CaseResultView[]
  compileLog: string | null
  reason: string
}

/** 演示判题器（仅 Mock 使用）：按题目与代码特征推断判定。 */
export function judgeSource(
  problem: MockProblem,
  version: MockVersion,
  language: Language,
  source: string,
  hideDetails: boolean,
  isValidation = false
): MockJudgeOutcome {
  const src = source.replace(/\r\n/g, '\n')
  const limits = version.limits
  const allCases = [...version.cases].sort((a, b) => a.ordinal - b.ordinal)

  const buildCases = (verdict: Verdict, failOrdinal: number | null, actual: string | null): CaseResultView[] => {
    if (verdict === 'CE') return []
    return allCases.map((c) => {
      const failedHere = failOrdinal === c.ordinal
      return {
        ordinal: c.ordinal,
        verdict: failedHere ? verdict : 'AC',
        cpuMs: failedHere && verdict === 'TLE' ? limits.timeLimitMs : 9 + c.ordinal * 6,
        wallMs: failedHere && verdict === 'TLE' ? limits.wallLimitMs : 15 + c.ordinal * 8,
        memoryKb: failedHere && verdict === 'MLE' ? limits.memoryLimitKb : 2100 + c.ordinal * 480,
        isSample: c.isSample,
        expectedOutput: !hideDetails && c.isSample ? c.expected : null,
        actualOutput: failedHere && !hideDetails ? actual : null,
        truncated: false
      }
    })
  }

  const fail = (verdict: Verdict, ordinal: number | null, reason: string, actual: string | null = null): MockJudgeOutcome => ({
    verdict,
    cases: buildCases(verdict, ordinal, actual),
    compileLog: null,
    reason: hideDetails
      ? `${VERDICT_LABEL[verdict]}：考试期间仅返回判定类型，不展示测试点细节`
      : reason
  })

  const ce = (message: string, log: string): MockJudgeOutcome => ({
    verdict: 'CE',
    cases: [],
    compileLog: log,
    reason: `编译失败：${message}`
  })

  if (!src.trim()) return ce('代码为空', 'error: empty translation unit')

  /* 编译期检查 */
  if (language === 'PY3') {
    if (!/(def\s+\w+\s*\(|print\s*\(|sys\.stdout)/.test(src)) {
      return ce('没有可执行语句', 'SyntaxError: invalid syntax')
    }
    const defLine = src.match(/def\s+\w+\s*\([^)]*\)\s*$/m)
    if (defLine) {
      return ce(
        '函数定义末尾缺少冒号',
        `${defLine[0].trim()}\n${' '.repeat(defLine[0].length)}^\nSyntaxError: expected ':'`
      )
    }
    if (/print\s*\(\s*\)\s*$/.test(src) && !/print\s*\(\s*\w/.test(src)) {
      return ce('print 调用缺少参数', 'TypeError: print() missing 1 required positional argument')
    }
  } else if (language === 'JAVA17') {
    if (!/class\s+Main/.test(src)) return ce('缺少 public class Main', 'error: class Main is not defined')
    if (!/static\s+void\s+main\s*\(/.test(src)) {
      return ce(
        '缺少 main 方法',
        'error: Main method not found in class Main, please define the main method as:\n   public static void main(String[] args)'
      )
    }
  } else {
    if (!/int\s+main\s*\(/.test(src)) {
      return ce(
        '缺少 main 函数',
        `solution.${language === 'C11' ? 'c' : 'cpp'}:1:1: error: expected 'int main()'\n    1 | ${src.split('\n')[0].slice(0, 40)}\n      | ^`
      )
    }
    const open = (src.match(/\{/g) ?? []).length
    const close = (src.match(/\}/g) ?? []).length
    if (open !== close) {
      return ce(
        '花括号不匹配',
        `solution.${language === 'C11' ? 'c' : 'cpp'}: In function 'int main()':\nerror: expected '}' at end of input\n      | ^\n[日志已截断至 64 KB，并清除主机路径]`
      )
    }
    if (/\b(cin|cout)\b/.test(src) && !/#include\s*<(iostream|bits\/stdc\+\+\.h)>/.test(src)) {
      return ce(
        '使用了 cin / cout 但没有包含 iostream',
        "solution.cpp:3:5: error: 'cin' was not declared in this scope\nnote: 'std::cin' is defined in header '<iostream>'\n[日志已截断至 64 KB，并清除主机路径]"
      )
    }
    if (
      language === 'CPP17' &&
      /(long\s+long|int)\s+a\s*,\s*b\s*;[^\n]*\n\s*(cin|scanf)[^\n]*\n\s*(cout|printf)[^\n]*$/.test(src) &&
      !/;/.test(src.split('\n').slice(-2).join('\n'))
    ) {
      return ce(
        '语句缺少分号',
        "solution.cpp:6:5: error: expected ';' before 'return'\n[日志已截断至 64 KB，并清除主机路径]"
      )
    }
  }

  /* 运行期故障 */
  const lastOrdinal = allCases[allCases.length - 1]?.ordinal ?? 1
  const firstOrdinal = allCases[0]?.ordinal ?? 1

  if (src.includes('infra_fail')) {
    return { verdict: 'SYSTEM_ERROR', cases: [], compileLog: null, reason: 'sandbox 未能启动（演示用的人工故障）' }
  }
  if (/while\s*\(\s*(1|true)\s*\)|while\s+True\s*:|for\s*\(\s*;\s*;\s*\)/.test(src)) {
    return fail('TLE', lastOrdinal, '死循环：超出时间限制，被 sandbox 终止')
  }
  if (/new\s+(long\s+long|long|int)\s*\[\s*100000000\s*\]|malloc\s*\(\s*1\s*<<\s*30\s*\)|bad_alloc|list\s*\(\s*range\s*\(\s*10\s*\*\*\s*8/.test(src)) {
    return fail('MLE', lastOrdinal, '内存超限：申请空间超过限制，被 cgroup 终止')
  }
  if (/return\s+1\s*\/\s*0|throw\s+std::runtime_error|raise\s+RuntimeError/.test(src)) {
    return fail('RE', firstOrdinal, '运行时错误：除以零导致异常退出')
  }
  if (/printf\s*\(\s*"%s"\s*,\s*"[^"]*"\s*\)/.test(src) || src.includes('infinite_output')) {
    return fail('OLE', lastOrdinal, '输出超限：输出字节数超过上限，监督进程主动终止')
  }

  /* 按题意检查 */
  const readsInput = /cin\s*>>|scanf\s*\(|std::cin|Scanner|System\.in|sys\.stdin|input\s*\(|readline/.test(src)
  if (!readsInput) {
    return fail('WA', firstOrdinal, '没有读取输入：任何数据都会得到同样的输出')
  }

  const nestedLoop =
    /for\s*\([^)]*\)[\s\S]{0,160}?for\s*\(/.test(src) || /while\s*\([^)]*\)[\s\S]{0,160}?while\s*\(/.test(src)

  if (problem.id === '1001') {
    const usesOnlyInt = /\bint\s+(a|b|x|y|n|m)\b/.test(src) && !/\blong(\s+long|\s+int)?\b/.test(src)
    if (!/[+]/.test(src)) return fail('WA', firstOrdinal, '没有做加法：输出与 a + b 无关')
    if (usesOnlyInt) {
      return fail(
        'WA',
        3,
        'int 溢出：第 3 个测试点 1000000000 + 1000000000 = 2000000000 超出 int 范围（题面已提示用 long long）',
        '-294967296\n'
      )
    }
    if (nestedLoop) return fail('TLE', lastOrdinal, '简单的加法不需要循环，疑似死循环或输入读取有误')
    return { verdict: 'AC', cases: buildCases('AC', null, null), compileLog: null, reason: '全部测试点通过' }
  }

  if (problem.id === '1002') {
    if (nestedLoop) {
      return fail('TLE', 2, '每次询问都重新累加，O(n·q) 在第 2 个测试点超时（应使用前缀和）')
    }
    const accumulates = /pre(fix)?\s*\[|prefix|sums?\s*\[|\+=|cum(ulative)?/.test(src)
    if (!accumulates) return fail('WA', firstOrdinal, '没有累加区间元素，输出不是区间和')
    return { verdict: 'AC', cases: buildCases('AC', null, null), compileLog: null, reason: '全部测试点通过' }
  }

  if (problem.id === '1003') {
    const hasBinarySearch = /lower_bound|upper_bound|binary|bisect|二分/.test(src)
    const hasLoop = /for\s*\(|while\s*\(/.test(src)
    if (!hasLoop) return fail('WA', firstOrdinal, '没有遍历序列，不可能求出 LIS 长度')
    if (nestedLoop && !hasBinarySearch) {
      return fail('TLE', 2, 'O(n²) 做法在 n = 100000 时超时，应使用 O(n log n) 的贪心 + 二分')
    }
    return { verdict: 'AC', cases: buildCases('AC', null, null), compileLog: null, reason: '全部测试点通过' }
  }

  if (problem.id === '1004') {
    if (!/[<>]|max|std::max|Math\.max/.test(src)) {
      return fail('WA', firstOrdinal, '没有比较大小，输出不是最大值')
    }
    return { verdict: 'AC', cases: buildCases('AC', null, null), compileLog: null, reason: '全部测试点通过' }
  }

  if (isValidation) {
    return { verdict: 'AC', cases: buildCases('AC', null, null), compileLog: null, reason: '参考程序通过全部测试点' }
  }

  return { verdict: 'AC', cases: buildCases('AC', null, null), compileLog: null, reason: '全部测试点通过' }
}

export function submissionDetail(s: MockSubmission, viewer: MockUser): SubmissionDetail {
  const problem = findProblem(s.problemId)
  const version = problem.versions.find((v) => v.id === s.problemVersionId) ?? problem.versions[0]
  const elapsed = now() - s.acceptedAtMs
  const live = s.status === 'FINISHED' || s.status === 'FAILED' ? s : { ...s, ...judgeTimeline(elapsed) }
  const isOwner = s.userId === viewer.id
  const isStaff = viewer.role === 'TEACHER' || viewer.role === 'ADMIN'
  if (!isOwner && !isStaff) throw new MockError(404, 'RESOURCE_NOT_FOUND', '提交不存在或不可见')

  const hideDetails = s.contextType === 'EXAM' && viewer.role === 'STUDENT'
  const isStudentViewer = viewer.role === 'STUDENT'
  const finished = live.status === 'FINISHED' || live.status === 'FAILED'
  const outcome = finished
    ? live.status === 'FAILED'
      ? {
          verdict: 'SYSTEM_ERROR' as Verdict,
          cases: [] as CaseResultView[],
          compileLog: null,
          reason: 'sandbox 或基础设施未能完成评测，已自动重试并转入人工恢复'
        }
      : judgeSource(problem, version, s.language, s.sourceCode, hideDetails, s.contextType === 'VALIDATION')
    : null
  const verdict: Verdict | null = outcome?.verdict ?? null

  const attempts: AttemptView[] = [
    {
      attemptNo: Math.max(1, s.attempts.length || 1),
      status: finished ? (live.status === 'FAILED' ? 'INFRA_FAILED' : 'SUCCEEDED') : live.phase ? 'LEASED' : 'CREATED',
      phase: live.phase,
      workerId: isStudentViewer ? null : live.phase || finished ? 'worker-1' : null,
      leaseUntil: isStudentViewer ? null : finished ? null : iso(now() + 25000),
      verdict,
      infraErrorCode: isStudentViewer ? null : live.status === 'FAILED' ? 'SANDBOX_START_FAILED' : null,
      startedAt: iso(s.acceptedAtMs + 1200),
      finishedAt: finished ? iso(s.finishedAtMs ?? s.acceptedAtMs + 5000) : null
    }
  ]

  return {
    id: s.id,
    problemId: s.problemId,
    problemTitle: problem.title,
    examId: s.examId,
    examTitle: s.examId ? exams.find((e) => e.id === s.examId)?.title ?? null : null,
    contextType: s.contextType,
    language: s.language,
    sourceCode: s.sourceCode,
    status: live.status,
    phase: live.phase,
    verdict,
    acceptedAt: iso(s.acceptedAtMs),
    updatedAt: iso(now()),
    finishedAt: finished ? iso(s.finishedAtMs ?? s.acceptedAtMs + 5000) : null,
    retryAt: live.status === 'RETRY_WAIT' ? iso(now() + 15000) : null,
    retryCount: s.retryCount,
    versionNo: version.versionNo,
    versionContentHash: version.contentHash ?? hash('draft'),
    environmentDigest: s.environmentDigest,
    limits: { ...version.limits },
    totalCaseCount: hideDetails ? 0 : version.cases.length,
    cases: hideDetails ? [] : (outcome?.cases ?? []),
    attempts,
    compileLog: outcome?.compileLog ?? null,
    verdictReason: hideDetails ? null : (outcome?.reason ?? null),
    simulated: true,
    pollAfterMs: finished ? 5000 : elapsed < 6000 ? 2000 : 5000,
    policyNote:
      s.contextType === 'EXAM'
        ? '考试期间仅展示阶段与最终判定；隐藏测试点的数量、耗时与逐点细节不返回（BR-12）。'
        : verdict === 'SYSTEM_ERROR'
          ? '系统故障不计入学生错误次数；自动重试耗尽后由管理员恢复，恢复前成绩不能发布（BR-09）。'
          : null
  }
}

export function gradeSummary(exam: MockExam): ExamGradeSummary {
  const items = paperItemsOf(exam)
  const maxScore = items.reduce((sum, i) => sum + i.fullScore, 0)
  const blockers: ExamGradeSummary['blockers'] = []
  let pendingTasks = 0
  let systemErrors = 0

  const rows: StudentGradeRow[] = exam.members.map((userId) => {
    const u = users.find((x) => x.id === userId)
    const subs = [...submissions.values()].filter((s) => s.examId === exam.id && s.userId === userId)
    let total = 0
    let submitted = 0
    let pending = 0
    let failures = 0
    for (const item of items) {
      const itemSubs = subs.filter((s) => s.problemId === item.problemId)
      submitted += itemSubs.length
      const details = itemSubs.map((s) => submissionDetail(s, { ...users[3], role: 'TEACHER' }))
      for (const d of details) {
        if (d.status === 'QUEUED' || d.status === 'RUNNING' || d.status === 'RETRY_WAIT') {
          pending += 1
          pendingTasks += 1
          if (blockers.length < 6) {
            blockers.push({ submissionId: d.id, reason: '仍有待处理的有效提交' })
          }
        }
        if (d.status === 'FAILED') {
          failures += 1
          systemErrors += 1
          if (blockers.length < 6) {
            blockers.push({ submissionId: d.id, reason: '存在未解决的 SYSTEM_ERROR，需先恢复' })
          }
        }
      }
      const best = details.find((d) => d.status === 'FINISHED' && d.verdict === 'AC')
      if (best) total += item.fullScore
    }
    const record = examRecordFor(exam.id, userId)
    return {
      userId,
      displayName: u?.displayName ?? userId,
      username: u?.username ?? userId,
      totalScore: exam.gradesPublishedAt ? record?.totalScore ?? total : total,
      submittedCount: submitted,
      pendingCount: pending,
      systemErrorCount: failures,
      joinedAt: record?.joinedAt ? iso(record.joinedAt) : null
    }
  })

  return {
    examId: exam.id,
    state: examStateOf(exam),
    published: Boolean(exam.gradesPublishedAt),
    publishedAt: exam.gradesPublishedAt ? iso(exam.gradesPublishedAt) : null,
    maxScore,
    blockers,
    pendingTasks,
    systemErrors,
    rows
  }
}

/* ---------------------------- 种子提交数据 --------------------------- */

const SAMPLE_AC = `#include <iostream>

int main() {
    long long a, b;
    std::cin >> a >> b;
    std::cout << a + b << '\\n';
    return 0;
}
`

const SAMPLE_WA = `#include <iostream>

int main() {
    int a, b;
    std::cin >> a >> b;
    std::cout << "hello" << '\\n';
    return 0;
}
`

const SAMPLE_CE = `#include <iostream>
int main() {
    long long a, b;
    std::cin >> a >> b
    return 0
}
`

const SAMPLE_TLE = `#include <iostream>
int main() {
    long long a = 0;
    while (1) { a++; }
    return 0;
}
`

const SAMPLE_FAILED = `#include <iostream>
// infra_fail: 用于演示 SYSTEM_ERROR 与管理员恢复
int main() {
    return 0;
}
`

function seedSubmission(
  id: string,
  userId: string,
  problemId: string,
  source: string,
  context: 'PRACTICE' | 'EXAM',
  examId: string | null,
  acceptedOffsetMs: number,
  finished: boolean
): void {
  const problem = findProblem(problemId)
  const version = readyVersion(problem) ?? problem.versions[0]
  const acceptedAtMs = now() - acceptedOffsetMs
  const verdict = judgeSource(problem, version, 'CPP17', source, false).verdict
  const failed = verdict === 'SYSTEM_ERROR'
  submissions.set(id, {
    id,
    userId,
    problemId,
    problemVersionId: version.id,
    examId,
    contextType: context,
    language: 'CPP17',
    sourceCode: source,
    status: finished ? (failed ? 'FAILED' : 'FINISHED') : 'QUEUED',
    phase: null,
    verdict: finished ? verdict : null,
    acceptedAtMs,
    finishedAtMs: finished ? acceptedAtMs + 5000 : null,
    updatedAtMs: now(),
    retryAtMs: null,
    retryCount: failed ? 2 : 0,
    environmentDigest: DEFAULT_ENV_DIGEST,
    attempts: [],
    compileLog: null,
    idempotencyKey: uuid(),
    requestHash: hash(source)
  })
}

let seeded = false

export function ensureSeededSubmissions(): void {
  if (seeded) return
  seeded = true
  seedSubmission('5001', '10', '1001', SAMPLE_AC, 'PRACTICE', null, 86400000 * 2, true)
  seedSubmission('5002', '10', '1001', SAMPLE_WA, 'PRACTICE', null, 3600_000 * 20, true)
  seedSubmission('5003', '10', '1002', SAMPLE_CE, 'PRACTICE', null, 3600_000 * 9, true)
  seedSubmission('5004', '10', '1003', SAMPLE_TLE, 'PRACTICE', null, 3600_000 * 4, true)
  seedSubmission('5005', '11', '1001', SAMPLE_AC, 'PRACTICE', null, 3600_000 * 30, true)
  seedSubmission('5006', '10', '1001', SAMPLE_AC, 'EXAM', '3001', minutes(18.5), true)
  seedSubmission('5007', '11', '1004', SAMPLE_FAILED, 'EXAM', '3001', minutes(9), true)
  seedSubmission('5008', '10', '1001', SAMPLE_AC, 'EXAM', '3002', 86400_000 * 5 + 60_000, true)
}
