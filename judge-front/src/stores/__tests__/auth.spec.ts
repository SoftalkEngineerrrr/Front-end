import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { authApi } from '@/api/client'
import { getCsrfToken, setCsrfToken } from '@/api/http'
import { useAuthStore } from '../auth'

describe('useAuthStore', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    setCsrfToken(null)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('uses monotonic clock so wall-clock tampering cannot extend countdown', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-05-01T10:00:00Z'))
    let fakePerf = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => fakePerf)

    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.syncServerTime('2026-05-01T10:00:00Z')

    // User turns OS clock back by 1 hour while 10 seconds actually elapse
    vi.setSystemTime(new Date('2026-05-01T09:00:00Z'))
    fakePerf += 10_000

    expect(auth.serverNow()).toBe(Date.parse('2026-05-01T10:00:10Z'))
  })

  it('clears user session, drafts, legacy referenceSource and sessionStorage even if localStorage throws', async () => {
    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.user = { id: '20', username: 'teacher', displayName: '王老师', role: 'TEACHER', status: 'ACTIVE' }
    setCsrfToken('csrf-abc')
    localStorage.setItem('judge.referenceSource', 'secret-solution')
    sessionStorage.setItem('judge.refSource.20.9001', 'secret-v9001')
    sessionStorage.setItem('judge.lastSubmission.20.practice.1001', '5001')

    vi.spyOn(authApi, 'logout').mockResolvedValue(undefined)
    await auth.logout()

    expect(auth.user).toBeNull()
    expect(getCsrfToken()).toBeNull()
    expect(localStorage.getItem('judge.referenceSource')).toBeNull()
    expect(sessionStorage.getItem('judge.refSource.20.9001')).toBeNull()
    expect(sessionStorage.getItem('judge.lastSubmission.20.practice.1001')).toBeNull()

    // Even when localStorage.removeItem throws SecurityError, clearLocalSession still clears user
    auth.user = { id: '20', username: 'teacher', displayName: '王老师', role: 'TEACHER', status: 'ACTIVE' }
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    auth.clearLocalSession()
    expect(auth.user).toBeNull()
  })
})
