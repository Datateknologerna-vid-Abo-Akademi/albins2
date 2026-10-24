/*
 * Applies the persisted theme before first paint.
 *
 * Kept as a static same-origin file instead of an inline script because the
 * admin shell is served with Content-Security-Policy script-src 'self'. The
 * key and values mirror THEME_STORAGE_KEY and ThemeName in @albins/admin-theme.
 */
;(function () {
  var key = 'albins-admin-theme'
  var theme = 'light'
  try {
    var stored = window.localStorage.getItem(key)
    if (stored === 'light' || stored === 'dark') {
      theme = stored
    } else if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      theme = 'dark'
    }
  } catch (error) {
    theme = 'light'
  }
  document.documentElement.setAttribute('data-theme', theme)
})()
