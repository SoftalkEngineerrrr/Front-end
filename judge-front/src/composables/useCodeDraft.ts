import { onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { Language, ProblemDetail } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { clearDraft, readDraft, writeDraft } from '@/utils/draft'

const DRAFT_DEBOUNCE_MS = 400

interface PendingDraft {
  userId: string
  contextKey: string
  versionId: string
  sourceCode: string
  language: Language
}

/**
 * 代码草稿与语言选择管理（WorkbenchView 与 ProblemView 共用）。
 *
 * - 切题与组件卸载前自动 flush 待落盘快照，避免丢失最后 400ms 编辑与跨题串写；
 * - prepare / discard 期间屏蔽 watch，避免空草稿复活与无谓刷盘。
 */
export function useCodeDraft(
  problem: Ref<ProblemDetail | null>,
  contextKey: ComputedRef<string> | string,
  availableLanguages: ComputedRef<Language[]>
) {
  const auth = useAuthStore()
  const sourceCode = ref('')
  const language = ref<Language>('CPP17')
  const draftFrom = ref<number | null>(null)
  const showDraftBanner = ref(false)

  const resolveContext = () => (typeof contextKey === 'string' ? contextKey : contextKey.value)

  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: PendingDraft | null = null
  let suppressWatch = false

  function cancelTimer(): void {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
  }

  function flush(): void {
    cancelTimer()
    if (!pending) return
    const snapshot = pending
    pending = null
    if (snapshot.sourceCode.trim()) {
      writeDraft(
        snapshot.userId,
        snapshot.contextKey,
        snapshot.versionId,
        snapshot.sourceCode,
        snapshot.language
      )
    } else {
      clearDraft(snapshot.userId, snapshot.contextKey, snapshot.versionId)
    }
  }

  function prepare(): void {
    // 切换题目前先把上一题防抖队列中的快照落盘，防止定时器串写到旧题或新题
    flush()
    const user = auth.user
    const current = problem.value
    if (!user || !current) return
    const draft = readDraft(user.id, resolveContext(), current.versionId)
    const fallback = (current.language ?? 'CPP17') as Language
    const allowed = availableLanguages.value

    suppressWatch = true
    try {
      if (draft && draft.sourceCode.trim()) {
        sourceCode.value = draft.sourceCode
        const draftLanguage = draft.language as Language | undefined
        if (draftLanguage && allowed.includes(draftLanguage)) language.value = draftLanguage
        else if (allowed.includes(fallback)) language.value = fallback
        else language.value = allowed[0] ?? 'CPP17'
        draftFrom.value = draft.updatedAt
        showDraftBanner.value = true
      } else {
        language.value = allowed.includes(fallback) ? fallback : (allowed[0] ?? 'CPP17')
        sourceCode.value = ''
        draftFrom.value = null
        showDraftBanner.value = false
      }
    } finally {
      suppressWatch = false
    }
  }

  watch(
    [sourceCode, language],
    () => {
      if (suppressWatch) return
      const user = auth.user
      const current = problem.value
      if (!user || !current) return
      pending = {
        userId: user.id,
        contextKey: resolveContext(),
        versionId: current.versionId,
        sourceCode: sourceCode.value,
        language: language.value
      }
      cancelTimer()
      timer = setTimeout(() => {
        flush()
      }, DRAFT_DEBOUNCE_MS)
    },
    { flush: 'sync' }
  )

  onBeforeUnmount(() => flush())

  function discard(): void {
    cancelTimer()
    pending = null
    const user = auth.user
    const current = problem.value
    if (user && current) {
      clearDraft(user.id, resolveContext(), current.versionId)
    }
    suppressWatch = true
    try {
      sourceCode.value = ''
      draftFrom.value = null
      showDraftBanner.value = false
    } finally {
      suppressWatch = false
    }
  }

  function clearBanner(): void {
    draftFrom.value = null
    showDraftBanner.value = false
  }

  return {
    sourceCode,
    language,
    draftFrom,
    showDraftBanner,
    prepare,
    flush,
    discard,
    clearBanner
  }
}
