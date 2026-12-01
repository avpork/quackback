import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import {
  normalizeLocale,
  resolveLocale,
  isRtlLocale,
  SUPPORTED_LOCALES,
  DEFAULT_LOCALE,
  isViewerMessage,
  loadAreaMessages,
  seedAreaMessages,
  loadMessages,
  loadPortalMessages,
  loadViewerMessages,
  loadWidgetMessages,
  loadAskMessages,
  isAskMessage,
  adminSeedMessages,
  loadAdminMessages,
  isServerOnlyMessage,
  isTourMessage,
  loadTourMessages,
  isSheetMessage,
  loadSheetMessages,
  isLaunchMessage,
  loadLaunchMessages,
  isUnsubscribeMessage,
  loadUnsubscribeMessages,
  messageArea,
  withoutPageScopedMessages,
  isSetupWizardMessage,
  loadOnboardingMessages,
  SETUP_WIZARD_MESSAGE_PREFIXES,
} from '../i18n'

describe('normalizeLocale', () => {
  it('returns exact match for supported locale', () => {
    expect(normalizeLocale('en')).toBe('en')
    expect(normalizeLocale('ru')).toBe('ru')
  })
  it('strips region to find base locale', () => {
    expect(normalizeLocale('ru-RU')).toBe('ru')
    expect(normalizeLocale('en-GB')).toBe('en')
  })
  it('returns null for locales without message catalogs', () => {
    expect(normalizeLocale('ja-JP')).toBeNull()
    expect(normalizeLocale('it')).toBeNull()
  })
  it('returns null for unsupported locale', () => {
    expect(normalizeLocale('zz')).toBeNull()
    expect(normalizeLocale('xx-YY')).toBeNull()
  })
  it('handles case insensitivity', () => {
    expect(normalizeLocale('EN')).toBe('en')
    expect(normalizeLocale('RU-ru')).toBe('ru')
  })
  it('returns null for empty or invalid input', () => {
    expect(normalizeLocale('')).toBeNull()
    expect(normalizeLocale('not-a-locale-at-all')).toBeNull()
  })
  // This fork ships en and ru alone. A locale whose catalog was removed is
  // unsupported: normalizeLocale returns null rather than a code no catalog
  // backs, so resolving one below falls through to English. Chinese was
  // script-sensitive while both its catalogs shipped (Simplified zh-cn vs
  // Traditional zh-tw); neither does now, so every zh tag falls through too.
  it('returns null for a locale whose catalog is no longer shipped', () => {
    expect(normalizeLocale('de')).toBeNull()
    expect(normalizeLocale('fr-FR')).toBeNull()
    expect(normalizeLocale('nl-NL')).toBeNull()
    expect(normalizeLocale('pl')).toBeNull()
    expect(normalizeLocale('th-TH')).toBeNull()
    expect(normalizeLocale('uk')).toBeNull()
    expect(normalizeLocale('pt-BR')).toBeNull()
    expect(normalizeLocale('zh-CN')).toBeNull()
    expect(normalizeLocale('zh-Hant')).toBeNull()
  })
  it('keeps "uk" (Ukrainian) and "en-GB" (British English) apart', () => {
    // "uk" is the ISO 639-1 language code for Ukrainian, not a region subtag —
    // British English arrives as "en-GB" and strips to "en", never to "uk".
    expect(normalizeLocale('en-GB')).toBe('en')
  })
})

