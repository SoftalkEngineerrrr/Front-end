import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { submissionApi } from '@/api/client'
import { ApiError } from '@/api/http'
import { SOURCE_CODE_LIMIT_BYTES, type SubmissionDetail } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useSubmission } from '../useSubmission'

function makeDetail(overrides: Partial<SubmissionDetail> = {}): SubmissionDetail {
  return {
    id: '5100',
    problemId: '1001',
    problemTitle: 'A + B',
    examId: null,
    examTitle: null,
    contextType: 'PRACTICE',
    language: 'CPP17',
    sourceCode: 'int main(){}',
    status: 'QUEUED',
    phase: null,
    verdict: null,
    acceptedAt: '2026-05-01T10:00:00Z',
    updatedAt: '2026-05-01T10:00:00Z',
    finishedAt: null,
    retryAt: null,
    retryCount: 0,
    versionNo: 1,
    versionContentHash: 'abc',
    environmentDigest: 'gcc:13.2@sha256:1',
    limits: { timeLimitMs: 1000, wallLimitMs: 3000, memoryLimitKb: 262144, outputLimitBytes: 1048576 },
    totalCaseCount: 2,
    cases: [],
    attempts: [],
    compileLog: null,
    verdictReason: null,
    pollAfterMs: 2000,
    policyNote: null,
    ...overrides
  }
}

function withSetup<T>(composable: () => T): { result: T; unmount: () => void } {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore(pinia)
  auth.user = { id: '10', username: 'stu', displayName: '学生', role: 'STUDENT', status: 'ACTIVE' }

  let result!: T
  const app = createApp(
    defineComponent({
      setup() {
        result = composable()
        return () => null
      }
    })
  )
  app.use(pinia)
  app.mount(document.createElement('div'))
  return { result, unmount: () => app.unmount() }
}

describe('useSubmission', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    sessionStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('blocks re-entrant submissions and only fetches detail once immediately after submit', async () => {
    let resolveSubmit!: (val: {
      submissionId: string
      status: 'QUEUED'
      acceptedAt: string
      pollAfterMs: number
      requestId: string
    }) => void
    const submitSpy = vi.spyOn(submissionApi, 'submit').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSubmit = resolve
        })
    )
    const detailSpy = vi.spyOn(submissionApi, 'detail').mockResolvedValue(makeDetail())

    const { result, unmount } = withSetup(() => useSubmission())

    const p1 = result.submit({
      problemId: '1001',
      contextKey: 'practice',
      language: 'CPP17',
      sourceCode: 'int main(){return 0;}'
    })
    const p2 = result.submit({
      problemId: '1001',
      contextKey: 'practice',
      language: 'CPP17',
      sourceCode: 'int main(){return 0;}'
    })

    expect(await p2).toBe(false)
    expect(submitSpy).toHaveBeenCalledTimes(1)

    resolveSubmit({
      submissionId: '5100',
      status: 'QUEUED',
      acceptedAt: '2026-05-01T10:00:00Z',
      pollAfterMs: 2000,
      requestId: 'req-1'
    })

    expect(await p1).toBe(true)
    // Immediate detail fetch should happen once (not double-fired by poller.start(true))
    expect(detailSpy).toHaveBeenCalledTimes(1)
    expect(result.pollingActive.value).toBe(true)
    unmount()
  })

  it('rejects source code exceeding 64KB UTF-8 limit before calling API', async () => {
    const submitSpy = vi.spyOn(submissionApi, 'submit')
    const { result, unmount } = withSetup(() => useSubmission())

    const ok = await result.submit({
      problemId: '1001',
      contextKey: 'practice',
      language: 'CPP17',
      sourceCode: 'a'.repeat(SOURCE_CODE_LIMIT_BYTES + 1)
    })
    expect(ok).toBe(false)
    expect(result.submitError.value).toContain(String(SOURCE_CODE_LIMIT_BYTES))
    expect(submitSpy).not.toHaveBeenCalled()
    unmount()
  })

  it('resets idempotencyKey after 422 error so modified code gets a fresh key', async () => {
    const keys: string[] = []
    vi.spyOn(submissionApi, 'submit').mockImplementation(async (_payload, key) => {
      keys.push(key)
      if (keys.length === 1) {
        throw new ApiError(422, 'UNSUPPORTED_LANGUAGE', 'invalid')
      }
      return {
        submissionId: '5101',
        status: 'QUEUED',
        acceptedAt: '2026-05-01T10:00:00Z',
        pollAfterMs: 2000,
        requestId: 'req-2'
      }
    })
    vi.spyOn(submissionApi, 'detail').mockResolvedValue(makeDetail({ id: '5101', status: 'FINISHED', verdict: 'AC' }))

    const { result, unmount } = withSetup(() => useSubmission())

    expect(
      await result.submit({
        problemId: '1001',
        contextKey: 'practice',
        language: 'CPP17',
        sourceCode: 'int main(){return 1;}'
      })
    ).toBe(false)
    expect(result.idempotencyKey.value).toBeNull()

    expect(
      await result.submit({
        problemId: '1001',
        contextKey: 'practice',
        language: 'CPP17',
        sourceCode: 'int main(){return 0;}'
      })
    ).toBe(true)
    expect(keys[0]).not.toBe(keys[1])
    unmount()
  })

  it('discards stale restoreLast result when switching problems via reset()', async () => {
    let resolveOld!: (d: SubmissionDetail) => void
    vi.spyOn(submissionApi, 'detail').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve
        })
    )
    sessionStorage.setItem('judge.lastSubmission.10.practice.1001', '5001')

    const { result, unmount } = withSetup(() => useSubmission())
    const restorePromise = result.restoreLast('practice', '1001')
    result.reset()

    resolveOld(makeDetail({ id: '5001', problemId: '1001' }))
    await restorePromise

    expect(result.submission.value).toBeNull()
    expect(result.pollingActive.value).toBe(false)
    unmount()
  })
})
