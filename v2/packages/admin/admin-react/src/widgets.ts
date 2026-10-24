import type { FieldMeta } from '@albins/admin-contracts'
import type { ComponentType, LazyExoticComponent } from 'react'

/**
 * Props passed to a named field widget. The renderer owns the form state and
 * the widget owns only the control for one value.
 */
export interface FieldWidgetProps {
  field: FieldMeta
  id: string
  value: unknown
  onChange: (value: unknown) => void
  invalid: boolean
  describedBy?: string
  disabled: boolean
  mode: 'create' | 'edit'
  testId: string
}

export type FieldWidgetComponent =
  | ComponentType<FieldWidgetProps>
  | LazyExoticComponent<ComponentType<FieldWidgetProps>>

const registry = new Map<string, FieldWidgetComponent>()

/**
 * Register a renderer widget by the name used in FieldMeta.widget.
 *
 * Registration is intentionally a plain module-level registry: an app chooses
 * which optional field packages to install before rendering the admin.
 */
export function registerFieldWidget(name: string, component: FieldWidgetComponent): void {
  if (name === '') throw new Error('A field widget needs a non-empty name.')
  registry.set(name, component)
}

export function getFieldWidget(name: string): FieldWidgetComponent | undefined {
  return registry.get(name)
}
