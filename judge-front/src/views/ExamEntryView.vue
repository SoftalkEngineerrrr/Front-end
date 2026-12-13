<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { examApi } from '@/api/client'
import { ApiError, describeError } from '@/api/http'
import StateTag from '@/components/StateTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { EXAM_STATE_LABEL, LANGUAGE_LABEL, type ExamDetail, type Language } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useCountdown } from '@/composables/useCountdown'
import { formatDateTime, formatDuration, formatScore, describeEnvironment } from '@/utils/format'
import { toast } from '@/stores/toast'

const route = useRoute()
const auth = useAuthStore()

const examId = computed(() => String(route.params.id))
const exam = ref<ExamDetail | null>(null)
const loading = ref(true)
const error = ref('')
const entering = ref(false)

const countdown = useCountdown(
  () => auth.serverNow(),
  () => exam.value?.endAt ?? null
)

const startCountdown = useCountdown(
  () => auth.serverNow(),
  () => exam.value?.startAt ?? null
)

const remainingText = computed(() =>
  countdown.remainingMs.value === null ? '—' : formatDuration(countdown.remainingMs.value)
)

/** 试卷允许的语言按界面名称显示，不直接暴露 CPP17 / PY3 这类内部代码。 */
const allowedLanguageLabels = computed(() =>
  (exam.value?.allowedLanguages ?? [])
    .map((code) => LANGUAGE_LABEL[code as Language] ?? code)
    .join(' / ')
)

const environment = computed(() => describeEnvironment(exam.value?.environmentDigest))

const startInText = computed(() =>
  startCountdown.remainingMs.value === null ? '—' : formatDuration(startCountdown.remainingMs.value)
)

const effectiveState = computed(() => {
  if (!exam.value) return null
  if (exam.value.state === 'SCHEDULED' && !startCountdown.expired.value) return 'SCHEDULED'
  if (exam.value.state === 'SCHEDULED' && startCountdown.expired.value) return 'RUNNING'
  if (exam.value.state === 'RUNNING' && countdown.expired.value) return 'GRADING'
  return exam.value.state
})

const canEnter = computed(
  () => Boolean(exam.value) && exam.value!.isMember && effectiveState.value === 'RUNNING'
)

const problems = computed(() => exam.value?.problems ?? [])

let loadSeq = 0

