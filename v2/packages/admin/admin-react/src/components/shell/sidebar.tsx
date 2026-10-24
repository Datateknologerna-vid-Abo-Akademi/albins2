import type { AdminMeta, NavGroup, NavItem, ResourceMeta } from '@albins/admin-contracts'
import {
  CalendarDays,
  Database,
  FileText,
  LayoutDashboard,
  Menu,
  Shield,
  Users,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { AdminLink, isResourcePathActive } from '../ui/admin-link'

const iconMap: Record<string, ReactNode> = {
  users: <Users aria-hidden="true" className="size-4" />,
  roles: <Shield aria-hidden="true" className="size-4" />,
  shield: <Shield aria-hidden="true" className="size-4" />,
  events: <CalendarDays aria-hidden="true" className="size-4" />,
  calendar: <CalendarDays aria-hidden="true" className="size-4" />,
  pages: <FileText aria-hidden="true" className="size-4" />,
  navigation: <Menu aria-hidden="true" className="size-4" />,
  dashboard: <LayoutDashboard aria-hidden="true" className="size-4" />,
}

export function resourceGlyph(resource: ResourceMeta): ReactNode {
  const key = (resource.icon ?? resource.name).toLowerCase()
  return iconMap[key] ?? <Database aria-hidden="true" className="size-4" />
}

function navIcon(item: NavItem, resource: ResourceMeta | undefined): ReactNode {
  const key = (item.icon ?? resource?.icon ?? item.resource).toLowerCase()
  return iconMap[key] ?? <Database aria-hidden="true" className="size-4" />
}

function resourceLookup(meta: AdminMeta): Map<string, ResourceMeta> {
  return new Map(meta.resources.map((resource) => [resource.name, resource]))
}

/** Fall back to resource groups when the API sends no nav structure. */
export function navGroups(meta: AdminMeta): NavGroup[] {
  if (meta.nav.length > 0) return meta.nav
  const groups = new Map<string, NavItem[]>()
  for (const resource of meta.resources) {
    const label = resource.group ?? 'Resources'
    const items = groups.get(label) ?? []
    items.push({ label: resource.pluralLabel, resource: resource.name })
    groups.set(label, items)
  }
  return [...groups.entries()].map(([label, items]) => ({ label, items }))
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className="flex size-6 items-center justify-center rounded-sm bg-primary font-serif text-[13px] font-semibold text-on-primary"
      >
        A
      </span>
      <span className="flex items-baseline gap-1.5">
        <span className="font-serif text-[17px] font-semibold leading-none tracking-tight text-ink">
          Albins
        </span>
        {compact ? null : <span className="cj-micro">admin</span>}
      </span>
    </span>
  )
}

export interface SidebarContentProps {
  meta: AdminMeta
  pathname: string
  onNavigate?: () => void
  /** Drawers draw their own brand and close control in the header. */
  hideBrand?: boolean
}

export function SidebarContent({ meta, pathname, onNavigate, hideBrand = false }: SidebarContentProps) {
  const resources = resourceLookup(meta)
  const groups = navGroups(meta)
  const overviewActive = pathname === '/' || pathname === ''

  return (
    <div className="flex h-full min-h-0 flex-col">
      {hideBrand ? null : (
        <div className="flex h-14 shrink-0 items-center border-b border-line px-4">
          <AdminLink
            to="/"
            className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Brand />
          </AdminLink>
        </div>
      )}

      <nav aria-label="Admin navigation" className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        <AdminLink
          to="/"
          data-testid="nav-overview"
          onClick={onNavigate}
          className={cn(
            'mb-3 flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors',
            overviewActive
              ? 'bg-primary-soft font-medium text-accent'
              : 'text-ink hover:bg-surface-2',
          )}
        >
          <LayoutDashboard aria-hidden="true" className="size-4 text-muted" />
          Overview
        </AdminLink>

        {groups.map((group, groupIndex) => (
          <div key={group.label ?? `group-${groupIndex}`} className="mb-3 last:mb-0">
            {group.label !== undefined && group.label !== '' ? (
              <p className="mb-1 px-2 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-muted">
                {group.label}
              </p>
            ) : null}
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const resource = resources.get(item.resource)
                const active = isResourcePathActive(pathname, item.resource)
                return (
                  <li key={`${item.resource}-${item.label}`}>
                    <AdminLink
                      to="/r/$resource"
                      params={{ resource: item.resource }}
                      data-testid={`nav-${item.resource}`}
                      onClick={onNavigate}
                      className={cn(
                        'flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors',
                        active
                          ? 'bg-primary-soft font-medium text-accent'
                          : 'text-ink hover:bg-surface-2',
                      )}
                    >
                      <span className={cn(active ? 'text-accent' : 'text-muted')}>
                        {navIcon(item, resource)}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </AdminLink>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}

        {groups.length === 0 ? (
          <p className="px-2 text-[12px] leading-relaxed text-muted">
            No resources yet. Add a resource plugin to see it here.
          </p>
        ) : null}
      </nav>

      <div className="shrink-0 border-t border-line px-4 py-3">
        <p className="text-[11px] leading-relaxed text-muted">
          Default renderer. Permissions are enforced by the server.
        </p>
      </div>
    </div>
  )
}
