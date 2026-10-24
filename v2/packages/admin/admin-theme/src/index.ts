/**
 * @albins/admin-theme: design tokens for the default admin renderer.
 *
 * The palette lives in `theme.css` as CSS custom properties and is selected by
 * `data-theme="light" | "dark"` on `<html>`. This module only exports the
 * platform-free constants that both the pre-hydration boot script and the
 * renderer need, so it is safe to import from any environment.
 */

export type ThemeName = 'light' | 'dark'

/** localStorage key used to persist the explicit theme choice. */
export const THEME_STORAGE_KEY = 'albins-admin-theme'

/** Attribute on `<html>` that selects the palette. */
export const THEME_ATTRIBUTE = 'data-theme'

export const THEME_NAMES: readonly ThemeName[] = ['light', 'dark']

/** Every CSS custom property the theme contract exposes. */
export const THEME_TOKEN_NAMES = [
  '--cj-bg',
  '--cj-surface',
  '--cj-surface-2',
  '--cj-ink',
  '--cj-ink-muted',
  '--cj-line',
  '--cj-line-strong',
  '--cj-primary',
  '--cj-primary-hover',
  '--cj-on-primary',
  '--cj-primary-soft',
  '--cj-accent',
  '--cj-danger',
  '--cj-danger-solid',
  '--cj-danger-hover',
  '--cj-on-danger',
  '--cj-danger-soft',
  '--cj-success',
  '--cj-warning',
  '--cj-focus',
] as const

export type ThemeTokenName = (typeof THEME_TOKEN_NAMES)[number]

export function isThemeName(value: unknown): value is ThemeName {
  return value === 'light' || value === 'dark'
}
