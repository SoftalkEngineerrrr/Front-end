import { describe, expect, it } from 'vitest'
import { createApp, defineComponent, h } from 'vue'
import MarkdownView from '../MarkdownView.vue'

function renderMarkdown(source: string): HTMLElement {
  const host = document.createElement('div')
  const app = createApp(
    defineComponent({
      render() {
        return h(MarkdownView, { source })
      }
    })
  )
  app.mount(host)
  return host
}

describe('MarkdownView', () => {
  it('renders math comparisons without double-escaping < or >', () => {
    const el = renderMarkdown('满足 $1 \\le n < 10^5$ 且 $a > b$')
    const text = el.textContent ?? ''
    expect(text).toContain('1 ≤ n < 105')
    expect(text).toContain('a > b')
    expect(el.innerHTML).not.toContain('&amp;lt;')
    expect(el.innerHTML).not.toContain('&amp;gt;')
  })

  it('isolates inline code so *, $, and links do not corrupt code spans', () => {
    const el = renderMarkdown('计算 `a * b * c` 以及 `a$b` 和 `c$d`')
    const codes = [...el.querySelectorAll('code.md-code')].map((n) => n.textContent)
    expect(codes).toEqual(['a * b * c', 'a$b', 'c$d'])
    expect(el.querySelectorAll('em').length).toBe(0)
  })

  it('escapes raw HTML tags and blocks javascript:/data: links while allowing https/mailto', () => {
    const el = renderMarkdown(
      '<script>alert(1)</script> <img src=x onerror=alert(2)> [bad](javascript:alert(3)) [bad2](data:text/html,hi) [ok](https://example.com/a?x=1) [mail](mailto:oj@example.edu)'
    )
    expect(el.querySelector('script')).toBeNull()
    expect(el.querySelector('img')).toBeNull()
    const links = [...el.querySelectorAll('a')]
    expect(links.length).toBe(2)
    expect(links[0].getAttribute('href')).toBe('https://example.com/a?x=1')
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer')
    expect(links[1].getAttribute('href')).toBe('mailto:oj@example.edu')
    expect(el.innerHTML).not.toContain('href="javascript:')
  })
})
