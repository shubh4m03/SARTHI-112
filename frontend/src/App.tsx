import { Suspense } from 'react'
import { createBrowserRouter, RouterProvider, type RouteObject } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import Home from '@/pages/Home'

const Loading = () => <output>Loading…</output>

const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [{ index: true, element: <Home /> }],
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
