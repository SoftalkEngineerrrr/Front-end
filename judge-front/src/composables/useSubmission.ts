import { computed, ref } from 'vue'
import { submissionApi } from '@/api/client'
import { ApiError, describeError } from '@/api/http'
import { SOURCE_CODE_LIMIT_BYTES, type Language, type SubmissionDetail } from '@/api/types'
import { usePolling } from '@/composables/usePolling'
import { useAuthStore } from '@/stores/auth'
import { toast } from '@/stores/toast'
import { utf8ByteLength } from '@/utils/format'
import { uuid } from '@/utils/id'

export interface SubmitParams {
  problemId: string
  examId?: string | null
  contextKey: string
  language: Language
  sourceCode: string
}

export function isTerminalSubmission(detail: SubmissionDetail): boolean {
  return detail.status === 'FINISHED' || detail.status === 'FAILED'
}

function safeSessionGet(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function safeSessionSet(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value)
  } catch {
    /* 存储受限时静默降级 */
  }
}

function safeSessionRemove(key: string): void {
  try {
    sessionStorage.removeItem(key)
  } catch {
    /* 存储受限时静默降级 */
  }
}

function payloadFingerprint(params: SubmitParams): string {
  return `${params.problemId}|${params.examId ?? ''}|${params.language}|${params.sourceCode}`
}

/**
 * 提交与结果轮询组合函数（练习工作台 / 题面提交页 / 考试作答共用）。
 *
 * 维护幂等键生命周期、sessionStorage 刷新恢复与 2s→5s 轮询退避。
 */
