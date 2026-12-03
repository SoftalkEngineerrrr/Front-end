<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { submissionApi } from '@/api/client'
import {
  LANGUAGE_LABEL,
  SUBMISSION_STATUS_LABEL,
  type SubmissionListItem,
  type SubmissionStatus
} from '@/api/types'
import ListState from '@/components/ListState.vue'
import PagerBar from '@/components/PagerBar.vue'
import StateTag from '@/components/StateTag.vue'
import VerdictBadge from '@/components/VerdictBadge.vue'
import { usePagedList } from '@/composables/usePagedList'
import { formatDateTime } from '@/utils/format'

const context = ref<'' | 'PRACTICE' | 'EXAM'>('')
const status = ref<'' | SubmissionStatus>('')

const { page, size, total, rows, loading, error, load, setPage, resetAndLoad } =
  usePagedList<SubmissionListItem>(
    (p, s) =>
      submissionApi.list({
        context: context.value,
        status: status.value,
        page: p,
        size: s
      }),
    { size: 20 }
  )

onMounted(() => void load())

watch([context, status], () => {
  void resetAndLoad()
})

const summary = computed(() => {
  const running = rows.value.filter((r) => r.status === 'RUNNING' || r.status === 'QUEUED').length
  const ok = rows.value.filter((r) => r.verdict === 'AC').length
  return { running, ok }
})
</script>

<template>
  <div class="page">
    <div class="toolbar">
      <div class="tabs tabs--borderless">
        <button
          v-for="item in [
            { value: '', label: '全部提交' },
            { value: 'PRACTICE', label: '练习' },
            { value: 'EXAM', label: '考试' }
          ]"
          :key="item.value"
          class="tab"
          :class="{ 'tab--active': context === item.value }"
          type="button"
          @click="context = item.value as '' | 'PRACTICE' | 'EXAM'"
        >
          {{ item.label }}
        </button>
      </div>

      <span class="grow" />

      <span class="small muted mono">
        本页 AC <strong class="ac-num">{{ summary.ok }}</strong>
        <template v-if="summary.running > 0"> · 评测中 {{ summary.running }}</template>
      </span>

      <select v-model="status" class="select status-select" aria-label="按状态筛选">
        <option value="">全部状态</option>
        <option v-for="(label, key) in SUBMISSION_STATUS_LABEL" :key="key" :value="key">{{ label }}</option>
      </select>

      <button class="btn btn--sm" type="button" :disabled="loading" @click="load()">刷新</button>
    </div>

    <ListState
      :loading="loading"
      :error="error"
      :empty="rows.length === 0"
      error-title="提交列表加载失败"
      empty-title="还没有提交记录"
      empty-hint="前往题库选择题目并提交代码后，可在此查看实时评测状态与结果。"
      @retry="load()"
    >
      <template #empty-action>
        <RouterLink class="btn btn--sm btn--primary mt-8" to="/problems">去题库</RouterLink>
      </template>

      <div class="table-wrap mt-12">
        <table class="table table--qoj">
          <thead>
            <tr>
              <th class="col-w-84 text-center">#</th>
              <th>题目</th>
              <th class="col-w-180">来源</th>
              <th class="col-w-160">结果</th>
              <th class="col-w-110 text-center">语言</th>
              <th class="col-w-160 text-center">提交时间</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id">
              <td class="mono small text-center nowrap">
                <RouterLink class="table-link" :to="{ name: 'submission-detail', params: { id: row.id } }">
                  #{{ row.id }}
                </RouterLink>
              </td>
              <td>
                <RouterLink class="table-link" :to="`/problems/${row.problemId}`">
                  {{ row.problemTitle }}
                </RouterLink>
              </td>
              <td class="small">
                <span v-if="row.examTitle" class="exam-src">{{ row.examTitle }}</span>
                <span v-else class="muted">{{ row.contextType === 'VALIDATION' ? '题目校验' : '公开练习' }}</span>
              </td>
              <td>
                <RouterLink
                  class="verdict-link"
                  :to="{ name: 'submission-detail', params: { id: row.id } }"
                >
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
      <PagerBar :page="page" :size="size" :total="total" :disabled="loading" @change="setPage" />
    </ListState>
  </div>
</template>

<style scoped>
.ac-num {
  color: var(--ac);
}

.status-select {
  width: 126px;
  height: 30px;
  font-size: 12.5px;
}

.exam-src {
  color: var(--ink-soft);
}

.verdict-link {
  text-decoration: none;
}

.verdict-link:hover {
  text-decoration: underline;
}
</style>
