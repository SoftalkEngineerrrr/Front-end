import { reactive } from 'vue'

export type ToastKind = 'info' | 'success' | 'error' | 'warn'

export interface ToastItem {
  id: number
  kind: ToastKind
  message: string
  detail?: string
}

const MAX_TOASTS = 5
let seq = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()

export const toasts = reactive<ToastItem[]>([])

export function dismissToast(id: number): void {
  const timer = timers.get(id)
  if (timer !== undefined) {
    clearTimeout(timer)
    timers.delete(id)
  }
  const index = toasts.findIndex((t) => t.id === id)
  if (index >= 0) toasts.splice(index, 1)
}

export function pushToast(kind: ToastKind, message: string, detail?: string): number {
  while (toasts.length >= MAX_TOASTS) {
    const oldest = toasts[0]
    if (oldest) dismissToast(oldest.id)
    else break
  }
  const id = seq++
  toasts.push({ id, kind, message, detail })
  const ttl = kind === 'error' ? 6000 : 3500
  timers.set(
    id,
    setTimeout(() => dismissToast(id), ttl)
  )
  return id
}

export const toast = {
  info: (message: string, detail?: string) => pushToast('info', message, detail),
  success: (message: string, detail?: string) => pushToast('success', message, detail),
  error: (message: string, detail?: string) => pushToast('error', message, detail),
  warn: (message: string, detail?: string) => pushToast('warn', message, detail)
}
