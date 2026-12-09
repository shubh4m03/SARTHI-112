import { screen } from '@testing-library/react'
import { axe } from 'vitest-axe'
import Home from '@/pages/Home'
import { renderPage } from './render'

describe('Home', () => {
  it('shows Call 112 as a tel: link', () => {
    renderPage(<Home />)
    const call = screen.getByTestId('call-112')
    expect(call).toHaveAttribute('href', 'tel:112')
    expect(call).toHaveTextContent('Call 112')
  })

  it('has no axe violations', async () => {
    const { container } = renderPage(<Home />)
    expect(await axe(container)).toHaveNoViolations()
  })
})
