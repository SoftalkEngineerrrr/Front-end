<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { examApi } from '@/api/client'
import { describeError } from '@/api/http'
import { EXAM_STATE_LABEL, type ExamState, type ExamSummary } from '@/api/types'
import EmptyState from '@/components/EmptyState.vue'
import { formatDateTime } from '@/utils/format'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()

const exams = ref<ExamSummary[]>([])
const loading = ref(true)
const error = ref('')
const filter = ref<'' | 'active' | 'upcoming' | 'ended'>('')

async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await examApi.list({ page: 1, size: 50 })
    exams.value = result.items
  } catch (e) {
    error.value = describeError(e)
    exams.value = []
  } finally {
    loading.value = false
  }
}

onMounted(load)

const counts = computed(() => {
  let active = 0
  let upcoming = 0
  let ended = 0
  for (const exam of exams.value) {
    if (exam.state === 'RUNNING') active += 1
    else if (exam.state === 'SCHEDULED' || exam.state === 'DRAFT') upcoming += 1
    else ended += 1
  }
  return { all: exams.value.length, active, upcoming, ended }
})

const filteredRows = computed(() => {
  if (filter.value === 'active') return exams.value.filter((e) => e.state === 'RUNNING')
  if (filter.value === 'upcoming') return exams.value.filter((e) => e.state === 'SCHEDULED' || e.state === 'DRAFT')
  if (filter.value === 'ended') {
    return exams.value.filter((e) => e.state !== 'RUNNING' && e.state !== 'SCHEDULED' && e.state !== 'DRAFT')
  }
  return exams.value
})

function stateTone(state: ExamState) {
  if (state === 'RUNNING') return 'badge--accent'
  if (state === 'SCHEDULED') return 'badge--brand'
  if (state === 'GRADING') return 'badge--ce'
  return 'badge--neutral'
}

function openExam(exam: ExamSummary) {
  router.push({ name: 'exam-entry', params: { id: exam.id } })
}
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div class="row gap-12">
        <h1>考试</h1>
        <span class="small muted">仅展示本人名单内及负责的考试，开考与截止以服务端时间为准</span>
      </div>
      <button class="btn btn--sm" type="button" :disabled="loading" @click="load">刷新</button>
    </header>

    <div class="card">
      <div class="exam-bar">
        <div class="tabs exam-tabs">
          <button
            v-for="item in [
              { value: '', label: '全部', count: counts.all, hot: false },
              { value: 'active', label: '进行中', count: counts.active, hot: counts.active > 0 },
              { value: 'upcoming', label: '待开始', count: counts.upcoming, hot: false },
              { value: 'ended', label: '已结束', count: counts.ended, hot: false }
            ]"
            :key="item.value"
            class="tab exam-tab"
            :class="{ 'tab--active': filter === item.value }"
            type="button"
            @click="filter = item.value as '' | 'active' | 'upcoming' | 'ended'"
          >
            <span>{{ item.label }}</span>
            <span class="tab-count" :class="{ 'tab-count--hot': item.hot }">{{ item.count }}</span>
          </button>
        </div>
      </div>

      <div v-if="loading" class="stack" style="padding: 16px">
        <span v-for="n in 4" :key="n" class="skeleton" style="height: 22px" />
      </div>

      <div v-else-if="error" class="card__body">
        <div class="alert alert--danger">
          <span class="alert__icon">!</span>
          <div class="stack stack--sm">
            <strong>考试列表加载失败</strong>
            <span>{{ error }}</span>
            <button class="btn btn--sm" type="button" @click="load">重试</button>
          </div>
        </div>
      </div>

      <EmptyState
        v-else-if="filteredRows.length === 0"
        title="当前分类下没有考试"
        hint="教师发布考试后将出现在名单对应考生的列表中。"
      />

      <div v-else class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th style="width: 96px">状态</th>
              <th>考试名称 / 试卷</th>
              <th style="width: 280px">考试时间（UTC+8）</th>
              <th style="width: 100px">出题人</th>
              <th style="width: 84px">人数</th>
              <th style="width: 150px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="exam in filteredRows"
              :key="exam.id"
              class="exam-row"
              :class="{ 'exam-row--live': exam.state === 'RUNNING' }"
              @click="openExam(exam)"
            >
              <td>
                <span class="badge" :class="stateTone(exam.state)">
                  <span v-if="exam.state === 'RUNNING'" class="dot" aria-hidden="true" />
                  {{ EXAM_STATE_LABEL[exam.state] }}
                </span>
              </td>
              <td>
                <div class="exam-title">
                  <button class="title-link" type="button" @click.stop="openExam(exam)">
                    {{ exam.title }}
                  </button>
                  <span v-if="!exam.isMember && auth.isStudent" class="badge badge--neutral">不在名单</span>
                </div>
                <div class="small muted">{{ exam.paperTitle }}</div>
              </td>
              <td class="mono small muted nowrap">
                <div>{{ formatDateTime(exam.startAt) }}</div>
                <div class="faint">至 {{ formatDateTime(exam.endAt) }}</div>
              </td>
              <td class="small muted">{{ exam.ownerName }}</td>
              <td class="num small muted">{{ exam.memberCount ?? '—' }}</td>
              <td>
                <div class="btn-row" @click.stop>
                  <RouterLink
                    v-if="exam.state === 'CLOSED'"
                    class="btn btn--sm"
                    :to="{ name: 'my-grade', params: { id: exam.id } }"
                  >
                    成绩
                  </RouterLink>
                  <button
                    class="btn btn--sm"
                    :class="exam.state === 'RUNNING' ? 'btn--accent' : 'btn--primary'"
                    type="button"
                    @click="openExam(exam)"
                  >
                    {{ exam.state === 'RUNNING' ? '进入作答' : '查看' }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<style scoped>
.exam-bar {
  padding: 0 14px;
  background: var(--surface-sunken);
  border-bottom: 1px solid var(--border);
  border-radius: var(--radius) var(--radius) 0 0;
}

.exam-tabs {
  border-bottom: none;
}

.exam-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.tab-count {
  padding: 0 5px;
  height: 17px;
  line-height: 17px;
  border-radius: 3px;
  background: var(--bg-subtle);
  color: var(--ink-muted);
  font-family: var(--font-mono);
  font-size: 11px;
}

.tab-count--hot {
  background: var(--accent-soft);
  color: var(--accent-strong);
}

.exam-row {
  cursor: pointer;
}

.exam-row--live td:first-child {
  box-shadow: inset 3px 0 0 var(--accent);
}

.exam-title {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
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
</style>
