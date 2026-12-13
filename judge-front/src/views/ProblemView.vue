<script setup lang="ts">
/**
 * QOJ 风格题面优先页（题库默认入口 `/problems/:id`）。
 *
 * 顶部居中限制胶囊 + `#ID. 标题` + Bootstrap 风格标签页（题面 / 提交 / 我的提交 / 统计）；
 * 保留分栏工作台 `/problems/:id/workbench` 作为独立入口。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { problemApi, submissionApi } from '@/api/client'
import { describeError } from '@/api/http'
import {
  LANGUAGE_LABEL,
  SOURCE_CODE_LIMIT_BYTES,
  type Language,
  type ProblemDetail,
  type SubmissionListItem
} from '@/api/types'
import ListState from '@/components/ListState.vue'
import StateTag from '@/components/StateTag.vue'
import VerdictBadge from '@/components/VerdictBadge.vue'
import ProblemStatsTab from '@/components/problem/ProblemStatsTab.vue'
import EditorPane from '@/components/workbench/EditorPane.vue'
import ProblemStatement from '@/components/workbench/ProblemStatement.vue'
import ResultPanel from '@/components/workbench/ResultPanel.vue'
import { useCodeDraft } from '@/composables/useCodeDraft'
import { useSubmission } from '@/composables/useSubmission'
import { formatBytes, formatDateTime, formatMemory, formatMs, utf8ByteLength } from '@/utils/format'

type TabKey = 'statement' | 'submit' | 'submissions' | 'stats'

const CONTEXT_KEY = 'practice'

const route = useRoute()
const problemId = computed(() => String(route.params.id))
const activeTab = ref<TabKey>('statement')

const problem = ref<ProblemDetail | null>(null)
const loading = ref(true)
const error = ref('')

const availableLanguages = computed<Language[]>(() => problem.value?.languages ?? ['CPP17'])
const { sourceCode, language, draftFrom, showDraftBanner, prepare, flush, discard } = useCodeDraft(
  problem,
  CONTEXT_KEY,
  availableLanguages
)

const codeOverLimit = computed(() => utf8ByteLength(sourceCode.value) > SOURCE_CODE_LIMIT_BYTES)

const mySubmissions = ref<SubmissionListItem[]>([])
const mySubmissionsLoading = ref(false)
const mySubmissionsError = ref('')
const mySubmissionsLoaded = ref(false)
let submissionsSeq = 0
let problemSeq = 0

async function loadMySubmissions() {
  const seq = ++submissionsSeq
  const currentId = problemId.value
  mySubmissionsLoading.value = true
  mySubmissionsError.value = ''
  try {
    const result = await submissionApi.list({
      page: 1,
      size: 100,
      problemId: currentId
    })
    if (seq !== submissionsSeq) return
    mySubmissions.value = result.items.filter((item) => item.problemId === currentId)
    mySubmissionsLoaded.value = true
  } catch (e) {
    if (seq !== submissionsSeq) return
    mySubmissionsError.value = describeError(e)
    mySubmissions.value = []
  } finally {
    if (seq === submissionsSeq) mySubmissionsLoading.value = false
  }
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
  onTerminal: () => {
    if (mySubmissionsLoaded.value) void loadMySubmissions()
  }
})

async function loadProblem() {
  const seq = ++problemSeq
  const currentId = problemId.value
  loading.value = true
  error.value = ''
  try {
    const detail = await problemApi.detail(currentId)
    if (seq !== problemSeq) return
    problem.value = detail
    prepare()
    await restoreLast(CONTEXT_KEY, currentId)
  } catch (e) {
    if (seq !== problemSeq) return
    error.value = describeError(e)
    problem.value = null
  } finally {
    if (seq === problemSeq) loading.value = false
  }
}

watch(activeTab, (next) => {
  if ((next === 'submissions' || next === 'stats') && !mySubmissionsLoaded.value) {
    void loadMySubmissions()
  }
})

watch(problemId, async () => {
  flush()
  problem.value = null
  activeTab.value = 'statement'
  mySubmissionsLoaded.value = false
  mySubmissions.value = []
  resetSubmission()
  await loadProblem()
})

onMounted(() => void loadProblem())

async function onSubmit() {
  if (!problem.value || codeOverLimit.value) return
  const ok = await submit({
    problemId: problem.value.id,
    contextKey: CONTEXT_KEY,
    language: language.value,
    sourceCode: sourceCode.value
  })
  if (ok) mySubmissionsLoaded.value = false
}

const tabs: { key: TabKey; label: string }[] = [
  { key: 'statement', label: '题面' },
  { key: 'submit', label: '提交' },
  { key: 'submissions', label: '我的提交' },
  { key: 'stats', label: '统计' }
]
</script>

<template>
  <div class="page">
    <div class="row row--between mb-12">
      <RouterLink class="btn btn--ghost btn--sm" to="/problems">← 返回题库</RouterLink>
      <RouterLink
        v-if="problem"
        class="btn btn--primary btn--sm"
        :to="{ name: 'problem-workbench', params: { id: problem.id } }"
      >
        进入分栏工作台
      </RouterLink>
    </div>

    <div v-if="loading" class="stack">
      <span class="skeleton sk-w-45 sk-h-24" />
      <span class="skeleton sk-h-90" />
      <span class="skeleton sk-h-260" />
    </div>

    <div v-else-if="error" class="alert alert--danger">
      <span class="alert__icon">!</span>
      <div class="stack stack--sm">
        <strong>题目加载失败</strong>
        <span>{{ error }}</span>
        <div>
          <button class="btn btn--sm" type="button" @click="loadProblem">重试</button>
        </div>
      </div>
    </div>

    <template v-else-if="problem">
      <header class="prob-header">
        <div class="limit-pills" aria-label="题目运行限制">
          <span class="limit-pill">时间限制：<strong>{{ formatMs(problem.limits.timeLimitMs) }}</strong></span>
          <span class="limit-pill">内存限制：<strong>{{ formatMemory(problem.limits.memoryLimitKb) }}</strong></span>
          <span class="limit-pill">代码长度：<strong>{{ formatBytes(SOURCE_CODE_LIMIT_BYTES) }}</strong></span>
          <span class="limit-pill">输出限制：<strong>{{ formatBytes(problem.limits.outputLimitBytes) }}</strong></span>
          <span v-if="problem.fullScore !== null" class="limit-pill">满分：<strong>{{ problem.fullScore }}</strong></span>
        </div>

        <h1 class="prob-title">#{{ problem.id }}. {{ problem.title }}</h1>

        <div class="prob-meta">
          <StateTag kind="difficulty" :value="problem.difficulty" />
          <span class="mono">v{{ problem.versionNo }}</span>
          <span>比较器 {{ problem.checkerType }}</span>
          <span>作者 {{ problem.ownerName }}</span>
          <span>{{ problem.organization }}</span>
        </div>
      </header>

      <div class="prob-tabs" role="tablist" aria-label="题目功能标签">
        <ul class="nav-tabs grow">
          <li v-for="t in tabs" :key="t.key">
            <button
              class="nav-tab"
              :class="{ 'nav-tab--active': activeTab === t.key }"
              type="button"
              role="tab"
              :aria-selected="activeTab === t.key"
              @click="activeTab = t.key"
            >
              {{ t.label }}
            </button>
          </li>
        </ul>
      </div>

      <section v-if="activeTab === 'statement'" class="tab-panel">
        <ProblemStatement :problem="problem" mode="document" />

        <div class="prob-actions mt-20">
          <RouterLink
            class="btn btn--primary"
            :to="{ name: 'problem-workbench', params: { id: problem.id } }"
          >
            进入分栏工作台作答
          </RouterLink>
          <button class="btn" type="button" @click="activeTab = 'submit'">
            在本页提交代码
          </button>
        </div>
      </section>

      <section v-else-if="activeTab === 'submit'" class="tab-panel stack">
        <div class="row row--between">
          <span class="small muted">支持快捷键 <kbd class="kbd">Ctrl/⌘ + Enter</kbd> 提交代码</span>
          <div class="btn-row">
            <RouterLink
              class="btn btn--sm"
              :to="{ name: 'problem-workbench', params: { id: problem.id } }"
            >
              打开分栏工作台 ↗
            </RouterLink>
            <button
              class="btn btn--primary btn--sm"
              type="button"
              :disabled="submitting || !sourceCode.trim() || codeOverLimit"
              @click="onSubmit"
            >
              <span v-if="submitting" class="spinner" aria-hidden="true" />
              {{ submitting ? '提交中…' : '提交代码' }}
            </button>
          </div>
        </div>

        <div class="inline-editor">
          <EditorPane
            v-model="sourceCode"
            v-model:language="language"
            :available-languages="availableLanguages"
            :submitting="submitting"
            :submit-error="submitError"
            :submit-notice="submitNotice"
            :submit-blocked-reason="
              !sourceCode.trim()
                ? '请输入代码后提交'
                : codeOverLimit
                  ? `代码长度超出 ${SOURCE_CODE_LIMIT_BYTES} 字节上限`
                  : ''
            "
            :has-idempotency-key="Boolean(idempotencyKey)"
            :show-draft-banner="showDraftBanner"
            :draft-from="draftFrom"
            @submit="onSubmit"
            @discard-draft="discard"
          />
        </div>

        <div v-if="submission || restoring" class="card">
          <ResultPanel
            :submission="submission"
            :source-code="sourceCode"
            :restoring="restoring"
            :polling-active="pollingActive"
            :step-index="stepIndex"
            :is-exam="false"
          />
        </div>
      </section>

      <section v-else-if="activeTab === 'submissions'" class="tab-panel">
        <div class="row row--between mb-12">
          <span class="small muted">仅展示本人对 #{{ problem.id }} 的提交记录</span>
          <button
            class="btn btn--sm"
            type="button"
            :disabled="mySubmissionsLoading"
            @click="loadMySubmissions"
          >
            刷新
          </button>
        </div>

        <ListState
          :loading="mySubmissionsLoading"
          :error="mySubmissionsError"
          :empty="mySubmissions.length === 0"
          error-title="提交记录加载失败"
          empty-title="你还没有提交过本题"
          empty-hint="切换到「提交」标签或打开分栏工作台开始作答。"
          @retry="loadMySubmissions"
        >
          <template #empty-action>
            <button class="btn btn--sm btn--primary mt-8" type="button" @click="activeTab = 'submit'">
              去提交
            </button>
          </template>

          <div class="table-wrap">
            <table class="table table--qoj">
              <thead>
                <tr>
                  <th class="col-w-84 text-center">#</th>
                  <th>来源</th>
                  <th class="col-w-160">结果</th>
                  <th class="col-w-110 text-center">语言</th>
                  <th class="col-w-160 text-center">提交时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in mySubmissions" :key="row.id">
                  <td class="mono small text-center nowrap">
                    <RouterLink class="table-link" :to="{ name: 'submission-detail', params: { id: row.id } }">
                      #{{ row.id }}
                    </RouterLink>
                  </td>
                  <td class="small muted">
                    {{ row.examTitle ?? (row.contextType === 'VALIDATION' ? '题目校验' : '公开练习') }}
                  </td>
                  <td>
                    <RouterLink class="verdict-link" :to="{ name: 'submission-detail', params: { id: row.id } }">
                      <VerdictBadge v-if="row.verdict" :verdict="row.verdict" size="sm" />
                      <StateTag v-else kind="submission" :value="row.status" />
                    </RouterLink>
                  </td>
                  <td class="mono small text-center nowrap">{{ LANGUAGE_LABEL[row.language] }}</td>
                  <td class="mono small muted text-center nowrap">{{ formatDateTime(row.acceptedAt) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </ListState>
      </section>

      <section v-else class="tab-panel">
        <ProblemStatsTab
          :submissions="mySubmissions"
          :loading="mySubmissionsLoading"
          :error="mySubmissionsError"
          @retry="loadMySubmissions"
        />
      </section>
    </template>
  </div>
</template>

<style scoped>
.prob-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
  padding: 6px 0 18px;
}

.limit-pills {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.limit-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 9px;
  border-radius: 3px;
  border: 1px solid var(--border-table);
  background: var(--surface-sunken);
  color: var(--ink-muted);
  font-size: 12px;
}

.limit-pill strong {
  color: var(--ink);
  font-family: var(--font-mono);
  font-weight: 600;
}

.prob-title {
  font-size: 26px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.01em;
}

.prob-meta {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 12.5px;
  color: var(--ink-muted);
}

.prob-tabs {
  display: flex;
  align-items: flex-end;
  margin-bottom: 16px;
}

.tab-panel {
  padding-top: 4px;
}

.prob-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
  flex-wrap: wrap;
}

.inline-editor {
  height: 400px;
  border: 1px solid var(--border-table);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.verdict-link {
  text-decoration: none;
}

.verdict-link:hover {
  text-decoration: underline;
}
</style>
