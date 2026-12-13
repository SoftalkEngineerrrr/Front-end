<script setup lang="ts">
import { computed } from 'vue'
import MarkdownView from '@/components/MarkdownView.vue'
import { SOURCE_CODE_LIMIT_BYTES, type ProblemDetail } from '@/api/types'
import { formatBytes, formatMemory, formatMs } from '@/utils/format'
import { toast } from '@/stores/toast'

const props = withDefaults(
  defineProps<{
    problem: ProblemDetail
    mode?: 'document' | 'workbench'
    isExam?: boolean
    flipped?: boolean
    isFullscreen?: boolean
  }>(),
  { mode: 'document', isExam: false, flipped: false, isFullscreen: false }
)

const emit = defineEmits<{
  toggleFullscreen: []
  toggleFlip: []
}>()

/** 工作台已有“题目描述”页签，正文里重复的一级标题去掉；文档模式保留完整结构。 */
const statementMarkdown = computed(() => {
  const source = props.problem.statementMarkdown ?? ''
  if (props.mode === 'workbench') {
    return source.replace(/^\s*#{2,4}\s*题目描述\s*\r?\n+/, '')
  }
  return source
})

function copyText(text: string, label: string) {
  navigator.clipboard
    ?.writeText(text)
    .then(() => toast.success(`${label}已复制`))
    .catch(() => toast.error('复制失败，请手动选择文本'))
}
</script>

<template>
  <div class="stmt" :class="{ 'stmt--document': mode === 'document' }">
    <template v-if="mode === 'workbench'">
      <div class="stmt-tab">题目描述</div>

      <div class="stmt-head">
        <div class="stmt-title">
          <h2>{{ problem.title }}</h2>
          <span v-if="problem.fullScore !== null" class="score-pill">
            分数 {{ problem.fullScore }}
          </span>
        </div>

        <div class="stmt-meta">
          <div class="stmt-meta__actions">
            <button class="link-btn" type="button" @click="emit('toggleFullscreen')">
              {{ isFullscreen ? '退出全屏' : '全屏浏览' }}
            </button>
            <button class="link-btn" type="button" @click="emit('toggleFlip')">
              {{ flipped ? '恢复布局' : '切换布局' }}
            </button>
          </div>
          <div class="stmt-meta__author">
            <span>作者 {{ problem.ownerName }}</span>
            <span>单位 {{ problem.organization }}</span>
          </div>
        </div>
      </div>
    </template>

    <div class="stmt__body">
      <MarkdownView :source="statementMarkdown" />
    </div>

    <div v-if="problem.samples.length" class="stmt__samples">
      <h3 class="stmt__section-title">样例</h3>
      <div v-for="sample in problem.samples" :key="sample.ordinal" class="sample">
        <div class="sample__head">
          <span class="small muted">样例 {{ sample.ordinal }}</span>
          <div class="btn-row">
            <button class="btn btn--ghost btn--sm" type="button" @click="copyText(sample.input, '样例输入')">
              复制输入
            </button>
            <button class="btn btn--ghost btn--sm" type="button" @click="copyText(sample.expectedOutput, '样例输出')">
              复制输出
            </button>
          </div>
        </div>
        <div class="sample__grid">
          <div class="sample__cell">
            <span class="sample__label">输入</span>
            <pre class="sample__pre">{{ sample.input }}</pre>
          </div>
          <div class="sample__cell">
            <span class="sample__label">输出</span>
            <pre class="sample__pre">{{ sample.expectedOutput }}</pre>
          </div>
        </div>
      </div>
    </div>

    <div v-if="isExam" class="stmt__notice">
      <div class="alert alert--warn">
        <span class="alert__icon">!</span>
        <span>
          考试期间只返回任务阶段与最终判定，不展示隐藏测试点数量、耗时明细与逐点结果；
          总成绩需等待教师发布。
        </span>
      </div>
    </div>

    <div v-if="mode === 'workbench'" class="limit-card">
      <div class="limit-card__row">
        <span>代码长度限制</span>
        <strong>{{ formatBytes(SOURCE_CODE_LIMIT_BYTES) }}</strong>
      </div>
      <div class="limit-card__row">
        <span>时间限制</span>
        <strong>{{ formatMs(problem.limits.timeLimitMs) }}</strong>
      </div>
      <div class="limit-card__row">
        <span>内存限制</span>
        <strong>{{ formatMemory(problem.limits.memoryLimitKb) }}</strong>
      </div>
    </div>
  </div>
</template>

<style scoped>
.stmt-tab {
  flex: none;
  padding: 9px 20px;
  background: var(--surface-sunken);
  border-bottom: 1px solid var(--border);
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-soft);
}

.stmt-head {
  flex: none;
  padding: 16px 20px 12px;
  border-bottom: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.stmt-title {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.stmt-title h2 {
  font-size: 19px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.35;
}

.score-pill {
  padding: 2px 7px;
  border-radius: 3px;
  background: var(--bg-subtle);
  color: var(--ink-soft);
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}

.stmt-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.stmt-meta__actions {
  display: flex;
  gap: 14px;
}

.link-btn {
  border: none;
  background: none;
  padding: 0;
  color: var(--ink-muted);
  font-size: 12px;
}

.link-btn:hover {
  color: var(--brand);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.stmt-meta__author {
  display: flex;
  gap: 14px;
  font-size: 12px;
  color: var(--ink-muted);
}

.stmt__body {
  padding: 16px 20px 4px;
}

.stmt--document .stmt__body {
  padding: 4px 0;
}

.stmt__samples {
  padding: 4px 20px 20px;
}

.stmt--document .stmt__samples {
  padding: 12px 0 4px;
}

.stmt__notice {
  padding: 0 20px 12px;
}

.stmt--document .stmt__notice {
  padding: 12px 0 0;
}

.stmt__section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  margin: 12px 0 8px;
}

.sample {
  border: 1px solid var(--border-table);
  border-radius: var(--radius-sm);
  margin-bottom: 10px;
  overflow: hidden;
}

.sample__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 10px;
  background: var(--surface-sunken);
  border-bottom: 1px solid var(--border-table);
}

.sample__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.sample__cell {
  padding: 8px 10px;
  min-width: 0;
}

.sample__cell + .sample__cell {
  border-left: 1px solid var(--border-table);
}

.sample__label {
  font-size: 11px;
  color: var(--ink-faint);
  font-weight: 600;
}

.sample__pre {
  margin: 4px 0 0;
  font-family: var(--font-mono);
  font-size: 12.5px;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--ink-soft);
}

.limit-card {
  margin: 8px 20px 24px;
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: var(--surface-sunken);
  border: 1px solid var(--border-table);
  border-radius: var(--radius-sm);
}

.limit-card__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  color: var(--ink-muted);
}

.limit-card__row strong {
  font-weight: 600;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

@media (max-width: 640px) {
  .sample__grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .sample__cell + .sample__cell {
    border-left: none;
    border-top: 1px solid var(--border-table);
  }
}
</style>
