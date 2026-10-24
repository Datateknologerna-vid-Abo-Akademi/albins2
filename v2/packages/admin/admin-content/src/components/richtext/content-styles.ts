/**
 * Content style palettes.
 *
 * Everything the editor writes into HTML is a semantic CSS variable reference.
 * No hex values reach saved content, so the public site can resolve the same
 * tokens for its own light or dark theme.
 *
 * The backend sanitizer should allow only these exact value shapes:
 *   color: var(--cj-content-color-<ink|muted|accent|danger|warning|info>)
 *   background-color: var(--cj-content-highlight-<muted|accent|danger|warning|info>)
 *   font-family: var(--cj-content-font-<sans|serif|mono|display>)
 *   font-size: var(--cj-content-size-<sm|base|lg|xl|2xl>)
 *   text-align: <left|center|right|justify>
 *
 * Saved content contains only these tags and attributes:
 *   h1-h4   id, style (text-align)
 *   p       style (text-align)
 *   strong, em, u, s, code
 *   a       href, target, rel
 *   span    style (color, background-color, font-family, font-size)
 *   ul, ol, li
 *   blockquote, hr, br
 *   pre > code   class (language-*)
 *   img     src, alt, title
 *
 * Syntax highlighting is an editor view decoration only: saved code blocks
 * contain plain text inside code.language-*, without hljs spans. No scripts,
 * event handlers, inline style beyond the properties above, or id attributes
 * outside h1-h4 are emitted by the editor.
 */

export interface ContentStyleChoice {
  id: string
  label: string
  /** The exact value stored in HTML, for example var(--cj-content-color-accent). */
  cssValue: string
}

export const CONTENT_COLORS: readonly ContentStyleChoice[] = [
  { id: 'ink', label: 'Ink', cssValue: 'var(--cj-content-color-ink)' },
  { id: 'muted', label: 'Muted', cssValue: 'var(--cj-content-color-muted)' },
  { id: 'accent', label: 'Green', cssValue: 'var(--cj-content-color-accent)' },
  { id: 'danger', label: 'Red', cssValue: 'var(--cj-content-color-danger)' },
  { id: 'warning', label: 'Amber', cssValue: 'var(--cj-content-color-warning)' },
  { id: 'info', label: 'Blue', cssValue: 'var(--cj-content-color-info)' },
]

export const CONTENT_HIGHLIGHTS: readonly ContentStyleChoice[] = [
  { id: 'muted', label: 'Muted', cssValue: 'var(--cj-content-highlight-muted)' },
  { id: 'accent', label: 'Green', cssValue: 'var(--cj-content-highlight-accent)' },
  { id: 'danger', label: 'Red', cssValue: 'var(--cj-content-highlight-danger)' },
  { id: 'warning', label: 'Amber', cssValue: 'var(--cj-content-highlight-warning)' },
  { id: 'info', label: 'Blue', cssValue: 'var(--cj-content-highlight-info)' },
]

export const CONTENT_FONTS: readonly ContentStyleChoice[] = [
  { id: 'sans', label: 'Sans', cssValue: 'var(--cj-content-font-sans)' },
  { id: 'serif', label: 'Serif', cssValue: 'var(--cj-content-font-serif)' },
  { id: 'mono', label: 'Mono', cssValue: 'var(--cj-content-font-mono)' },
  { id: 'display', label: 'Display', cssValue: 'var(--cj-content-font-display)' },
]

export const CONTENT_SIZES: readonly ContentStyleChoice[] = [
  { id: 'sm', label: 'Small', cssValue: 'var(--cj-content-size-sm)' },
  { id: 'base', label: 'Normal', cssValue: 'var(--cj-content-size-base)' },
  { id: 'lg', label: 'Large', cssValue: 'var(--cj-content-size-lg)' },
  { id: 'xl', label: 'Extra large', cssValue: 'var(--cj-content-size-xl)' },
  { id: '2xl', label: 'Display', cssValue: 'var(--cj-content-size-2xl)' },
]

export const CONTENT_ALIGNMENTS = [
  { id: 'left', label: 'Align left' },
  { id: 'center', label: 'Align center' },
  { id: 'right', label: 'Align right' },
  { id: 'justify', label: 'Justify' },
] as const

export const HEADING_LEVELS = [1, 2, 3, 4] as const

export function labelForCssValue(
  choices: readonly ContentStyleChoice[],
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined || value === '') return null
  return choices.find((choice) => choice.cssValue === value)?.label ?? null
}
