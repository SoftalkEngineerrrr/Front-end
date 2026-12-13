<script setup lang="ts">
import { computed } from 'vue'
import { VERDICT_LABEL, type Verdict } from '@/api/types'

const props = withDefaults(
  defineProps<{
    verdict: Verdict | null | undefined
    placeholder?: string
    size?: 'sm' | 'md'
  }>(),
  { placeholder: '评测中', size: 'md' }
)

const toneClass = computed(() => {
  const map: Record<Verdict, string> = {
    AC: 'verdict--ac',
    WA: 'verdict--wa',
    CE: 'verdict--ce',
    TLE: 'verdict--tle',
    MLE: 'verdict--mle',
    RE: 'verdict--re',
    OLE: 'verdict--ole',
    SYSTEM_ERROR: 'verdict--sys'
  }
  return props.verdict ? map[props.verdict] : 'verdict--pending'
})

const label = computed(() => (props.verdict ? VERDICT_LABEL[props.verdict] : props.placeholder))
</script>

<template>
  <span class="verdict" :class="[toneClass, size === 'sm' ? 'verdict--sm' : '']">
    <strong class="verdict__code">{{ verdict ?? '…' }}</strong>
    <span class="verdict__label">{{ label }}</span>
  </span>
</template>

<style scoped>
.verdict {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  white-space: nowrap;
  font-size: 13px;
}

.verdict--sm {
  font-size: 12.5px;
}

.verdict__code {
  font-family: var(--font-mono);
  font-weight: 700;
}

.verdict__label {
  font-size: 12px;
  font-weight: 400;
  opacity: 0.85;
}

.verdict--ac { color: var(--ac); }
.verdict--wa { color: var(--wa); }
.verdict--ce { color: var(--ce); }
.verdict--tle { color: var(--tle); }
.verdict--mle { color: var(--mle); }
.verdict--re { color: var(--re); }
.verdict--ole { color: var(--ole); }
.verdict--sys { color: var(--sys); }
.verdict--pending { color: var(--ink-muted); }

@media (max-width: 560px) {
  .verdict__label {
    display: none;
  }
}
</style>
