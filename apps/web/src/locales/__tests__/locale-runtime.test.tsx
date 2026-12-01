// @vitest-environment happy-dom
/**
 * End-to-end wiring check for the Russian catalogue. The key/ICU *parity* tests
 * prove the file is well-formed; this proves it actually LOADS and RENDERS
 * through the real client stack: loadMessages' dynamic import resolves the
 * `ru` file (not the English catch-fallback), PortalIntlProvider → useIntlSetup
 * feeds it to react-intl, and its plural formats are selected by the real Intl
 * runtime. None of that is exercised by the static parity tests.
 *
 * This file used to cover the Simplified/Traditional Chinese catalogs and
 * asserted Chinese-specific behavior: two script variants, each with its own
 * translation of the same key. Neither zh catalog ships in this fork any more,
 * so that distinction is gone and every locale-generic assertion was repurposed
 * to Russian. The one Russian-specific thing left worth asserting is the plural
 * below: Russian selects `few` for 3, where English only ever has `other`.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { FormattedMessage } from 'react-intl'
import { PortalIntlProvider } from '@/components/portal-intl-provider'
import { loadMessages } from '@/lib/shared/i18n'

describe('Russian locale runtime wiring', () => {
  it('loadMessages resolves the real ru catalog, not the English fallback', async () => {
    const [en, ru] = await Promise.all([loadMessages('en'), loadMessages('ru')])
    // A wrong import path would silently degrade to en via the catch-fallback,
    // so assert the value is the translation, distinct from English.
    expect(ru['portal.header.nav.roadmap']).toBe('Дорожная карта')
    expect(ru['portal.header.nav.roadmap']).not.toBe(en['portal.header.nav.roadmap'])
  })

  it('renders Russian synchronously when SSR provides the catalog (no async wait)', async () => {
    const ru = await loadMessages('ru')
    render(
      <PortalIntlProvider locale="ru" messages={ru}>
        <span data-testid="nav-ssr">
          <FormattedMessage id="portal.header.nav.roadmap" defaultMessage="Roadmap" />
        </span>
      </PortalIntlProvider>
    )
    // No findBy/waitFor: the SSR path must already hold the translation on the
    // very first render (the server has no effects), so the page never flashes
    // English. getByTestId reads that first synchronous render.
    expect(screen.getByTestId('nav-ssr').textContent).toBe('Дорожная карта')
  })

  it('renders Russian through PortalIntlProvider', async () => {
    render(
      <PortalIntlProvider locale="ru">
        <span data-testid="nav">
          <FormattedMessage id="portal.header.nav.roadmap" defaultMessage="Roadmap" />
        </span>
      </PortalIntlProvider>
    )
    const node = await screen.findByTestId('nav')
    // Renders the English defaultMessage first, then swaps once the async
    // catalog load resolves — wait for the Russian to apply. (`<html lang>`/`dir`
    // are owned by the root document, not the provider, so aren't asserted here.)
    await waitFor(() => expect(node.textContent).toBe('Дорожная карта'))
  })

  it('selects the Russian plural categories the English catalog collapses', async () => {
    render(
      <PortalIntlProvider locale="ru">
        <span data-testid="plural">
          <FormattedMessage
            id="widget.postDetail.comments"
            defaultMessage="{count, plural, one {# comment} other {# comments}}"
            values={{ count: 3 }}
          />
        </span>
      </PortalIntlProvider>
    )
    const node = await screen.findByTestId('plural')
    // 3 is Russian's `few` category, not English's `other`: proving the runtime
    // selected the catalog's `few` branch is what makes this a ru test.
    await waitFor(() => expect(node.textContent).toBe('3 комментария'))
    expect(node.textContent).not.toMatch(/comment/i) // English plural did not leak
  })
})
