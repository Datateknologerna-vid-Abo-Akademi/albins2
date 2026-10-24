import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Outlet, RouterProvider, createBrowserRouter } from 'react-router-dom'

import './fonts.css'
import './styles.css'
import ServiceWorkerRegistrar from './service-worker-registrar'
import Categories from './routes/Categories'
import Home from './routes/Home'
import NotFound from './routes/NotFound'
import Search from './routes/Search'
import Song from './routes/Song'
import Songs from './routes/Songs'

function RootLayout() {
  return (
    <>
      <Outlet />
      <ServiceWorkerRegistrar />
    </>
  )
}

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/categories', element: <Categories /> },
      { path: '/songs', element: <Songs /> },
      { path: '/search', element: <Search /> },
      { path: '/song/:id', element: <Song /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])

const container = document.getElementById('root')
if (container === null) throw new Error('#root element not found')

createRoot(container).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