export function useSubmission(options?: { onTerminal?: (detail: SubmissionDetail) => void }) {
  const auth = useAuthStore()

  const submission = ref<SubmissionDetail | null>(null)
  const submitting = ref(false)
  const restoring = ref(false)
  const submitError = ref('')
  const submitNotice = ref('')
  const idempotencyKey = ref<string | null>(null)

  let idempotencyFingerprint: string | null = null
  let trackedSubmissionId: string | null = null
  let requestSeq = 0

  const poller = usePolling<SubmissionDetail>({
    fetcher: async () => {
      const id = trackedSubmissionId ?? submission.value?.id
      if (!id) throw new Error('no submission')
      const seq = requestSeq
      const detail = await submissionApi.detail(id)
      if (seq !== requestSeq || trackedSubmissionId !== id) {
        return detail
      }
      submission.value = detail
      if (isTerminalSubmission(detail)) options?.onTerminal?.(detail)
      return detail
    },
    shouldContinue: (detail) => {
      if (trackedSubmissionId && detail.id !== trackedSubmissionId) return false
      return !isTerminalSubmission(detail)
    },
    suggestedDelayMs: () => submission.value?.pollAfterMs ?? null,
    onError: (e) => {
      if (e instanceof ApiError && e.status === 401) {
        poller.stop()
      }
    }
  })

  const pollingActive = computed(() => poller.active.value)

  const stepIndex = computed(() => {
    const detail = submission.value
    if (!detail) return -1
    if (detail.status === 'FINISHED') return 5
    if (detail.status === 'FAILED') {
      switch (detail.phase) {
        case 'PREPARING':
        case 'COMPILING':
          return 1
        case 'RUNNING':
          return 2
        case 'REPORTING':
          return 3
        default:
          return 4
      }
    }
    if (detail.status === 'QUEUED') return 0
    if (detail.status === 'RETRY_WAIT') return 2
    if (detail.status === 'RUNNING') {
      switch (detail.phase) {
        case 'PREPARING':
        case 'COMPILING':
          return 1
        case 'RUNNING':
          return 2
        case 'REPORTING':
          return 3
        default:
          return 1
      }
    }
    return 0
  })

  function storageKey(contextKey: string, problemId: string): string {
    return `judge.lastSubmission.${auth.user?.id ?? 'anon'}.${contextKey}.${problemId}`
  }

  async function restoreLast(contextKey: string, problemId: string): Promise<void> {
    const key = storageKey(contextKey, problemId)
    const id = safeSessionGet(key)
    if (!id) return
    const seq = ++requestSeq
    trackedSubmissionId = id
    restoring.value = true
    try {
      const detail = await submissionApi.detail(id)
      if (seq !== requestSeq) return
      submission.value = detail
      if (!isTerminalSubmission(detail)) poller.start(false)
    } catch (e) {
      if (seq !== requestSeq) return
      if (!(e instanceof ApiError) || e.status !== 404) {
        submitError.value = describeError(e)
      }
      trackedSubmissionId = null
      safeSessionRemove(key)
    } finally {
      if (seq === requestSeq) restoring.value = false
    }
  }

  async function submit(params: SubmitParams): Promise<boolean> {
    if (submitting.value) return false
    if (!params.sourceCode.trim()) {
      submitError.value = '代码不能为空'
      return false
    }
    if (utf8ByteLength(params.sourceCode) > SOURCE_CODE_LIMIT_BYTES) {
      submitError.value = `源码长度超过上限（${SOURCE_CODE_LIMIT_BYTES} 字节）`
      return false
    }

    poller.stop()
    const seq = ++requestSeq
    submitting.value = true
    submitError.value = ''
    submitNotice.value = ''

    const fingerprint = payloadFingerprint(params)
    if (!idempotencyKey.value || idempotencyFingerprint !== fingerprint) {
      idempotencyKey.value = uuid()
      idempotencyFingerprint = fingerprint
    }

    try {
      const result = await submissionApi.submit(
        {
          problemId: params.problemId,
          examId: params.examId ?? null,
          language: params.language,
          sourceCode: params.sourceCode
        },
        idempotencyKey.value
      )
      idempotencyKey.value = null
      idempotencyFingerprint = null
      if (seq !== requestSeq) return false

      trackedSubmissionId = result.submissionId
      safeSessionSet(storageKey(params.contextKey, params.problemId), result.submissionId)
      submitNotice.value = `已接收，提交编号 #${result.submissionId}`
      toast.success('提交已进入评测队列', `编号 #${result.submissionId}`)

      try {
        const detail = await submissionApi.detail(result.submissionId)
        if (seq !== requestSeq) return true
        submission.value = detail
        if (isTerminalSubmission(detail)) {
          options?.onTerminal?.(detail)
        } else {
          poller.start(false)
        }
      } catch {
        // 提交已被服务端接收，初次详情查询抖动时直接交由轮询继续追查，避免误报失败导致重交
        if (seq === requestSeq) poller.start(false)
      }
      return true
    } catch (e) {
      if (seq !== requestSeq) return false
      const err = e as ApiError
      submitError.value = describeError(e)
      if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 429) {
        // 4xx（如 409/422/403/404）并非网络抖动，重置幂等键以免后续修改后撞 409
        idempotencyKey.value = null
        idempotencyFingerprint = null
      }
      if (err instanceof ApiError && err.status === 429) {
        toast.warn(
          '提交被限流',
          err.retryAfterMs !== null && Number.isFinite(err.retryAfterMs)
            ? `建议 ${Math.max(1, Math.ceil(err.retryAfterMs / 1000))} 秒后再试`
            : undefined
        )
      }
      return false
    } finally {
      if (seq === requestSeq) submitting.value = false
    }
  }

  function reset(): void {
    requestSeq += 1
    trackedSubmissionId = null
    poller.stop()
    submission.value = null
    submitError.value = ''
    submitNotice.value = ''
    idempotencyKey.value = null
    idempotencyFingerprint = null
  }

  return {
    submission,
    submitting,
    restoring,
    submitError,
    submitNotice,
    idempotencyKey,
    pollingActive,
    stepIndex,
    submit,
    restoreLast,
    reset
  }
}
