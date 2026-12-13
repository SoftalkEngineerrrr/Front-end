<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { submissionApi } from '@/api/client'
import { ApiError, describeError } from '@/api/http'
import CodeEditor from '@/components/CodeEditor.vue'
import StateTag from '@/components/StateTag.vue'
import VerdictBadge from '@/components/VerdictBadge.vue'
import {
  LANGUAGE_LABEL,
  LANGUAGE_MONACO,
  PHASE_LABEL,
  type Language,
  type SubmissionDetail
} from '@/api/types'
import { usePolling } from '@/composables/usePolling'
import { useAuthStore } from '@/stores/auth'
import { toast } from '@/stores/toast'
import {
  describeEnvironment,
  formatBytes,
  formatDateTime,
  formatMemory,
  formatMs,
  utf8ByteLength
} from '@/utils/format'

const MAX_AUTO_RETRIES = 2

const route = useRoute()
const auth = useAuthStore()

const detail = ref<SubmissionDetail | null>(null)
const loading = ref(true)
const error = ref('')

const id = computed(() => String(route.params.id))
const isTerminal = (d: SubmissionDetail) => d.status === 'FINISHED' || d.status === 'FAILED'

const poller = usePolling<SubmissionDetail>({
  fetcher: async () => {
    const value = await submissionApi.detail(id.value)
    detail.value = value
    return value
  },
  shouldContinue: (value) => !isTerminal(value),
  suggestedDelayMs: () => detail.value?.pollAfterMs ?? null
})

let loadSeq = 0

