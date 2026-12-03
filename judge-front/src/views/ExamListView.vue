<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { examApi } from '@/api/client'
import { describeError } from '@/api/http'
import type { ExamSummary } from '@/api/types'
import ExamCountdown from '@/components/ExamCountdown.vue'
import ListState from '@/components/ListState.vue'
import StateTag from '@/components/StateTag.vue'
import { formatDateTime, formatSpan } from '@/utils/format'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const exams = ref<ExamSummary[]>([])
const loading = ref(true)
const error = ref('')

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

onMounted(() => void load())

const activeAndUpcoming = computed(() =>
  exams.value
    .filter((e) => e.state === 'RUNNING' || e.state === 'SCHEDULED' || e.state === 'DRAFT')
    .sort((a, b) => {
      if (a.state === 'RUNNING' && b.state !== 'RUNNING') return -1
      if (a.state !== 'RUNNING' && b.state === 'RUNNING') return 1
      return Date.parse(a.startAt) - Date.parse(b.startAt)
    })
)

const endedExams = computed(() =>
  exams.value
    .filter((e) => e.state !== 'RUNNING' && e.state !== 'SCHEDULED' && e.state !== 'DRAFT')
    .sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt))
)
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div class="page-head__main">
        <h1>考试</h1>
        <p class="page-head__sub">开考与截止一律以服务端时间为准；倒计时按服务端偏移校准。</p>
      </div>
      <div class="btn-row">
        <button class="btn btn--sm" type="button" :disabled="loading" @click="load">刷新</button>
      </div>
    </header>

    <ListState
      :loading="loading"
      :error="error"
      :empty="exams.length === 0"
      error-title="考试列表加载失败"
      empty-title="暂无考试"
      empty-hint="教师发布考试后将出现在名单对应考生的列表中。"
      @retry="load"
    >
      <section class="exam-section">
        <div class="row row--between mb-8">
          <h2 class="section-heading mb-0">进行中 / 即将开始</h2>
          <span class="small muted mono">{{ activeAndUpcoming.length }} 场</span>
        </div>

        <div v-if="activeAndUpcoming.length === 0" class="panel small muted">
          当前没有进行中或即将开始的考试。
        </div>

        <div v-else class="table-wrap">
          <table class="table table--qoj table--center">
            <thead>
              <tr>
                <th class="col-left">考试名称</th>
                <th class="col-w-160">开始时间</th>
                <th class="col-w-96">时长</th>
                <th class="col-w-150">状态</th>
                <th class="col-w-110">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="exam in activeAndUpcoming" :key="exam.id">
                <td class="col-left">
                  <div class="exam-title-cell">
                    <RouterLink class="table-link" :to="{ name: 'exam-entry', params: { id: exam.id } }">
                      {{ exam.title }}
                    </RouterLink>
                    <span v-if="!exam.isMember && auth.isStudent" class="small faint">（不在名单）</span>
                  </div>
                  <div class="small muted">{{ exam.paperTitle }}</div>
                </td>
                <td class="mono small muted nowrap">{{ formatDateTime(exam.startAt) }}</td>
                <td class="small muted nowrap">{{ formatSpan(exam.startAt, exam.endAt) }}</td>
                <td>
                  <div class="status-cell">
                    <StateTag kind="exam" :value="exam.state" />
                    <ExamCountdown
                      v-if="exam.state === 'RUNNING'"
                      prefix="剩余"
                      :target-iso="exam.endAt"
                    />
                    <ExamCountdown
                      v-else-if="exam.state === 'SCHEDULED'"
                      prefix="距开始"
                      :target-iso="exam.startAt"
                    />
                  </div>
                </td>
                <td>
                  <RouterLink
                    class="btn btn--sm"
                    :class="exam.state === 'RUNNING' ? 'btn--primary' : ''"
                    :to="{ name: 'exam-entry', params: { id: exam.id } }"
                  >
                    {{ exam.state === 'RUNNING' ? '进入作答' : '查看详情' }}
                  </RouterLink>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="exam-section mt-24">
        <div class="row row--between mb-8">
          <h2 class="section-heading mb-0">已结束</h2>
          <span class="small muted mono">{{ endedExams.length }} 场</span>
        </div>

        <div v-if="endedExams.length === 0" class="panel small muted">
          暂无已结束的考试。
        </div>

        <div v-else class="table-wrap">
          <table class="table table--qoj table--center">
            <thead>
              <tr>
                <th class="col-left">考试名称</th>
                <th class="col-w-160">开始时间</th>
                <th class="col-w-96">时长</th>
                <th class="col-w-110">状态</th>
                <th class="col-w-140">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="exam in endedExams" :key="exam.id">
                <td class="col-left">
                  <div class="exam-title-cell">
                    <RouterLink class="table-link" :to="{ name: 'exam-entry', params: { id: exam.id } }">
                      {{ exam.title }}
                    </RouterLink>
                  </div>
                  <div class="small muted">{{ exam.paperTitle }}</div>
                </td>
                <td class="mono small muted nowrap">{{ formatDateTime(exam.startAt) }}</td>
                <td class="small muted nowrap">{{ formatSpan(exam.startAt, exam.endAt) }}</td>
                <td>
                  <StateTag kind="exam" :value="exam.state" />
                </td>
                <td>
                  <div class="btn-row row--center">
                    <RouterLink
                      v-if="exam.state === 'CLOSED'"
                      class="btn btn--sm"
                      :to="{ name: 'my-grade', params: { id: exam.id } }"
                    >
                      成绩
                    </RouterLink>
                    <RouterLink class="btn btn--sm" :to="{ name: 'exam-entry', params: { id: exam.id } }">
                      详情
                    </RouterLink>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </ListState>
  </div>
</template>

<style scoped>
.exam-section {
  display: flex;
  flex-direction: column;
}

.exam-title-cell {
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
}

.status-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}

.row--center {
  justify-content: center;
}
</style>