describe('resolveLocale', () => {
  it('returns first supported locale from Accept-Language header', () => {
    expect(resolveLocale('ru-RU,ru;q=0.9,en;q=0.8')).toBe('ru')
    expect(resolveLocale('en-US,en;q=0.9,ru;q=0.8')).toBe('en')
  })
  it('falls back to default when no supported locale found', () => {
    expect(resolveLocale('zz,xx;q=0.5')).toBe('en')
    expect(resolveLocale('')).toBe('en')
    expect(resolveLocale(null)).toBe('en')
  })
  it('falls back to default for a locale whose catalog was removed', () => {
    // German, French, Polish, Thai, Dutch, Ukrainian, Portuguese and both
    // Chinese catalogs no longer ship, so their tags resolve to English.
    expect(resolveLocale('de,en;q=0.5')).toBe('en')
    expect(resolveLocale('fr-FR,fr;q=0.9,en;q=0.8')).toBe('en')
    expect(resolveLocale('pl-PL,pl;q=0.9,en;q=0.8')).toBe('en')
    expect(resolveLocale('th-TH,th;q=0.9,en;q=0.8')).toBe('en')
    expect(resolveLocale('nl-NL,nl;q=0.9,en;q=0.8')).toBe('en')
    expect(resolveLocale('uk-UA,uk;q=0.9,en;q=0.8')).toBe('en')
    expect(resolveLocale('pt-BR,pt;q=0.9,en;q=0.8')).toBe('en')
    expect(resolveLocale('zh-CN,zh;q=0.9,en;q=0.8')).toBe('en')
    expect(resolveLocale('zh-TW,zh;q=0.9,en;q=0.8')).toBe('en')
  })
  it('respects quality weights', () => {
    expect(resolveLocale('en;q=0.5,ru;q=0.9')).toBe('ru')
  })
  it('ignores entries marked not-acceptable with q=0', () => {
    // RFC 7231: q=0 means the client explicitly rejects that language. Without
    // the filter "ru" would be picked; rejected, it leaves nothing supported.
    expect(resolveLocale('ru;q=0')).toBe('en')
    expect(resolveLocale('ru;q=0,xx;q=0.5')).toBe('en')
  })
  it('returns explicit locale when provided', () => {
    expect(resolveLocale('en,en;q=0.5', 'ru')).toBe('ru')
  })
  it('falls back to header when explicit locale is unsupported', () => {
    // "de" no longer normalizes, so the header's "ru" wins instead.
    expect(resolveLocale('ru,en;q=0.5', 'de')).toBe('ru')
  })
  it('ignores an explicit locale whose catalog was removed', () => {
    expect(resolveLocale('en', 'zh-Hant')).toBe('en')
    expect(resolveLocale('en', 'zh-CN')).toBe('en')
    expect(resolveLocale('en', 'de-AT')).toBe('en')
  })
})

describe('isRtlLocale', () => {
  it('returns true for RTL locales', () => {
    expect(isRtlLocale('ar')).toBe(true)
    expect(isRtlLocale('he')).toBe(true)
    expect(isRtlLocale('fa')).toBe(true)
    expect(isRtlLocale('ur')).toBe(true)
  })
  it('returns false for LTR locales', () => {
    expect(isRtlLocale('en')).toBe(false)
    expect(isRtlLocale('ru')).toBe(false)
  })
})

describe('SUPPORTED_LOCALES', () => {
  it('includes en as default', () => {
    expect(SUPPORTED_LOCALES).toContain('en')
  })
  it('includes ru', () => {
    expect(SUPPORTED_LOCALES).toContain('ru')
  })
  // This fork ships exactly the languages its client needs: English and
  // Russian. Keeping upstream's other catalogs would mean translating every
  // new string eleven more times (and the parity gate rejects a catalog entry
  // that merely repeats the English). See SUPPORTED_LOCALES' own doc.
  it('ships exactly en and ru', () => {
    expect([...SUPPORTED_LOCALES].sort()).toEqual(['en', 'ru'])
  })
  it('DEFAULT_LOCALE is en', () => {
    expect(DEFAULT_LOCALE).toBe('en')
  })
})

describe('viewer strings', () => {
  it('are left out of the catalogs pages seed and kept for the viewer', async () => {
    const [all, widget, portal, viewer] = await Promise.all([
      loadMessages('ru'),
      loadWidgetMessages('ru'),
      loadPortalMessages('ru'),
      loadViewerMessages('ru'),
    ])
    for (const seeded of [widget, portal, adminSeedMessages(all)]) {
      expect(Object.keys(seeded).filter(isViewerMessage)).toEqual([])
      expect(seeded['files.download']).toBe(all['files.download'])
    }
    expect(viewer['files.viewer.close']).toBe('Закрыть')
    expect(Object.keys(viewer).length).toBeGreaterThan(0)
    expect(Object.keys(viewer).every(isViewerMessage)).toBe(true)
  })
})

