/**
 * 结果轮询（NFR-06、ADR-06、§6.3）。
 *
 * - 起点 2 秒，长排队时逐步退避到 5 秒；
 * - 进入终态、页面卸载、切换路由立即停止；
 * - 页面不可见时暂停，可见时立即补一次，避免后台堆积请求；
 * - 服务端可通过 pollAfterMs 建议下一次间隔，前端取较大者，不做激进轮询。
 */
import { onBeforeUnmount, ref } from 'vue'
import { ApiError } from '@/api/http'

export interface PollingOptions<T> {
  fetcher: () => Promise<T>
  /** 是否继续轮询；返回 false 即停止 */
  shouldContinue: (value: T) => boolean
  /** 由服务端建议的间隔（毫秒） */
  suggestedDelayMs?: () => number | null
  minDelayMs?: number
  maxDelayMs?: number
  /** 连续失败上限，超过后自动停止轮询，默认 6 次 */
  maxConsecutiveErrors?: number
  /** 返回 false 表示该错误不可重试，立即停止轮询 */
  shouldRetryError?: (error: unknown) => boolean
  onError?: (error: unknown) => void
}

function defaultShouldRetryError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status !== 401 && error.status !== 403 && error.status !== 404
  }
  return true
}

export function usePolling<T>(options: PollingOptions<T>) {
  const minDelay = options.minDelayMs ?? 2000
  const maxDelay = options.maxDelayMs ?? 5000
  const maxConsecutiveErrors = options.maxConsecutiveErrors ?? 6
  const shouldRetryError = options.shouldRetryError ?? defaultShouldRetryError

  const active = ref(false)
  const polling = ref(false)
  const lastUpdatedAt = ref<number | null>(null)
  let timer: ReturnType<typeof setTimeout> | null = null
  let delay = minDelay
  let stopped = true
  let inFlightGen: number | null = null
  let generation = 0
  let consecutiveErrors = 0

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  const schedule = (ms: number, gen: number) => {
    clearTimer()
    if (stopped || gen !== generation || document.hidden) return
    timer = setTimeout(() => {
      void tick(gen)
    }, ms)
  }

  async function tick(gen: number): Promise<void> {
    if (stopped || gen !== generation) return
    if (document.hidden) {
      clearTimer()
      return
    }
    if (inFlightGen === gen) return
    clearTimer()
    inFlightGen = gen
    polling.value = true
    try {
      const value = await options.fetcher()
      if (stopped || gen !== generation) return
      consecutiveErrors = 0
      lastUpdatedAt.value = Date.now()
      if (!options.shouldContinue(value)) {
        stop()
        return
      }
      const suggested = options.suggestedDelayMs?.() ?? null
      const validSuggested = suggested !== null && Number.isFinite(suggested) && suggested > 0 ? suggested : null
      const next = Math.min(maxDelay, Math.max(delay, validSuggested ?? delay))
      delay = Math.min(maxDelay, Math.round(next * 1.25))
      schedule(next, gen)
    } catch (e) {
      if (stopped || gen !== generation) return
      options.onError?.(e)
      consecutiveErrors += 1
      if (!shouldRetryError(e) || consecutiveErrors >= maxConsecutiveErrors) {
        stop()
        return
      }
      delay = Math.min(maxDelay, delay + 1000)
      schedule(delay, gen)
    } finally {
      if (inFlightGen === gen) {
        inFlightGen = null
        polling.value = false
      }
    }
  }

  function start(immediate = false): void {
    generation += 1
    const gen = generation
    stopped = false
    active.value = true
    delay = minDelay
    consecutiveErrors = 0
    clearTimer()
    if (document.hidden) return
    if (immediate) {
      void tick(gen)
      return
    }
    schedule(Math.min(minDelay, 800), gen)
  }

  function stop(): void {
    generation += 1
    stopped = true
    active.value = false
    clearTimer()
  }

  function kick(): void {
    if (stopped || inFlightGen === generation || document.hidden) return
    void tick(generation)
  }

  const onVisibility = () => {
    if (!active.value || stopped) return
    if (document.hidden) {
      clearTimer()
    } else {
      kick()
    }
  }
  document.addEventListener('visibilitychange', onVisibility)

  onBeforeUnmount(() => {
    stop()
    document.removeEventListener('visibilitychange', onVisibility)
  })

  return { active, polling, lastUpdatedAt, start, stop, kick }
}
