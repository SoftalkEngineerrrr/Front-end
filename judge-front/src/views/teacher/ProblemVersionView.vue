<script setup lang="ts">
/**
 * 题目版本编辑器。
 *
 * 体现文档里的三条约束：
 * - 乐观锁：保存必须带 revision，过期返回 409 并提示重新加载（§5.3.4）；
 * - 状态机：DRAFT → VALIDATING → READY；VALIDATING 与 READY 不可编辑（BR-04）；
 * - 校验复用评测链路：发起校验得到一个 VALIDATION 提交，轮询其状态即可（§5.3.4 说明）。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { teacherApi } from '@/api/client'
import { ApiError, describeError } from '@/api/http'
import MarkdownView from '@/components/MarkdownView.vue'
import StateTag from '@/components/StateTag.vue'
import VersionCasesPanel from '@/components/teacher/VersionCasesPanel.vue'
import {
  MAX_MEMORY_LIMIT_KB,
  MAX_OUTPUT_LIMIT_BYTES,
  MAX_TIME_LIMIT_MS,
  MAX_WALL_LIMIT_MS,
  MIN_MEMORY_LIMIT_KB,
  MIN_OUTPUT_LIMIT_BYTES,
  MIN_TIME_LIMIT_MS,
  MIN_WALL_LIMIT_MS,
  VERSION_STATUS_LABEL,
  type ProblemVersionDraft,
  type RunLimits
} from '@/api/types'
import { usePolling } from '@/composables/usePolling'
import { useAuthStore } from '@/stores/auth'
import { formatBytes, formatDateTime, formatMemory, formatMs } from '@/utils/format'
import { toast } from '@/stores/toast'

const route = useRoute()
const auth = useAuthStore()
const versionId = computed(() => String(route.params.versionId))

const draft = ref<ProblemVersionDraft | null>(null)
const loading = ref(true)
const error = ref('')
const saving = ref(false)
const dirty = ref(false)

const form = ref({
  statementMarkdown: '',
  difficulty: 'EASY' as ProblemVersionDraft['difficulty'],
  checkerType: 'TOKENS' as ProblemVersionDraft['checkerType'],
  limits: {
    timeLimitMs: 1000,
    wallLimitMs: 3000,
    memoryLimitKb: 262144,
    outputLimitBytes: 1048576
  } as RunLimits
})

/* 内存与输出在界面上统一用 MB 输入，内部仍按 KiB / 字节存储（与数据库字段一致）。 */
const memoryLimitMb = computed<number>({
  get: () => Math.round(form.value.limits.memoryLimitKb / 1024),
  set: (value) => {
    const mb = Number(value)
    if (!Number.isFinite(mb) || mb <= 0) return
    form.value.limits.memoryLimitKb = Math.round(mb * 1024)
    markDirty()
  }
})

const outputLimitMb = computed<number>({
  get: () => Math.round((form.value.limits.outputLimitBytes / 1024 / 1024) * 100) / 100,
  set: (value) => {
    const mb = Number(value)
    if (!Number.isFinite(mb) || mb <= 0) return
    form.value.limits.outputLimitBytes = Math.min(
      MAX_OUTPUT_LIMIT_BYTES,
      Math.max(MIN_OUTPUT_LIMIT_BYTES, Math.round(mb * 1024 * 1024))
    )
    markDirty()
  }
})

const referenceSource = ref('')
const validating = ref(false)
const publishing = ref(false)
const showPreview = ref(false)

const editable = computed(() => draft.value?.status === 'DRAFT')
const ready = computed(() => draft.value?.status === 'READY')
const validatingState = computed(() => draft.value?.status === 'VALIDATING')

const readVersionNote = computed(() => {
  const value = draft.value
  if (!value) return ''
  if (value.status === 'VALIDATING') return '校验期间版本被锁定，禁止编辑。'
  if (value.status === 'READY') return 'READY 版本不可原地修改，需要修改请创建新版本。'
  return `当前状态：${VERSION_STATUS_LABEL[value.status]}`
})

function refStorageKey(vId: string): string {
  return `judge.refSource.${auth.user?.id ?? 'anon'}.${vId}`
}

function readRefSource(vId: string): string {
  try {
    return sessionStorage.getItem(refStorageKey(vId)) ?? ''
  } catch {
    return ''
  }
}

function writeRefSource(vId: string, source: string): void {
  try {
    sessionStorage.setItem(refStorageKey(vId), source)
  } catch {
    /* sessionStorage 受限时静默跳过 */
  }
}

let loadSeq = 0

