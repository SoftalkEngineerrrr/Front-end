<script setup lang="ts">
/**
 * 评测运维：查看任务队列状态、人工恢复 FAILED 提交、查看审计。
 *
 * 操作约束（§6.1、UC-11、BR-09）：
 * - 只有 FAILED 允许人工恢复，且必须填写原因；
 * - 已 CLOSED 的考试拒绝恢复（本期发布后不再改分）；
 * - 恢复会创建新的执行尝试并写入审计，不修改历史尝试。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { adminApi } from '@/api/client'
import { ApiError, describeError } from '@/api/http'
import ListState from '@/components/ListState.vue'
import PagerBar from '@/components/PagerBar.vue'
import StateTag from '@/components/StateTag.vue'
import VerdictBadge from '@/components/VerdictBadge.vue'
import { usePagedList } from '@/composables/usePagedList'
import { usePolling } from '@/composables/usePolling'
import { PHASE_LABEL, type AuditEntry, type JudgeTaskRow } from '@/api/types'
import { formatDateTime, formatRelative } from '@/utils/format'
import { uuid } from '@/utils/id'
import { toast } from '@/stores/toast'

const AUTO_REFRESH_INTERVAL_MS = 5000

const audit = ref<AuditEntry[]>([])
const statusFilter = ref('')
const autoRefresh = ref(true)

const recovering = ref<JudgeTaskRow | null>(null)
const reason = ref('')
const submitting = ref(false)
let recoverKey: string | null = null

const statusOptions = [
  { value: '', label: '全部任务' },
  { value: 'QUEUED', label: '排队中' },
  { value: 'RUNNING', label: '评测中' },
  { value: 'RETRY_WAIT', label: '等待重试' },
  { value: 'FAILED', label: '系统故障' },
  { value: 'FINISHED', label: '已出结果' }
]

const { page, size, total, rows, loading, error, load: loadTasks, setPage, resetAndLoad } =
  usePagedList<JudgeTaskRow>(
    (p, s) => adminApi.tasks({ status: statusFilter.value, page: p, size: s }),
    { size: 50 }
  )

async function load(silent = false) {
  await Promise.all([
    loadTasks(silent),
    adminApi
      .audit({ page: 1, size: 8 })
      .then((res) => {
        audit.value = res.items
      })
      .catch(() => {
        if (!silent) audit.value = []
      })
  ])
}

const poller = usePolling({
  fetcher: async () => {
    if (!recovering.value) await load(true)
    return true
  },
  shouldContinue: () => autoRefresh.value,
  minDelayMs: AUTO_REFRESH_INTERVAL_MS,
  maxDelayMs: AUTO_REFRESH_INTERVAL_MS
})

watch(autoRefresh, (enabled) => {
  if (enabled) poller.start(false)
  else poller.stop()
})

onMounted(() => {
  void load()
  if (autoRefresh.value) poller.start(false)
})

const stats = computed(() => ({
  total: rows.value.length,
  failed: rows.value.filter((r) => r.status === 'FAILED').length,
  running: rows.value.filter((r) => r.status === 'RUNNING').length,
  queued: rows.value.filter((r) => r.status === 'QUEUED').length
}))

function openRecover(row: JudgeTaskRow) {
  recovering.value = row
  reason.value = ''
  recoverKey = uuid()
}

async function submitRecover() {
  if (!recovering.value) return
  if (!reason.value.trim()) {
    toast.warn('人工恢复必须填写原因')
    return
  }
  submitting.value = true
  try {
    await adminApi.recover(recovering.value.submissionId, reason.value.trim(), recoverKey ?? uuid())
    toast.success('已创建新的执行尝试', '原因与操作者已写入审计日志')
    recovering.value = null
    recoverKey = null
    await load()
  } catch (e) {
    const err = e as ApiError
    if (err instanceof ApiError && err.status === 409) {
      toast.error('恢复被拒绝', err.message)
      recoverKey = null
    } else {
      toast.error('恢复失败', describeError(e))
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div class="page-head__main">
        <h1>评测运维</h1>
        <p class="page-head__sub">
          查看排队、执行与基础设施失败；只有 FAILED 允许人工恢复。恢复不修改历史尝试，也不会改变已关闭考试的成绩。
        </p>
      </div>
      <div class="btn-row">
        <label class="checkbox">
          <input v-model="autoRefresh" type="checkbox" />
          每 5 秒自动刷新
        </label>
        <button class="btn btn--sm" type="button" :disabled="loading" @click="load()">刷新</button>
      </div>
    </header>

    <div class="grid-4">
      <div class="stat">
        <span class="stat__label">本页任务</span>
        <span class="stat__value">{{ stats.total }}</span>
      </div>
      <div class="stat">
        <span class="stat__label">排队</span>
        <span class="stat__value">{{ stats.queued }}</span>
      </div>
      <div class="stat">
        <span class="stat__label">执行中</span>
        <span class="stat__value">{{ stats.running }}</span>
      </div>
      <div class="stat">
        <span class="stat__label">系统故障</span>
        <span class="stat__value" :class="{ 'text-danger': stats.failed > 0 }">{{ stats.failed }}</span>
      </div>
    </div>

    <section class="mt-20">
      <div class="row row--between mb-8">
        <h2 class="section-heading mb-0">评测任务</h2>
        <select v-model="statusFilter" class="select max-w-160" aria-label="按任务状态筛选" @change="resetAndLoad()">
          <option v-for="option in statusOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </div>

      <ListState
        :loading="loading"
        :error="error"
        :empty="rows.length === 0"
        error-title="任务列表加载失败"
        empty-title="当前没有匹配的任务"
        empty-hint="所有正式提交都已进入终态。可以把筛选切换到「系统故障」检查历史故障。"
        @retry="load()"
      >
        <div class="table-wrap">
          <table class="table table--qoj table--compact">
            <thead>
              <tr>
                <th class="col-w-96 text-center">提交</th>
                <th>题目 / 上下文</th>
                <th class="col-w-96 text-center">状态</th>
                <th class="col-w-96 text-center">阶段</th>
                <th class="col-w-68 text-center">尝试</th>
                <th class="col-w-110">工作进程</th>
                <th class="col-w-140">租约截止</th>
                <th class="col-w-140">判定 / 故障</th>
                <th class="col-w-76 text-center">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.submissionId">
                <td class="text-center nowrap">
                  <RouterLink
                    class="mono table-link"
                    :to="{ name: 'submission-detail', params: { id: row.submissionId } }"
                  >
                    #{{ row.submissionId }}
                  </RouterLink>
                  <div class="small faint">{{ formatRelative(row.acceptedAt) }}</div>
                </td>
                <td>
                  <div class="small">{{ row.problemTitle }}</div>
                  <div class="small faint">{{ row.contextType }}</div>
                </td>
                <td class="text-center"><StateTag kind="submission" :value="row.status" /></td>
                <td class="small text-center">{{ row.phase ? PHASE_LABEL[row.phase] : '—' }}</td>
                <td class="num text-center">{{ row.attemptNo }}</td>
                <td class="mono small">{{ row.workerId ?? '—' }}</td>
                <td class="mono small muted nowrap">{{ formatDateTime(row.leaseUntil) }}</td>
                <td>
                  <VerdictBadge v-if="row.verdict" :verdict="row.verdict" size="sm" />
                  <span v-else-if="row.infraErrorCode" class="mono small">{{ row.infraErrorCode }}</span>
                  <span v-else class="faint">—</span>
                </td>
                <td class="text-center">
                  <button
                    v-if="row.status === 'FAILED'"
                    class="btn btn--sm"
                    type="button"
                    @click="openRecover(row)"
                  >
                    恢复
                  </button>
                  <span v-else class="faint small">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <PagerBar :page="page" :size="size" :total="total" :disabled="loading" @change="setPage" />
      </ListState>
    </section>

    <div v-if="recovering" class="card mt-16 recover">
      <div class="card__head">
        <span class="card__title">人工恢复 #{{ recovering.submissionId }}</span>
        <button class="btn btn--ghost btn--sm" type="button" @click="recovering = null">取消</button>
      </div>
      <div class="card__body stack">
        <div class="alert alert--warn">
          <span class="alert__icon">!</span>
          <span>
            恢复会为同一逻辑提交创建新的执行尝试（attempt_no 递增），旧尝试保留为证据；
            幂等键保证重复点击不会创建第二个尝试。
          </span>
        </div>
        <label class="field">
          <span class="field__label">恢复原因（必填，会写入审计）</span>
          <textarea v-model="reason" class="textarea" rows="3" placeholder="例如：sandbox 启动失败，已重启监督进程" />
        </label>
        <div class="btn-row">
          <button class="btn btn--primary" type="button" :disabled="submitting" @click="submitRecover">
            <span v-if="submitting" class="spinner" aria-hidden="true" />
            确认恢复
          </button>
          <span class="small muted">已关闭（CLOSED）的考试提交会被拒绝恢复</span>
        </div>
      </div>
    </div>

    <section class="mt-20">
      <div class="row row--between mb-8">
        <h2 class="section-heading mb-0">最近审计</h2>
        <span class="small muted">敏感操作记录操作者、时间与对象</span>
      </div>
      <div v-if="audit.length === 0" class="card">
        <div class="card__body">
          <p class="small muted">暂无审计记录。</p>
        </div>
      </div>
      <div v-else class="table-wrap">
        <table class="table table--qoj table--compact">
          <thead>
            <tr>
              <th class="col-w-160">时间</th>
              <th class="col-w-100">操作者</th>
              <th class="col-w-150">动作</th>
              <th class="col-w-130">目标</th>
              <th>详情</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="entry in audit" :key="entry.id">
              <td class="mono small muted nowrap">{{ formatDateTime(entry.createdAt) }}</td>
              <td class="small strong nowrap">{{ entry.actorName }}</td>
              <td><span class="badge badge--neutral">{{ entry.action }}</span></td>
              <td class="mono small muted nowrap">{{ entry.targetType }} #{{ entry.targetId }}</td>
              <td class="small muted">{{ entry.detail }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.recover {
  border-color: var(--ce);
  box-shadow: 0 0 0 3px var(--ce-soft);
}
</style>
