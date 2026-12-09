import { lazy, Suspense } from 'react'
import type { RouteObject } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import Check from '@/pages/Check'
import { NotFound, RootError } from '@/pages/Errors'
import Home from '@/pages/Home'

const CardPage = lazy(() => import('@/pages/CardPage'))
const Console = lazy(() => import('@/pages/Console'))
const Demo = lazy(() => import('@/pages/Demo'))
const Offline = lazy(() => import('@/pages/Offline'))
const Witness = lazy(() => import('@/pages/Witness'))

const Loading = () => <output>Loading…</output>

export const routes: RouteObject[] = [
  // Authority desk: its own shell, no citizen nav, and no link to it from any citizen page.
  {
    path: 'console',
    errorElement: <RootError />,
    element: (
      <Suspense fallback={<Loading />}>
        <Console />
      </Suspense>
    ),
  },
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
        path: 'demo',
        element: (
          <Suspense fallback={<Loading />}>
            <Demo />
          </Suspense>
        ),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]

