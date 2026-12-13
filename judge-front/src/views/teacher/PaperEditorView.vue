<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { teacherApi } from '@/api/client'
import { ApiError, describeError } from '@/api/http'
import StateTag from '@/components/StateTag.vue'
import {
  MAX_ITEM_SCORE,
  MAX_PAPER_ITEMS,
  MAX_PAPER_TOTAL_SCORE,
  type PaperDetail,
  type PaperItem,
  type ReadyVersionOption
} from '@/api/types'
import { formatScore } from '@/utils/format'
import { toast } from '@/stores/toast'

const route = useRoute()
const paperId = computed(() => String(route.params.id))

const paper = ref<PaperDetail | null>(null)
const readyVersions = ref<ReadyVersionOption[]>([])
const items = ref<PaperItem[]>([])
const loading = ref(true)
const error = ref('')
const saving = ref(false)
const dirty = ref(false)
const selectedVersionId = ref('')
const selectedScore = ref(50)

const sealed = computed(() => paper.value?.status === 'SEALED')

const available = computed(() =>
  readyVersions.value.filter((v) => !items.value.some((i) => i.problemId === v.problemId))
)

const totalScore = computed(() => items.value.reduce((sum, item) => sum + Number(item.fullScore || 0), 0))

const problems = computed(() => {
  const seen = new Set<string>()
  const issues: string[] = []
  for (const item of items.value) {
    if (seen.has(item.problemId)) issues.push('同一道题的不同版本不能同时放入试卷')
    seen.add(item.problemId)
    if (!item.ready) issues.push(`《${item.title}》的版本不是 READY`)
    const score = Number(item.fullScore)
    if (!Number.isFinite(score) || score <= 0) {
      issues.push(`《${item.title}》分值必须大于 0`)
    } else if (score > MAX_ITEM_SCORE) {
      issues.push(`《${item.title}》单题分值不能超过 ${MAX_ITEM_SCORE}`)
    }
  }
  if (items.value.length === 0) issues.push('试卷至少包含一道题目')
  if (items.value.length > MAX_PAPER_ITEMS) issues.push(`试卷最多包含 ${MAX_PAPER_ITEMS} 道题目`)
  if (totalScore.value > MAX_PAPER_TOTAL_SCORE) {
    issues.push(`试卷总分 ${formatScore(totalScore.value)} 超出上限 ${MAX_PAPER_TOTAL_SCORE}`)
  }
  return [...new Set(issues)]
})

let loadSeq = 0

