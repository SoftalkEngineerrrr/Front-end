import { onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { Language, ProblemDetail } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { clearDraft, readDraft, writeDraft } from '@/utils/draft'

const DRAFT_DEBOUNCE_MS = 400

/**
 * 代码草稿与语言选择管理（WorkbenchView 与 ProblemView 共用）。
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

  function prepare(): void {
    const user = auth.user
    const current = problem.value
    if (!user || !current) return
    const draft = readDraft(user.id, resolveContext(), current.versionId)
    const fallback = (current.language ?? 'CPP17') as Language
    const allowed = availableLanguages.value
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
  }

  let timer: number | undefined
  watch([sourceCode, language], () => {
    const user = auth.user
    const current = problem.value
    if (!user || !current) return
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      writeDraft(user.id, resolveContext(), current.versionId, sourceCode.value, language.value)
    }, DRAFT_DEBOUNCE_MS)
  })

  onBeforeUnmount(() => window.clearTimeout(timer))

  function discard(): void {
    const user = auth.user
    const current = problem.value
    if (!user || !current) return
    clearDraft(user.id, resolveContext(), current.versionId)
    sourceCode.value = ''
    draftFrom.value = null
    showDraftBanner.value = false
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
    discard,
    clearBanner
  }
}
