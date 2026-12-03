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
    <div class="bar">
      <div class="tabs bar__tabs" role="tablist" aria-label="按难度筛选">
        <button
          v-for="item in diffOptions"
          :key="item.value"
          type="button"
          role="tab"
          :aria-selected="difficulty === item.value"
          class="tab"
          :class="{ 'tab--active': difficulty === item.value }"
          @click="difficulty = item.value"
        >
          {{ item.label }}
        </button>
      </div>

      <span class="grow" />

      <span class="small muted mono">共 {{ total }} 题</span>
      <input
        v-model="keyword"
        class="bili-search"
        type="search"
        placeholder="搜索题号或题目名称"
        aria-label="搜索题目名称"
      />
      <button class="btn btn--sm" type="button" :disabled="loading" @click="load">刷新</button>
    </div>

    <div v-if="loading" class="list-skeleton">
      <div v-for="n in 6" :key="n" class="list-skeleton__row">
        <span class="skeleton" style="width: 56px" />
        <span class="skeleton" style="width: 40%" />
        <span class="skeleton" style="width: 64px" />
        <span class="skeleton" style="width: 14%" />
      </div>
    </div>

    <div v-else-if="error" class="alert alert--danger mt-12">
      <span class="alert__icon">!</span>
      <div class="stack stack--sm">
        <strong>题目列表加载失败</strong>
        <span>{{ error }}</span>
        <button class="btn btn--sm" type="button" @click="load">重试</button>
      </div>
    </div>

    <div v-else-if="rows.length === 0" class="card mt-12">
      <EmptyState
        title="没有符合条件的题目"
        hint="可清空关键词或切换难度筛选。"
      >
        <button class="btn btn--sm mt-8" type="button" @click="keyword = ''; difficulty = ''">重置筛选</button>
      </EmptyState>
    </div>

    <template v-else>
      <div class="table-wrap mt-12">
        <table class="table table--bordered">
          <thead>
            <tr>
              <th style="width: 76px">#</th>
              <th>题目名称</th>
              <th style="width: 76px">难度</th>
              <th style="width: 68px">版本</th>
              <th style="width: 68px">范围</th>
              <th style="width: 100px">出题人</th>
              <th style="width: 112px">更新时间</th>
              <th style="width: 72px">操作</th>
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
                  class="diff"
                  :class="{
                    'diff--easy': row.difficulty === 'EASY',
                    'diff--med': row.difficulty === 'MEDIUM',
                    'diff--hard': row.difficulty === 'HARD'
                  }"
                >
                  {{ DIFFICULTY_LABEL[row.difficulty] }}
                </span>
              </td>
              <td class="mono small muted">v{{ row.currentVersionNo ?? '—' }}</td>
              <td class="small muted">{{ row.visibility === 'PUBLIC' ? '公开' : '私有' }}</td>
              <td class="small muted">{{ row.ownerName }}</td>
              <td class="mono small muted nowrap">{{ formatRelative(row.updatedAt) }}</td>
              <td>
                <button class="row-link" type="button" @click.stop="openProblem(row)">进入</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PagerBar :page="page" :size="size" :total="total" :disabled="loading" @change="page = $event" />
    </template>
  </div>
</template>

<style scoped>
.bar {
  display: flex;
  align-items: center;
  gap: 10px;
  border-bottom: 1px solid var(--border);
  flex-wrap: wrap;
}

.bar__tabs {
  border-bottom: none;
}

.bili-search {
  width: 220px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
  color: var(--ink);
  font: inherit;
  font-size: 12.5px;
  transition: background 0.1s ease, border-color 0.1s ease;
}

.bili-search::placeholder {
  color: var(--ink-faint);
}

.bili-search:hover {
  background: #e9ebee;
}

.bili-search:focus {
  outline: none;
  background: #ffffff;
  border-color: var(--border-strong);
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
  font-weight: 500;
  color: var(--link);
}

.title-link:hover {
  color: var(--link-hover);
  text-decoration: underline;
}

.diff {
  font-size: 12.5px;
  font-weight: 600;
}
.diff--easy { color: var(--ac); }
.diff--med { color: var(--ce); }
.diff--hard { color: var(--wa); }

.row-link {
  border: none;
  background: none;
  padding: 0;
  font-size: 12.5px;
  color: var(--link);
}

.row-link:hover {
  text-decoration: underline;
}

.list-skeleton {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px 0;
}

.list-skeleton__row {
  display: flex;
  gap: 14px;
}
</style>