async function load() {
  const seq = ++loadSeq
  const currentId = id.value
  poller.stop()
  loading.value = true
  error.value = ''
  try {
    const value = await submissionApi.detail(currentId)
    if (seq !== loadSeq) return
    detail.value = value
    if (!isTerminal(value)) poller.start(false)
  } catch (e) {
    if (seq !== loadSeq) return
    detail.value = null
    if (e instanceof ApiError && e.status === 404) {
      error.value = '提交不存在，或你没有查看它的权限'
    } else {
      error.value = describeError(e)
    }
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

watch(id, () => void load())
onMounted(() => void load())

const examHardHide = computed(() => {
  const d = detail.value
  if (!d) return false
  return d.contextType === 'EXAM' && auth.role === 'STUDENT'
})

const environment = computed(() => describeEnvironment(detail.value?.environmentDigest))

const peak = computed(() => {
  const cases = detail.value?.cases ?? []
  if (cases.length === 0 || examHardHide.value) return { cpu: null as number | null, memory: null as number | null }
  return {
    cpu: cases.reduce((max, item) => Math.max(max, item.cpuMs), 0),
    memory: cases.reduce((max, item) => Math.max(max, item.memoryKb), 0)
  }
})

const codeLengthBytes = computed(() => utf8ByteLength(detail.value?.sourceCode ?? ''))

const problemRoute = computed(() => {
  const d = detail.value
  if (!d) return '/problems'
  if (d.examId) return { name: 'exam-workbench', params: { id: d.examId, problemId: d.problemId } }
  return `/problems/${d.problemId}`
})

function copyText(text: string, label: string) {
  navigator.clipboard
    ?.writeText(text)
    .then(() => toast.success(`${label}已复制`))
    .catch(() => toast.error('复制失败，请手动选择文本'))
}
</script>

<template>
  <div class="page">
    <div class="row row--between mb-12">
      <RouterLink class="btn btn--ghost btn--sm" to="/submissions">← 返回提交记录</RouterLink>
      <div v-if="detail" class="row gap-8">
        <span v-if="poller.active.value" class="row gap-4 small muted">
          <span class="spinner spinner--dark" aria-hidden="true" /> 自动刷新中
        </span>
        <RouterLink class="btn btn--sm" :to="problemRoute">打开题目</RouterLink>
        <button class="btn btn--sm" type="button" :disabled="loading" @click="load">刷新</button>
      </div>
    </div>

    <div v-if="loading" class="stack">
      <span class="skeleton sk-w-35 sk-h-24" />
      <span class="skeleton sk-h-90" />
      <span class="skeleton sk-h-200" />
    </div>

    <div v-else-if="error" class="alert alert--danger">
      <span class="alert__icon">!</span>
      <div class="stack stack--sm">
        <strong>{{ error }}</strong>
        <span>统一 404 响应是有意的：不向无权者泄露资源是否存在。</span>
        <div>
          <RouterLink class="btn btn--sm" to="/submissions">回到提交记录</RouterLink>
        </div>
      </div>
    </div>

    <template v-else-if="detail">
      <!-- UOJ / QOJ 风格单行概要表 -->
      <div class="table-wrap">
        <table class="table table--qoj table--compact table--center">
          <thead>
            <tr>
              <th class="col-w-84">ID</th>
              <th class="col-left">题目</th>
              <th class="col-w-150">结果</th>
              <th class="col-w-84">用时</th>
              <th class="col-w-90">内存</th>
              <th class="col-w-100">语言</th>
              <th class="col-w-90">代码长度</th>
              <th class="col-w-160">提交时间</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="mono nowrap">#{{ detail.id }}</td>
              <td class="col-left">
                <RouterLink class="table-link" :to="problemRoute">
                  #{{ detail.problemId }}. {{ detail.problemTitle }}
                </RouterLink>
                <span v-if="detail.examTitle" class="small muted"> · {{ detail.examTitle }}</span>
              </td>
              <td>
                <VerdictBadge v-if="detail.verdict" :verdict="detail.verdict" size="sm" />
                <span v-else class="row gap-4 row--center">
                  <StateTag kind="submission" :value="detail.status" />
                  <span v-if="detail.phase" class="small muted">{{ PHASE_LABEL[detail.phase] }}</span>
                </span>
              </td>
              <td class="num small nowrap">{{ formatMs(peak.cpu) }}</td>
              <td class="num small nowrap">{{ formatMemory(peak.memory) }}</td>
              <td class="mono small nowrap">{{ LANGUAGE_LABEL[detail.language] }}</td>
              <td class="num small nowrap">{{ formatBytes(codeLengthBytes) }}</td>
              <td class="mono small muted nowrap">{{ formatDateTime(detail.acceptedAt) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 紧凑元信息条（含版本哈希复制按钮） -->
      <div class="meta-strip mt-8">
        <span>版本 <strong class="mono">v{{ detail.versionNo }}</strong></span>
        <span class="meta-strip__sep">·</span>
        <span :title="detail.environmentDigest">环境 <strong>{{ environment.label }}</strong></span>
        <span class="meta-strip__sep">·</span>
        <span>
          限制 <strong class="mono">{{ formatMs(detail.limits.timeLimitMs) }} / {{ formatMemory(detail.limits.memoryLimitKb) }}</strong>
        </span>
        <span class="meta-strip__sep">·</span>
        <span>自动重试 <strong class="num">{{ detail.retryCount }} / {{ MAX_AUTO_RETRIES }}</strong></span>
        <span class="meta-strip__sep">·</span>
        <span class="hash-box">
          摘要 <code class="hash-code" :title="detail.versionContentHash">{{ detail.versionContentHash }}</code>
          <button
            class="copy-inline"
            type="button"
            @click="copyText(detail.versionContentHash, '内容摘要')"
          >
            复制
          </button>
        </span>
        <span v-if="detail.simulated" class="badge badge--neutral" title="前端演示判题器">模拟判定</span>
      </div>

      <!-- 必要的策略或故障说明（保持紧凑） -->
      <div v-if="detail.verdictReason" class="alert alert--info mt-12">
        <span class="alert__icon">i</span>
        <span>{{ detail.verdictReason }}</span>
      </div>

      <div v-if="detail.status === 'FAILED'" class="alert alert--danger mt-12">
        <span class="alert__icon">!</span>
        <div class="stack stack--sm">
          <strong>系统故障（SYSTEM_ERROR）</strong>
          <span class="small">
            基础设施自动重试已用尽，不计入学生错误；管理员可填写原因后人工恢复并留下审计记录。
          </span>
          <div v-if="auth.isAdmin">
            <RouterLink class="btn btn--sm" to="/admin/tasks">前往评测运维处理</RouterLink>
          </div>
        </div>
      </div>

      <div v-if="examHardHide && detail.finishedAt" class="alert alert--warn mt-12">
        <span class="alert__icon">!</span>
        <span>
          考试反馈策略为 VERDICT_ONLY：仅展示最终判定类型，不返回隐藏测试点数量与逐点耗时。
        </span>
      </div>
      <div v-else-if="detail.policyNote" class="alert alert--info mt-12">
        <span class="alert__icon">i</span>
        <span>{{ detail.policyNote }}</span>
      </div>

      <!-- 测试点表格 -->
      <section v-if="!examHardHide" class="mt-20">
        <h2 class="section-heading">测试点详情</h2>

        <div v-if="detail.cases.length === 0" class="panel small muted">
          暂无逐点结果（编译失败、排队中或评测尚未完成）。
        </div>

        <div v-else class="table-wrap">
          <table class="table table--qoj table--compact">
            <thead>
              <tr>
                <th class="col-w-76 text-center">测试点</th>
                <th class="col-w-150">判定</th>
                <th class="col-w-84 text-center">CPU</th>
                <th class="col-w-90 text-center">内存</th>
                <th class="col-w-96 text-center">类型</th>
                <th>输出预览</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in detail.cases" :key="item.ordinal">
                <td class="mono text-center">#{{ item.ordinal }}</td>
                <td><VerdictBadge :verdict="item.verdict" size="sm" /></td>
                <td class="num small text-center nowrap">{{ formatMs(item.cpuMs) }}</td>
                <td class="num small text-center nowrap">{{ formatMemory(item.memoryKb) }}</td>
                <td class="text-center">
                  <StateTag kind="sample" :value="item.isSample ? 'SAMPLE' : 'HIDDEN'" />
                </td>
                <td class="small">
                  <template v-if="item.expectedOutput !== null">
                    期望 <code>{{ item.expectedOutput }}</code> / 实际
                    <code>{{ item.actualOutput ?? '（模拟判题未提供）' }}</code>
                  </template>
                  <span v-else class="faint">隐藏测试点不返回内容</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 编译日志（仅源自本人提交源码，VERDICT_ONLY 下允许查看，与 ResultPanel 和后端一致） -->
      <section v-if="detail.compileLog" class="mt-16">
        <h3 class="section-heading">编译日志（截断至 64 KB，已清除主机路径）</h3>
        <pre class="code-block">{{ detail.compileLog }}</pre>
      </section>

      <!-- 源代码 -->
      <section class="mt-20">
        <div class="row row--between mb-8">
          <h2 class="section-heading mb-0">
            源代码 <span class="small muted mono">({{ LANGUAGE_LABEL[detail.language] }} · {{ formatBytes(codeLengthBytes) }})</span>
          </h2>
          <button class="btn btn--sm" type="button" @click="copyText(detail.sourceCode, '源代码')">
            复制源码
          </button>
        </div>
        <div class="source">
          <CodeEditor
            :model-value="detail.sourceCode"
            read-only
            :language="LANGUAGE_MONACO[detail.language as Language]"
            :aria-label="`${LANGUAGE_LABEL[detail.language]} 源代码`"
          />
        </div>
      </section>

      <!-- 执行尝试（运维/追踪） -->
      <details v-if="detail.attempts.length > 0" class="attempts mt-20">
        <summary class="attempts__summary">
          执行尝试记录（{{ detail.attempts.length }} 次）
        </summary>
        <div class="table-wrap mt-8">
          <table class="table table--qoj table--compact">
            <thead>
              <tr>
                <th class="col-w-68 text-center">尝试</th>
                <th class="col-w-110">状态</th>
                <th class="col-w-96">阶段</th>
                <th class="col-w-120">工作进程</th>
                <th class="col-w-160">租约截止</th>
                <th class="col-w-140">判定</th>
                <th>故障编码</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="attempt in detail.attempts" :key="attempt.attemptNo">
                <td class="mono text-center">#{{ attempt.attemptNo }}</td>
                <td class="small">{{ attempt.status }}</td>
                <td class="small">{{ attempt.phase ? PHASE_LABEL[attempt.phase] : '—' }}</td>
                <td class="mono small">{{ attempt.workerId ?? '—' }}</td>
                <td class="mono small muted nowrap">{{ formatDateTime(attempt.leaseUntil) }}</td>
                <td><VerdictBadge :verdict="attempt.verdict" size="sm" placeholder="—" /></td>
                <td class="mono small">{{ attempt.infraErrorCode ?? '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </template>
  </div>
</template>

<style scoped>
.row--center {
  justify-content: center;
}

.meta-strip {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  padding: 7px 12px;
  background: var(--surface-sunken);
  border: 1px solid var(--border-table);
  border-radius: var(--radius-sm);
  font-size: 12px;
  color: var(--ink-muted);
}

.meta-strip strong {
  color: var(--ink-soft);
  font-weight: 600;
}

.meta-strip__sep {
  color: var(--border-strong);
}

.hash-box {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.hash-code {
  display: inline-block;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
  color: var(--ink-soft);
}

.copy-inline {
  padding: 1px 6px;
  border: 1px solid var(--border-strong);
  border-radius: 3px;
  background: var(--surface);
  color: var(--link);
  font-size: 11px;
  line-height: 1.4;
}

.copy-inline:hover {
  background: var(--brand-soft);
  border-color: var(--brand-line);
}

.source {
  height: 440px;
  border: 1px solid var(--border-table);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.attempts__summary {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-soft);
  user-select: none;
}
</style>
