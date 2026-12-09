import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { I18nProvider } from '@/lib/i18n'

/** Renders a page inside the real Layout (so the Call 112 header is always present). */
export function renderPage(element: ReactElement, path = '/', pattern = '/') {
  const router = createMemoryRouter([{ element: <Layout />, children: [{ path: pattern, element }] }], {
    initialEntries: [path],
  })
  return render(
    <I18nProvider>
      <RouterProvider router={router} />
    </I18nProvider>,
  )
}
