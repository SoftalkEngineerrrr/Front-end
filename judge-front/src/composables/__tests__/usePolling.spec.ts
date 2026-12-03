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
})
