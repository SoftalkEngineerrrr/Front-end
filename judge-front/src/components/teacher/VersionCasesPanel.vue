<script setup lang="ts">
import { computed, ref, watch } from 'vue'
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

const saving = ref(false)
const caseForm = ref({
  ordinal: 1,
  isSample: false,
  input: '',
  expected: '',
  clearInput: false,
  clearExpected: false
})

const editingExisting = computed(() =>
  props.cases.some((c) => c.ordinal === Number(caseForm.value.ordinal))
)

watch(
  () => props.cases,
  (list) => {
    if (saving.value) return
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
  caseForm.value.clearInput = false
  caseForm.value.clearExpected = false
  toast.info('已选中测试点', `序号 #${ordinal}，仅填写需更新的一侧即可保留另一侧原内容`)
}

async function saveCase() {
  if (saving.value) return
  const ordinal = Number(caseForm.value.ordinal)
  if (!Number.isInteger(ordinal) || ordinal < 1 || ordinal > 10) {
    toast.warn('测试点序号必须为 1–10 的整数')
    return
  }

  const isUpdate = editingExisting.value
  const shouldUploadInput = !isUpdate || caseForm.value.input.length > 0 || caseForm.value.clearInput
  const shouldUploadExpected =
    !isUpdate || caseForm.value.expected.length > 0 || caseForm.value.clearExpected

  if (!shouldUploadInput && !shouldUploadExpected) {
    toast.warn('请填写要更新的输入或期望输出，或勾选显式清空')
    return
  }
  if (!isUpdate && !caseForm.value.input && !caseForm.value.expected) {
    toast.warn('请至少填写输入或答案内容')
    return
  }

  saving.value = true
  let uploadedInput = false
  try {
    let latest: ProblemVersionDraft | null = null
    if (shouldUploadInput) {
      latest = await teacherApi.uploadCase(props.versionId, {
        ordinal,
        isSample: caseForm.value.isSample,
        kind: 'input',
        content: caseForm.value.clearInput ? '' : caseForm.value.input
      })
      uploadedInput = true
      emit('updated', latest)
    }
    if (shouldUploadExpected) {
      latest = await teacherApi.uploadCase(props.versionId, {
        ordinal,
        isSample: caseForm.value.isSample,
        kind: 'expected',
        content: caseForm.value.clearExpected ? '' : caseForm.value.expected
      })
      emit('updated', latest)
    }
    caseForm.value.input = ''
    caseForm.value.expected = ''
    caseForm.value.clearInput = false
    caseForm.value.clearExpected = false
    if (!isUpdate) {
      caseForm.value.ordinal = Math.min(10, ordinal + 1)
    }
    toast.success(`测试点 #${ordinal} 已保存`)
  } catch (e) {
    if (uploadedInput && shouldUploadExpected) {
      toast.error(
        `测试点 #${ordinal} 输入已保存，但期望输出保存失败`,
        `${describeError(e)}（请直接重新保存期望输出）`
      )
      caseForm.value.input = ''
      caseForm.value.clearInput = false
    } else {
      toast.error('测试点保存失败', describeError(e))
    }
  } finally {
    saving.value = false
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
          <div class="row row--between">
            <span class="field__label">输入</span>
            <label v-if="editingExisting" class="checkbox small">
              <input v-model="caseForm.clearInput" type="checkbox" :disabled="!editable || saving" />
              显式清空原输入
            </label>
          </div>
          <textarea
            v-model="caseForm.input"
            class="textarea textarea--code"
            rows="3"
            :readonly="!editable || saving"
            :placeholder="editingExisting ? '留空则保留该测试点原有输入' : ''"
          />
        </label>
        <label class="field mt-8">
          <div class="row row--between">
            <span class="field__label">期望输出</span>
            <label v-if="editingExisting" class="checkbox small">
              <input v-model="caseForm.clearExpected" type="checkbox" :disabled="!editable || saving" />
              显式清空原期望输出
            </label>
          </div>
          <textarea
            v-model="caseForm.expected"
            class="textarea textarea--code"
            rows="3"
            :readonly="!editable || saving"
            :placeholder="editingExisting ? '留空则保留该测试点原有期望输出' : ''"
          />
        </label>
        <button class="btn btn--block mt-12" type="button" :disabled="!editable || saving" @click="saveCase">
          <span v-if="saving" class="spinner spinner--dark" aria-hidden="true" />
          {{ saving ? '保存中…' : editingExisting ? `更新测试点 #${caseForm.ordinal}` : '保存测试点' }}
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