describe('unsubscribe page strings', () => {
  it('are seeded by that page alone, translated, and by no shared surface', async () => {
    const [all, widget, portal, unsubscribe] = await Promise.all([
      loadMessages('ru'),
      loadWidgetMessages('ru'),
      loadPortalMessages('ru'),
      loadUnsubscribeMessages('ru'),
    ])
    for (const seeded of [widget, portal, adminSeedMessages(all)]) {
      expect(Object.keys(seeded).filter(isUnsubscribeMessage)).toEqual([])
    }
    expect(unsubscribe['unsubscribe.button']).toBe('Отписаться')
    expect(Object.keys(unsubscribe).every(isUnsubscribeMessage)).toBe(true)
  })

  it('are seeded by that page alone', async () => {
    const [all, portal, page] = await Promise.all([
      loadMessages('ru'),
      loadPortalMessages('ru'),
      loadUnsubscribeMessages('ru'),
    ])
    const isUnsubscribe = (key: string) => key.startsWith('unsubscribe.')
    expect(Object.keys(page).length).toBeGreaterThan(30)
    expect(Object.keys(page).every(isUnsubscribe)).toBe(true)
    expect(page['unsubscribe.button']).toBe(all['unsubscribe.button'])
    expect(Object.keys(portal).filter(isUnsubscribe)).toEqual([])
    expect(Object.keys(adminSeedMessages(all)).filter(isUnsubscribe)).toEqual([])
    // The post page's resubscribe banner is portal copy.
    expect(portal['portal.unsubscribeBanner.dismiss']).toBe(all['portal.unsubscribeBanner.dismiss'])
  })

  it('leaves nothing out of the admin catalog but the page-scoped strings', async () => {
    const all = await loadMessages('ru')
    const keys = Object.keys(all)
    const pageScoped = [
      isViewerMessage,
      isUnsubscribeMessage,
      isSetupWizardMessage,
      isTourMessage,
      isAskMessage,
      isSheetMessage,
      isLaunchMessage,
      isServerOnlyMessage,
      (key: string) => messageArea(key) !== null,
    ].map((scoped) => keys.filter(scoped).length)
    expect(
      pageScoped.reduce((sum, count) => sum + count, 0) + Object.keys(adminSeedMessages(all)).length
    ).toBe(keys.length)
  })
})

describe('setup wizard strings', () => {
  it('are seeded by the wizard and left out of the admin catalog', async () => {
    const [all, onboarding] = await Promise.all([loadMessages('ru'), loadOnboardingMessages('ru')])
    expect(Object.keys(adminSeedMessages(all)).filter(isSetupWizardMessage)).toEqual([])
    const wizard = Object.keys(all).filter(isSetupWizardMessage)
    expect(wizard.length).toBeGreaterThan(0)
    for (const key of wizard) expect(onboarding[key]).toBe(all[key])
  })

  // Leaving them out of the admin catalog is only safe while nothing outside
  // the wizard renders them.
  it('are rendered by the wizard alone', () => {
    const src = join(__dirname, '../../..')
    const wizardDirs = [
      'routes/onboarding',
      'components/onboarding/goal-selector',
      'components/onboarding/setup-steps',
    ]
    const offenders: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__' && entry.name !== 'locales') walk(path)
          continue
        }
        if (!/\.(tsx?|ts)$/.test(entry.name)) continue
        const rel = relative(src, path)
        if (wizardDirs.some((dir) => rel.startsWith(dir)) || rel === 'lib/shared/i18n.ts') continue
        const text = readFileSync(path, 'utf8')
        if (SETUP_WIZARD_MESSAGE_PREFIXES.some((prefix) => text.includes(`'${prefix}`)))
          offenders.push(rel)
      }
    }
    walk(src)
    expect(offenders).toEqual([])
  })
})

describe('Copilot and search strings', () => {
  it('leaves Copilot and search strings to the chunks that render them', async () => {
    const all = await loadMessages('ru')
    const seeded = adminSeedMessages(all)
    const ask = await loadAskMessages('ru')
    expect(Object.keys(seeded).filter(isAskMessage)).toEqual([])
    // The sidebar Search row renders on every admin page.
    expect(seeded['ask.search.row']).toBe(all['ask.search.row'])
    expect(ask['ask.composer.jumpTo']).toBe(all['ask.composer.jumpTo'])
    expect(ask['ask.destination.settings_portal']).toBe(all['ask.destination.settings_portal'])
    expect(Object.keys(ask).every(isAskMessage)).toBe(true)
  })
})

