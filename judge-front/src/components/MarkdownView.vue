<script setup lang="ts">
/**
 * 题面渲染（§6.3 安全要求）。
 *
 * 只做白名单渲染：先整体转义 HTML，再套用有限的 Markdown 语法，
 * 因此即使题面里出现 <script> 或 onerror=，也只会显示成文本。
 * 不使用 v-html 之外的任何注入路径；代码块内容同样已转义。
 */
import { computed } from 'vue'

const props = defineProps<{ source: string }>()

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const MATH_SYMBOLS: [RegExp, string][] = [
  [/\\le(q)?/g, '≤'],
  [/\\ge(q)?/g, '≥'],
  [/\\times/g, '×'],
  [/\\cdot/g, '·'],
  [/\\dots/g, '…'],
  [/\\to/g, '→'],
  [/\\infty/g, '∞'],
  [/\\sum/g, 'Σ'],
  [/\\lfloor/g, '⌊'],
  [/\\rfloor/g, '⌋'],
  [/\\lceil/g, '⌈'],
  [/\\rceil/g, '⌉'],
  [/\\neq/g, '≠'],
  [/\\approx/g, '≈'],
  [/\\in(?![a-zA-Z])/g, '∈'],
  [/\\forall/g, '∀'],
  [/\\exists/g, '∃'],
  [/\\pm/g, '±'],
  [/\\pmod/g, 'mod ']
]

/** 轻量数学排版：对原始公式仅转义一次 HTML，再做符号替换与上下标。 */
function renderMath(rawExpr: string): string {
  let out = escapeHtml(rawExpr)
  for (const [pattern, symbol] of MATH_SYMBOLS) out = out.replace(pattern, symbol)
  // 未列入映射的命令（\log、\max 等）保留名字、去掉反斜杠，避免出现 "O(n n)" 这类空洞
  out = out.replace(/\\([a-zA-Z]+)/g, '$1')
  out = out.replace(/\^\{([^}]*)\}/g, '<sup>$1</sup>').replace(/\^(-?\w)/g, '<sup>$1</sup>')
  out = out.replace(/_\{([^}]*)\}/g, '<sub>$1</sub>').replace(/_(-?\w)/g, '<sub>$1</sub>')
  return out
}

function isSafeLinkUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim()
  if (!trimmed || /[\s"'<>]/.test(trimmed)) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:'
  } catch {
    return false
  }
}

function inline(text: string): string {
  const tokens: string[] = []
  const stash = (htmlFragment: string): string => {
    const index = tokens.length
    tokens.push(htmlFragment)
    return `\uE000T${index}\uE001`
  }

  // 1. 先提取行内代码与数学公式并占位，彻底避免后续规则穿透嵌套或二次转义
  let working = text.replace(/`([^`]+)`/g, (_m, code: string) =>
    stash(`<code class="md-code">${escapeHtml(code)}</code>`)
  )
  working = working.replace(/\$([^$\n]+)\$/g, (_m, expr: string) =>
    stash(`<span class="md-math">${renderMath(expr)}</span>`)
  )

  // 2. 提取白名单协议链接（仅允许 http / https / mailto）并占位
  working = working.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (full, label: string, url: string) => {
    if (!isSafeLinkUrl(url)) return full
    const safeHref = escapeHtml(url.trim())
    const safeLabel = escapeHtml(label)
    return stash(`<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeLabel}</a>`)
  })

  // 3. 对剩余纯文本整体转义后，再应用粗体/斜体
  let out = escapeHtml(working)
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/(^|[\s(])\*([^*]+)\*/g, '$1<em>$2</em>')

  // 4. 还原占位符
  return out.replace(/\uE000T(\d+)\uE001/g, (_m, idx: string) => tokens[Number(idx)] ?? '')
}

const html = computed(() => {
  const src = (props.source ?? '').replace(/\r\n/g, '\n')
  const lines = src.split('\n')
  const out: string[] = []
  let i = 0

  const closeList = (tag: 'ul' | 'ol' | null) => {
    if (tag) out.push(`</${tag}>`)
  }

  let openList: 'ul' | 'ol' | null = null

  while (i < lines.length) {
    const line = lines[i]

    // 围栏代码块
    const fence = line.match(/^\s*```\s*([\w+-]*)\s*$/)
    if (fence) {
      closeList(openList)
      openList = null
      const lang = fence[1] ?? ''
      i += 1
      const body: string[] = []
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        body.push(lines[i])
        i += 1
      }
      i += 1
      out.push(
        `<pre class="md-pre" data-lang="${escapeHtml(lang)}"><code>${escapeHtml(body.join('\n'))}</code></pre>`
      )
      continue
    }

    // 标题
    const heading = line.match(/^(#{1,4})\s+(.*)$/)
    if (heading) {
      closeList(openList)
      openList = null
      const level = heading[1].length
      out.push(`<h${level + 1} class="md-h">${inline(heading[2])}</h${level + 1}>`)
      i += 1
      continue
    }

    // 分隔线
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      closeList(openList)
      openList = null
      out.push('<hr class="md-hr" />')
      i += 1
      continue
    }

    // 引用
    const quote = line.match(/^\s*>\s?(.*)$/)
    if (quote) {
      closeList(openList)
      openList = null
      const body: string[] = [quote[1]]
      i += 1
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        body.push(lines[i].replace(/^\s*>\s?/, ''))
        i += 1
      }
      out.push(`<blockquote class="md-quote">${inline(body.join(' '))}</blockquote>`)
      continue
    }

    // 无序列表
    const ul = line.match(/^\s*[-*+]\s+(.*)$/)
    if (ul) {
      if (openList !== 'ul') {
        closeList(openList)
        out.push('<ul class="md-list">')
        openList = 'ul'
      }
      out.push(`<li>${inline(ul[1])}</li>`)
      i += 1
      continue
    }

    // 有序列表
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/)
    if (ol) {
      if (openList !== 'ol') {
        closeList(openList)
        out.push('<ol class="md-list">')
        openList = 'ol'
      }
      out.push(`<li>${inline(ol[1])}</li>`)
      i += 1
      continue
    }

    closeList(openList)
    openList = null

    if (line.trim() === '') {
      i += 1
      continue
    }

    // 段落：合并连续非空行
    const para: string[] = [line]
    i += 1
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^\s*(#{1,4}\s|```|>|\d+[.)]\s|[-*+]\s)/.test(lines[i])
    ) {
      para.push(lines[i])
      i += 1
    }
    out.push(`<p class="md-p">${inline(para.join(' '))}</p>`)
  }

  closeList(openList)
  return out.join('\n')
})
</script>

