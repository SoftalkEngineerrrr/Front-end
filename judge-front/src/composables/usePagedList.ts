import { ref, type Ref } from 'vue'
import { describeError } from '@/api/http'
import type { PageResult } from '@/api/types'

export interface UsePagedListOptions {
  size?: number
}

export interface UsePagedListReturn<T> {
  page: Ref<number>
  size: number
  total: Ref<number>
  rows: Ref<T[]>
  loading: Ref<boolean>
  error: Ref<string>
  load: (silent?: boolean) => Promise<void>
  setPage: (next: number) => Promise<void>
  resetAndLoad: () => Promise<void>
}

/**
 * 列表分页与加载状态封装。
 *
 * 统一管理 page / size / total / rows / loading / error，并用请求序号避免竞态覆盖。
 */
export function usePagedList<T>(
  fetcher: (page: number, size: number) => Promise<PageResult<T>>,
  options: UsePagedListOptions = {}
): UsePagedListReturn<T> {
  const size = options.size ?? 20
  const page = ref(1)
  const total = ref(0)
  const rows = ref<T[]>([]) as Ref<T[]>
  const loading = ref(true)
  const error = ref('')
  let requestSeq = 0

  async function load(silent = false): Promise<void> {
    const seq = ++requestSeq
    if (!silent) loading.value = true
    error.value = ''
    try {
      const result = await fetcher(page.value, size)
      if (seq !== requestSeq) return
      rows.value = result.items
      total.value = result.total
    } catch (e) {
      if (seq !== requestSeq) return
      if (!silent) {
        error.value = describeError(e)
        rows.value = []
        total.value = 0
      }
    } finally {
      if (seq === requestSeq) loading.value = false
    }
  }

  async function setPage(next: number): Promise<void> {
    if (next === page.value) return
    page.value = next
    await load()
  }

  async function resetAndLoad(): Promise<void> {
    page.value = 1
    await load()
  }

  return {
    page,
    size,
    total,
    rows,
    loading,
    error,
    load,
    setPage,
    resetAndLoad
  }
}
