<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { problemApi } from '@/api/client'
import type { Difficulty, ProblemSummary } from '@/api/types'
import ListState from '@/components/ListState.vue'
import PagerBar from '@/components/PagerBar.vue'
import StateTag from '@/components/StateTag.vue'
import { usePagedList } from '@/composables/usePagedList'

const SEARCH_DEBOUNCE_MS = 260

const keyword = ref('')
const difficulty = ref<'' | Difficulty>('')

const diffOptions: { value: '' | Difficulty; label: string }[] = [
  { value: '', label: '全部' },
  { value: 'EASY', label: '简单' },
  { value: 'MEDIUM', label: '中等' },
  { value: 'HARD', label: '困难' }
]

const { page, size, total, rows, loading, error, load, setPage, resetAndLoad } = usePagedList<ProblemSummary>(
  (p, s) =>
    problemApi.list({
      keyword: keyword.value.trim(),
      difficulty: difficulty.value,
      page: p,
      size: s
    }),
  { size: 20 }
)

onMounted(() => void load())

let debounce: number | undefined
watch(keyword, () => {
  window.clearTimeout(debounce)
  debounce = window.setTimeout(() => {
    void resetAndLoad()
  }, SEARCH_DEBOUNCE_MS)
})

watch(difficulty, () => {
  void resetAndLoad()
})

onBeforeUnmount(() => {
  window.clearTimeout(debounce)
})

function resetFilters() {
  keyword.value = ''
  difficulty.value = ''
}
</script>

<template>
  <div class="page">
    <div class="toolbar">
      <div class="tabs tabs--borderless" role="tablist" aria-label="按难度筛选">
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
        class="search-input"
        type="search"
        placeholder="搜索题号或题目名称"
        aria-label="搜索题目名称"
      />
      <button class="btn btn--sm" type="button" :disabled="loading" @click="load()">刷新</button>
    </div>

    <ListState
      :loading="loading"
      :error="error"
      :empty="rows.length === 0"
      error-title="题目列表加载失败"
      empty-title="没有符合条件的题目"
      empty-hint="可清空关键词或切换难度筛选。"
      @retry="load()"
    >
      <template #empty-action>
        <button class="btn btn--sm mt-8" type="button" @click="resetFilters">重置筛选</button>
      </template>

      <div class="table-wrap mt-12">
        <table class="table table--qoj">
          <thead>
            <tr>
              <th class="col-w-84 text-center">#</th>
              <th>题目</th>
              <th class="col-w-96 text-center">难度</th>
              <th class="col-w-84 text-center">版本</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id">
              <td class="mono small muted nowrap text-center">#{{ row.id }}</td>
              <td>
                <RouterLink class="table-link" :to="`/problems/${row.id}`">
                  {{ row.title }}
                </RouterLink>
              </td>
              <td class="text-center">
                <StateTag kind="difficulty" :value="row.difficulty" />
              </td>
              <td class="mono small muted text-center nowrap">
                {{ row.currentVersionNo !== null ? `v${row.currentVersionNo}` : '—' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PagerBar :page="page" :size="size" :total="total" :disabled="loading" @change="setPage" />
    </ListState>
  </div>
</template>
