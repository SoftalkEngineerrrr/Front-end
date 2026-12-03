import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { submissionApi } from '@/api/client'
import { ApiError, describeError } from '@/api/http'
import type { Language, SubmissionDetail } from '@/api/types'
import { usePolling } from '@/composables/usePolling'
import { useAuthStore } from '@/stores/auth'
import { toast } from '@/stores/toast'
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

/**
 * 提交与结果轮询组合函数（练习工作台 / 题面提交页 / 考试作答共用）。
 *
 * 维护幂等键生命周期、sessionStorage 刷新恢复与 2s→5s 轮询退避。
 */
export function useSubmission(options?: { onTerminal?: (detail: SubmissionDetail) => void }) {
  const auth = useAuthStore()
  const router = useRouter()

  const submission = ref<SubmissionDetail | null>(null)
  const submitting = ref(false)
  const restoring = ref(false)
  const submitError = ref('')
  const submitNotice = ref('')
  const idempotencyKey = ref<string | null>(null)

  const poller = usePolling<SubmissionDetail>({
    fetcher: async () => {
      const id = submission.value?.id
      if (!id) throw new Error('no submission')
      const detail = await submissionApi.detail(id)
      submission.value = detail
      if (isTerminalSubmission(detail)) options?.onTerminal?.(detail)
      return detail
    },
    shouldContinue: (detail) => !isTerminalSubmission(detail),
    suggestedDelayMs: () => submission.value?.pollAfterMs ?? null,
    onError: (e) => {
      if (e instanceof ApiError && e.status === 401) {
        poller.stop()
        void router.push({ name: 'login', query: { redirect: router.currentRoute.value.fullPath } })
      }
    }
  })

  const pollingActive = computed(() => poller.active.value)

  const stepIndex = computed(() => {
    const detail = submission.value
    if (!detail) return -1
    if (detail.status === 'FINISHED' || detail.status === 'FAILED') return 5
    if (detail.status === 'QUEUED') return 0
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
    return 4
  })

  function storageKey(contextKey: string, problemId: string): string {
    return `judge.lastSubmission.${auth.user?.id ?? 'anon'}.${contextKey}.${problemId}`
  }

  async function restoreLast(contextKey: string, problemId: string): Promise<void> {
    const key = storageKey(contextKey, problemId)
    const id = sessionStorage.getItem(key)
    if (!id) return
    restoring.value = true
    try {
      const detail = await submissionApi.detail(id)
      submission.value = detail
      if (!isTerminalSubmission(detail)) poller.start(true)
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 404) {
        submitError.value = describeError(e)
      }
      sessionStorage.removeItem(key)
    } finally {
      restoring.value = false
    }
  }

  async function submit(params: SubmitParams): Promise<boolean> {
    if (!params.sourceCode.trim()) {
      submitError.value = '代码不能为空'
      return false
    }
    submitting.value = true
    submitError.value = ''
    submitNotice.value = ''
    idempotencyKey.value = idempotencyKey.value ?? uuid()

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
      sessionStorage.setItem(storageKey(params.contextKey, params.problemId), result.submissionId)
      submitNotice.value = `已接收，提交编号 #${result.submissionId}`
      submission.value = await submissionApi.detail(result.submissionId)
      poller.start(true)
      toast.success('提交已进入评测队列', `编号 #${result.submissionId}`)
      return true
    } catch (e) {
      const err = e as ApiError
      submitError.value = describeError(e)
      if (err instanceof ApiError && err.status === 409 && err.code === 'IDEMPOTENCY_CONFLICT') {
        idempotencyKey.value = null
      }
      if (err instanceof ApiError && err.status === 429) {
        toast.warn(
          '提交被限流',
          err.retryAfterMs ? `建议 ${Math.ceil(err.retryAfterMs / 1000)} 秒后再试` : undefined
        )
      }
      return false
    } finally {
      submitting.value = false
    }
  }

  function reset(): void {
    poller.stop()
    submission.value = null
    submitError.value = ''
    submitNotice.value = ''
    idempotencyKey.value = null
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