describe('admin seed', () => {
  it('leaves out the viewer, tour overlay and wizard strings and keeps the rest', async () => {
    const [all, tour] = await Promise.all([loadMessages('ru'), loadTourMessages('ru')])
    const seeded = adminSeedMessages(all)
    expect(Object.keys(seeded).filter(isViewerMessage)).toEqual([])
    expect(Object.keys(seeded).filter(isTourMessage)).toEqual([])
    expect(seeded['onboarding.goals.title']).toBeUndefined()
    expect(seeded['onboarding.workspace.title']).toBeUndefined()
    // Email copy is formatted on the server; no page renders it.
    expect(Object.keys(seeded).filter((key) => key.startsWith('email.'))).toEqual([])
    // So is the page a hostname that is not serving answers with.
    expect(Object.keys(seeded).filter((key) => key.startsWith('workspaceUnavailable.'))).toEqual([])
    expect(all['workspaceUnavailable.paused.title']).toBeTruthy()
    expect(all['email.onboarding.ready.heading']).toBeTruthy()
    // The tour's entry points and the launch plan stay seeded.
    expect(seeded['onboarding.tour.replay']).toBe(all['onboarding.tour.replay'])
    expect(seeded['onboarding.launch.title']).toBe(all['onboarding.launch.title'])
    expect(seeded['files.download']).toBe(all['files.download'])
    expect(tour['onboarding.tour.next']).toBe(all['onboarding.tour.next'])
    expect(Object.keys(tour).every(isTourMessage)).toBe(true)
    expect(Object.keys(tour).length).toBeGreaterThan(20)
  })
})

describe('public pages in English', () => {
  // As on admin pages: the code holds every message's English, so no page in
  // English seeds a catalog (see useIntlSetup, which then loads nothing either).
  it('seed nothing on the portal, widget, unsubscribe page or setup wizard', async () => {
    expect(await loadPortalMessages(DEFAULT_LOCALE)).toEqual({})
    expect(await loadWidgetMessages(DEFAULT_LOCALE)).toEqual({})
    expect(await loadUnsubscribeMessages(DEFAULT_LOCALE)).toEqual({})
    expect(await loadOnboardingMessages(DEFAULT_LOCALE)).toEqual({})
    expect(await seedAreaMessages(DEFAULT_LOCALE, 'helpCenter')).toEqual({})
  })

  it('seed the same slices as before in any other language', async () => {
    for (const load of [
      loadPortalMessages,
      loadWidgetMessages,
      loadUnsubscribeMessages,
      loadOnboardingMessages,
    ]) {
      expect(Object.keys(await load('ru')).length).toBeGreaterThan(10)
    }
    expect(await seedAreaMessages('ru', 'helpCenter')).toEqual(
      await loadAreaMessages('ru', 'helpCenter')
    )
  })
})

describe('admin catalog in English', () => {
  // Every message's code English is its en.json English (the default-messages
  // guard), so an English admin page renders from the code and seeds nothing.
  it('seeds nothing on an admin page in English', async () => {
    expect(await loadAdminMessages(DEFAULT_LOCALE)).toEqual({})
  })

  it('seeds the admin catalog in any other language', async () => {
    const [all, seeded] = await Promise.all([loadMessages('ru'), loadAdminMessages('ru')])
    expect(seeded).toEqual(adminSeedMessages(all))
    expect(Object.keys(seeded).length).toBeGreaterThan(1000)
  })

  it("leaves Home's and the Launch plan's strings to the code in English", async () => {
    expect(await loadLaunchMessages(DEFAULT_LOCALE)).toEqual({})
    expect(Object.keys(await loadLaunchMessages('ru')).length).toBeGreaterThan(60)
  })
})

