<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import StateTag from '@/components/StateTag.vue'
import VerdictBadge from '@/components/VerdictBadge.vue'
import {
  PHASE_LABEL,
  SUBMISSION_STATUS_LABEL,
  type SubmissionDetail
} from '@/api/types'
import { formatDateTime, formatMemory, formatMs } from '@/utils/format'

const MAX_AUTO_RETRIES = 2
const STEPS = ['已接收', '编译', '运行测试点', '回报结果', '完成']

const props = defineProps<{
  submission: SubmissionDetail | null
  sourceCode: string
  restoring: boolean
  pollingActive: boolean
  stepIndex: number
  isExam: boolean
}>()

const tab = ref<'result' | 'code'>('result')

const visibleCases = computed(() => {
  if (!props.submission || props.isExam) return []
  return props.submission.cases
})

const acPeak = computed(() => {
  const cases = props.submission?.cases ?? []
  return {
    cpu: cases.reduce((max, item) => Math.max(max, item.cpuMs), 0),
    memory: cases.reduce((max, item) => Math.max(max, item.memoryKb), 0)
  }
})
</script>

<template>
  <div class="result-panel">
    <div class="result-panel__head">
      <div class="tabs tabs--borderless">
        <button class="tab" :class="{ 'tab--active': tab === 'result' }" type="button" @click="tab = 'result'">
          评测结果
        </button>
        <button class="tab" :class="{ 'tab--active': tab === 'code' }" type="button" @click="tab = 'code'">
          我的源码
        </button>
      </div>
      <div class="row gap-8 small muted">
        <span v-if="pollingActive" class="row gap-4">
          <span class="spinner spinner--dark" aria-hidden="true" />
          每 {{ Math.round((submission?.pollAfterMs ?? 2000) / 1000) }} 秒刷新
        </span>
        <RouterLink
          v-if="submission"
          :to="{ name: 'submission-detail', params: { id: submission.id } }"
          class="small table-link"
        >
          查看详情 ↗
        </RouterLink>
      </div>
    </div>

    <div v-if="restoring" class="result-panel__body">
      <span class="skeleton sk-w-45" />
    </div>

    <div v-else-if="tab === 'code'" class="result-panel__body">
      <pre class="code-block">{{ sourceCode || '（尚未编写代码）' }}</pre>
    </div>

    <div v-else-if="!submission" class="result-panel__body">
      <div class="empty">
        <p class="empty__title">还没有提交</p>
        <p class="empty__hint">
          提交后在这里观察评测推进：已接收 → 编译 → 运行测试点 → 回报结果。
          排队与执行分离，提交编号在结果出来之前就可以追踪。
        </p>
      </div>
    </div>

    <div v-else class="result-panel__body">
      <div class="result-head">
        <div class="result-head__verdict">
          <div class="row gap-8">
            <VerdictBadge :verdict="submission.verdict" :placeholder="SUBMISSION_STATUS_LABEL[submission.status]" />
            <span v-if="submission.simulated" class="badge badge--neutral" title="当前是前端演示判题器，不是真实 sandbox 评测">
              模拟判定
            </span>
          </div>
          <p v-if="submission.verdictReason" class="result-head__reason">
            {{ submission.verdictReason }}
          </p>
          <div class="result-head__meta">
            <span class="small muted">{{ formatDateTime(submission.acceptedAt) }} 提交</span>
            <span v-if="submission.finishedAt" class="small muted">
              · {{ formatDateTime(submission.finishedAt) }} 完成
            </span>
          </div>
        </div>

        <div class="result-head__stats">
          <div class="mini-stat">
            <span class="stat__label">状态</span>
            <StateTag kind="submission" :value="submission.status" />
          </div>
          <div class="mini-stat">
            <span class="stat__label">阶段</span>
            <strong class="small">{{ submission.phase ? PHASE_LABEL[submission.phase] : '—' }}</strong>
          </div>
          <div class="mini-stat">
            <span class="stat__label">版本</span>
            <strong class="small mono">v{{ submission.versionNo }}</strong>
          </div>
          <div class="mini-stat">
            <span class="stat__label">重试</span>
            <strong class="small num">{{ submission.retryCount }} / {{ MAX_AUTO_RETRIES }}</strong>
          </div>
        </div>
      </div>

      <ol class="steps">
        <li
          v-for="(label, index) in STEPS"
          :key="label"
          class="steps__item"
          :class="{
            'steps__item--done': submission.status !== 'FAILED' ? index < stepIndex : index < stepIndex,
            'steps__item--active': submission.status !== 'FAILED' && index === stepIndex,
            'steps__item--failed': submission.status === 'FAILED' && index === stepIndex
          }"
        >
          <span class="steps__dot" aria-hidden="true" />
          <span>{{ label }}</span>
        </li>
      </ol>

      <div v-if="submission.status === 'RETRY_WAIT'" class="alert alert--warn mt-12">
        <span class="alert__icon">!</span>
        <span>
          评测遇到基础设施问题，正在按退避策略重试（本轮自动重试 {{ submission.retryCount }} 次），
          预计 {{ submission.retryAt ? formatDateTime(submission.retryAt) : '稍后' }} 重新领取。
          这不是你的代码错误。
        </span>
      </div>

      <div v-if="submission.verdict === 'SYSTEM_ERROR'" class="alert alert--danger mt-12">
        <span class="alert__icon">!</span>
        <span>
          系统故障：sandbox 或基础设施未能完成评测。它不会被算作答案错误，
          也不会阻止你继续练习；考试中该题成绩需等管理员恢复后才能发布。
        </span>
      </div>

      <div v-if="submission.finishedAt && submission.verdict === 'AC'" class="result-ac mt-12">
        <strong>通过全部测试点</strong>
        <span v-if="!isExam && visibleCases.length > 0" class="small">
          峰值 CPU {{ formatMs(acPeak.cpu) }} · 峰值内存 {{ formatMemory(acPeak.memory) }}
        </span>
      </div>

      <div v-if="isExam && submission.finishedAt" class="alert alert--info mt-12">
        <span class="alert__icon">i</span>
        <span>{{ submission.policyNote ?? '考试期间不展示逐点细节。' }}</span>
      </div>

      <div v-if="!isExam && visibleCases.length" class="table-wrap mt-12">
        <table class="table table--qoj table--compact">
          <thead>
            <tr>
              <th class="col-w-76 text-center">测试点</th>
              <th class="col-w-150">判定</th>
              <th class="col-w-84 text-center">CPU</th>
              <th class="col-w-90 text-center">内存</th>
              <th class="col-w-96 text-center">类型</th>
              <th>差异</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in visibleCases" :key="item.ordinal">
              <td class="mono text-center">#{{ item.ordinal }}</td>
              <td><VerdictBadge :verdict="item.verdict" size="sm" /></td>
              <td class="num small text-center nowrap">{{ formatMs(item.cpuMs) }}</td>
              <td class="num small text-center nowrap">{{ formatMemory(item.memoryKb) }}</td>
              <td class="text-center">
                <StateTag kind="sample" :value="item.isSample ? 'SAMPLE' : 'HIDDEN'" />
              </td>
              <td class="small">
                <details v-if="item.expectedOutput !== null">
                  <summary>查看样例差异</summary>
                  <div class="diff">
                    <pre class="diff__col">期望：{{ item.expectedOutput }}</pre>
                    <pre class="diff__col">实际：{{ item.actualOutput ?? '（模拟判题未提供）' }}</pre>
                  </div>
                </details>
                <span v-else class="faint">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="submission.compileLog" class="mt-12">
        <h4>编译日志</h4>
        <pre class="code-block mt-8">{{ submission.compileLog }}</pre>
      </div>
    </div>
  </div>
