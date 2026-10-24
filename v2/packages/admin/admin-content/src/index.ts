/**
 * Optional content widgets for @albins/admin-react: the rich text editor and
 * the visual navigation field. Applications that do not install content
 * plugins never import this package.
 */
import { registerFieldWidget } from '@albins/admin-react'
import { lazy } from 'react'

let registered = false

/**
 * Register the content widgets on the renderer's registry.
 *
 * Both widgets are lazy components, so the editor and lowlight stay out of the
 * initial graph until a page actually renders a content field. Call this once
 * before rendering the admin, for example from the app entry module.
 */
export function registerContentWidgets(): void {
  if (registered) return
  registered = true
  registerFieldWidget('richtext', lazy(() => import('./widgets/richtext')))
  registerFieldWidget('nav', lazy(() => import('./widgets/nav')))
}
