import { createRootRoute, Link, Outlet } from '@tanstack/react-router'

export const rootRoute = createRootRoute({
  component: Outlet,
  notFoundComponent: () => <main><h1>Sidan finns inte</h1><Link to="/">Till sångboken</Link></main>,
})