async function load() {
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const detail = await examApi.detail(examId.value)
    if (seq !== loadSeq) return
    exam.value = detail
    auth.syncServerTime(detail.serverTime)
  } catch (e) {
    if (seq !== loadSeq) return
    exam.value = null
    error.value = describeError(e)
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

watch(examId, () => void load())
watch(
  () => startCountdown.expired.value,
  (started) => {
    if (started && exam.value?.state === 'SCHEDULED') {
      void load()
    }
  }
)
onMounted(load)

async function enterExam() {
  if (!exam.value) return
  entering.value = true
  try {
    await examApi.enter(examId.value)
    toast.success('已进入考试', '若中途断线，重新进入会复用同一条考试记录')
    await load()
  } catch (e) {
    const err = e as ApiError
    if (err instanceof ApiError && err.status === 409) {
      toast.warn('暂时无法进入', err.message)
    } else {
      toast.error('进入考试失败', describeError(e))
    }
    await load()
  } finally {
    entering.value = false
  }
}
</script>

<template>
  <div class="page">
    <div class="crumb">
      <RouterLink class="btn btn--ghost btn--sm" to="/exams">← 返回考试列表</RouterLink>
    </div>

    <div v-if="loading" class="stack">
      <span class="skeleton sk-w-45 sk-h-24" />
      <span class="skeleton sk-h-120" />
      <span class="skeleton sk-h-200" />
    </div>

    <div v-else-if="error" class="alert alert--danger">
      <span class="alert__icon">!</span>
      <div class="stack stack--sm">
        <strong>无法打开这场考试</strong>
        <span>{{ error }}</span>
        <span class="small">不在名单内、未发布或已取消的考试，一律返回统一的不可见响应。</span>
        <div>
          <button class="btn btn--sm" type="button" @click="load">重试</button>
        </div>
      </div>
    </div>

    <template v-else-if="exam">
      <header class="exam-head card">
        <div class="exam-head__main">
          <div class="row gap-8">
            <h1>{{ exam.title }}</h1>
            <StateTag kind="exam" :value="effectiveState ?? exam.state" />
          </div>
          <p class="page-head__sub">
            {{ exam.paperTitle }} · 出题人 {{ exam.ownerName }} · 满分
            {{ formatScore(exam.maxScore) }}
          </p>
          <div class="exam-head__time mono small">
            {{ formatDateTime(exam.startAt) }} → {{ formatDateTime(exam.endAt) }}
          </div>
        </div>

        <div class="exam-head__clock" :class="{ 'exam-head__clock--danger': countdown.expired.value }">
          <span class="small muted">
            {{ effectiveState === 'SCHEDULED' ? '距开始' : effectiveState === 'RUNNING' ? '剩余时间' : '已截止' }}
          </span>
          <strong class="mono">
            {{ effectiveState === 'SCHEDULED' ? startInText : effectiveState === 'RUNNING' ? remainingText : '00:00' }}
          </strong>
          <span class="small muted">服务端时间校准</span>
        </div>
      </header>

      <div class="grid-2 mt-16">
        <div class="card">
          <div class="card__head">
            <span class="card__title">考试须知</span>
            <span class="chip">{{ allowedLanguageLabels }}</span>
          </div>
          <div class="card__body">
            <ul class="rules">
              <li>
                <strong>时间以服务器为准。</strong>
                只有后端资格校验时读取的数据库时间落在
                <code>[开始, 截止)</code> 内的提交才会被接受；前端倒计时仅用于提示。
              </li>
              <li>
                <strong>截止前已接受的提交仍会计分。</strong>
                接收与执行分离，截止后才跑完的评测结果依然归属本次考试。
              </li>
              <li>
                <strong>反馈只给判定类型。</strong>
                考试中不返回隐藏测试点数量、逐点耗时与通过点数量；总成绩待教师发布。
              </li>
              <li>
                <strong>不提供考试实时榜。</strong>
                学生不能查看他人成绩，教师只能查看自己所负责考试的考生提交。
              </li>
            </ul>
            <div class="alert alert--info mt-12">
              <span class="alert__icon">i</span>
              <span>
                运行环境 {{ environment.label }}（镜像 {{ environment.hash || '—' }}）
                在发布时固定，同一场考试使用同一编译环境与执行槽位规格。
              </span>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card__head">
            <span class="card__title">状态与操作</span>
          </div>
          <div class="card__body stack">
            <div v-if="!exam.isMember" class="alert alert--danger">
              <span class="alert__icon">!</span>
              <span>你不在本场考试的名单中，无法进入作答。</span>
            </div>

            <template v-else>
              <div v-if="effectiveState === 'SCHEDULED'" class="alert alert--warn">
                <span class="alert__icon">!</span>
                <span>考试尚未开始。开始前不返回题面，请到时间后刷新本页。</span>
              </div>

              <div v-else-if="effectiveState === 'RUNNING'" class="stack stack--sm">
                <div class="row row--between">
                  <span class="small muted">考试记录</span>
                  <span class="small">{{ exam.entered ? '已创建' : '尚未进入' }}</span>
                </div>
                <button
                  v-if="!exam.entered"
                  class="btn btn--primary btn--lg btn--block"
                  type="button"
                  :disabled="entering || !canEnter"
                  @click="enterExam"
                >
                  <span v-if="entering" class="spinner" aria-hidden="true" />
                  {{ entering ? '正在进入…' : '进入考试' }}
                </button>
                <RouterLink
                  v-else
                  class="btn btn--primary btn--lg btn--block"
                  :to="problems.length ? { name: 'exam-workbench', params: { id: exam.id, problemId: problems[0].problemId } } : { name: 'exams' }"
                >
                  继续作答
                </RouterLink>
                <p class="small muted">
                  断线或刷新后重新进入会复用同一条考试记录，不会重复创建。
                </p>
              </div>

              <div v-else-if="effectiveState === 'GRADING'" class="alert alert--info">
                <span class="alert__icon">i</span>
                <span>
                  考试已截止，正在等待截止前接受的提交全部完成。教师汇总并发布成绩后才能查看本人分数。
                </span>
              </div>

              <div v-else-if="effectiveState === 'CLOSED'" class="stack stack--sm">
                <div class="row row--between">
                  <span class="small muted">本人总分</span>
                  <strong>{{ exam.myScore === null ? '待发布' : formatScore(exam.myScore) }}</strong>
                </div>
                <RouterLink class="btn btn--primary btn--block" :to="{ name: 'my-grade', params: { id: exam.id } }">
                  查看本人成绩
                </RouterLink>
              </div>

              <div v-else class="alert alert--warn">
                <span class="alert__icon">!</span>
                <span>{{ EXAM_STATE_LABEL[effectiveState ?? exam.state] }}：当前不可作答。</span>
              </div>
            </template>
          </div>
        </div>
      </div>

      <section class="mt-20">
        <div class="row row--between mb-8">
          <h2 class="section-heading mb-0">试卷题目</h2>
          <span v-if="problems.length" class="small muted">共 {{ problems.length }} 题</span>
          <span v-else class="small muted">开始后显示</span>
        </div>

        <div v-if="problems.length === 0" class="card">
          <EmptyState
            :title="effectiveState === 'SCHEDULED' ? '题目在开始前不可见' : '暂无可显示的题目'"
            :hint="
              effectiveState === 'SCHEDULED'
                ? '这是有意为之：未开始的考试不泄露题面，避免提前作答。'
                : '如果考试正在进行而这里为空，请联系任课教师确认试卷配置。'
            "
          />
        </div>

        <div v-else class="table-wrap">
          <table class="table table--qoj">
            <thead>
              <tr>
                <th class="col-w-68 text-center">序号</th>
                <th>题目</th>
                <th class="col-w-84 text-center">难度</th>
                <th class="col-w-84 text-center">分值</th>
                <th class="col-w-84 text-center">已提交</th>
                <th class="col-w-110 text-center">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in problems" :key="item.problemId">
                <td class="mono text-center">{{ item.ordinal }}</td>
                <td>
                  <RouterLink
                    v-if="effectiveState === 'RUNNING' || effectiveState === 'CLOSED'"
                    class="table-link"
                    :to="{ name: 'exam-workbench', params: { id: examId, problemId: item.problemId } }"
                  >
                    {{ item.title }}
                  </RouterLink>
                  <span v-else class="strong">{{ item.title }}</span>
                  <span class="mono small faint"> · v{{ item.versionNo }}</span>
                </td>
                <td class="text-center">
                  <StateTag kind="difficulty" :value="item.difficulty" />
                </td>
                <td class="num text-center">{{ formatScore(item.fullScore) }}</td>
                <td class="num text-center">{{ item.submissionCount }}</td>
                <td class="text-center">
                  <RouterLink
                    v-if="effectiveState === 'RUNNING' || effectiveState === 'CLOSED'"
                    class="btn btn--sm"
                    :class="{ 'btn--primary': effectiveState === 'RUNNING' }"
                    :to="{ name: 'exam-workbench', params: { id: examId, problemId: item.problemId } }"
                  >
                    打开题目
                  </RouterLink>
                  <span v-else class="small faint">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.exam-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 18px;
  flex-wrap: wrap;
}

.exam-head__main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.exam-head__time {
  color: var(--ink-muted);
  margin-top: 2px;
}

.exam-head__clock {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  padding: 8px 14px;
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
  border: 1px solid var(--border-table);
  min-width: 164px;
}

.exam-head__clock strong {
  font-size: 24px;
  letter-spacing: 0.01em;
  color: var(--ink);
  line-height: 1.2;
}

.exam-head__clock--danger {
  background: var(--wa-soft);
  border-color: var(--wa-border);
}

.exam-head__clock--danger strong {
  color: var(--wa);
}

.rules {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  color: var(--ink-soft);
  line-height: 1.6;
}

.rules li::marker {
  color: var(--brand);
}
</style>
