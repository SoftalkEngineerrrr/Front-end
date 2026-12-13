<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { teacherApi } from '@/api/client'
import { describeError } from '@/api/http'
import ListState from '@/components/ListState.vue'
import PagerBar from '@/components/PagerBar.vue'
import StateTag from '@/components/StateTag.vue'
import { usePagedList } from '@/composables/usePagedList'
import { formatDateTime, fromLocalInput } from '@/utils/format'
import { toast } from '@/stores/toast'
import { MAX_EXAM_DURATION_MINUTES, type ExamSummary, type PaperSummary } from '@/api/types'

const router = useRouter()

const papers = ref<PaperSummary[]>([])
const showForm = ref(false)
const creating = ref(false)

const form = ref({
  title: '',
  paperId: '',
  startAt: '',
  endAt: ''
})

const { page, size, total, rows: exams, loading, error, load: loadExams, setPage } = usePagedList<ExamSummary>(
  (p, s) => teacherApi.exams({ page: p, size: s }),
  { size: 20 }
)

const scheduleError = computed(() => {
  if (!form.value.startAt || !form.value.endAt) return ''
  const startIso = fromLocalInput(form.value.startAt)
  const endIso = fromLocalInput(form.value.endAt)
  if (!startIso || !endIso) return '请输入合法的开始与结束时间'
  const start = Date.parse(startIso)
  const end = Date.parse(endIso)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '请输入合法的开始与结束时间'
  if (end <= start) return '结束时间必须晚于开始时间'
  const minutes = Math.round((end - start) / 60000)
  if (minutes > MAX_EXAM_DURATION_MINUTES) return '考试总时长不得超过 8 小时'
  return ''
})

const durationHint = computed(() => {
  if (scheduleError.value) return scheduleError.value
  if (!form.value.startAt || !form.value.endAt) return ''
  const start = Date.parse(fromLocalInput(form.value.startAt))
  const end = Date.parse(fromLocalInput(form.value.endAt))
  if (!Number.isFinite(start) || !Number.isFinite(end)) return ''
  return `时长 ${Math.round((end - start) / 60000)} 分钟`
})

async function loadAll() {
  await Promise.all([
    loadExams(),
    teacherApi
      .papers({ page: 1, size: 50 })
      .then((res) => {
        papers.value = res.items
      })
      .catch(() => {
        papers.value = []
      })
  ])
}

onMounted(() => void loadAll())

