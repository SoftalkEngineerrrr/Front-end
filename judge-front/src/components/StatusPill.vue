<script setup lang="ts">
import { computed } from 'vue'
import {
  EXAM_STATE_LABEL,
  SUBMISSION_STATUS_LABEL,
  VERSION_STATUS_LABEL,
  type ExamState,
  type SubmissionStatus,
  type VersionStatus
} from '@/api/types'

type Kind = 'submission' | 'exam' | 'version' | 'paper' | 'account'

const props = defineProps<{ kind: Kind; value: string }>()

const label = computed(() => {
  if (props.kind === 'submission') {
    return SUBMISSION_STATUS_LABEL[props.value as SubmissionStatus] ?? props.value
  }
  if (props.kind === 'exam') {
    return EXAM_STATE_LABEL[props.value as ExamState] ?? props.value
  }
  if (props.kind === 'version') {
    return VERSION_STATUS_LABEL[props.value as VersionStatus] ?? props.value
  }
  if (props.kind === 'paper') {
    return props.value === 'SEALED' ? '已封存' : '草稿'
  }
  return props.value === 'DISABLED' ? '已停用' : '正常'
})

const styleClass = computed(() => {
  if (props.kind === 'exam' && props.value === 'RUNNING') return 'st--live'
  if (['RUNNING', 'SCHEDULED', 'SEALED'].includes(props.value)) return 'st--blue'
  if (['READY', 'ACTIVE'].includes(props.value)) return 'st--green'
  if (['RETRY_WAIT', 'GRADING', 'VALIDATING'].includes(props.value)) return 'st--amber'
  if (['FAILED', 'CANCELED', 'DISABLED'].includes(props.value)) return 'st--red'
  return 'st--muted'
})
</script>

<template>
  <span class="st" :class="styleClass">{{ label }}</span>
</template>

<style scoped>
.st {
  display: inline-flex;
  align-items: center;
  font-size: 12.5px;
  white-space: nowrap;
}

.st--live {
  height: 20px;
  padding: 0 6px;
  border-radius: 3px;
  background: var(--accent);
  color: #fff;
  font-size: 11px;
  font-weight: 600;
}

.st--blue {
  color: var(--link);
  font-weight: 500;
}

.st--green {
  color: var(--ac);
  font-weight: 500;
}

.st--amber {
  color: var(--ce);
  font-weight: 500;
}

.st--red {
  color: var(--wa);
  font-weight: 500;
}

.st--muted {
  color: var(--ink-muted);
}
</style>
