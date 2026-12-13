<script setup lang="ts">
import { computed } from 'vue'
import {
  DIFFICULTY_LABEL,
  EXAM_STATE_LABEL,
  SUBMISSION_STATUS_LABEL,
  VERSION_STATUS_LABEL,
  type Difficulty,
  type ExamState,
  type SubmissionStatus,
  type VersionStatus
} from '@/api/types'

export type StateTagKind =
  | 'submission'
  | 'exam'
  | 'version'
  | 'paper'
  | 'account'
  | 'visibility'
  | 'difficulty'
  | 'role'
  | 'sample'

const props = defineProps<{
  kind: StateTagKind
  value: string
}>()

const ROLE_LABEL: Record<string, string> = {
  STUDENT: '学生',
  TEACHER: '教师',
  ADMIN: '管理员'
}

const label = computed(() => {
  switch (props.kind) {
    case 'submission':
      return SUBMISSION_STATUS_LABEL[props.value as SubmissionStatus] ?? props.value
    case 'exam':
      return EXAM_STATE_LABEL[props.value as ExamState] ?? props.value
    case 'version':
      return VERSION_STATUS_LABEL[props.value as VersionStatus] ?? props.value
    case 'paper':
      return props.value === 'SEALED' ? '已封存' : '草稿'
    case 'account':
      return props.value === 'DISABLED' ? '已停用' : '正常'
    case 'visibility':
      return props.value === 'PUBLIC' ? '公开' : '私有'
    case 'difficulty':
      return DIFFICULTY_LABEL[props.value as Difficulty] ?? props.value
    case 'role':
      return ROLE_LABEL[props.value] ?? props.value
    case 'sample':
      return props.value === 'SAMPLE' ? '公开样例' : '隐藏'
    default:
      return props.value
  }
})

const toneClass = computed(() => {
  if (props.kind === 'exam' && props.value === 'RUNNING') return 'state-tag--live'

  if (props.kind === 'difficulty') {
    if (props.value === 'EASY') return 'state-tag--green'
    if (props.value === 'MEDIUM') return 'state-tag--amber'
    return 'state-tag--red'
  }

  if (props.kind === 'visibility') {
    return props.value === 'PUBLIC' ? 'state-tag--blue' : 'state-tag--neutral'
  }

  if (props.kind === 'role') {
    if (props.value === 'ADMIN') return 'state-tag--red'
    if (props.value === 'TEACHER') return 'state-tag--blue'
    return 'state-tag--neutral'
  }

  if (props.kind === 'sample') {
    return props.value === 'SAMPLE' ? 'state-tag--blue' : 'state-tag--neutral'
  }

  if (['RUNNING', 'SCHEDULED', 'SEALED'].includes(props.value)) return 'state-tag--blue'
  if (['READY', 'ACTIVE'].includes(props.value)) return 'state-tag--green'
  if (['RETRY_WAIT', 'GRADING', 'VALIDATING'].includes(props.value)) return 'state-tag--amber'
  if (['FAILED', 'CANCELED', 'DISABLED'].includes(props.value)) return 'state-tag--red'
  return 'state-tag--neutral'
})
</script>

<template>
  <span class="state-tag" :class="toneClass">{{ label }}</span>
</template>

<style scoped>
.state-tag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 3px;
  border: 1px solid var(--border);
  background: var(--bg-subtle);
  color: var(--ink-muted);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

.state-tag--live {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}

.state-tag--blue {
  background: var(--brand-soft);
  border-color: var(--brand-line);
  color: var(--brand-strong);
}

.state-tag--green {
  background: var(--ac-soft);
  border-color: var(--ac-border);
  color: var(--ac-ink);
}

.state-tag--amber {
  background: var(--ce-soft);
  border-color: var(--ce-border);
  color: var(--ce-ink);
}

.state-tag--red {
  background: var(--wa-soft);
  border-color: var(--wa-border);
  color: var(--wa-ink);
}

.state-tag--neutral {
  background: var(--bg-subtle);
  border-color: var(--border);
  color: var(--ink-muted);
}
</style>