async function createExam() {
  if (!form.value.title.trim()) {
    toast.warn('请填写考试名称')
    return
  }
  if (!form.value.paperId) {
    toast.warn('请选择试卷')
    return
  }
  if (!form.value.startAt || !form.value.endAt) {
    toast.warn('请填写开始与结束时间')
    return
  }
  if (scheduleError.value) {
    toast.warn('时间配置不合法', scheduleError.value)
    return
  }
  creating.value = true
  try {
    const exam = await teacherApi.createExam({
      title: form.value.title.trim(),
      paperId: form.value.paperId,
      startAt: fromLocalInput(form.value.startAt),
      endAt: fromLocalInput(form.value.endAt)
    })
    toast.success('已创建考试草稿', '接下来配置考生名单，然后发布')
    await router.push({ name: 'teacher-exam', params: { id: exam.id } })
  } catch (e) {
    toast.error('创建失败', describeError(e))
  } finally {
    creating.value = false
  }
}
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div class="page-head__main">
        <h1>考试管理</h1>
        <p class="page-head__sub">
          发布考试会固定试卷、时间、环境与名单；发布后这些内容全部冻结，需要变更只能在开始前取消并重建。
        </p>
      </div>
      <div class="btn-row">
        <button class="btn btn--sm" type="button" :disabled="loading" @click="loadAll">刷新</button>
        <button class="btn btn--primary" type="button" @click="showForm = !showForm">
          {{ showForm ? '收起' : '新建考试' }}
        </button>
      </div>
    </header>

    <div v-if="showForm" class="card mb-16">
      <div class="card__head">
        <span class="card__title">新建考试草稿</span>
        <span class="small muted">可绑定草稿试卷或复用已封存（SEALED）试卷</span>
      </div>
      <div class="card__body">
        <div class="form-grid">
          <label class="field form-grid--full">
            <span class="field__label">考试名称</span>
            <input v-model="form.title" class="input" placeholder="例如：软件工程实验 · 第二次编程考试" maxlength="200" />
          </label>
          <label class="field form-grid--full">
            <span class="field__label">绑定试卷</span>
            <select v-model="form.paperId" class="select">
              <option value="">选择试卷…</option>
              <option v-for="paper in papers" :key="paper.id" :value="paper.id">
                #{{ paper.id }} {{ paper.title }}（{{ paper.itemCount }} 题 · {{ paper.status === 'SEALED' ? '已封存' : '草稿' }}）
              </option>
            </select>
            <span v-if="papers.length === 0" class="field__hint">没有可用试卷，请先在「试卷」页创建</span>
          </label>
          <label class="field">
            <span class="field__label">开始时间</span>
            <input v-model="form.startAt" class="input" type="datetime-local" />
          </label>
          <label class="field">
            <span class="field__label">结束时间</span>
            <input v-model="form.endAt" class="input" type="datetime-local" />
          </label>
        </div>
        <p class="field__hint mt-8">
          界面按本地时区输入，提交时转成 UTC；后端只使用数据库时间判断资格。
          <span v-if="durationHint" class="strong"> {{ durationHint }}</span>
        </p>
        <div class="btn-row mt-16">
          <button class="btn btn--primary" type="button" :disabled="creating" @click="createExam">
            <span v-if="creating" class="spinner" aria-hidden="true" />
            {{ creating ? '创建中…' : '创建并配置名单' }}
          </button>
          <button class="btn" type="button" @click="showForm = false">取消</button>
        </div>
      </div>
    </div>

    <ListState
      :loading="loading"
      :error="error"
      :empty="exams.length === 0"
      error-title="考试列表加载失败"
      empty-title="还没有考试"
      empty-hint="创建考试草稿 → 配置名单 → 发布。发布时会校验题目版本、分值、人数与时间范围。"
      @retry="loadAll"
    >
      <div class="table-wrap">
        <table class="table table--qoj">
          <thead>
            <tr>
              <th class="col-w-76 text-center">#</th>
              <th>考试名称</th>
              <th class="col-w-96 text-center">状态</th>
              <th class="col-w-76 text-center">名单</th>
              <th class="col-w-180">时间窗口（UTC+8）</th>
              <th class="col-w-140 text-center">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in exams" :key="row.id">
              <td class="mono small muted nowrap text-center">#{{ row.id }}</td>
              <td>
                <RouterLink class="table-link" :to="{ name: 'teacher-exam', params: { id: row.id } }">
                  {{ row.title }}
                </RouterLink>
                <div class="small muted">{{ row.paperTitle }}</div>
              </td>
              <td class="text-center">
                <StateTag kind="exam" :value="row.state" />
              </td>
              <td class="num text-center">{{ row.memberCount ?? '—' }}</td>
              <td class="mono small muted nowrap">
                <div>{{ formatDateTime(row.startAt) }}</div>
                <div class="faint">至 {{ formatDateTime(row.endAt) }}</div>
              </td>
              <td class="text-center">
                <div class="btn-row row--center">
                  <RouterLink class="btn btn--sm" :to="{ name: 'teacher-exam', params: { id: row.id } }">
                    配置
                  </RouterLink>
                  <RouterLink class="btn btn--sm" :to="{ name: 'teacher-grades', params: { id: row.id } }">
                    成绩
                  </RouterLink>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PagerBar :page="page" :size="size" :total="total" :disabled="loading" @change="setPage" />
    </ListState>
  </div>
</template>

<style scoped>
.row--center {
  justify-content: center;
}
</style>
