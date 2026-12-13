import { describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, ref } from 'vue'
import { useResultSplitter } from '../useResultSplitter'

describe('useResultSplitter', () => {
  it('cleans up window pointer listeners on unmount and resets dragging on pointercancel', () => {
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true })

    let splitter!: ReturnType<typeof useResultSplitter>
    const app = createApp(
      defineComponent({
        setup() {
          const el = ref<HTMLElement | null>(null)
          splitter = useResultSplitter(el)
          return () => null
        }
      })
    )
    app.mount(document.createElement('div'))

    const down = new Event('pointerdown') as PointerEvent
    Object.defineProperty(down, 'clientY', { value: 400 })
    splitter.startResize(down)
    expect(splitter.dragging.value).toBe(true)

    window.dispatchEvent(new Event('pointercancel'))
    expect(splitter.dragging.value).toBe(false)

    splitter.startResize(down)
    expect(splitter.dragging.value).toBe(true)
    app.unmount()

    expect(splitter.dragging.value).toBe(false)
    expect(removeSpy).toHaveBeenCalledWith('pointermove', expect.any(Function))
    expect(removeSpy).toHaveBeenCalledWith('pointerup', expect.any(Function))
    expect(removeSpy).toHaveBeenCalledWith('pointercancel', expect.any(Function))
    removeSpy.mockRestore()
  })
})