describe('setup sheet strings', () => {
  it('load with the sheet, and no page seeds them', async () => {
    const [all, sheets] = await Promise.all([loadMessages('ru'), loadSheetMessages('ru')])
    const seeded = adminSeedMessages(all)
    expect(Object.keys(seeded).filter(isSheetMessage)).toEqual([])
    expect(seeded['onboarding.live.invite.title']).toBeUndefined()
    expect(sheets['onboarding.live.invite.title']).toBe(all['onboarding.live.invite.title'])
    expect(Object.keys(sheets).length).toBeGreaterThan(20)
    expect(Object.keys(sheets).every(isSheetMessage)).toBe(true)
  })
})

describe('launch plan strings', () => {
  it('are left to Home and the Launch plan page, while the dock keeps its own', async () => {
    const [all, launch] = await Promise.all([loadMessages('ru'), loadLaunchMessages('ru')])
    const seeded = adminSeedMessages(all)
    expect(Object.keys(seeded).filter(isLaunchMessage)).toEqual([])
    expect(seeded['onboarding.win.generic']).toBeUndefined()
    expect(seeded['onboarding.home.greeting']).toBeUndefined()
    // The sidebar dock and the tour's end card render on every page.
    for (const key of [
      'onboarding.launch.name',
      'onboarding.launch.stepOf',
      'onboarding.launch.done',
      'onboarding.launch.error',
    ]) {
      expect(seeded[key]).toBe(all[key])
    }
    expect(launch['onboarding.win.generic']).toBe(all['onboarding.win.generic'])
    expect(Object.keys(launch).length).toBeGreaterThan(60)
    expect(Object.keys(launch).every(isLaunchMessage)).toBe(true)
  })

  it("keep Home's counts and the first win's copy-link buttons out of other pages", async () => {
    const [all, launch] = await Promise.all([loadMessages('ru'), loadLaunchMessages('ru')])
    const seeded = adminSeedMessages(all)
    expect(Object.keys(seeded).filter((key) => key.startsWith('admin.overview.'))).toEqual([])
    for (const key of [
      'admin.overview.metric.waiting',
      'admin.overview.empty.feedback',
      'onboarding.launch.copyHelpCenterLink',
      'onboarding.launch.helpCenterLinkCopied',
      'onboarding.launch.copyStatusLink',
      'onboarding.launch.copyFailed',
    ]) {
      expect(seeded[key]).toBeUndefined()
      expect(launch[key]).toBe(all[key])
    }
    // The tour's end card offers it on any page.
    expect(seeded['onboarding.goalAction.installMessenger']).toBe(
      all['onboarding.goalAction.installMessenger']
    )
  })
})

describe('area strings', () => {
  it('are left out of the catalogs pages seed and load for their area', async () => {
    const [all, widget, portal, settings] = await Promise.all([
      loadMessages('ru'),
      loadWidgetMessages('ru'),
      loadPortalMessages('ru'),
      loadAreaMessages('ru', 'settings', 'notificationPreferences'),
    ])
    for (const seeded of [widget, portal, withoutPageScopedMessages(all)]) {
      expect(Object.keys(seeded).filter((key) => messageArea(key) !== null)).toEqual([])
    }
    expect(portal['portal.header.nav.feedback']).toBe(all['portal.header.nav.feedback'])
    expect(settings['portal.settings.profile.avatar.title']).toBe('Аватар')
    expect(settings['portal.settings.notifications.channel.inApp']).toBe('В приложении')
    expect(
      Object.keys(settings).every((key) =>
        ['settings', 'notificationPreferences'].includes(messageArea(key) ?? '')
      )
    ).toBe(true)
  })

  it('puts a key in the first area whose prefix it has', () => {
    expect(messageArea('portal.settings.notifications.saving')).toBe('notificationPreferences')
    expect(messageArea('portal.settings.profile.title')).toBe('settings')
    expect(messageArea('portal.hc.home.title')).toBe('helpCenter')
    expect(messageArea('portal.auth.twoFactor.verify')).toBe('twoFactor')
    expect(messageArea('common.errorPage.notFound.title')).toBe('errorPage')
    expect(messageArea('portal.auth.continue')).toBeNull()
    expect(messageArea('portal.header.nav.feedback')).toBeNull()
  })
})
