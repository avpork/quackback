// @vitest-environment happy-dom
/**
 * The toast region's accessible name follows the page language, and a surface
 * that picks its own language takes it over until it unmounts.
 *
 * The examples use the two languages this fork ships (see SUPPORTED_LOCALES in
 * lib/shared/i18n.ts). The subject is the mechanism — a page locale, an
 * overriding surface, and the release when that surface goes — not any
 * particular language, so it holds for whichever locales the catalog carries.
 */
import { cleanup, render, waitFor } from '@testing-library/react'
import { Profiler } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('next-themes', () => ({ useTheme: () => ({ theme: 'light' }) }))

import { Toaster } from '../sonner'
import { useToasterLocale } from '../use-toaster-locale'

afterEach(cleanup)

it('names the notifications region in the page language', () => {
  const { container } = render(<Toaster locale="ru" />)
  expect(container.querySelector('section')?.getAttribute('aria-label')).toMatch(/^Уведомления /)
})

function AdminSurface({ locale }: { locale: string }) {
  useToasterLocale(locale)
  return null
}

it('follows a surface that picks its own language, and lets go when it unmounts', async () => {
  // The page is English and a surface claims Russian; the toaster must take the
  // surface's word, then fall back to the page's when the surface unmounts.
  const { container, rerender } = render(
    <>
      <Toaster locale="en" />
      <AdminSurface locale="ru" />
    </>
  )
  const label = () => container.querySelector('section')?.getAttribute('aria-label')
  await waitFor(() => expect(label()).toMatch(/^Уведомления /))
  rerender(<Toaster locale="en" />)
  expect(label()).toMatch(/^Notifications /)
})

it('does not render again when a surface picks the language the page already has', async () => {
  let commits = 0
  render(
    <>
      <Profiler id="toaster" onRender={() => commits++}>
        <Toaster locale="en" />
      </Profiler>
      <AdminSurface locale="en" />
    </>
  )
  // Let the surface reach the toaster before counting.
  await import('../sonner')
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(commits).toBe(1)
})
