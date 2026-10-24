import type { ResourceMeta, SessionUser } from '@albins/admin-contracts'
import { ChevronRight } from 'lucide-react'
import { useMemo } from 'react'
import { useMetaQuery } from '../hooks'
import { getRowTitle } from '../lib/rows'
import { AdminLink } from '../components/ui/admin-link'
import { Badge } from '../components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import { EmptyState } from '../components/ui/empty-state'
import { PageHeader } from '../components/ui/page-header'
import { resourceGlyph } from '../components/shell/sidebar'

function canSummary(resource: ResourceMeta): string {
  const actions: string[] = []
  if (resource.can.create) actions.push('create')
  if (resource.can.update) actions.push('edit')
  if (resource.can.delete) actions.push('delete')
  if (actions.length === 0) return 'Read only access'
  return `You can ${actions.join(', ')}`
}

function ResourceCard({ resource }: { resource: ResourceMeta }) {
  return (
    <AdminLink
      to="/r/$resource"
      params={{ resource: resource.name }}
      className="group flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 shadow-card transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex size-8 items-center justify-center rounded-md border border-line bg-surface-2 text-muted">
          {resourceGlyph(resource)}
        </span>
        <ChevronRight
          aria-hidden="true"
          className="mt-1 size-4 text-muted transition-transform group-hover:translate-x-0.5"
        />
      </div>
      <div className="min-w-0">
        <h3 className="truncate text-[14px] font-semibold tracking-tight text-ink">
          {resource.pluralLabel}
        </h3>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted">{canSummary(resource)}</p>
      </div>
    </AdminLink>
  )
}

function UserSummary({ user }: { user: SessionUser }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Signed in</CardTitle>
        <CardDescription>Your account and effective access for this session.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[76px_minmax(0,1fr)] gap-x-3 gap-y-3 text-[13px]">
          <dt className="cj-micro pt-0.5">Name</dt>
          <dd className="min-w-0 break-words text-ink">{user.name ?? <span className="text-muted">Not set</span>}</dd>
          <dt className="cj-micro pt-0.5">Email</dt>
          <dd className="min-w-0 break-all text-ink">{user.email}</dd>
          <dt className="cj-micro pt-0.5">Access</dt>
          <dd className="flex flex-wrap gap-1">
            {user.isSuperuser ? <Badge variant="info">Superuser</Badge> : null}
            {user.roles.length > 0 ? (
              user.roles.map((role) => (
                <Badge key={role} variant="neutral">
                  {role}
                </Badge>
              ))
            ) : user.isSuperuser ? null : (
              <span className="text-muted">No roles</span>
            )}
          </dd>
        </dl>
        {user.permissions.length > 0 ? (
          <details className="mt-3.5 border-t border-line pt-3">
            <summary className="cursor-pointer text-[12px] text-muted transition-colors hover:text-ink">
              Permissions ({user.permissions.length})
            </summary>
            <div className="mt-2 flex flex-wrap gap-1">
              {user.permissions.map((permission) => (
                <Badge key={permission} variant="outline" className="font-mono text-[10.5px] tracking-normal">
                  {permission}
                </Badge>
              ))}
            </div>
          </details>
        ) : null}
      </CardContent>
    </Card>
  )
}

export default function DashboardPage() {
  const metaQuery = useMetaQuery()
  const meta = metaQuery.data

  const groups = useMemo(() => {
    if (meta === undefined) return []
    const map = new Map<string, ResourceMeta[]>()
    for (const resource of meta.resources) {
      const key = resource.group ?? 'Resources'
      const items = map.get(key) ?? []
      items.push(resource)
      map.set(key, items)
    }
    return [...map.entries()]
  }, [meta])

  if (meta === undefined) return null

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Overview"
        description="Everything this deployment exposes to your account. Resource labels, fields and permissions all come from the server."
      />

      {groups.length === 0 ? (
        <Card>
          <EmptyState
            title="No resources yet"
            description="The admin is connected, but the server exposes no resources to your account. Add a resource plugin, or check your permissions."
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_312px] lg:items-start">
          <div className="flex flex-col gap-6">
            {groups.map(([group, resources]) => (
              <section key={group} aria-label={group}>
                <h2 className="cj-micro mb-2">{group}</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {resources.map((resource) => (
                    <ResourceCard key={resource.name} resource={resource} />
                  ))}
                </div>
              </section>
            ))}
          </div>
          <aside className="flex flex-col gap-4">
            <UserSummary user={meta.user} />
            <Card>
              <CardHeader>
                <CardTitle>About this admin</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-[12.5px] leading-relaxed text-muted">
                  This interface is rendered from the server's meta endpoint: labels, fields and
                  permissions are data. Changes are validated again on every request, so hiding a
                  control is a convenience, not a security boundary.
                </p>
              </CardContent>
            </Card>
          </aside>
        </div>
      )}
    </div>
  )
}
