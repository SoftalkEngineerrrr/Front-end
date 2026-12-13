import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent } from 'vue'
import { usePolling } from '../usePolling'

function withSetup<T>(composable: () => T): { result: T; unmount: () => void } {
  let result!: T
  const app = createApp(
    defineComponent({
      setup() {
        result = composable()
        return () => null
      }
    })
  )
  const el = document.createElement('div')
  app.mount(el)
  return { result, unmount: () => app.unmount() }
}

describe('usePolling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('polls with backoff and stops automatically once terminal', async () => {
    let calls = 0
    const fetcher = vi.fn(async () => {
      calls += 1
      return { done: calls >= 3 }
    })

    const { result, unmount } = withSetup(() =>
      usePolling({
        fetcher,
        shouldContinue: (v) => !v.done,
        minDelayMs: 2000,
        maxDelayMs: 5000
      })
    )

    result.start(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(result.active.value).toBe(true)

    // 1st backoff delay is minDelayMs (2000ms)
    await vi.advanceTimersByTimeAsync(2000)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(result.active.value).toBe(true)

    // 2nd backoff delay is 2000 * 1.25 = 2500ms
    await vi.advanceTimersByTimeAsync(2500)
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(result.active.value).toBe(false)

    // Should not poll again after stopping
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fetcher).toHaveBeenCalledTimes(3)

    unmount()
  })

  it('invokes onError and backs off on fetch failures', async () => {
    const onError = vi.fn()
    const fetcher = vi.fn(async () => {
      throw new Error('network down')
    })

    const { result, unmount } = withSetup(() =>
      usePolling({
        fetcher,
        shouldContinue: () => true,
        minDelayMs: 1000,
        maxDelayMs: 5000,
        onError
      })
    )

    result.start(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(onError).toHaveBeenCalledTimes(1)

    // Error backoff adds 1000ms -> next retry at 2000ms
    await vi.advanceTimersByTimeAsync(2000)
    expect(fetcher).toHaveBeenCalledTimes(2)

    result.stop()
    expect(result.active.value).toBe(false)
    unmount()
  })

  it('stops polling when component unmounts', async () => {
    const fetcher = vi.fn(async () => ({ done: false }))
    const { result, unmount } = withSetup(() =>
      usePolling({
        fetcher,
        shouldContinue: () => true,
        minDelayMs: 1000,
        maxDelayMs: 5000
      })
    )

    result.start(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetcher).toHaveBeenCalledTimes(1)

    unmount()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('prevents re-entrant concurrent fetches on kick/visibilitychange while in-flight', async () => {
    let resolveFirst!: (value: { done: boolean }) => void
    const fetcher = vi.fn(
      () =>
        new Promise<{ done: boolean }>((resolve) => {
          resolveFirst = resolve
        })
    )

    const { result, unmount } = withSetup(() =>
      usePolling({
        fetcher,
        shouldContinue: (v) => !v.done,
        minDelayMs: 2000,
        maxDelayMs: 5000
      })
    )

    result.start(true)
    expect(fetcher).toHaveBeenCalledTimes(1)

    // In-flight kick and visibilitychange must not overlap a second fetch
    result.kick()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(fetcher).toHaveBeenCalledTimes(1)

    resolveFirst({ done: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(result.active.value).toBe(false)
    unmount()
  })

  it('ignores stale in-flight resolution after stop()', async () => {
    let resolvePending!: (value: { done: boolean }) => void
    const shouldContinue = vi.fn(() => true)
    const fetcher = vi.fn(
      () =>
        new Promise<{ done: boolean }>((resolve) => {
          resolvePending = resolve
        })
    )

    const { result, unmount } = withSetup(() =>
      usePolling({
        fetcher,
        shouldContinue,
        minDelayMs: 1000,
        maxDelayMs: 5000
      })
    )

    result.start(true)
    result.stop()
    resolvePending({ done: false })
    await vi.advanceTimersByTimeAsync(5000)

    expect(shouldContinue).not.toHaveBeenCalled()
    expect(result.lastUpdatedAt.value).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('stops polling automatically after reaching maxConsecutiveErrors', async () => {
    const onError = vi.fn()
    const fetcher = vi.fn(async () => {
      throw new Error('500 error')
    })

    const { result, unmount } = withSetup(() =>
      usePolling({
        fetcher,
        shouldContinue: () => true,
        minDelayMs: 1000,
        maxDelayMs: 2000,
        maxConsecutiveErrors: 3,
        onError
      })
    )

    result.start(true)
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(2000)
    await vi.advanceTimersByTimeAsync(2000)
    await vi.advanceTimersByTimeAsync(10_000)

    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(onError).toHaveBeenCalledTimes(3)
    expect(result.active.value).toBe(false)
    unmount()
  })

  it('starts a new generation immediately even if previous generation fetch is still in-flight', async () => {
    let resolveOld!: (value: { done: boolean }) => void
    let resolveNew!: (value: { done: boolean }) => void
    let callCount = 0
    const fetcher = vi.fn(() => {
      callCount += 1
      return new Promise<{ done: boolean }>((resolve) => {
        if (callCount === 1) resolveOld = resolve
        else resolveNew = resolve
      })
    })

    const { result, unmount } = withSetup(() =>
      usePolling({
        fetcher,
        shouldContinue: (v) => !v.done,
        minDelayMs: 1000,
        maxDelayMs: 5000
      })
    )

    // Generation 1 in-flight
    result.start(true)
    expect(fetcher).toHaveBeenCalledTimes(1)

    // Switch target: stop() + start(true) must NOT be starved by gen-1 in-flight flag
    result.stop()
    result.start(true)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(result.polling.value).toBe(true)

    // Old gen finishes later — must not clear new gen's polling state
    resolveOld({ done: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(result.active.value).toBe(true)
    expect(result.polling.value).toBe(true)

    // New gen finishes terminal
    resolveNew({ done: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(result.active.value).toBe(false)
    expect(result.polling.value).toBe(false)
    unmount()
  })
})
