/**
 * Settings > Portal's summary of what is live, row by row, read the way the
 * Customise page reads it.
 */
import { type ThemeConfig, type ThemeMode } from '@/lib/shared/theme'
import { customFontStack } from '@/lib/shared/theme/fonts'
import { advancedCssRemainder } from '@/lib/shared/theme/readable-css'
import { isAutoColour } from '@/lib/shared/theme/colour-setters'
import { isEmptyTiptapDoc } from '@/lib/shared/utils/is-empty-tiptap-doc'
import { seedNavEditorItems } from '@/lib/shared/portal-header-nav'
import type { PortalConfig } from '@/lib/shared/types/settings'
import { buildInitialCss, fontOf, palettesOf, radiusOf } from '@/lib/shared/theme/theme-css'
import { hexOrNull, pickedHex } from './picked-hex'
import { cornersName, fontName } from './font-shape-names'

export interface SummaryRow {
  label: string
  /** Catalog keys for `label` / `value`; the card formats through them when they
   *  are set. Optional because this module also builds rows whose text is already
   *  final (a pluralised sentence, a computed count), and `portalSummary` does not
   *  currently set them — the English is the default. */
  labelId?: string
  value: string
  valueId?: string
  /** A colour swatch beside the value. */
  swatch?: string
}

const MODE_NAMES: Record<ThemeMode, string> = {
  light: 'Light',
  dark: 'Dark',
  user: 'Visitor chooses',
}

export function portalSummary(live: {
  theme: ThemeConfig
  customCss: string
  portal: Partial<Pick<PortalConfig, 'nav' | 'welcomeCard'>>
  logoUrl: string | null
  headerLogo: { url: string | null; displayMode: string | null } | null
  /** Built-in tabs whose product is off. */
  gatedTypes: ReadonlySet<string>
}): SummaryRow[] {
  const themeMode = live.theme.themeMode ?? 'user'
  const cssText = buildInitialCss(live.customCss, live.theme)
  const mode = themeMode === 'dark' ? 'dark' : 'light'
  const palette = palettesOf(cssText)[mode]
  const primary = pickedHex(palette, 'primary') ?? ''
  const background = hexOrNull(palette.background) ?? ''
  const backgroundAuto = isAutoColour(palette, 'background', mode)
  const buttons = live.theme.buttonShape === 'corners' ? 'matching buttons' : 'pill buttons'
  const tabs = seedNavEditorItems(live.portal.nav).filter(
    (item) =>
      item.enabled !== false &&
      !live.gatedTypes.has(item.type) &&
      (item.type !== 'link' || item.url)
  ).length
  const welcome = live.portal.welcomeCard?.body
  // What the header shows, in the words the Header and tabs section uses.
  const header =
    live.headerLogo?.displayMode === 'custom_logo' && live.headerLogo.url
      ? 'Logo'
      : live.logoUrl
        ? 'Icon and name'
        : 'Name'

  return [
    {
      label: 'Header',
      labelId: 'admin.settings.portalCustomise.summary.header',
      value: header,
    },
    {
      label: 'Light and dark',
      labelId: 'admin.settings.portalCustomise.summary.lightAndDark',
      value: MODE_NAMES[themeMode],
    },
    {
      label: 'Main colour',
      labelId: 'admin.settings.portalCustomise.summary.mainColour',
      value: primary,
      swatch: primary,
    },
    {
      label: 'Background',
      labelId: 'admin.settings.portalCustomise.summary.background',
      value: backgroundAuto ? 'Auto' : background,
      swatch: background,
    },
    {
      label: 'Font',
      labelId: 'admin.settings.portalCustomise.summary.font',
      // An uploaded family, when the theme writes it; else the font in use.
      value: customFontStack(live.theme.customFont)
        ? live.theme.customFont!.family
        : fontName(fontOf(cssText, themeMode)),
    },
    {
      label: 'Corners',
      labelId: 'admin.settings.portalCustomise.summary.corners',
      value: `${cornersName(radiusOf(cssText, themeMode))}, ${buttons}`,
    },
    {
      label: 'Navigation',
      labelId: 'admin.settings.portalCustomise.summary.navigation',
      value: tabs === 1 ? '1 tab' : `${tabs} tabs`,
    },
    {
      label: 'Welcome message',
      labelId: 'admin.settings.portalCustomise.summary.welcomeMessage',
      value: welcome && !isEmptyTiptapDoc(welcome) ? 'Shown' : 'Off',
    },
    {
      label: 'Advanced CSS',
      labelId: 'admin.settings.portalCustomise.summary.advancedCss',
      value: advancedCssRemainder(live.customCss).trim() ? 'Own rules' : 'Theme only',
    },
  ]
}
