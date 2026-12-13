import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent } from 'vue'
import { useCountdown } from '../useCountdown'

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

describe('useCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-05-01T10:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('computes remaining time based on serverNow and ticks every second', () => {
    const serverOffsetMs = 5000 // server is 5s ahead of local clock
    const targetIso = '2026-05-01T10:00:20Z'

    const { result, unmount } = withSetup(() =>
      useCountdown(
        () => Date.now() + serverOffsetMs,
        () => targetIso
      )
    )

    expect(result.remainingMs.value).toBe(15_000)
    expect(result.expired.value).toBe(false)

    vi.advanceTimersByTime(5000)
    expect(result.remainingMs.value).toBe(10_000)
    expect(result.expired.value).toBe(false)

    vi.advanceTimersByTime(10_000)
    expect(result.remainingMs.value).toBe(0)
    expect(result.expired.value).toBe(true)

    unmount()
  })

  it('returns null when targetIso is null or invalid', () => {
    const { result, unmount } = withSetup(() =>
      useCountdown(
        () => Date.now(),
        () => null
      )
    )
    expect(result.remainingMs.value).toBeNull()
    expect(result.expired.value).toBe(false)
    unmount()
  })
})
