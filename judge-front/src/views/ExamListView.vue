<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { examApi } from '@/api/client'
import { describeError } from '@/api/http'
import { EXAM_STATE_LABEL, type ExamSummary } from '@/api/types'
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

function openExam(exam: ExamSummary) {
  router.push({ name: 'exam-entry', params: { id: exam.id } })
}
</script>

<template>
  <div class="page">
    <div class="bar">
      <div class="tabs bar__tabs">
        <button
          v-for="item in [
            { value: '', label: '全部考试', count: counts.all },
            { value: 'active', label: '进行中', count: counts.active },
            { value: 'upcoming', label: '待开始', count: counts.upcoming },
            { value: 'ended', label: '已结束', count: counts.ended }
          ]"
          :key="item.value"
          class="tab exam-tab"
          :class="{ 'tab--active': filter === item.value }"
          type="button"
          @click="filter = item.value as '' | 'active' | 'upcoming' | 'ended'"
        >
          <span>{{ item.label }}</span>
          <span class="tab-num">{{ item.count }}</span>
        </button>
      </div>

      <span class="grow" />
      <span class="small faint">开考与截止以服务端时间为准</span>
      <button class="btn btn--sm" type="button" :disabled="loading" @click="load">刷新</button>
    </div>

    <div v-if="loading" class="stack mt-16">
      <span v-for="n in 4" :key="n" class="skeleton" style="height: 22px" />
    </div>

    <div v-else-if="error" class="alert alert--danger mt-12">
      <span class="alert__icon">!</span>
      <div class="stack stack--sm">
        <strong>考试列表加载失败</strong>
        <span>{{ error }}</span>
        <button class="btn btn--sm" type="button" @click="load">重试</button>
      </div>
    </div>

    <div v-else-if="filteredRows.length === 0" class="card mt-12">
      <EmptyState
        title="当前分类下没有考试"
        hint="教师发布考试后将出现在名单对应考生的列表中。"
      />
    </div>

    <div v-else class="table-wrap mt-12">
      <table class="table table--bordered">
        <thead>
          <tr>
            <th style="width: 84px">状态</th>
            <th>考试名称</th>
            <th style="width: 190px">绑定试卷</th>
            <th style="width: 240px">时间窗口（UTC+8）</th>
            <th style="width: 88px">出题人</th>
            <th style="width: 68px">人数</th>
            <th style="width: 136px">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="exam in filteredRows" :key="exam.id" class="exam-row" @click="openExam(exam)">
            <td>
              <span v-if="exam.state === 'RUNNING'" class="live-tag">进行中</span>
              <span v-else class="small" :class="exam.state === 'SCHEDULED' ? 'st-blue' : 'muted'">
                {{ EXAM_STATE_LABEL[exam.state] }}
              </span>
            </td>
            <td>
              <div class="row gap-8">
                <button class="title-link" type="button" @click.stop="openExam(exam)">
                  {{ exam.title }}
                </button>
                <span v-if="!exam.isMember && auth.isStudent" class="small faint">（不在名单）</span>
              </div>
            </td>
            <td class="small muted">{{ exam.paperTitle }}</td>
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
                  :class="exam.state === 'RUNNING' ? 'btn--accent' : ''"
                  type="button"
                  @click="openExam(exam)"
                >
                  {{ exam.state === 'RUNNING' ? '进入作答' : '详情' }}
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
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

.exam-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.tab-num {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--ink-faint);
}

.tab--active .tab-num {
  color: var(--brand);
}

.live-tag {
  display: inline-block;
  padding: 2px 6px;
  border-radius: 3px;
  background: var(--accent);
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.3;
}

.st-blue {
  color: var(--link);
  font-weight: 500;
}

.exam-row {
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
</style>
