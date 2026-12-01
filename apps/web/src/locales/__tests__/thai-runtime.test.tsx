// @vitest-environment happy-dom
/**
 * Runtime wiring for a non-English catalogue, now Russian. This file used to
 * cover Thai and to assert Thai-specific behaviour: the Thai strings
 * themselves, Thai's collapsed `other`-only plural (Thai has no plural
 * distinction), and `Intl.NumberFormat('th')`/`Intl.DateTimeFormat('th')`
 * output. Thai no longer ships in this fork, so Thai-specific values are gone;
 * everything locale-generic was repurposed to Russian, which is the other
 * shipped catalogue. Russian, unlike Thai, DOES inflect plurals (`one`/`few`/
 * `many`/`other`), so the plural case now asserts a real Russian form.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { createIntl, FormattedMessage } from 'react-intl'
import { PortalIntlProvider } from '@/components/portal-intl-provider'
import { loadMessages, loadWidgetMessages } from '@/lib/shared/i18n'
import { htmlLangDir } from '@/lib/shared/document-locale'

describe('Russian locale runtime wiring', () => {
  it('loads the Russian catalog and widget slice without falling back to English', async () => {
    const [en, ru, widget] = await Promise.all([
      loadMessages('en'),
      loadMessages('ru'),
      loadWidgetMessages('ru'),
    ])
    expect(ru['portal.header.nav.roadmap']).toBe('Дорожная карта')
    expect(ru['portal.header.nav.roadmap']).not.toBe(en['portal.header.nav.roadmap'])
    expect(widget['widget.home.form.submit']).toBe('Опубликовать')
    expect(widget['helpAskAi.sources']).toBe('Источники')
    expect(htmlLangDir('ru')).toEqual({ lang: 'ru', dir: 'ltr' })
  })

  it('renders Russian on the first render when the server supplies messages', async () => {
    const messages = await loadMessages('ru')
    render(
      <PortalIntlProvider locale="ru" messages={messages}>
        <span data-testid="russian-ssr">
          <FormattedMessage id="portal.header.nav.roadmap" defaultMessage="Roadmap" />
        </span>
      </PortalIntlProvider>
    )
    expect(screen.getByTestId('russian-ssr').textContent).toBe('Дорожная карта')
  })

  it('loads Russian asynchronously through the portal provider', async () => {
    render(
      <PortalIntlProvider locale="ru">
        <span data-testid="russian-async">
          <FormattedMessage id="widget.postDetail.comments" values={{ count: 3 }} />
        </span>
      </PortalIntlProvider>
    )
    await waitFor(() => expect(screen.getByTestId('russian-async').textContent).toBe('3 комментария'))
  })

  it('formats Russian plurals, rich text, dates, and numbers with the real Intl runtime', async () => {
    const messages = await loadMessages('ru')
    const errors: unknown[] = []
    const intl = createIntl({ locale: 'ru', messages, onError: (error) => errors.push(error) })
    // Russian picks one/few/many by the count (3 is `few`, 21 is `one`).
    for (const [count, form] of [
      [0, 'комментариев'],
      [1, 'комментарий'],
      [2, 'комментария'],
      [21, 'комментарий'],
    ] as const) {
      expect(intl.formatMessage({ id: 'widget.postDetail.comments' }, { count })).toBe(
        `${count} ${form}`
      )
    }
    expect(
      intl.formatMessage({ id: 'automation.whoRepliesFirst.step1' }, { b: (chunks) => chunks })
    ).toBe('ИИ-агент отвечает мгновенно, когда включён, круглосуточно.')
    expect(intl.formatNumber(1234.5)).toBe(new Intl.NumberFormat('ru').format(1234.5))
    const date = new Date('2026-10-08T00:00:00Z')
    const dateOptions = { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' } as const
    expect(intl.formatDate(date, dateOptions)).toBe(
      new Intl.DateTimeFormat('ru', dateOptions).format(date)
    )
    expect(errors).toEqual([])
  })
})
