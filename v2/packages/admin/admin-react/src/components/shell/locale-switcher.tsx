import { ChevronDown, Languages, LockKeyhole } from 'lucide-react'
import { useAdminLocale } from '../../locale-context'

/**
 * Content-language switcher. A native select keeps the admin shell cheap: this
 * is a low-frequency control and should not pull a menu library into the
 * initial payload. Admin chrome stays English; only content resources change.
 *
 * The select is disabled while a generated form is dirty so a record cannot be
 * saved under a language it was not edited in.
 */
export function LocaleSwitcher() {
  const locale = useAdminLocale()
  if (locale === null || locale.locales.length < 2) return null

  const active = locale.locales.find((entry) => entry.code === locale.activeLocale)
  const activeLabel = active?.label ?? locale.activeLocale
  const dirtyMessage = 'Save or discard your changes before switching language.'

  return (
    <div
      className="relative inline-flex h-8 items-center gap-1 rounded-md px-1.5 text-muted transition-colors hover:bg-surface-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40"
      title={locale.formDirty ? dirtyMessage : 'Content language'}
    >
      <Languages aria-hidden="true" className="size-4" />
      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink">
        {locale.activeLocale}
      </span>
      <span className="hidden text-[12px] text-muted lg:inline">{activeLabel}</span>
      {locale.formDirty ? (
        <LockKeyhole aria-hidden="true" className="size-3 text-muted" />
      ) : (
        <ChevronDown aria-hidden="true" className="size-3 text-muted" />
      )}
      <select
        data-testid="locale-switcher"
        aria-label={
          locale.formDirty
            ? `Content language: ${activeLabel}. ${dirtyMessage}`
            : `Content language: ${activeLabel}`
        }
        title={locale.formDirty ? dirtyMessage : 'Content language'}
        value={locale.activeLocale}
        disabled={locale.formDirty}
        onChange={(event) => locale.changeLocale(event.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed"
      >
        {locale.locales.map((entry) => (
          <option key={entry.code} value={entry.code}>
            {entry.label} ({entry.code})
          </option>
        ))}
      </select>
    </div>
  )
}