const validationPoller = usePolling<ProblemVersionDraft>({
  fetcher: async () => {
    const targetId = draft.value?.id ?? versionId.value
    const value = await teacherApi.version(targetId)
    if (targetId !== versionId.value) return value
    draft.value = value
    if (value.status !== 'VALIDATING') {
      if (value.status === 'READY') {
        toast.success('校验通过，版本已就绪', '现在可以作为公开入口或加入试卷')
      } else {
        toast.error('校验未通过', value.validationNote ?? '版本已回到 DRAFT，请修正后重新校验')
      }
      syncForm(value)
    }
    return value
  },
  shouldContinue: (value) => value.status === 'VALIDATING' && value.id === versionId.value,
  minDelayMs: 2000,
  maxDelayMs: 5000
})

async function load(silent = false) {
  const seq = ++loadSeq
  const currentId = versionId.value
  if (!silent) loading.value = true
  error.value = ''
  try {
    const value = await teacherApi.version(currentId)
    if (seq !== loadSeq) return
    draft.value = value
    if (!dirty.value) syncForm(value)
    if (value.status === 'VALIDATING') validationPoller.start(false)
    else validationPoller.stop()
  } catch (e) {
    if (seq !== loadSeq) return
    if (!silent) draft.value = null
    error.value = describeError(e)
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function syncForm(value: ProblemVersionDraft) {
  form.value = {
    statementMarkdown: value.statementMarkdown,
    difficulty: value.difficulty,
    checkerType: value.checkerType,
    limits: { ...value.limits }
  }
}

watch(versionId, async (nextId) => {
  validationPoller.stop()
  dirty.value = false
  referenceSource.value = readRefSource(nextId)
  await load()
})

onMounted(async () => {
  referenceSource.value = readRefSource(versionId.value)
  await load()
})

function markDirty() {
  dirty.value = true
}

function validateLimits(limits: RunLimits): string | null {
  if (
    !Number.isInteger(limits.timeLimitMs) ||
    limits.timeLimitMs < MIN_TIME_LIMIT_MS ||
    limits.timeLimitMs > MAX_TIME_LIMIT_MS
  ) {
    return `CPU 上限必须在 ${MIN_TIME_LIMIT_MS}–${MAX_TIME_LIMIT_MS} ms 之间`
  }
  if (
    !Number.isInteger(limits.wallLimitMs) ||
    limits.wallLimitMs < MIN_WALL_LIMIT_MS ||
    limits.wallLimitMs > MAX_WALL_LIMIT_MS
  ) {
    return `Wall 上限必须在 ${MIN_WALL_LIMIT_MS}–${MAX_WALL_LIMIT_MS} ms 之间`
  }
  if (limits.wallLimitMs < limits.timeLimitMs) {
    return 'Wall 上限不得小于 CPU 上限'
  }
  if (
    !Number.isInteger(limits.memoryLimitKb) ||
    limits.memoryLimitKb < MIN_MEMORY_LIMIT_KB ||
    limits.memoryLimitKb > MAX_MEMORY_LIMIT_KB
  ) {
    return `内存上限必须在 ${MIN_MEMORY_LIMIT_KB / 1024}–${MAX_MEMORY_LIMIT_KB / 1024} MB 之间`
  }
  if (
    !Number.isInteger(limits.outputLimitBytes) ||
    limits.outputLimitBytes < MIN_OUTPUT_LIMIT_BYTES ||
    limits.outputLimitBytes > MAX_OUTPUT_LIMIT_BYTES
  ) {
    return `输出上限必须在 ${MIN_OUTPUT_LIMIT_BYTES / 1024} KB–1 MB 之间`
  }
  return null
}

async function save() {
  if (!draft.value || saving.value) return
  const limitErr = validateLimits(form.value.limits)
  if (limitErr) {
    toast.warn('评测限制不合法', limitErr)
    return
  }
  saving.value = true
  try {
    const value = await teacherApi.saveVersion(draft.value.id, {
      revision: draft.value.revision,
      statementMarkdown: form.value.statementMarkdown,
      difficulty: form.value.difficulty,
      checkerType: form.value.checkerType,
      limits: { ...form.value.limits }
    })
    draft.value = value
    dirty.value = false
    syncForm(value)
    toast.success('草稿已保存', `revision ${value.revision}`)
  } catch (e) {
    const err = e as ApiError
    if (err instanceof ApiError && err.status === 409) {
      toast.error('保存被拒绝', `${err.message}（已重新加载最新草稿）`)
      dirty.value = false
      await load(true)
    } else {
      toast.error('保存失败', describeError(e))
    }
  } finally {
    saving.value = false
  }
}

async function validateVersion() {
  if (!draft.value || validating.value) return
  if (dirty.value) {
    toast.warn('存在未保存的草稿修改', '请先点击「保存草稿」后再发起校验')
    return
  }
  if (!referenceSource.value.trim()) {
    toast.warn('请粘贴参考程序源码')
    return
  }
  validating.value = true
  try {
    writeRefSource(draft.value.id, referenceSource.value)
    await teacherApi.validate(draft.value.id, referenceSource.value)
    toast.success('校验任务已入队', '校验通过与内容摘要一致后版本自动变为 READY')
    await load(true)
  } catch (e) {
    toast.error('发起校验失败', describeError(e))
  } finally {
    validating.value = false
  }
}

async function publish(visibility: 'PUBLIC' | 'PRIVATE') {
  if (!draft.value) return
  publishing.value = true
  try {
    await teacherApi.publishProblem(draft.value.problemId, draft.value.id, visibility)
    toast.success(
      visibility === 'PUBLIC' ? '已设为公开练习入口' : '已设为私有（考试用）',
      '旧提交仍引用它创建时的版本，不会被改写'
    )
    await load(true)
  } catch (e) {
    toast.error('发布失败', describeError(e))
  } finally {
    publishing.value = false
  }
}
</script>

<template>
  <div class="page">
    <div class="crumb">
      <RouterLink class="btn btn--ghost btn--sm" :to="{ name: 'teacher-problems' }">
        ← 返回题库管理
      </RouterLink>
    </div>

    <div v-if="loading" class="stack">
      <span class="skeleton sk-w-35 sk-h-24" />
      <span class="skeleton sk-h-260" />
    </div>

    <div v-else-if="error" class="alert alert--danger">
      <span class="alert__icon">!</span>
      <div class="stack stack--sm">
        <strong>版本加载失败</strong>
        <span>{{ error }}</span>
        <div>
          <button class="btn btn--sm" type="button" @click="load()">重试</button>
        </div>
      </div>
    </div>

    <template v-else-if="draft">
      <header class="page-head">
        <div class="page-head__main">
          <div class="row gap-8">
            <h1>{{ draft.problemTitle }}</h1>
            <span class="chip">v{{ draft.versionNo }}</span>
            <StateTag kind="version" :value="draft.status" />
          </div>
          <p class="page-head__sub">
            版本 ID <span class="mono">{{ draft.id }}</span> · revision
            <span class="mono">{{ draft.revision }}</span>
            <template v-if="draft.readyAt"> · 就绪于 {{ formatDateTime(draft.readyAt) }}</template>
          </p>
        </div>
        <div class="btn-row">
          <button class="btn btn--sm" type="button" @click="load()">重新加载</button>
          <button class="btn btn--sm" type="button" @click="showPreview = !showPreview">
            {{ showPreview ? '编辑题面' : '预览题面' }}
          </button>
          <button
            class="btn btn--primary"
            type="button"
            :disabled="!editable || saving || !dirty"
            :title="editable ? '' : '只有草稿版本可以保存'"
            @click="save"
          >
            <span v-if="saving" class="spinner" aria-hidden="true" />
            {{ saving ? '保存中…' : '保存草稿' }}
          </button>
        </div>
      </header>

      <div v-if="validatingState" class="alert alert--warn mb-16">
        <span class="alert__icon">!</span>
        <div>
          <strong>校验进行中（VALIDATING），版本已锁定，不能编辑。</strong>
          <p class="small">
            服务器正在用固定环境运行参考程序并核对内容摘要；页面每 2 秒刷新一次状态。
            校验任务复用正式评测队列与隔离执行链路。
          </p>
        </div>
      </div>
      <div v-else-if="ready" class="alert alert--success mb-16">
        <span class="alert__icon">✓</span>
        <div>
          <strong>已就绪（READY）。</strong>
          <p class="small">
            题面与测试点已冻结，无法原地修改。需要修正请创建新版本，旧提交仍引用旧版本内容。
          </p>
        </div>
      </div>

      <div class="editor-grid">
        <div class="stack">
          <div class="card">
            <div class="card__head">
              <span class="card__title">题面</span>
              <span class="small muted">Markdown · 限 256 KiB</span>
            </div>
            <div class="card__body">
              <textarea
                v-if="!showPreview"
                v-model="form.statementMarkdown"
                class="textarea textarea--code"
                rows="16"
                :readonly="!editable"
                @input="markDirty"
              />
              <div v-else class="preview">
                <MarkdownView :source="form.statementMarkdown" />
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card__head">
              <span class="card__title">评测配置</span>
              <span class="small muted">修改后需重新校验</span>
            </div>
            <div class="card__body">
              <div class="form-grid">
                <label class="field">
                  <span class="field__label">难度</span>
                  <select v-model="form.difficulty" class="select" :disabled="!editable" @change="markDirty">
                    <option value="EASY">简单</option>
                    <option value="MEDIUM">中等</option>
                    <option value="HARD">困难</option>
                  </select>
                </label>
                <label class="field">
                  <span class="field__label">输出比较方式</span>
                  <select v-model="form.checkerType" class="select" :disabled="!editable" @change="markDirty">
                    <option value="TOKENS">TOKENS（按空白拆分比较）</option>
                    <option value="EXACT">EXACT（CRLF 归一后逐字节）</option>
                  </select>
                </label>
                <label class="field">
                  <span class="field__label">CPU 上限（毫秒）</span>
                  <input
                    v-model.number="form.limits.timeLimitMs"
                    class="input"
                    type="number"
                    min="100"
                    max="3000"
                    :disabled="!editable"
                    @input="markDirty"
                  />
                </label>
                <label class="field">
                  <span class="field__label">Wall 上限（毫秒）</span>
                  <input
                    v-model.number="form.limits.wallLimitMs"
                    class="input"
                    type="number"
                    min="100"
                    max="5000"
                    :disabled="!editable"
                    @input="markDirty"
                  />
                </label>
                <label class="field">
                  <span class="field__label">内存上限（MB）</span>
                  <input
                    v-model.number="memoryLimitMb"
                    class="input"
                    type="number"
                    min="64"
                    max="256"
                    step="16"
                    :disabled="!editable"
                  />
                </label>
                <label class="field">
                  <span class="field__label">输出上限（MB，最大 1 MB）</span>
                  <input
                    v-model.number="outputLimitMb"
                    class="input"
                    type="number"
                    min="0.06"
                    max="1"
                    step="0.06"
                    :disabled="!editable"
                  />
                </label>
              </div>
              <p class="small muted mt-12">
                当前限制：CPU {{ formatMs(form.limits.timeLimitMs) }} · Wall
                {{ formatMs(form.limits.wallLimitMs) }} · 内存
                {{ formatMemory(form.limits.memoryLimitKb) }} · 输出
                {{ formatBytes(form.limits.outputLimitBytes) }}
              </p>
            </div>
          </div>
        </div>

        <div class="stack">
          <VersionCasesPanel
            :version-id="draft.id"
            :cases="draft.cases"
            :editable="editable"
            @updated="draft = $event"
          />

          <div class="card">
            <div class="card__head">
              <span class="card__title">发布校验</span>
            </div>
            <div class="card__body stack">
              <label class="field">
                <span class="field__label">参考程序（C++17）</span>
                <textarea
                  v-model="referenceSource"
                  class="textarea textarea--code"
                  rows="7"
                  :readonly="validatingState || ready"
                  placeholder="粘贴一份正确的参考程序：服务器会用与正式评测相同的隔离环境运行它"
                />
                <span class="field__hint">参考程序必须全部通过所有测试点，版本才会变为 READY</span>
              </label>

              <div v-if="draft.validationSubmissionId" class="row gap-8">
                <span class="small muted">校验提交</span>
                <RouterLink
                  class="mono small"
                  :to="{ name: 'submission-detail', params: { id: draft.validationSubmissionId } }"
                >
                  #{{ draft.validationSubmissionId }}
                </RouterLink>
              </div>

              <div
                v-if="draft.validationNote"
                class="alert"
                :class="ready ? 'alert--info' : 'alert--danger'"
              >
                <span class="alert__icon">{{ ready ? 'i' : '!' }}</span>
                <span>{{ draft.validationNote }}</span>
              </div>

              <button
                class="btn btn--block"
                type="button"
                :disabled="validating || validatingState || ready || !editable"
                @click="validateVersion"
              >
                <span v-if="validating" class="spinner spinner--dark" aria-hidden="true" />
                {{ validatingState ? '校验中…' : '发起校验' }}
              </button>

              <div class="divider" />

              <p class="small muted">
                发布只是把 READY 版本设置为题目入口，不会修改题目内容。
              </p>
              <div class="btn-row">
                <button
                  class="btn btn--primary"
                  type="button"
                  :disabled="!ready || publishing"
                  @click="publish('PUBLIC')"
                >
                  设为公开练习
                </button>
                <button class="btn" type="button" :disabled="!ready || publishing" @click="publish('PRIVATE')">
                  设为私有（考试用）
                </button>
              </div>
              <p v-if="readVersionNote" class="small muted">{{ readVersionNote }}</p>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.editor-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.18fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.textarea--code {
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.6;
}

.preview {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 16px;
  background: var(--surface-sunken);
  max-height: 420px;
  overflow: auto;
}

.divider {
  height: 1px;
  background: var(--border);
}

@media (max-width: 1024px) {
  .editor-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