<template>
  <!-- 内容经白名单占位隔离与整体 HTML 转义，且链接仅放行 http/https/mailto -->
  <!-- eslint-disable-next-line vue/no-v-html -->
  <div class="markdown" v-html="html" />
</template>

<style scoped>
.markdown {
  font-size: 14px;
  line-height: 1.72;
  color: var(--ink-soft);
  word-break: break-word;
}

.markdown :deep(.md-h) {
  margin: 20px 0 8px;
  color: var(--ink);
  font-weight: 650;
  line-height: 1.4;
}

.markdown :deep(h2.md-h) {
  font-size: 19px;
}
.markdown :deep(h3.md-h) {
  font-size: 16px;
}
.markdown :deep(h4.md-h) {
  font-size: 14px;
}
.markdown :deep(h5.md-h) {
  font-size: 13px;
  color: var(--ink-muted);
}

.markdown :deep(.md-h:first-child) {
  margin-top: 0;
}

.markdown :deep(.md-p) {
  margin: 8px 0;
}

.markdown :deep(.md-list) {
  margin: 8px 0;
  padding-left: 20px;
}

.markdown :deep(.md-list li) {
  margin: 3px 0;
}

.markdown :deep(.md-code) {
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  border-radius: 3px;
  padding: 1px 5px;
  font-size: 12.5px;
  color: var(--brand-strong);
}

.markdown :deep(.md-math) {
  font-family: var(--font-mono);
  font-size: 12.8px;
  color: var(--ink);
  white-space: nowrap;
}

.markdown :deep(.md-math sup),
.markdown :deep(.md-math sub) {
  font-size: 0.72em;
}

.markdown :deep(.md-pre) {
  background: var(--surface-sunken);
  border: 1px solid var(--border);
  color: var(--ink);
  border-radius: var(--radius);
  padding: 12px 14px;
  overflow: auto;
  font-size: 12.5px;
  line-height: 1.65;
  margin: 12px 0;
}

.markdown :deep(.md-pre code) {
  font-family: var(--font-mono);
  background: none;
  border: none;
  padding: 0;
  color: inherit;
}

.markdown :deep(.md-quote) {
  margin: 10px 0;
  padding: 8px 14px;
  border-left: 3px solid var(--brand-line);
  background: var(--brand-soft);
  color: var(--brand-strong);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  font-size: 13px;
}

.markdown :deep(.md-hr) {
  border: none;
  border-top: 1px solid var(--border);
  margin: 18px 0;
}

.markdown :deep(a) {
  color: var(--brand);
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>
