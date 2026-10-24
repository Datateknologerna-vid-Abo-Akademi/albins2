import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import { useCallback } from 'react'
import type { MouseEventHandler, ReactNode } from 'react'

/**
 * Typed router link, loosely typed at this boundary.
 *
 * The renderer owns the conventional admin routes (`/`, `/login`,
 * `/r/$resource`, `/r/$resource/new`, `/r/$resource/$id`); the host app owns
 * the concrete route tree and passes it to createRouter. Keeping the cast in
 * one place means page components stay readable and the app is free to add
 * more routes.
 */
export interface AdminLinkProps {
  to: string
  params?: Record<string, string>
  search?: Record<string, unknown>
  className?: string
  children: ReactNode
  title?: string
  'aria-label'?: string
  'data-testid'?: string
  onClick?: MouseEventHandler<HTMLAnchorElement>
  activeProps?: { className?: string }
  activeOptions?: { exact?: boolean; includeSearch?: boolean }
}

const LooseLink = Link as unknown as (props: AdminLinkProps) => ReactNode

export function AdminLink(props: AdminLinkProps) {
  return <LooseLink {...props} />
}

/** Programmatic navigation across the renderer's conventional admin routes. */
export function useAdminNavigate(): (
  to: string,
  params?: Record<string, string>,
  search?: Record<string, unknown>,
  options?: { replace?: boolean },
) => void {
  const navigate = useNavigate()
  return useCallback(
    (to, params, search, options) => {
      const looseNavigate = navigate as unknown as (opts: {
        to: string
        params?: Record<string, string>
        search?: Record<string, unknown>
        replace?: boolean
      }) => Promise<void>
      void looseNavigate({ to, params, search, replace: options?.replace })
    },
    [navigate],
  )
}

/** Current route pathname, without the router basepath. */
export function usePathname(): string {
  return useRouterState({ select: (state) => state.location.pathname })
}

/** True when the pathname addresses a resource list, form or record. */
export function isResourcePathActive(pathname: string, resource: string): boolean {
  const segments = pathname.split('/').filter((segment) => segment !== '')
  return segments[0] === 'r' && segments[1] === resource
}
