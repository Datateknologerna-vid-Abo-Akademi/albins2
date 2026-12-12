import DOMPurify from 'dompurify'

export function sanitizeVisualFallback(value: string, tags: string[]) {
  return DOMPurify.sanitize(value, { ALLOWED_TAGS: [...tags, '#text'], ALLOWED_ATTR: [], ALLOW_ARIA_ATTR: false, ALLOW_DATA_ATTR: false, KEEP_CONTENT: false })
}