</template>

<style scoped>
.result-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--surface);
  overflow: hidden;
}

.result-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 16px;
  border-bottom: 1px solid var(--border);
  flex-wrap: wrap;
  flex: none;
}

.result-panel__body {
  padding: 14px 18px 18px;
  overflow: auto;
  flex: 1 1 auto;
}

.result-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.result-head__verdict {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.result-head__meta {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.result-head__reason {
  max-width: 62ch;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--ink-soft);
  background: var(--surface-sunken);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 6px 10px;
}

.result-head__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(84px, auto));
  gap: 8px;
}

.mini-stat {
  padding: 7px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
  display: flex;
  flex-direction: column;
  gap: 3px;
  align-items: flex-start;
}

.steps {
  display: flex;
  align-items: center;
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
  flex-wrap: wrap;
}

.steps__item {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 14px 0 0;
  margin-right: 14px;
  position: relative;
  color: var(--ink-faint);
  font-size: 12.5px;
}

.steps__item::after {
  content: '';
  position: absolute;
  right: 0;
  width: 10px;
  height: 1px;
  background: var(--border-strong);
}

.steps__item:last-child::after {
  display: none;
}

.steps__dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 2px solid currentColor;
  background: transparent;
}

.steps__item--done {
  color: var(--ac);
}

.steps__item--done .steps__dot {
  background: currentColor;
}

.steps__item--active {
  color: var(--brand);
  font-weight: 600;
}

.steps__item--active .steps__dot {
  background: currentColor;
  box-shadow: 0 0 0 3px var(--brand-soft);
}

.steps__item--failed {
  color: var(--wa);
}

.result-ac {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 9px 12px;
  border-radius: var(--radius-sm);
  background: var(--ac-soft);
  border: 1px solid var(--ac-border);
  border-left: 3px solid var(--ac);
  color: var(--ac-ink);
}

.diff {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 6px;
}

.diff__col {
  margin: 0;
  background: var(--surface-sunken);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 8px 10px;
  font-family: var(--font-mono);
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-word;
}

@media (max-width: 1024px) {
  .result-head__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
