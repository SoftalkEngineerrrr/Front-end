<script setup lang="ts">
import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useCountdown } from '@/composables/useCountdown'
import { formatDuration } from '@/utils/format'

const props = defineProps<{
  prefix: string
  targetIso: string
}>()

const auth = useAuthStore()
const { remainingMs, expired } = useCountdown(
  () => auth.serverNow(),
  () => props.targetIso
)

const display = computed(() => {
  if (remainingMs.value === null) return '—'
  if (expired.value) return '00:00'
  return formatDuration(remainingMs.value)
})
</script>

<template>
  <span class="exam-cd mono small" :class="{ 'exam-cd--expired': expired }">
    {{ prefix }} {{ display }}
  </span>
</template>

<style scoped>
.exam-cd {
  color: var(--ink-muted);
  white-space: nowrap;
}

.exam-cd--expired {
  color: var(--wa);
}
</style>
