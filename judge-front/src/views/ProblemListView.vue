<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { problemApi } from '@/api/client'
import { describeError } from '@/api/http'
import { DIFFICULTY_LABEL, type Difficulty, type ProblemSummary } from '@/api/types'
import { formatRelative } from '@/utils/format'
import EmptyState from '@/components/EmptyState.vue'
import PagerBar from '@/components/PagerBar.vue'

const router = useRouter()

const keyword = ref('')
const difficulty = ref<'' | Difficulty>('')
const page = ref(1)
const size = 20
const total = ref(0)
const rows = ref<ProblemSummary[]>([])
const loading = ref(true)
const error = ref('')

const diffOptions: { value: '' | Difficulty; label: string }[] = [
  { value: '', label: '全部' },
  { value: 'EASY', label: '简单' },
  { value: 'MEDIUM', label: '中等' },
  { value: 'HARD', label: '困难' }
]

async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await problemApi.list({
      keyword: keyword.value.trim(),
      difficulty: difficulty.value,
      page: page.value,
      size
    })
    rows.value = result.items
    total.value = result.total
  } catch (e) {
    error.value = describeError(e)
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

onMounted(load)

let debounce: number | undefined
watch(keyword, () => {
  window.clearTimeout(debounce)
  debounce = window.setTimeout(() => {
    page.value = 1
    void load()
  }, 260)
})

watch(difficulty, () => {
  page.value = 1
  void load()
})

watch(page, () => void load())

function openProblem(row: ProblemSummary) {
  router.push({ name: 'problem-workbench', params: { id: row.id } })
}
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div class="row gap-12">
        <h1>题库</h1>
        <span class="badge badge--neutral mono">共 {{ total }} 题</span>
      </div>
      <div class="row gap-8">
        <button class="btn btn--sm" type="button" :disabled="loading" @click="load">刷新</button>
      </div>
    </header>

    <div class="card">
      <div class="toolbar">
        <div class="diff-tabs" role="tablist" aria-label="按难度筛选">
          <button
            v-for="item in diffOptions"
            :key="item.value"
            type="button"
            role="tab"
            :aria-selected="difficulty === item.value"
            class="diff-tab"
            :class="{ 'diff-tab--active': difficulty === item.value }"
            @click="difficulty = item.value"
          >
            {{ item.label }}
          </button>
        </div>

        <span class="grow" />

        <input
          v-model="keyword"
          class="input search-input"
          type="search"
          placeholder="搜索题号或题目名称…"
          aria-label="搜索题目名称"
        />
      </div>

      <div v-if="loading" class="list-skeleton">
        <div v-for="n in 6" :key="n" class="list-skeleton__row">
          <span class="skeleton" style="width: 48px" />
          <span class="skeleton" style="width: 38%" />
          <span class="skeleton" style="width: 64px" />
          <span class="skeleton" style="width: 14%" />
        </div>
      </div>

      <div v-else-if="error" class="card__body">
        <div class="alert alert--danger">
          <span class="alert__icon">!</span>
          <div class="stack stack--sm">
            <strong>题目列表加载失败</strong>
            <span>{{ error }}</span>
            <button class="btn btn--sm" type="button" @click="load">重试</button>
          </div>
        </div>
      </div>

      <EmptyState
        v-else-if="rows.length === 0"
        title="没有符合条件的题目"
        hint="可清空关键词或切换难度筛选；仅展示已校验公开的题目。"
      >
        <button class="btn btn--sm mt-8" type="button" @click="keyword = ''; difficulty = ''">重置筛选</button>
      </EmptyState>

      <div v-else class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th style="width: 78px">#</th>
              <th>题目名称</th>
              <th style="width: 88px">难度</th>
              <th style="width: 76px">版本</th>
              <th style="width: 82px">范围</th>
              <th style="width: 110px">出题人</th>
              <th style="width: 110px">更新时间</th>
              <th style="width: 84px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id" class="prob-row" @click="openProblem(row)">
              <td class="mono muted">#{{ row.id }}</td>
              <td>
                <button class="title-link" type="button" @click.stop="openProblem(row)">
                  {{ row.title }}
                </button>
              </td>
              <td>
                <span
                  class="badge"
                  :class="{
                    'badge--ac': row.difficulty === 'EASY',
                    'badge--ce': row.difficulty === 'MEDIUM',
                    'badge--wa': row.difficulty === 'HARD'
                  }"
                >
                  {{ DIFFICULTY_LABEL[row.difficulty] }}
                </span>
              </td>
              <td class="mono small muted">v{{ row.currentVersionNo ?? '—' }}</td>
              <td>
                <span class="badge" :class="row.visibility === 'PUBLIC' ? 'badge--brand' : 'badge--neutral'">
                  {{ row.visibility === 'PUBLIC' ? '公开' : '私有' }}
                </span>
              </td>
              <td class="small muted">{{ row.ownerName }}</td>
              <td class="small muted nowrap">{{ formatRelative(row.updatedAt) }}</td>
              <td>
                <button class="btn btn--sm btn--primary" type="button" @click.stop="openProblem(row)">
                  做题
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <PagerBar :page="page" :size="size" :total="total" :disabled="loading" @change="page = $event" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: var(--surface-sunken);
  border-bottom: 1px solid var(--border);
  border-radius: var(--radius) var(--radius) 0 0;
  flex-wrap: wrap;
}

.diff-tabs {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.diff-tab {
  border: 1px solid transparent;
  background: transparent;
  padding: 4px 10px;
  border-radius: var(--radius-sm);
  font-size: 12.5px;
  font-weight: 500;
  color: var(--ink-muted);
  transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}

.diff-tab:hover {
  background: var(--bg-subtle);
  color: var(--ink);
}

.diff-tab--active {
  background: var(--brand-soft);
  border-color: var(--brand-line);
  color: var(--brand-strong);
  font-weight: 600;
}

.search-input {
  max-width: 240px;
  height: 30px;
}

.prob-row {
  cursor: pointer;
}

.title-link {
  border: none;
  background: none;
  padding: 0;
  text-align: left;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--brand-strong);
}

.title-link:hover {
  color: var(--brand);
  text-decoration: underline;
}

.list-skeleton {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 14px;
}

.list-skeleton__row {
  display: flex;
  gap: 14px;
}
</style>
