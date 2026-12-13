<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

export type CellStatus = 'AC' | 'TRIED' | 'TODO'

export interface SetCell {
  id: string
  title: string
  index: number
  status: CellStatus
}

const props = defineProps<{
  cells: SetCell[]
  currentProblemId: string
  ready: boolean
  isExam: boolean
  examId?: string
}>()

const answeredCount = computed(() => props.cells.filter((cell) => cell.status !== 'TODO').length)

function cellRoute(cell: SetCell) {
  if (props.isExam && props.examId) {
    return { name: 'exam-workbench', params: { id: props.examId, problemId: cell.id } }
  }
  return { name: 'problem-workbench', params: { id: cell.id } }
}
</script>

<template>
  <nav class="rail" aria-label="题目导航">
    <RouterLink class="rail__item" :to="isExam ? { name: 'exam-entry', params: { id: examId } } : '/problems'">
      <span class="rail__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
        </svg>
      </span>
      <span class="rail__label">概览</span>
    </RouterLink>
    <span class="rail__item rail__item--active" aria-current="page">
      <span class="rail__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <rect x="4" y="3.5" width="16" height="17" rx="2" />
          <path d="M8 8h8M8 12h8M8 16h5" stroke-linecap="round" />
        </svg>
      </span>
      <span class="rail__label">题目列表</span>
    </span>
    <RouterLink class="rail__item" to="/submissions">
      <span class="rail__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M4 6h16M4 12h16M4 18h10" stroke-linecap="round" />
          <circle cx="19" cy="18" r="2" />
        </svg>
      </span>
      <span class="rail__label">提交列表</span>
    </RouterLink>
    <span class="rail__item rail__item--disabled" title="本期不提供排名（BR-12）">
      <span class="rail__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M5 20V10M12 20V4M19 20v-7" stroke-linecap="round" />
        </svg>
      </span>
      <span class="rail__label">排名</span>
    </span>
  </nav>

  <aside class="catalog" aria-label="题目总览">
    <div class="catalog__head">
      <span>题目总览</span>
      <span class="catalog__head-right">作答 / 题数</span>
    </div>

    <div class="catalog__cats">
      <div class="catalog__cat catalog__cat--active">
        <span class="catalog__cat-icon" aria-hidden="true">#</span>
        <span class="catalog__cat-label">{{ isExam ? '考试题' : '编程题' }}</span>
        <span class="catalog__cat-count">{{ answeredCount }} / {{ cells.length }}</span>
      </div>
    </div>

    <div class="catalog__section">
      <span class="catalog__section-title">{{ isExam ? '本场考试' : '编程题' }}</span>
      <details class="legend">
        <summary class="legend__summary">ⓘ 图例</summary>
        <div class="legend__body">
          <span><i class="cell cell--ac" /> 已通过</span>
          <span><i class="cell cell--tried" /> 尝试过</span>
          <span><i class="cell" /> 未作答</span>
          <span><i class="cell cell--current" /> 当前题</span>
        </div>
      </details>
    </div>

    <div v-if="!ready" class="catalog__grid">
      <span v-for="n in 12" :key="n" class="skeleton sk-cell" />
    </div>

    <div v-else-if="cells.length === 0" class="catalog__empty small muted">
      暂无题目
    </div>

    <div v-else class="catalog__grid">
      <RouterLink
        v-for="cell in cells"
        :key="cell.id"
        class="cell"
        :class="[`cell--${cell.status.toLowerCase()}`, { 'cell--current': cell.id === currentProblemId }]"
        :to="cellRoute(cell)"
        :title="`${cell.title} · ${cell.status === 'AC' ? '已通过' : cell.status === 'TRIED' ? '尝试过' : '未作答'}`"
      >
        {{ cell.index }}
      </RouterLink>
    </div>

    <div class="catalog__foot small muted">
      当前 1–{{ cells.length }} 项，共 {{ cells.length }} 项
    </div>
  </aside>
</template>

<style scoped>
.rail {
  flex: none;
  width: 72px;
  background: var(--surface);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 6px;
}

.rail__label {
  white-space: nowrap;
}

.rail__item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 7px 3px;
  border: 1px solid transparent;
  background: transparent;
  border-radius: var(--radius-sm);
  color: var(--ink-muted);
  font-size: 11px;
  text-decoration: none;
  transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}

.rail__item:hover {
  background: var(--bg-subtle);
  color: var(--brand);
  text-decoration: none;
}

.rail__item--active {
  background: var(--bg-subtle);
  border-color: var(--border);
  color: var(--ink);
  font-weight: 600;
}

.rail__item--disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.rail__icon {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
}

.rail__icon svg {
  width: 18px;
  height: 18px;
  display: block;
}

.catalog {
  flex: none;
  width: 230px;
  background: var(--surface);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.catalog__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 14px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-soft);
  border-bottom: 1px solid var(--border);
}

.catalog__head-right {
  font-size: 11px;
  font-weight: 500;
  color: var(--ink-muted);
}

.catalog__cats {
  padding: 10px;
  border-bottom: 1px solid var(--border);
}

.catalog__cat {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
}

.catalog__cat-icon {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--brand);
}

.catalog__cat-label {
  flex: 1 1 auto;
}

.catalog__cat-count {
  font-variant-numeric: tabular-nums;
  font-size: 12px;
}

.catalog__section {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 12px 14px 8px;
}

.catalog__section-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-soft);
}

.legend {
  position: relative;
}

.legend__summary {
  list-style: none;
  font-size: 11.5px;
  color: var(--ink-muted);
  user-select: none;
}

.legend__summary::-webkit-details-marker {
  display: none;
}

.legend__body {
  position: absolute;
  right: 0;
  top: calc(100% + 6px);
  z-index: 10;
  width: 156px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  font-size: 11.5px;
  color: var(--ink-soft);
}

.legend__body span {
  display: flex;
  align-items: center;
  gap: 8px;
}

.catalog__grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  padding: 4px 14px 12px;
  overflow: auto;
  min-height: 0;
  flex: 1 1 auto;
  align-content: start;
}

.catalog__empty {
  padding: 16px 14px;
}

.catalog__foot {
  flex: none;
  padding: 10px 14px;
  border-top: 1px solid var(--border);
  background: var(--surface-sunken);
}

.sk-cell {
  height: 34px;
}

.cell {
  display: grid;
  place-items: center;
  height: 34px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--ink-muted);
  font-family: var(--font-mono);
  font-size: 12px;
  text-decoration: none;
  transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
}

.cell:hover {
  border-color: var(--brand);
  color: var(--brand-strong);
  text-decoration: none;
}

.cell--ac {
  border-color: var(--ac-border);
  background: var(--ac-soft);
  color: var(--ac-ink);
  font-weight: 700;
}

.cell--tried {
  border-color: var(--ce-border);
  background: var(--ce-soft);
  color: var(--ce-ink);
}

.cell--current {
  border-color: var(--brand);
  background: var(--brand-soft);
  box-shadow: inset 0 0 0 1px var(--brand);
  color: var(--brand-strong);
  font-weight: 700;
}

.legend .cell {
  height: 14px;
  border-radius: 3px;
  pointer-events: none;
  display: inline-block;
  width: 14px;
}

@media (max-width: 1440px) {
  .catalog {
    width: 204px;
  }
  .catalog__grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

@media (max-width: 1240px) {
  .catalog {
    display: none;
  }
}

@media (max-width: 1024px) {
  .rail {
    display: none;
  }
}
</style>
