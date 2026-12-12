import { createElement, Fragment, useMemo, type ReactNode } from 'react'

const lyricTags = new Set([
  'p', 'br', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'ul', 'ol', 'li', 'blockquote',
  'h2', 'h3', 'h4', 'hr', 'pre', 'code', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
])
const lineTags = new Set(['p', 'div', 'br', 'li', 'blockquote', 'h2', 'h3', 'h4', 'hr', 'pre', 'th', 'td'])
const hiddenTags = new Set(['script', 'style', 'template', 'iframe', 'object', 'embed', 'noscript'])

function parse(html: string) {
  // Template contents are inert. Only text, known tags and validated attributes are rendered below.
  const template = document.createElement('template')
  template.innerHTML = html
  return template.content.childNodes
}

function lyricText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ''
  if (!(node instanceof HTMLElement) || hiddenTags.has(node.localName)) return ''
  const text = Array.from(node.childNodes, lyricText).join('')
  return lineTags.has(node.localName) ? ` ${text} ` : text
}

export function plainLyrics(html: string) {
  return Array.from(parse(html), lyricText).join('').replace(/\s+/gu, ' ').trim()
}

function safeHref(raw: string | null) {
  const href = raw?.trim()
  if (!href || href.startsWith('//') || /[\u0000-\u0020\\]/u.test(href)) return undefined
  try {
    const url = new URL(href, window.location.href)
    if (['https:', 'http:', 'mailto:'].includes(url.protocol)) return href
  } catch {
    // Keep the link label but not an invalid or unsafe destination.
  }
  return undefined
}

function span(value: string | null) {
  if (!value || !/^\d{1,2}$/u.test(value)) return undefined
  const count = Number(value)
  return count > 0 ? count : undefined
}

function lyricNode(node: Node, key: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent
  if (!(node instanceof HTMLElement) || hiddenTags.has(node.localName)) return null

  const tag = node.localName
  if (tag === 'br' || tag === 'hr') return createElement(tag, { key })
  const children = Array.from(node.childNodes, lyricNode)
  if (!lyricTags.has(tag)) return createElement(Fragment, { key }, children)
  if (tag === 'a') {
    const href = safeHref(node.getAttribute('href'))
    return href ? <a key={key} href={href}>{children}</a> : <Fragment key={key}>{children}</Fragment>
  }
  if (tag === 'td' || tag === 'th') {
    const scope = node.getAttribute('scope')
    return createElement(tag, {
      key,
      colSpan: span(node.getAttribute('colspan')),
      rowSpan: span(node.getAttribute('rowspan')),
      scope: tag === 'th' && scope && ['row', 'col', 'rowgroup', 'colgroup'].includes(scope) ? scope : undefined,
    }, children)
  }
  if (tag === 'table') return <div key={key} className="public-lyric-table"><table>{children}</table></div>
  return createElement(tag, { key }, children)
}

export function Lyrics({ content, lang }: { content: string; lang?: string }) {
  const body = useMemo(() => Array.from(parse(content), lyricNode), [content])
  return <div className="public-lyrics" lang={lang}>{body}</div>
}