async function load() {
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const [detail, options] = await Promise.all([teacherApi.paper(paperId.value), teacherApi.readyVersions()])
    if (seq !== loadSeq) return
    paper.value = detail
    readyVersions.value = options
    items.value = detail.items.map((item) => ({ ...item }))
    dirty.value = false
  } catch (e) {
    if (seq !== loadSeq) return
    paper.value = null
    error.value = describeError(e)
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

watch(paperId, () => void load())
onMounted(load)

function addItem() {
  if (sealed.value) return
  const option = readyVersions.value.find((v) => v.versionId === selectedVersionId.value)
  if (!option) {
    toast.warn('请选择要加入的题目版本')
    return
  }
  if (items.value.some((i) => i.problemId === option.problemId)) {
    toast.warn('该题已在试卷中', '同一道题只能放入一个版本')
    return
  }
  items.value.push({
    problemVersionId: option.versionId,
    problemId: option.problemId,
    title: option.title,
    ordinal: items.value.length + 1,
    fullScore: Number(selectedScore.value) || 50,
    versionNo: option.versionNo,
    ready: true
  })
  renumber()
  selectedVersionId.value = ''
  dirty.value = true
}

function removeItem(index: number) {
  if (sealed.value) return
  items.value.splice(index, 1)
  renumber()
  dirty.value = true
}

function move(index: number, delta: number) {
  if (sealed.value) return
  const target = index + delta
  if (target < 0 || target >= items.value.length) return
  const [item] = items.value.splice(index, 1)
  items.value.splice(target, 0, item)
  renumber()
  dirty.value = true
}

function renumber() {
  items.value.forEach((item, index) => {
    item.ordinal = index + 1
  })
}

async function save() {
  if (!paper.value) return
  if (problems.value.length > 0) {
    toast.warn('试卷校验未通过', problems.value[0])
    return
  }
  saving.value = true
  try {
    const updated = await teacherApi.replacePaperItems(
      paper.value.id,
      paper.value.revision,
      items.value
    )
    paper.value = updated
    items.value = updated.items.map((item) => ({ ...item }))
    dirty.value = false
    toast.success('试卷已保存', `revision ${updated.revision}`)
  } catch (e) {
    const err = e as ApiError
    if (err instanceof ApiError && err.status === 409) {
      toast.error('保存被拒绝', err.message)
      await load()
    } else {
      toast.error('保存失败', describeError(e))
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="page">
    <div class="crumb">
      <RouterLink class="btn btn--ghost btn--sm" :to="{ name: 'teacher-papers' }">
        ← 返回试卷列表
      </RouterLink>
    </div>

    <div v-if="loading" class="stack">
      <span class="skeleton sk-w-35 sk-h-24" />
      <span class="skeleton sk-h-260" />
    </div>

    <div v-else-if="error" class="alert alert--danger">
      <span class="alert__icon">!</span>
      <div class="stack stack--sm">
        <strong>试卷加载失败</strong>
        <span>{{ error }}</span>
        <div>
          <button class="btn btn--sm" type="button" @click="load">重试</button>
        </div>
      </div>
    </div>

    <template v-else-if="paper">
      <header class="page-head">
        <div class="page-head__main">
          <div class="row gap-8">
            <h1>{{ paper.title }}</h1>
            <StateTag kind="paper" :value="paper.status" />
          </div>
          <p class="page-head__sub">
            试卷 ID <span class="mono">{{ paper.id }}</span> · revision
            <span class="mono">{{ paper.revision }}</span> · 共 {{ items.length }} 题 · 合计
            {{ formatScore(totalScore) }} 分
          </p>
        </div>
        <div class="btn-row">
          <button class="btn btn--sm" type="button" @click="load">重新加载</button>
          <button class="btn btn--primary" type="button" :disabled="sealed || saving || !dirty" @click="save">
            <span v-if="saving" class="spinner" aria-hidden="true" />
            {{ saving ? '保存中…' : '保存试卷项' }}
          </button>
        </div>
      </header>

      <div v-if="sealed" class="alert alert--warn mb-16">
        <span class="alert__icon">!</span>
        <div>
          <strong>试卷已封存（SEALED），不可修改。</strong>
          <p class="small">
            封存发生在发布考试时：题目版本、分值、运行环境与名单一起成为该次考试的基线。
            需要调整内容，请复制为新试卷并新建考试，不要把已发布的考试当成草稿。
          </p>
        </div>
      </div>

      <div v-if="problems.length" class="alert alert--danger mb-16">
        <span class="alert__icon">!</span>
        <div>
          <strong>试卷校验未通过</strong>
          <ul class="issue-list">
            <li v-for="issue in problems" :key="issue">{{ issue }}</li>
          </ul>
        </div>
      </div>

      <section class="stack">
        <div class="row row--between">
          <h2 class="section-heading mb-0">试卷项</h2>
          <span class="small muted">
            总分 {{ formatScore(totalScore) }} / 上限 {{ MAX_PAPER_TOTAL_SCORE }}（单题上限 {{ MAX_ITEM_SCORE }}，最多 {{ MAX_PAPER_ITEMS }} 题）
          </span>
        </div>

        <div v-if="items.length === 0" class="card">
          <div class="empty">
            <p class="empty__title">试卷还没有题目</p>
            <p class="empty__hint">从下方选择 READY 的题目版本加入试卷。</p>
          </div>
        </div>

        <div v-else class="table-wrap">
          <table class="table table--qoj">
            <thead>
              <tr>
                <th class="col-w-60 text-center">序号</th>
                <th>题目</th>
                <th class="col-w-84 text-center">版本</th>
                <th class="col-w-120 text-center">满分</th>
                <th class="col-w-110 text-center">顺序</th>
                <th class="col-w-76 text-center">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(item, index) in items" :key="item.problemVersionId">
                <td class="mono text-center">{{ item.ordinal }}</td>
                <td>
                  <div class="row gap-8">
                    <RouterLink
                      class="table-link"
                      :to="{ name: 'teacher-version', params: { versionId: item.problemVersionId } }"
                    >
                      {{ item.title }}
                    </RouterLink>
                    <span v-if="!item.ready" class="badge badge--wa">版本未就绪</span>
                  </div>
                </td>
                <td class="mono small text-center">v{{ item.versionNo }}</td>
                <td class="text-center">
                  <input
                    v-model.number="item.fullScore"
                    class="input max-w-100"
                    type="number"
                    min="1"
                    max="1000"
                    :disabled="sealed"
                    @input="dirty = true"
                  />
                </td>
                <td class="text-center">
                  <div class="btn-row row--center">
                    <button
                      class="btn btn--sm move-btn"
                      type="button"
                      :disabled="sealed || index === 0"
                      title="上移"
                      @click="move(index, -1)"
                    >
                      ↑
                    </button>
                    <button
                      class="btn btn--sm move-btn"
                      type="button"
                      :disabled="sealed || index === items.length - 1"
                      title="下移"
                      @click="move(index, 1)"
                    >
                      ↓
                    </button>
                  </div>
                </td>
                <td class="text-center">
                  <button class="btn btn--sm btn--ghost" type="button" :disabled="sealed" @click="removeItem(index)">
                    移除
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="!sealed" class="card">
          <div class="card__body">
            <div class="row gap-8">
              <select v-model="selectedVersionId" class="select max-w-380">
                <option value="">选择已就绪的题目版本…</option>
                <option v-for="option in available" :key="option.versionId" :value="option.versionId">
                  #{{ option.problemId }} {{ option.title }} · v{{ option.versionNo }}
                </option>
              </select>
              <input
                v-model.number="selectedScore"
                class="input max-w-110"
                type="number"
                min="1"
                max="1000"
                aria-label="分值"
              />
              <button class="btn" type="button" @click="addItem">加入试卷</button>
              <span v-if="available.length === 0" class="small muted">没有更多可选的 READY 版本</span>
            </div>
            <p class="field__hint mt-8">
              只列 READY 版本；同一道题只能放一个版本。DRAFT 或 VALIDATING 的版本不会出现在这里。
            </p>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.issue-list {
  margin: 4px 0 0;
  padding-left: 18px;
  font-size: 12.5px;
}

.move-btn {
  width: 30px;
  padding: 0;
}

.row--center {
  justify-content: center;
}
</style>
