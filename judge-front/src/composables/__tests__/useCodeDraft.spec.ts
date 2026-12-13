import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, createApp, defineComponent, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import type { Language, ProblemDetail } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { readDraft } from '@/utils/draft'
import { useCodeDraft } from '../useCodeDraft'

function makeProblem(id: string, versionId: string): ProblemDetail {
  return {
    id,
    title: `P${id}`,
    versionId,
    versionNo: 1,
    statementMarkdown: '',
    difficulty: 'EASY',
    checkerType: 'TOKENS',
    limits: { timeLimitMs: 1000, wallLimitMs: 3000, memoryLimitKb: 262144, outputLimitBytes: 1048576 },
    samples: [],
    language: 'CPP17',
    languages: ['CPP17', 'PY3'],
    feedbackPolicy: 'FULL',
    hasVisibleCases: true,
    ownerName: '老师',
    organization: '学院',
    fullScore: null
  }
}

describe('useCodeDraft', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function mountDraft(initialProblem: ProblemDetail) {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore(pinia)
    auth.user = { id: 'u1', username: 'stu', displayName: '学生', role: 'STUDENT', status: 'ACTIVE' }

    const problem = ref<ProblemDetail | null>(initialProblem)
    const langs = computed<Language[]>(() => ['CPP17', 'PY3'])
    let composable!: ReturnType<typeof useCodeDraft>

    const app = createApp(
      defineComponent({
        setup() {
          composable = useCodeDraft(problem, 'practice', langs)
          return () => null
        }
      })
    )
    app.use(pinia)
    app.mount(document.createElement('div'))
    return { problem, composable, unmount: () => app.unmount() }
  }

  it('flushes pending debounced edits on unmount without losing last 400ms input', () => {
    const { composable, unmount } = mountDraft(makeProblem('1001', 'v1'))
    composable.prepare()
    composable.sourceCode.value = 'int main(){return 42;}'

    // Unmount before 400ms debounce timer fires
    vi.advanceTimersByTime(100)
    unmount()

    expect(readDraft('u1', 'practice', 'v1')?.sourceCode).toBe('int main(){return 42;}')
  })

  it('flushes previous problem draft cleanly when switching problems without cross-writing', () => {
    const { problem, composable, unmount } = mountDraft(makeProblem('1001', 'v1'))
    composable.prepare()
    composable.sourceCode.value = '// problem 1 code'

    // Switch to problem 2 within 100ms (before debounce fires)
    vi.advanceTimersByTime(100)
    problem.value = makeProblem('1002', 'v2')
    composable.prepare()
    composable.sourceCode.value = '// problem 2 code'
    vi.advanceTimersByTime(500)

    expect(readDraft('u1', 'practice', 'v1')?.sourceCode).toBe('// problem 1 code')
    expect(readDraft('u1', 'practice', 'v2')?.sourceCode).toBe('// problem 2 code')
    unmount()
  })

  it('does not resurrect empty draft after discard()', () => {
    const { composable, unmount } = mountDraft(makeProblem('1001', 'v1'))
    composable.prepare()
    composable.sourceCode.value = 'int x = 1;'
    vi.advanceTimersByTime(500)
    expect(readDraft('u1', 'practice', 'v1')?.sourceCode).toBe('int x = 1;')

    composable.discard()
    vi.advanceTimersByTime(1000)

    expect(readDraft('u1', 'practice', 'v1')).toBeNull()
    expect(localStorage.getItem('judge.draft.u1.practice.v1')).toBeNull()
    unmount()
  })
})
