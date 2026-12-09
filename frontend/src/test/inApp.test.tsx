import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Shell } from '@/components/Layout'
import { I18nProvider } from '@/lib/i18n'
import { markInApp } from '@/lib/inApp'

const css = readFileSync(join(process.cwd(), 'src/index.css'), 'utf8')
const inAppRules = css.slice(css.indexOf("html[data-inapp='1'] .sticky-mobile-actions"))

function renderShell() {
  const style = document.createElement('style')
  style.textContent = inAppRules
  document.head.appendChild(style)
  render(
    <I18nProvider>
      <MemoryRouter>
        <Shell>
          <p>page</p>
        </Shell>
      </MemoryRouter>
    </I18nProvider>,
  )
  return style
}

afterEach(() => {
  delete (window as Window & { ReactNativeWebView?: unknown }).ReactNativeWebView
  delete document.documentElement.dataset.inapp
  document.head.querySelectorAll('style').forEach((s) => s.remove())
})

describe('in-app WebView', () => {
  it('hides only the bottom Call 112/Report bar inside the Android app', () => {
    ;(window as Window & { ReactNativeWebView?: unknown }).ReactNativeWebView = {}
    expect(markInApp()).toBe(true)
    expect(document.documentElement.dataset.inapp).toBe('1')
    renderShell()
    expect(getComputedStyle(screen.getByTestId('mobile-action-bar')).display).toBe('none')
    // The header Call 112 is still there and visible.
    const calls = screen.getAllByRole('link', { name: /112/ }).filter((a) => !screen.getByTestId('mobile-action-bar').contains(a))
    expect(calls.length).toBeGreaterThan(0)
    calls.forEach((a) => expect(getComputedStyle(a).display).not.toBe('none'))
  })

  it('leaves normal mobile browsers unchanged', () => {
    expect(markInApp()).toBe(false)
    expect(document.documentElement.dataset.inapp).toBeUndefined()
    renderShell()
    const bar = screen.getByTestId('mobile-action-bar')
    expect(getComputedStyle(bar).display).not.toBe('none')
    expect(screen.getByTestId('call-112-bar')).toHaveAttribute('href', 'tel:112')
  })
})
