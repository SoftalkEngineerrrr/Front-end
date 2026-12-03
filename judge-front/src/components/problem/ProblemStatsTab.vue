<script setup lang="ts">
import { computed } from 'vue'
import {
  LANGUAGE_LABEL,
  VERDICT_LABEL,
  type Language,
  type SubmissionListItem,
  type Verdict
} from '@/api/types'
import ListState from '@/components/ListState.vue'
import StateTag from '@/components/StateTag.vue'
import VerdictBadge from '@/components/VerdictBadge.vue'

const props = defineProps<{
  submissions: SubmissionListItem[]
  loading: boolean
  error: string
}>()

const emit = defineEmits<{ retry: [] }>()

const stats = computed(() => {
  const list = props.submissions
  const total = list.length
  const acCount = list.filter((s) => s.verdict === 'AC').length
  const rate = total > 0 ? Math.round((acCount / total) * 100) : 0
  const latest = list[0] ?? null

  const verdictMap = new Map<Verdict, number>()
  const langMap = new Map<Language, number>()
  for (const item of list) {
    if (item.verdict) verdictMap.set(item.verdict, (verdictMap.get(item.verdict) ?? 0) + 1)
    langMap.set(item.language, (langMap.get(item.language) ?? 0) + 1)
  }

  const verdicts = [...verdictMap.entries()]
    .map(([verdict, count]) => ({
      verdict,
      label: VERDICT_LABEL[verdict],
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0
    }))
    .sort((a, b) => b.count - a.count)

  const languages = [...langMap.entries()]
    .map(([lang, count]) => ({
      lang,
      label: LANGUAGE_LABEL[lang],
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0
    }))
    .sort((a, b) => b.count - a.count)

  return { total, acCount, rate, latest, verdicts, languages }
})
</script>

<template>
  <div class="stack">
    <div class="alert alert--info">
      <span class="alert__icon">i</span>
      <span>
        当前展示你本人对本题的提交统计；全站通过数、提交总数与排行统计待后续后端统计接口（<code>GET /problems/{id}/statistics</code>）接入后开放。
      </span>
    </div>

    <ListState
      :loading="loading"
      :error="error"
      :empty="stats.total === 0"
      error-title="个人统计加载失败"
      empty-title="暂无个人提交统计"
      empty-hint="提交本题后，这里会自动统计你的通过率、判定分布与语言使用情况。"
      @retry="emit('retry')"
    >
      <div class="grid-4">
        <div class="stat">
          <span class="stat__label">我的提交</span>
          <span class="stat__value">{{ stats.total }}</span>
        </div>
        <div class="stat">
          <span class="stat__label">通过次数（AC）</span>
          <span class="stat__value ac-value">{{ stats.acCount }}</span>
        </div>
        <div class="stat">
          <span class="stat__label">个人通过率</span>
          <span class="stat__value">{{ stats.rate }}%</span>
        </div>
        <div class="stat">
          <span class="stat__label">最近判定</span>
          <div class="mt-8">
            <VerdictBadge v-if="stats.latest?.verdict" :verdict="stats.latest.verdict" size="sm" />
            <StateTag v-else-if="stats.latest" kind="submission" :value="stats.latest.status" />
            <span v-else class="muted">—</span>
          </div>
        </div>
      </div>

      <div class="grid-2 mt-12">
        <div>
          <h3 class="section-heading">判定分布</h3>
          <div class="table-wrap">
            <table class="table table--qoj table--compact">
              <thead>
                <tr>
                  <th>判定</th>
                  <th class="col-w-76 text-center">次数</th>
                  <th class="col-w-76 text-center">占比</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in stats.verdicts" :key="item.verdict">
                  <td><VerdictBadge :verdict="item.verdict" size="sm" /></td>
                  <td class="num text-center">{{ item.count }}</td>
                  <td class="num text-center">{{ item.percent }}%</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h3 class="section-heading">语言分布</h3>
          <div class="table-wrap">
            <table class="table table--qoj table--compact">
              <thead>
                <tr>
                  <th>语言</th>
                  <th class="col-w-76 text-center">次数</th>
                  <th class="col-w-76 text-center">占比</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in stats.languages" :key="item.lang">
                  <td class="mono small">{{ item.label }}</td>
                  <td class="num text-center">{{ item.count }}</td>
                  <td class="num text-center">{{ item.percent }}%</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </ListState>
  </div>
</template>

<style scoped>
.ac-value {
  color: var(--ac);
}
</style>
