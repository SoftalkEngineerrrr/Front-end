<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { teacherApi } from '@/api/client'
import { describeError } from '@/api/http'
import ListState from '@/components/ListState.vue'
import PagerBar from '@/components/PagerBar.vue'
import StateTag from '@/components/StateTag.vue'
import { usePagedList } from '@/composables/usePagedList'
import { formatRelative } from '@/utils/format'
import { toast } from '@/stores/toast'
import type { PaperSummary } from '@/api/types'

const router = useRouter()
const creating = ref(false)
const showForm = ref(false)
const title = ref('')

const { page, size, total, rows, loading, error, load, setPage } = usePagedList<PaperSummary>(
  (p, s) => teacherApi.papers({ page: p, size: s }),
  { size: 20 }
)

onMounted(() => void load())

async function createPaper() {
  if (!title.value.trim()) {
    toast.warn('请填写试卷名称')
    return
  }
  creating.value = true
  try {
    const paper = await teacherApi.createPaper({ title: title.value.trim() })
    toast.success('已创建试卷草稿')
    await router.push({ name: 'teacher-paper', params: { id: paper.id } })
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
        <h1>试卷管理</h1>
        <p class="page-head__sub">
          试卷由固定的题目版本与分值组成。发布考试时试卷被封存；封存后需要修改，只能复制为新试卷。
        </p>
      </div>
      <div class="btn-row">
        <button class="btn btn--sm" type="button" :disabled="loading" @click="load()">刷新</button>
        <button class="btn btn--primary" type="button" @click="showForm = !showForm">
          {{ showForm ? '收起' : '新建试卷' }}
        </button>
      </div>
    </header>

    <div v-if="showForm" class="card mb-16">
      <div class="card__head">
        <span class="card__title">新建试卷</span>
      </div>
      <div class="card__body">
        <div class="row gap-8">
          <input v-model="title" class="input max-w-420" placeholder="例如：第二次编程考试试卷（A 卷）" />
          <button class="btn btn--primary" type="button" :disabled="creating" @click="createPaper">
            <span v-if="creating" class="spinner" aria-hidden="true" />
            创建并编辑
          </button>
        </div>
      </div>
    </div>

    <ListState
      :loading="loading"
      :error="error"
      :empty="rows.length === 0"
      error-title="试卷列表加载失败"
      empty-title="还没有试卷"
      empty-hint="先创建试卷，再从 READY 的题目版本中挑选题目并设置分值。"
      @retry="load()"
    >
      <div class="table-wrap">
        <table class="table table--qoj">
          <thead>
            <tr>
              <th class="col-w-76 text-center">#</th>
              <th>试卷名称</th>
              <th class="col-w-96 text-center">状态</th>
              <th class="col-w-90 text-center">题目数</th>
              <th class="col-w-90 text-center">revision</th>
              <th class="col-w-120">更新时间</th>
              <th class="col-w-96 text-center">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id">
              <td class="mono small muted nowrap text-center">#{{ row.id }}</td>
              <td>
                <RouterLink class="table-link" :to="{ name: 'teacher-paper', params: { id: row.id } }">
                  {{ row.title }}
                </RouterLink>
              </td>
              <td class="text-center">
                <StateTag kind="paper" :value="row.status" />
              </td>
              <td class="num text-center">{{ row.itemCount }}</td>
              <td class="mono small text-center">{{ row.revision }}</td>
              <td class="small muted nowrap">{{ formatRelative(row.updatedAt) }}</td>
              <td class="text-center">
                <RouterLink class="btn btn--sm" :to="{ name: 'teacher-paper', params: { id: row.id } }">
                  打开
                </RouterLink>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PagerBar :page="page" :size="size" :total="total" :disabled="loading" @change="setPage" />
    </ListState>
  </div>
</template>
