import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { I18nProvider } from '@/lib/i18n'
import { NotFound, RootError } from '@/pages/Errors'

describe('Unknown routes', () => {
  it('shows "Page not found" with Call 112', async () => {
    const router = createMemoryRouter(
      [{ element: <Layout />, errorElement: <RootError />, children: [{ path: '*', element: <NotFound /> }] }],
      { initialEntries: ['/nope/deeper'] },
    )
    render(
      <I18nProvider>
        <RouterProvider router={router} />
      </I18nProvider>,
    )
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Page not found' })
    expect(h1).toHaveFocus()
    const calls = screen.getAllByTestId('call-112')
    expect(calls.length).toBeGreaterThan(0)
    for (const c of calls) expect(c).toHaveAttribute('href', 'tel:112')
  })
})
