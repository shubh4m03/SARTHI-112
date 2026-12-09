import { lazy, Suspense } from 'react'
import { createBrowserRouter, RouterProvider, type RouteObject } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import Check from '@/pages/Check'
import { NotFound, RootError } from '@/pages/Errors'
import Home from '@/pages/Home'

const CardPage = lazy(() => import('@/pages/CardPage'))
const Console = lazy(() => import('@/pages/Console'))
const Offline = lazy(() => import('@/pages/Offline'))
const Witness = lazy(() => import('@/pages/Witness'))

const Loading = () => <output>Loading…</output>

const routes: RouteObject[] = [
  {
    element: <Layout />,
    errorElement: <RootError />,
    children: [
      { index: true, element: <Home /> },
      { path: 'check', element: <Check /> },
      {
        path: 'c/:id',
        element: (
          <Suspense fallback={<Loading />}>
            <CardPage />
          </Suspense>
        ),
      },
      {
        path: 'witness',
        element: (
          <Suspense fallback={<Loading />}>
            <Witness />
          </Suspense>
        ),
      },
      {
        path: 'offline',
        element: (
          <Suspense fallback={<Loading />}>
            <Offline />
          </Suspense>
        ),
      },
      {
        path: 'console',
        element: (
          <Suspense fallback={<Loading />}>
            <Console />
          </Suspense>
        ),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]

const router = createBrowserRouter(routes)

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <RouterProvider router={router} />
    </Suspense>
  )
}
