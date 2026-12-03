<script setup lang="ts">
import { ref, watch } from 'vue'
import { teacherApi } from '@/api/client'
import { describeError } from '@/api/http'
import StateTag from '@/components/StateTag.vue'
import type { CaseMeta, ProblemVersionDraft } from '@/api/types'
import { formatBytes } from '@/utils/format'
import { toast } from '@/stores/toast'

const props = defineProps<{
  versionId: string
  cases: CaseMeta[]
  editable: boolean
}>()

const emit = defineEmits<{ updated: [draft: ProblemVersionDraft] }>()

const caseForm = ref({
  ordinal: 1,
  isSample: false,
  input: '',
  expected: ''
})

watch(
  () => props.cases,
  (list) => {
    const nextOrdinal = Math.min(10, (list.reduce((max, c) => Math.max(max, c.ordinal), 0) || 0) + 1)
    caseForm.value.ordinal = nextOrdinal
  },
  { immediate: true }
)

function editCase(ordinal: number) {
  caseForm.value.ordinal = ordinal
  const target = props.cases.find((c) => c.ordinal === ordinal)
  caseForm.value.isSample = target?.isSample ?? false
  caseForm.value.input = ''
  caseForm.value.expected = ''
  toast.info('已选中测试点', `序号 #${ordinal}，重新填写内容即可覆盖`)
}

async function saveCase() {
  if (!caseForm.value.input && !caseForm.value.expected) {
    toast.warn('请至少填写输入或答案内容')
    return
  }
  try {
    await teacherApi.uploadCase(props.versionId, {
      ordinal: caseForm.value.ordinal,
      isSample: caseForm.value.isSample,
      kind: 'input',
      content: caseForm.value.input
    })
    const value = await teacherApi.uploadCase(props.versionId, {
      ordinal: caseForm.value.ordinal,
      isSample: caseForm.value.isSample,
      kind: 'expected',
      content: caseForm.value.expected
    })
    emit('updated', value)
    caseForm.value.input = ''
    caseForm.value.expected = ''
    caseForm.value.ordinal = Math.min(10, caseForm.value.ordinal + 1)
    toast.success(`测试点 #${value.cases.length} 已保存`)
  } catch (e) {
    toast.error('测试点保存失败', describeError(e))
  }
}
</script>

<template>
  <div class="card">
    <div class="card__head">
      <span class="card__title">测试点</span>
      <span class="small muted">至少 1 个公开样例 + 1 个隐藏点</span>
    </div>
    <div class="card__body">
      <div v-if="cases.length === 0" class="alert alert--warn">
        <span class="alert__icon">!</span>
        <span>还没有测试点，无法发起校验。</span>
      </div>
      <div v-else class="table-wrap">
        <table class="table table--qoj table--compact">
          <thead>
            <tr>
              <th class="col-w-60 text-center">序号</th>
              <th class="col-w-90 text-center">类型</th>
              <th class="text-center">输入</th>
              <th class="text-center">答案</th>
              <th class="col-w-68 text-center">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in cases" :key="item.id">
              <td class="mono text-center">#{{ item.ordinal }}</td>
              <td class="text-center">
                <StateTag kind="sample" :value="item.isSample ? 'SAMPLE' : 'HIDDEN'" />
              </td>
              <td class="mono small text-center">{{ formatBytes(item.inputBytes) }}</td>
              <td class="mono small text-center">{{ formatBytes(item.expectedBytes) }}</td>
              <td class="text-center">
                <button
                  class="btn btn--sm btn--ghost"
                  type="button"
                  :disabled="!editable"
                  @click="editCase(item.ordinal)"
                >
                  编辑
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="case-form mt-12">
        <div class="row gap-8">
          <label class="field col-w-110">
            <span class="field__label">序号</span>
            <input
              v-model.number="caseForm.ordinal"
              class="input"
              type="number"
              min="1"
              max="10"
              :disabled="!editable"
            />
          </label>
          <label class="checkbox mt-20">
            <input v-model="caseForm.isSample" type="checkbox" :disabled="!editable" />
            公开样例
          </label>
        </div>
        <label class="field mt-8">
          <span class="field__label">输入</span>
          <textarea v-model="caseForm.input" class="textarea textarea--code" rows="3" :readonly="!editable" />
        </label>
        <label class="field mt-8">
          <span class="field__label">期望输出</span>
          <textarea v-model="caseForm.expected" class="textarea textarea--code" rows="3" :readonly="!editable" />
        </label>
        <button class="btn btn--block mt-12" type="button" :disabled="!editable" @click="saveCase">
          保存测试点
        </button>
        <p class="field__hint mt-8">
          单文件保存：服务端校验大小与哈希后按内容摘要存为只读对象；文件路径由服务端生成。
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.textarea--code {
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.6;
}

.case-form {
  border-top: 1px dashed var(--border-strong);
  padding-top: 12px;
}
</style>
