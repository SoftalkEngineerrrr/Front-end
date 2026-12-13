<script setup lang="ts">
import { computed } from 'vue'
import CodeEditor from '@/components/CodeEditor.vue'
import {
  LANGUAGE_LABEL,
  LANGUAGE_MONACO,
  LANGUAGE_OPTIONS,
  SOURCE_CODE_LIMIT_BYTES,
  type Language
} from '@/api/types'
import { CODE_TEMPLATES } from '@/utils/templates'
import { formatBytes, formatDateTime, utf8ByteLength } from '@/utils/format'
import { toast } from '@/stores/toast'

const props = withDefaults(
  defineProps<{
    modelValue: string
    language: Language
    availableLanguages: Language[]
    readOnly?: boolean
    submitting?: boolean
    submitError?: string
    submitNotice?: string
    submitBlockedReason?: string
    hasIdempotencyKey?: boolean
    showDraftBanner?: boolean
    draftFrom?: number | null
  }>(),
  {
    readOnly: false,
    submitting: false,
    submitError: '',
    submitNotice: '',
    submitBlockedReason: '',
    hasIdempotencyKey: false,
    showDraftBanner: false,
    draftFrom: null
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:language': [value: Language]
  submit: []
  discardDraft: []
}>()

const languageOptions = computed(() =>
  LANGUAGE_OPTIONS.filter((option) => props.availableLanguages.includes(option.value))
)

const editorLanguage = computed(() => LANGUAGE_MONACO[props.language])
const codeBytes = computed(() => utf8ByteLength(props.modelValue))
const overCodeLimit = computed(() => codeBytes.value > SOURCE_CODE_LIMIT_BYTES)

function onLanguageChange(next: Language) {
  if (props.readOnly) return
  const previous = props.language
  const isTemplate = !props.modelValue.trim() || props.modelValue === CODE_TEMPLATES[previous]
  emit('update:language', next)
  if (isTemplate) emit('update:modelValue', CODE_TEMPLATES[next])
}

function insertTemplate() {
  if (props.readOnly) return
  if (!props.modelValue.trim()) {
    emit('update:modelValue', CODE_TEMPLATES[props.language])
  }
}

function copyCode() {
  navigator.clipboard
    ?.writeText(props.modelValue)
    .then(() => toast.success('代码已复制'))
    .catch(() => toast.error('复制失败，请手动选择文本'))
}
</script>

<template>
  <div class="editor-pane">
    <div class="editor-pane__head">
      <div class="row gap-8">
        <select
          class="select select--lang"
          :value="language"
          :disabled="readOnly"
          aria-label="编程语言"
          @change="onLanguageChange(($event.target as HTMLSelectElement).value as Language)"
        >
          <option v-for="option in languageOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
        <span class="small mono" :class="overCodeLimit ? 'text-danger' : 'muted'">
          {{ formatBytes(codeBytes) }} / {{ formatBytes(SOURCE_CODE_LIMIT_BYTES) }}
        </span>
      </div>
      <div class="row gap-8">
        <button
          v-if="!modelValue.trim() && !readOnly"
          class="btn btn--sm"
          type="button"
          :disabled="readOnly"
          @click="insertTemplate"
        >
          插入模板
        </button>
        <button class="btn btn--sm" type="button" @click="copyCode">复制</button>
      </div>
    </div>

    <div v-if="showDraftBanner" class="editor-pane__draft">
      <span class="small">
        已恢复 {{ draftFrom ? formatDateTime(new Date(draftFrom).toISOString()) : '上次' }} 的浏览器草稿。
        草稿仅在本机保存，不是提交证据。
      </span>
      <button class="btn btn--ghost btn--sm" type="button" :disabled="readOnly" @click="emit('discardDraft')">
        清除草稿
      </button>
    </div>

    <div class="editor-pane__body">
      <CodeEditor
        :model-value="modelValue"
        :read-only="readOnly"
        :language="editorLanguage"
        :aria-label="`${LANGUAGE_LABEL[language]} 源码编辑器`"
        @update:model-value="emit('update:modelValue', $event)"
        @submit="emit('submit')"
      />
    </div>

    <div v-if="submitError" class="editor-pane__alert">
      <div class="alert alert--danger">
        <span class="alert__icon">!</span>
        <div class="grow">
          <span>{{ submitError }}</span>
          <div v-if="hasIdempotencyKey" class="mt-8">
            <button class="btn btn--sm" type="button" :disabled="submitting" @click="emit('submit')">
              用同一幂等键重试
            </button>
          </div>
        </div>
      </div>
    </div>
    <p v-else-if="submitBlockedReason" class="editor-pane__foot small muted">{{ submitBlockedReason }}</p>
    <p v-else-if="submitNotice" class="editor-pane__foot small muted">{{ submitNotice }}</p>
  </div>
</template>

<style scoped>
.editor-pane {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--surface);
}

.editor-pane__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-sunken);
  flex: none;
}

.select--lang {
  height: 28px;
  width: auto;
  min-width: 112px;
  padding: 0 26px 0 9px;
  font-size: 12.5px;
  font-weight: 600;
}

.editor-pane__draft {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 14px;
  background: var(--brand-soft);
  border-bottom: 1px solid var(--brand-line);
  color: var(--brand-strong);
  flex: none;
}

.editor-pane__body {
  flex: 1 1 auto;
  min-height: 240px;
  overflow: hidden;
}

.editor-pane__alert {
  padding: 10px 14px;
  border-top: 1px solid var(--border);
  flex: none;
}

.editor-pane__foot {
  padding: 8px 14px;
  border-top: 1px solid var(--border);
  flex: none;
}
</style>
