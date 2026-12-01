import { describe, it, expect } from 'vitest'
import { documentLocale, htmlLangDir } from '../document-locale'

// The argument is the matched route-id chain (root -> leaf), as exposed by
// useRouterState's `matches`.
//
// These used to pass `zh-cn`/`zh-tw`/`ar`: locales whose catalogs this fork
// removed. `resolved` is a SupportedLocale, so only `en` and `ru` are left to
// pass. RTL is still handled by htmlLangDir (`?rtl=1`, isRtlLocale), but no
// shipped locale is RTL, so nothing here can exercise it any more.
describe('documentLocale', () => {
  it('localizes any page under the portal layout', () => {
    expect(documentLocale(['__root__', '/_portal', '/_portal/'], 'ru')).toBe('ru')
    expect(documentLocale(['__root__', '/_portal', '/_portal/hc'], 'ru')).toBe('ru')
  })
  it('localizes the standalone auth and widget routes', () => {
    expect(documentLocale(['__root__', '/auth/reset-password'], 'ru')).toBe('ru')
    expect(documentLocale(['__root__', '/widget'], 'ru')).toBe('ru')
    expect(documentLocale(['__root__', '/unsubscribe'], 'ru')).toBe('ru')
  })
  it('localizes the AI & Automation pages under settings and the workflow builder', () => {
    for (const id of [
      '/admin/settings/agent',
      '/admin/settings/copilot',
      '/admin/settings/skills',
      '/admin/settings/connectors',
      '/admin/settings/connectors_/$connectorId',
      '/admin/settings/workflows',
      '/admin/settings_/workflows/$workflowId',
    ]) {
      expect(documentLocale(['__root__', '/admin', id], 'ru'), id).toBe('ru')
    }
  })
  it('keeps the other settings pages on the default', () => {
    for (const id of [
      '/admin/settings',
      '/admin/settings/general',
      '/admin/settings/agents',
      '/admin/settings/integrations',
      '/admin/settings/widget',
    ]) {
      expect(documentLocale(['__root__', '/admin', '/admin/settings', id], 'ru'), id).toBe('en')
    }
  })
  it('keeps untranslated auth utility pages on the default locale', () => {
    // These render hard-coded English with no IntlProvider — labeling them
    // `lang="ru"` would misstate the language. (The old comment named
    // `lang="ar" dir="rtl"`, but no RTL locale ships here any more.)
    expect(documentLocale(['__root__', '/auth/login'], 'ru')).toBe('en')
    expect(documentLocale(['__root__', '/auth/signup'], 'ru')).toBe('en')
    expect(documentLocale(['__root__', '/auth/two-factor'], 'ru')).toBe('en')
    expect(documentLocale(['__root__', '/auth/auth-complete'], 'ru')).toBe('en')
    expect(documentLocale(['__root__', '/auth/widget-handoff'], 'ru')).toBe('en')
  })
  it('keeps the admin app (incl. its English-first login) and system routes on the default', () => {
    // /admin/login renders an English heading + email stage on first paint, so
    // it stays English until that copy is localized.
    expect(documentLocale(['__root__', '/admin/login'], 'ru')).toBe('en')
    expect(documentLocale(['__root__', '/admin/posts'], 'ru')).toBe('en')
    expect(documentLocale(['__root__', '/onboarding'], 'ru')).toBe('en')
    expect(documentLocale(['__root__', '/apps'], 'ru')).toBe('en')
    expect(documentLocale(['__root__', '/verify-magic-link'], 'ru')).toBe('en')
  })
})

describe('htmlLangDir', () => {
  it('emits the locale as its BCP-47 lang', () => {
    // The region-upper-casing branch (`zh-cn` -> `zh-CN`, `pt-br` -> `pt-BR`)
    // is unreachable now: neither shipped locale carries a region subtag.
    expect(htmlLangDir('en').lang).toBe('en')
    expect(htmlLangDir('ru').lang).toBe('ru')
  })
  it('sets dir from the locale', () => {
    expect(htmlLangDir('en').dir).toBe('ltr')
    expect(htmlLangDir('ru').dir).toBe('ltr')
  })
})
