import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, parseRetryAfter, request, setUnauthorizedHandler } from '../http'
import { handleMock } from '../mock'

describe('http utils & resilience', () => {
  afterEach(() => {
    setUnauthorizedHandler(null)
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('parses Retry-After integer seconds and HTTP-date without producing NaN', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-05-01T10:00:00Z'))

    expect(parseRetryAfter('12')).toBe(12_000)
    expect(parseRetryAfter('0')).toBe(0)
    expect(parseRetryAfter('Fri, 01 May 2026 10:00:30 GMT')).toBe(30_000)
    expect(parseRetryAfter('not-a-valid-header')).toBeNull()
    expect(parseRetryAfter('')).toBeNull()
    expect(parseRetryAfter(null)).toBeNull()
  })

  it('invokes global unauthorizedHandler on 401 and rejects non-JSON 200 payloads', async () => {
    const onUnauth = vi.fn()
    setUnauthorizedHandler(onUnauth)

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'UNAUTHENTICATED', message: 'expired', requestId: 'r1' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      })
    )

    await expect(request('GET', '/problems')).rejects.toBeInstanceOf(ApiError)
    expect(onUnauth).toHaveBeenCalledTimes(1)

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('<html>502 Bad Gateway</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' }
      })
    )

    await expect(request('GET', '/problems')).rejects.toMatchObject({
      code: 'INVALID_RESPONSE'
    })
  })

  it('enforces VERDICT_ONLY isolation in mock exam submission detail', async () => {
    // Login as student
    const loginRes = await handleMock({
      method: 'POST',
      path: '/auth/login',
      query: new URLSearchParams(),
      body: { username: 'student', password: 'demo1234' },
      headers: {},
      requestId: 'r-login'
    })
    expect(loginRes.status).toBe(200)

    // Seeded exam submission 5006 belongs to student 10 in exam 3001
    const subRes = await handleMock({
      method: 'GET',
      path: '/submissions/5006',
      query: new URLSearchParams(),
      body: undefined,
      headers: {},
      requestId: 'r-sub'
    })
    expect(subRes.status).toBe(200)
    const detail = subRes.body as {
      cases: unknown[]
      totalCaseCount: number
      verdictReason: string | null
      attempts: { workerId: string | null }[]
    }
    expect(detail.cases).toEqual([])
    expect(detail.totalCaseCount).toBe(0)
    expect(detail.verdictReason).toBeNull()
    expect(detail.attempts[0]?.workerId).toBeNull()
  })
})
