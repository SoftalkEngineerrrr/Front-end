import { onBeforeUnmount, ref, type Ref } from 'vue'

const RESULT_MIN = 150
const RESULT_DEFAULT = 280
const RESULT_STORAGE_KEY = 'judge.resultPanelHeight'

/**
 * 工作台底部结果区可拖拽高度管理（含键盘微调与 localStorage 记忆）。
 */
export function useResultSplitter(containerRef: Ref<HTMLElement | null>) {
  const readSaved = (): number => {
    try {
      const raw = Number(localStorage.getItem(RESULT_STORAGE_KEY))
      return Number.isFinite(raw) && raw >= RESULT_MIN ? raw : RESULT_DEFAULT
    } catch {
      return RESULT_DEFAULT
    }
  }

  const dragging = ref(false)
  const height = ref(readSaved())
  let activeCleanup: (() => void) | null = null

  function clamp(value: number): number {
    const total = containerRef.value?.clientHeight ?? window.innerHeight
    const max = Math.max(RESULT_MIN + 80, total - 260)
    return Math.min(max, Math.max(RESULT_MIN, value))
  }

  function persist(): void {
    try {
      localStorage.setItem(RESULT_STORAGE_KEY, String(Math.round(height.value)))
    } catch {
      /* 存储受限时静默忽略 */
    }
  }

  function cleanupDrag(save: boolean): void {
    if (!activeCleanup) return
    const fn = activeCleanup
    activeCleanup = null
    fn()
    dragging.value = false
    if (save) persist()
  }

  function startResize(event: PointerEvent): void {
    if (window.innerWidth <= 1024) return
    cleanupDrag(false)
    dragging.value = true
    const startY = event.clientY
    const startHeight = height.value

    const onMove = (moveEvent: PointerEvent) => {
      height.value = clamp(startHeight + (startY - moveEvent.clientY))
    }
    const onEnd = () => cleanupDrag(true)
    const onCancel = () => cleanupDrag(false)

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onCancel)
    activeCleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onCancel)
    }
    event.preventDefault()
  }

  onBeforeUnmount(() => cleanupDrag(false))

  function onKeydown(event: KeyboardEvent): void {
    const step = event.shiftKey ? 60 : 20
    if (event.key === 'ArrowUp') {
      height.value = clamp(height.value + step)
    } else if (event.key === 'ArrowDown') {
      height.value = clamp(height.value - step)
    } else if (event.key === 'Enter') {
      height.value = RESULT_DEFAULT
    } else {
      return
    }
    event.preventDefault()
    persist()
  }

  function reset(): void {
    height.value = RESULT_DEFAULT
    persist()
  }

  return { dragging, height, startResize, onKeydown, reset }
}
