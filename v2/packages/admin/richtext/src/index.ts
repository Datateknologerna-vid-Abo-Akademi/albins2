import filterXSS, { type IFilterXSSOptions, type IWhiteList } from 'xss'

/**
 * @albins/admin-richtext: server-side rich text sanitization shared by content
 * plugins. This package owns the xss dependency; @albins/admin-core stays free of
 * content and sanitizer concerns.
 *
 * Rich text sanitization.
 *
 * Content is stored as HTML produced by the admin editor (Tiptap) and sanitized
 * here on every write. The allowlist is intentionally much narrower than the
 * xss package defaults: no scripts, frames, embeds, event handlers, ids or
 * arbitrary classes. The only inline styles kept are the semantic tokens the
 * editor emits.
 *
 * Accepted style declarations (style attribute on span, p, h1-h4 and li):
 *
 *   color: var(--cj-...)
 *   background-color: var(--cj-...)
 *   font-family: var(--cj-...)
 *   font-size: var(--cj-content-size-sm|base|lg|xl|2xl) or
 *              0.75rem | 0.875rem | 1rem | 1.125rem | 1.25rem | 1.5rem | 1.875rem | 2.25rem
 *   text-align: left | center | right | justify
 *
 * Anything else in a style attribute is dropped by cssfilter. Class names are
 * accepted only on `code` and `span` and must match hljs/language classes.
 * Headings h1-h4 additionally accept a stable anchor `id` (max 64 chars) so
 * navigation anchor targets keep working; no other tag accepts an id.
 */

const SEMANTIC_TOKEN = /^var\(--cj-[a-z0-9-]+\)$/
const FONT_SIZE =
  /^(?:var\(--cj-content-size-(?:sm|base|lg|xl|2xl)\)|0\.75|0\.875|1|1\.125|1\.25|1\.5|1\.875|2\.25rem)$/
const HEADING_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const HLJS_CLASS =
  /^(?:hljs(?:-[a-z0-9_-]+)?|language-[a-z0-9_+-]+)(?:\s+(?:hljs(?:-[a-z0-9_-]+)?|language-[a-z0-9_+-]+))*$/

export const RICH_TEXT_STYLE_WHITELIST = {
  color: SEMANTIC_TOKEN,
  'background-color': SEMANTIC_TOKEN,
  'font-family': SEMANTIC_TOKEN,
  'font-size': FONT_SIZE,
  'text-align': /^(?:left|center|right|justify)$/,
} as const

export const RICH_TEXT_ALLOWED_TAGS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'p',
  'br',
  'strong',
  'em',
  'u',
  's',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'a',
  'img',
  'hr',
  'span',
] as const

const STYLE_TAGS = new Set(['span', 'p', 'h1', 'h2', 'h3', 'h4', 'li'])
const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4'])
const MAX_HEADING_ID_LENGTH = 64
// Only script/style bodies are dropped whole. Other disallowed tags are
// stripped while their text content is kept, which avoids the `[removed]`
// placeholder leaking into saved content.
const STRIP_BODY_TAGS = ['script', 'style']

function buildWhiteList(): IWhiteList {
  const whiteList: IWhiteList = {}
  for (const tag of RICH_TEXT_ALLOWED_TAGS) whiteList[tag] = []
  for (const tag of STYLE_TAGS) whiteList[tag] = ['style']
  for (const tag of HEADING_TAGS) whiteList[tag] = ['style', 'id']
  whiteList['a'] = ['href', 'title', 'target']
  whiteList['img'] = ['src', 'alt', 'title', 'width', 'height']
  whiteList['code'] = ['class']
  whiteList['span'] = ['style', 'class']
  return whiteList
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function schemeOf(value: string): string | null {
  const match = /^([a-z][a-z0-9+.-]*):/i.exec(value.trim())
  return match?.[1]?.toLowerCase() ?? null
}

/** Links may be http(s), mailto or relative; everything else is dropped. */
export function isSafeLinkUrl(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed === '') return false
  const scheme = schemeOf(trimmed)
  if (scheme === null) return true
  return scheme === 'http' || scheme === 'https' || scheme === 'mailto'
}

/** Images may be http(s) or relative; data:, javascript: and friends are dropped. */
export function isSafeImageUrl(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed === '') return false
  const scheme = schemeOf(trimmed)
  if (scheme === null) return true
  return scheme === 'http' || scheme === 'https'
}

const options: IFilterXSSOptions = {
  whiteList: buildWhiteList(),
  stripIgnoreTag: true,
  stripIgnoreTagBody: STRIP_BODY_TAGS,
  css: { whiteList: RICH_TEXT_STYLE_WHITELIST },
  onTagAttr(tag: string, name: string, value: string): string | void {
    if (tag === 'a' && name === 'href') {
      if (!isSafeLinkUrl(value)) return ''
      return `href="${escapeAttribute(value.trim())}" rel="noopener noreferrer"`
    }
    if (tag === 'a' && name === 'target') {
      const target = value.trim()
      return target === '_blank' || target === '_self'
        ? `target="${target}"`
        : ''
    }
    if (tag === 'img' && name === 'src') {
      if (!isSafeImageUrl(value)) return ''
      return `src="${escapeAttribute(value.trim())}"`
    }
    if (tag === 'img' && (name === 'width' || name === 'height')) {
      return /^[0-9]{1,5}$/.test(value.trim())
        ? `${name}="${value.trim()}"`
        : ''
    }
    if (name === 'id' && HEADING_TAGS.has(tag)) {
      // Heading ids are the anchor targets for navigation items. They are not
      // allowed anywhere else.
      const id = value.trim()
      return id.length <= MAX_HEADING_ID_LENGTH && HEADING_ID.test(id)
        ? `id="${escapeAttribute(id)}"`
        : ''
    }
    if (name === 'class' && (tag === 'code' || tag === 'span')) {
      const className = value.trim()
      return HLJS_CLASS.test(className) ? `class="${escapeAttribute(className)}"` : ''
    }
    return undefined
  },
}

const plainTextOptions: IFilterXSSOptions = {
  whiteList: {},
  stripIgnoreTag: true,
  stripIgnoreTagBody: STRIP_BODY_TAGS,
}

/** Sanitizes editor HTML for storage and API output. */
export function sanitizeRichText(html: string | null | undefined): string {
  if (typeof html !== 'string' || html === '') return ''
  return filterXSS(html, options)
}

/**
 * Reduces untrusted text to plain text (used for navigation labels). Tags and
 * their attributes are removed, script/style bodies are dropped, whitespace is
 * collapsed and the result is capped at 200 characters.
 */
export function sanitizePlainText(value: string | null | undefined): string {
  if (typeof value !== 'string' || value === '') return ''
  return filterXSS(value, plainTextOptions)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}
