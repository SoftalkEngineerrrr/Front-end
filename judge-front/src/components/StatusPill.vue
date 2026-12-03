<script setup lang="ts">
import StateTag, { type StateTagKind } from './StateTag.vue'

defineProps<{ kind: StateTagKind; value: string }>()
</script>

<template>
  <StateTag :kind="kind" :value="value" />
</template>
