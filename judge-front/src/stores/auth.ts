/**
 * 会话与角色。
 *
 * 前端只保存「我是谁」，权限判断一律以后端 401/403/404 为准：
 * 这里的路由守卫只用于改善体验，不能作为安全边界（§3.1、BR-07）。
 */
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { authApi } from '@/api/client'
import { ApiError, setCsrfToken } from '@/api/http'
import type { MeResponse, UserSummary } from '@/api/types'
import { clearAllDrafts, clearUserSessionStorage } from '@/utils/draft'

function monotonicNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<UserSummary | null>(null)
  /** 单调时钟锚点：serverAnchorMs + (performance.now() - perfAnchorMs) = serverNow（免疫系统时钟篡改，BR-01） */
  const serverAnchorMs = ref<number | null>(null)
  const perfAnchorMs = ref(0)
  const serverOffsetMs = ref(0)
  const initializing = ref(true)
  const pending = ref(false)

  const isAuthenticated = computed(() => user.value !== null)
  const role = computed(() => user.value?.role ?? null)
  const isStudent = computed(() => role.value === 'STUDENT')
  const isTeacher = computed(() => role.value === 'TEACHER' || role.value === 'ADMIN')
  const isAdmin = computed(() => role.value === 'ADMIN')
  const displayName = computed(() => user.value?.displayName ?? '')

  function syncServerTime(serverTime: string): void {
    const serverMs = Date.parse(serverTime)
    if (!Number.isFinite(serverMs)) return
    serverAnchorMs.value = serverMs
    perfAnchorMs.value = monotonicNow()
    serverOffsetMs.value = serverMs - Date.now()
  }

  function applyMe(me: MeResponse): void {
    user.value = me.user
    if (me.csrfToken) setCsrfToken(me.csrfToken)
    syncServerTime(me.serverTime)
  }

  function serverNow(): number {
    if (serverAnchorMs.value !== null) {
      return serverAnchorMs.value + (monotonicNow() - perfAnchorMs.value)
    }
    return Date.now() + serverOffsetMs.value
  }

  /** 原子清理本地会话状态、CSRF 与当前用户本地草稿/标程/提交缓存（用于主动登出与全局 401）。 */
  function clearLocalSession(): void {
    const current = user.value
    if (current) {
      clearAllDrafts(current.id)
      clearUserSessionStorage(current.id)
    }
    setCsrfToken(null)
    user.value = null
    serverAnchorMs.value = null
    perfAnchorMs.value = 0
    serverOffsetMs.value = 0
  }

  async function restore(): Promise<void> {
    initializing.value = true
    try {
      applyMe(await authApi.me())
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401) {
        // 后端整体不可用时不要反复弹错，交由页面空态提示
      }
      user.value = null
      setCsrfToken(null)
    } finally {
      initializing.value = false
    }
  }

  async function login(username: string, password: string): Promise<void> {
    pending.value = true
    try {
      applyMe(await authApi.login(username, password))
    } finally {
      pending.value = false
    }
  }

  async function logout(): Promise<void> {
    try {
      await authApi.logout()
    } catch {
      /* 会话可能已过期，仍按本地退出处理 */
    }
    clearLocalSession()
  }

  return {
    user,
    role,
    initializing,
    pending,
    isAuthenticated,
    isStudent,
    isTeacher,
    isAdmin,
    displayName,
    serverOffsetMs,
    serverNow,
    syncServerTime,
    clearLocalSession,
    restore,
    login,
    logout
  }
})
