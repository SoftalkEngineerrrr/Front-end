<script setup lang="ts">
import EmptyState from './EmptyState.vue'

withDefaults(
  defineProps<{
    loading: boolean
    error: string
    empty: boolean
    emptyTitle?: string
    emptyHint?: string
    errorTitle?: string
    skeletonRows?: number
  }>(),
  {
    emptyTitle: '暂无数据',
    emptyHint: '',
    errorTitle: '加载失败',
    skeletonRows: 5
  }
)

const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div v-if="loading" class="list-state__skeleton" aria-busy="true" aria-label="正在加载">
    <div v-for="n in skeletonRows" :key="n" class="list-state__skeleton-row">
      <span class="skeleton list-state__sk-id" />
      <span class="skeleton list-state__sk-title" />
      <span class="skeleton list-state__sk-meta" />
    </div>
  </div>

  <div v-else-if="error" class="alert alert--danger mt-12" role="alert">
    <span class="alert__icon">!</span>
    <div class="stack stack--sm">
      <strong>{{ errorTitle }}</strong>
      <span>{{ error }}</span>
      <div>
        <button class="btn btn--sm" type="button" @click="emit('retry')">重试</button>
      </div>
    </div>
  </div>

  <div v-else-if="empty" class="list-state__empty mt-12">
    <EmptyState :title="emptyTitle" :hint="emptyHint">
      <slot name="empty-action" />
    </EmptyState>
  </div>

  <slot v-else />
</template>

<style scoped>
.list-state__skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 0;
}

.list-state__skeleton-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.list-state__sk-id {
  width: 60px;
  height: 16px;
}

.list-state__sk-title {
  flex: 1 1 auto;
  height: 16px;
}

.list-state__sk-meta {
  width: 110px;
  height: 16px;
}

.list-state__empty {
  border: 1px solid var(--border-table);
  border-radius: var(--radius-sm);
  background: var(--surface);
}
</style>
