<script setup lang="ts">
/**
 * 做题工作台（练习 / 考试共用）。
 *
 * 拆分为 ProblemRail / ProblemStatement / EditorPane / ResultPanel 四个子组件，
 * 提交与轮询状态由 useSubmission 管理；窄屏（≤1024px）自动切换为可读的上下流式布局。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import EditorPane from '@/components/workbench/EditorPane.vue'
import ProblemRail, { type CellStatus, type SetCell } from '@/components/workbench/ProblemRail.vue'
import ProblemStatement from '@/components/workbench/ProblemStatement.vue'
import ResultPanel from '@/components/workbench/ResultPanel.vue'
import { examApi, problemApi, submissionApi } from '@/api/client'
import { describeError } from '@/api/http'
import { SOURCE_CODE_LIMIT_BYTES, type ExamDetail, type Language, type ProblemDetail } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useCodeDraft } from '@/composables/useCodeDraft'
import { useCountdown } from '@/composables/useCountdown'
import { useResultSplitter } from '@/composables/useResultSplitter'
import { useSubmission } from '@/composables/useSubmission'
import { formatDuration, utf8ByteLength } from '@/utils/format'
import { toast } from '@/stores/toast'

const props = defineProps<{
  mode: 'practice' | 'exam'
  problemId: string
  examId?: string
}>()

const auth = useAuthStore()

const shell = ref<HTMLElement | null>(null)
const problem = ref<ProblemDetail | null>(null)
const exam = ref<ExamDetail | null>(null)
const loading = ref(true)
const loadError = ref('')

const setCells = ref<SetCell[]>([])
const sidebarReady = ref(false)
const flipped = ref(false)
const isFullscreen = ref(false)

const isExam = computed(() => props.mode === 'exam')
const contextKey = computed(() => (isExam.value ? `exam-${props.examId}` : 'practice'))

const availableLanguages = computed<Language[]>(() => {
  if (isExam.value && exam.value) return exam.value.allowedLanguages
  return problem.value?.languages ?? ['CPP17']
})

const { sourceCode, language, draftFrom, showDraftBanner, prepare, flush, discard, clearBanner } =
  useCodeDraft(problem, contextKey, availableLanguages)

const { dragging, height: resultHeight, startResize, onKeydown: onSplitterKey, reset: resetResultHeight } =
  useResultSplitter(shell)

const currentIndex = computed(() => setCells.value.findIndex((cell) => cell.id === props.problemId))
const prevCell = computed(() => (currentIndex.value > 0 ? setCells.value[currentIndex.value - 1] : null))
const nextCell = computed(() =>
  currentIndex.value >= 0 && currentIndex.value < setCells.value.length - 1
    ? setCells.value[currentIndex.value + 1]
    : null
)

function cellRoute(cell: SetCell) {
  if (isExam.value && props.examId) {
    return { name: 'exam-workbench', params: { id: props.examId, problemId: cell.id } }
  }
  return { name: 'problem-workbench', params: { id: cell.id } }
}

function markSidebar(problemId: string, verdict: string | null): void {
  const cell = setCells.value.find((item) => item.id === problemId)
  if (!cell) return
  if (verdict === 'AC') cell.status = 'AC'
  else if (cell.status === 'TODO' && verdict) cell.status = 'TRIED'
}

const {
  submission,
  submitting,
  restoring,
  submitError,
  submitNotice,
  idempotencyKey,
  pollingActive,
  stepIndex,
  submit,
  restoreLast,
  reset: resetSubmission
} = useSubmission({
  onTerminal: (detail) => markSidebar(detail.problemId, detail.verdict)
})

const examCountdown = useCountdown(
  () => auth.serverNow(),
  () => (isExam.value ? exam.value?.endAt ?? null : null)
)

const startCountdown = useCountdown(
  () => auth.serverNow(),
  () => (isExam.value ? exam.value?.startAt ?? null : null)
)

const examRemainingText = computed(() => {
  if (!isExam.value) return ''
  const remaining = examCountdown.remainingMs.value
  return remaining === null ? '—' : formatDuration(remaining)
})

const examStarted = computed(() => {
  if (!isExam.value) return true
  if (!exam.value) return false
  return startCountdown.expired.value || exam.value.state === 'RUNNING'
})

const examEnded = computed(() => {
  if (!isExam.value || !exam.value) return false
  return (
    examCountdown.expired.value ||
    exam.value.state === 'GRADING' ||
    exam.value.state === 'CLOSED' ||
    exam.value.state === 'CANCELED'
  )
})

const codeOverLimit = computed(() => utf8ByteLength(sourceCode.value) > SOURCE_CODE_LIMIT_BYTES)

const canSubmit = computed(() => {
  if (submitting.value || !problem.value || !sourceCode.value.trim() || codeOverLimit.value) return false
  if (isExam.value && (examEnded.value || !examStarted.value)) return false
  return true
})

const submitBlockedReason = computed(() => {
  if (!problem.value) return '题面尚未加载'
  if (!sourceCode.value.trim()) return '代码不能为空'
  if (codeOverLimit.value) return `代码长度超出 ${SOURCE_CODE_LIMIT_BYTES} 字节上限`
  if (isExam.value && !examStarted.value) return '考试尚未开始，不能提交'
  if (isExam.value && examEnded.value) return '考试已截止，服务器将拒绝提交'
  return ''
})

async function loadSidebar(): Promise<void> {
  try {
    if (isExam.value && exam.value) {
      setCells.value = exam.value.problems.map((item) => ({
        id: item.problemId,
        title: item.title,
        index: item.ordinal,
        status: item.submissionCount > 0 ? 'TRIED' : 'TODO'
      }))
    } else {
      const [problems, submissions] = await Promise.all([
        problemApi.list({ page: 1, size: 100 }),
        submissionApi.list({ page: 1, size: 100, context: 'PRACTICE' })
      ])
      const best = new Map<string, CellStatus>()
      for (const item of submissions.items) {
        if (!item.problemId) continue
        if (item.verdict === 'AC') best.set(item.problemId, 'AC')
        else if (!best.has(item.problemId)) best.set(item.problemId, 'TRIED')
      }
      setCells.value = problems.items.map((row, index) => ({
        id: row.id,
        title: row.title,
        index: index + 1,
        status: best.get(row.id) ?? 'TODO'
      }))
    }
  } catch {
    setCells.value = []
  } finally {
    sidebarReady.value = true
  }
}

let loadSeq = 0

async function loadAll() {
  const seq = ++loadSeq
  loading.value = true
  loadError.value = ''
  try {
    if (isExam.value && props.examId) {
      const [detail, examDetail] = await Promise.all([
        examApi.problem(props.examId, props.problemId),
        examApi.detail(props.examId)
      ])
      if (seq !== loadSeq) return
      problem.value = detail
      exam.value = examDetail
      auth.syncServerTime(examDetail.serverTime)
    } else {
      const detail = await problemApi.detail(props.problemId)
      if (seq !== loadSeq) return
      exam.value = null
      problem.value = detail
    }
    prepare()
    await Promise.all([loadSidebar(), restoreLast(contextKey.value, props.problemId)])
  } catch (e) {
    if (seq !== loadSeq) return
    problem.value = null
    loadError.value = describeError(e)
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

watch(
  () => [props.mode, props.problemId, props.examId],
  async () => {
    flush()
    problem.value = null
    resetSubmission()
    clearBanner()
    await loadAll()
  }
)

async function onSubmit() {
  if (!problem.value || !canSubmit.value) return
  await submit({
    problemId: problem.value.id,
    examId: isExam.value ? props.examId ?? null : null,
    contextKey: contextKey.value,
    language: language.value,
    sourceCode: sourceCode.value
  })
}

function onFullscreenChange() {
  isFullscreen.value = Boolean(document.fullscreenElement)
}

async function toggleFullscreen(): Promise<void> {
  try {
    if (!document.fullscreenElement) {
      await shell.value?.requestFullscreen()
    } else {
      await document.exitFullscreen()
    }
    onFullscreenChange()
  } catch {
    toast.warn('当前浏览器不允许进入全屏')
  }
}

onMounted(() => {
  document.addEventListener('fullscreenchange', onFullscreenChange)
  void loadAll()
})

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', onFullscreenChange)
})
</script>

<template>
  <div ref="shell" class="wb">
    <ProblemRail
      :cells="setCells"
      :current-problem-id="problemId"
      :ready="sidebarReady"
      :is-exam="isExam"
      :exam-id="examId"
    />

    <div class="wb__main">
      <div class="wb__bar">
        <RouterLink
          class="btn btn--ghost btn--sm"
          :to="isExam ? { name: 'exam-entry', params: { id: examId } } : { name: 'problem-detail', params: { id: problemId } }"
        >
          ‹ {{ isExam ? '返回考试' : '返回题面' }}
        </RouterLink>

        <div class="wb__title">
          <strong>{{ problem?.title ?? '加载中…' }}</strong>
          <span v-if="isExam" class="badge badge--accent">考试作答</span>
          <span v-else class="badge badge--brand">练习</span>
        </div>

        <span class="grow" />

        <div v-if="isExam" class="wb__countdown" :class="{ 'wb__countdown--danger': examEnded }">
          <span class="small muted">剩余</span>
          <strong class="mono">{{ examRemainingText }}</strong>
        </div>

        <div class="wb__bar-actions">
          <RouterLink v-if="prevCell" class="btn btn--sm" :to="cellRoute(prevCell)" :title="prevCell.title">
            ‹ 上一题
          </RouterLink>
          <button v-else class="btn btn--sm" type="button" disabled title="已经是第一题">‹ 上一题</button>

          <RouterLink v-if="nextCell" class="btn btn--sm" :to="cellRoute(nextCell)" :title="nextCell.title">
            下一题 ›
          </RouterLink>
          <button v-else class="btn btn--sm" type="button" disabled title="已经是最后一题">下一题 ›</button>

          <button
            class="btn btn--primary"
            type="button"
            :disabled="!canSubmit"
            :title="submitBlockedReason"
            @click="onSubmit"
          >
            <span v-if="submitting" class="spinner" aria-hidden="true" />
            {{ submitting ? '提交中…' : '提交本题作答' }}
          </button>
        </div>
      </div>

      <div class="wb__body" :class="{ 'wb__body--flipped': flipped }">
        <section class="wb__pane wb__pane--statement">
          <div v-if="loading" class="wb__skeleton">
            <span class="skeleton sk-w-45 sk-h-18" />
            <span class="skeleton sk-w-80" />
            <span class="skeleton sk-w-60" />
            <span class="skeleton sk-w-80" />
          </div>

          <div v-else-if="loadError" class="wb__state">
            <div class="alert alert--danger">
              <span class="alert__icon">!</span>
              <div class="stack stack--sm">
                <strong>题面加载失败</strong>
                <span>{{ loadError }}</span>
                <div>
                  <button class="btn btn--sm" type="button" @click="loadAll">重试</button>
                </div>
              </div>
            </div>
          </div>

          <ProblemStatement
            v-else-if="problem"
            :problem="problem"
            mode="workbench"
            :is-exam="isExam"
            :flipped="flipped"
            :is-fullscreen="isFullscreen"
            @toggle-fullscreen="toggleFullscreen"
            @toggle-flip="flipped = !flipped"
          />
        </section>

        <section class="wb__pane wb__pane--code">
          <EditorPane
            v-model="sourceCode"
            v-model:language="language"
            :available-languages="availableLanguages"
            :read-only="examEnded"
            :submitting="submitting"
            :submit-error="submitError"
            :submit-notice="submitNotice"
            :submit-blocked-reason="submitBlockedReason"
            :has-idempotency-key="Boolean(idempotencyKey)"
            :show-draft-banner="showDraftBanner"
            :draft-from="draftFrom"
            @submit="onSubmit"
            @discard-draft="discard"
          />
        </section>
      </div>

      <div
        class="wb__splitter"
        :class="{ 'wb__splitter--active': dragging }"
        role="separator"
        aria-orientation="horizontal"
        aria-label="拖动调整评测结果区域高度，方向键微调，双击复位"
        :aria-valuenow="Math.round(resultHeight)"
        aria-valuemin="150"
        tabindex="0"
        @pointerdown="startResize"
        @keydown="onSplitterKey"
        @dblclick="resetResultHeight"
      >
        <span class="wb__splitter-grip" aria-hidden="true" />
        <span class="wb__splitter-hint">拖动调整结果区高度</span>
      </div>

      <section class="wb__result" :style="{ height: `${resultHeight}px` }">
        <ResultPanel
          :submission="submission"
          :source-code="sourceCode"
          :restoring="restoring"
          :polling-active="pollingActive"
          :step-index="stepIndex"
          :is-exam="isExam"
        />
      </section>
    </div>
  </div>
</template>

<style scoped>
.wb {
  display: flex;
  flex-direction: row;
  flex: 1 1 auto;
  min-height: 0;
  background: var(--bg);
}

.wb__main {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.wb__bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 16px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  flex-wrap: wrap;
  flex: none;
}

.wb__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.wb__title strong {
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 40ch;
}

.wb__countdown {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 3px 10px;
  border: 1px solid var(--border-table);
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
}

.wb__countdown strong {
  font-size: 14.5px;
  letter-spacing: 0.02em;
  color: var(--accent-strong);
}

.wb__countdown--danger {
  background: var(--wa-soft);
  border-color: var(--wa-border);
}

.wb__countdown--danger strong {
  color: var(--wa);
}

.wb__bar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.wb__body {
  display: grid;
  grid-template-columns: minmax(0, 45fr) minmax(0, 55fr);
  gap: 1px;
  background: var(--border);
  flex: 1 1 auto;
  min-height: 0;
}

.wb__pane {
  background: var(--surface);
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: auto;
}

.wb__pane--code {
  overflow: hidden;
}

.wb__body--flipped .wb__pane--statement {
  order: 2;
}

.wb__body--flipped .wb__pane--code {
  order: 1;
}

.wb__skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 24px 20px;
}

.wb__state {
  padding: 20px;
}

.wb__splitter {
  flex: none;
  height: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  cursor: row-resize;
  background: var(--bg-subtle);
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  user-select: none;
  touch-action: none;
  transition: background 0.15s ease;
}

.wb__splitter:hover,
.wb__splitter--active {
  background: var(--brand-soft);
}

.wb__splitter:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: -2px;
}

.wb__splitter-grip {
  width: 46px;
  height: 3px;
  border-radius: 999px;
  background: var(--border-strong);
}

.wb__splitter:hover .wb__splitter-grip,
.wb__splitter--active .wb__splitter-grip {
  background: var(--brand);
}

.wb__splitter-hint {
  font-size: 10.5px;
  color: var(--ink-faint);
  opacity: 0;
  transition: opacity 0.15s ease;
}

.wb__splitter:hover .wb__splitter-hint,
.wb__splitter--active .wb__splitter-hint,
.wb__splitter:focus-visible .wb__splitter-hint {
  opacity: 1;
}

.wb__result {
  flex: none;
  min-height: 0;
  overflow: hidden;
}

/* 窄屏（≤1024px）：上下流式排布，确保题面区有充足首屏阅读高度 */
@media (max-width: 1024px) {
  .wb__main {
    overflow-y: auto;
  }
  .wb__body {
    flex: none;
    grid-template-columns: minmax(0, 1fr);
    overflow: visible;
  }
  .wb__pane--statement {
    min-height: 360px;
    max-height: none;
    overflow: visible;
  }
  .wb__pane--code {
    min-height: 380px;
  }
  .wb__result {
    height: auto !important;
    min-height: 220px;
  }
  .wb__splitter {
    display: none;
  }
}
</style>
