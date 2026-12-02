<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { submissionApi } from '@/api/client'
import { describeError } from '@/api/http'
import type { SubmissionListItem, SubmissionStatus } from '@/api/types'
import { SUBMISSION_STATUS_LABEL } from '@/api/types'
import VerdictBadge from '@/components/VerdictBadge.vue'
import StatusPill from '@/components/StatusPill.vue'
import EmptyState from '@/components/EmptyState.vue'
import PagerBar from '@/components/PagerBar.vue'
import { formatDateTime } from '@/utils/format'

const router = useRouter()

const context = ref<'' | 'PRACTICE' | 'EXAM'>('')
const status = ref<'' | SubmissionStatus>('')
const page = ref(1)
const size = 20
const total = ref(0)
const rows = ref<SubmissionListItem[]>([])
const loading = ref(true)
const error = ref('')

async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await submissionApi.list({
      context: context.value,
      status: status.value,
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
watch([context, status], () => {
  page.value = 1
  void load()
})
watch(page, () => void load())

const summary = computed(() => {
  const running = rows.value.filter((r) => r.status === 'RUNNING' || r.status === 'QUEUED').length
  const ok = rows.value.filter((r) => r.verdict === 'AC').length
  return { running, ok }
})

function openDetail(row: SubmissionListItem) {
  router.push({ name: 'submission-detail', params: { id: row.id } })
}
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div class="row gap-12">
        <h1>提交记录</h1>
        <span class="badge badge--ac mono">本页 AC {{ summary.ok }}</span>
        <span v-if="summary.running > 0" class="badge badge--brand mono">评测中 {{ summary.running }}</span>
      </div>
      <button class="btn btn--sm" type="button" :disabled="loading" @click="load">刷新</button>
    </header>

    <div class="card">
      <div class="toolbar">
        <div class="tabs sub-tabs">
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

        <select v-model="status" class="select status-select" aria-label="按状态筛选">
          <option value="">全部状态</option>
          <option v-for="(label, key) in SUBMISSION_STATUS_LABEL" :key="key" :value="key">{{ label }}</option>
        </select>
      </div>

      <div v-if="loading" class="skeleton-wrap">
        <span v-for="n in 6" :key="n" class="skeleton" style="width: 100%" />
      </div>

      <div v-else-if="error" class="card__body">
        <div class="alert alert--danger">
          <span class="alert__icon">!</span>
          <div class="stack stack--sm">
            <strong>提交列表加载失败</strong>
            <span>{{ error }}</span>
            <button class="btn btn--sm" type="button" @click="load">重试</button>
          </div>
        </div>
      </div>

      <EmptyState
        v-else-if="rows.length === 0"
        title="还没有提交记录"
        hint="前往题库选择题目并提交代码后，可在此查看实时评测状态与结果。"
      >
        <RouterLink class="btn btn--sm btn--primary mt-8" to="/problems">去题库</RouterLink>
      </EmptyState>

      <template v-else>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th style="width: 90px">#</th>
                <th>题目</th>
                <th style="width: 190px">来源</th>
                <th style="width: 112px">状态</th>
                <th style="width: 168px">判定结果</th>
                <th style="width: 168px">提交时间</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.id" class="clickable" @click="openDetail(row)">
                <td class="mono muted">#{{ row.id }}</td>
                <td>
                  <span class="title-link">{{ row.problemTitle }}</span>
                </td>
                <td>
                  <span v-if="row.examTitle" class="badge badge--accent">{{ row.examTitle }}</span>
                  <span v-else class="badge badge--neutral">
                    {{ row.contextType === 'VALIDATION' ? '题目校验' : '公开练习' }}
                  </span>
                </td>
                <td><StatusPill kind="submission" :value="row.status" /></td>
                <td>
                  <VerdictBadge :verdict="row.verdict" size="sm" :placeholder="SUBMISSION_STATUS_LABEL[row.status]" />
                </td>
                <td class="mono small muted nowrap">{{ formatDateTime(row.acceptedAt) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <PagerBar :page="page" :size="size" :total="total" :disabled="loading" @change="page = $event" />
      </template>
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 14px;
  background: var(--surface-sunken);
  border-bottom: 1px solid var(--border);
  border-radius: var(--radius) var(--radius) 0 0;
  flex-wrap: wrap;
}

.sub-tabs {
  border-bottom: none;
}

.status-select {
  max-width: 148px;
  height: 28px;
  margin: 6px 0;
  font-size: 12.5px;
}

.clickable {
  cursor: pointer;
}

.title-link {
  font-weight: 600;
  color: var(--brand-strong);
}

.clickable:hover .title-link {
  color: var(--brand);
  text-decoration: underline;
}

.skeleton-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px 14px;
}
</style>
