<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  page: number
  size: number
  total: number
  disabled?: boolean
}>()

const emit = defineEmits<{ change: [page: number] }>()

const totalPages = computed(() => Math.max(1, Math.ceil(props.total / Math.max(1, props.size))))
const from = computed(() => (props.total === 0 ? 0 : (props.page - 1) * props.size + 1))
const to = computed(() => Math.min(props.total, props.page * props.size))

type PageItem = number | 'ellipsis-left' | 'ellipsis-right'

/** QOJ / Bootstrap 风格数字页码，页数较多时自动折叠为省略号。 */
const pageItems = computed<PageItem[]>(() => {
  const total = totalPages.value
  const current = props.page
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }
  const items: PageItem[] = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  if (start > 2) items.push('ellipsis-left')
  for (let p = start; p <= end; p += 1) items.push(p)
  if (end < total - 1) items.push('ellipsis-right')
  items.push(total)
  return items
})

function go(page: number) {
  const next = Math.min(totalPages.value, Math.max(1, page))
  if (next !== props.page) emit('change', next)
}
</script>

<template>
  <div class="pager">
    <span class="num">共 {{ total }} 条<template v-if="total > 0"> · 当前 {{ from }}–{{ to }}</template></span>
    <nav class="pagination" aria-label="分页导航">
      <button
        class="page-btn"
        type="button"
        :disabled="disabled || page <= 1"
        aria-label="上一页"
        @click="go(page - 1)"
      >
        « 上一页
      </button>

      <template v-for="item in pageItems" :key="item">
        <span v-if="typeof item !== 'number'" class="page-ellipsis" aria-hidden="true">…</span>
        <button
          v-else
          class="page-btn num"
          :class="{ 'page-btn--active': item === page }"
          type="button"
          :disabled="disabled"
          :aria-current="item === page ? 'page' : undefined"
          @click="go(item)"
        >
          {{ item }}
        </button>
      </template>

      <button
        class="page-btn"
        type="button"
        :disabled="disabled || page >= totalPages"
        aria-label="下一页"
        @click="go(page + 1)"
      >
        下一页 »
      </button>
    </nav>
  </div>
</template>

<style scoped>
.pagination {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
}

.page-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  height: 28px;
  padding: 0 9px;
  margin-left: -1px;
  border: 1px solid var(--border-table);
  background: var(--surface);
  color: var(--link);
  font-size: 12.5px;
  transition: background 0.1s ease, color 0.1s ease, border-color 0.1s ease;
}

.page-btn:first-child {
  margin-left: 0;
  border-radius: var(--radius-sm) 0 0 var(--radius-sm);
}

.page-btn:last-child {
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}

.page-btn:hover:not(:disabled):not(.page-btn--active) {
  background: var(--bg-subtle);
  color: var(--link-hover);
  z-index: 1;
}

.page-btn--active {
  background: var(--brand);
  border-color: var(--brand);
  color: var(--on-accent);
  font-weight: 600;
  z-index: 2;
}

.page-btn:disabled {
  color: var(--ink-faint);
  background: var(--surface-sunken);
  opacity: 0.7;
}

.page-ellipsis {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  height: 28px;
  margin-left: -1px;
  border: 1px solid var(--border-table);
  background: var(--surface);
  color: var(--ink-faint);
  font-size: 12px;
}
</style>
