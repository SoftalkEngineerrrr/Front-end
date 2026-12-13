/**
 * 以服务端时间为准的倒计时（BR-01、§6.3）。
 *
 * 前端倒计时只用于显示，"能不能提交" 永远由后端在接收事务里判定。
 * 这里把本地时钟与服务端时间的偏移算出来，避免用户改系统时间或时区造成误判显示。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'

export function useCountdown(serverNow: () => number, targetIso: () => string | null) {
  const tick = ref(0)
  let timer: ReturnType<typeof setInterval> | null = null

  const stopTimer = () => {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  const startTimer = () => {
    if (timer !== null) return
    timer = setInterval(() => {
      tick.value += 1
    }, 1000)
  }

  watch(
    () => targetIso(),
    (iso) => {
      if (iso && Number.isFinite(Date.parse(iso))) startTimer()
      else stopTimer()
    },
    { immediate: true }
  )

  onBeforeUnmount(stopTimer)

  const remainingMs = computed(() => {
    const target = targetIso()
    if (!target) return null
    const targetMs = Date.parse(target)
    if (!Number.isFinite(targetMs)) return null
    void tick.value
    return targetMs - serverNow()
  })

  const expired = computed(() => remainingMs.value !== null && remainingMs.value <= 0)

  return { remainingMs, expired }
}
