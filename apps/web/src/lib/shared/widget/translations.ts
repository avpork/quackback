/**
 * Admin-provided per-locale overrides for messenger welcome/offline copy. The
 * base (untranslated) fields on the config stay the fallback; a locale override
 * wins when present.
 */
export interface WidgetContentTranslation {
  welcomeMessage?: string
  offlineMessage?: string
}

/** Locale code -> overrides. Empty/absent means the base copy is used. */
export type WidgetTranslations = Record<string, WidgetContentTranslation>

/**
 * Display names for admin translation pickers (messenger). One entry per locale
 * the product ships; this fork ships English and Russian (see
 * SUPPORTED_LOCALES in lib/shared/i18n.ts for why).
 */
export const WIDGET_LOCALE_LABELS: Record<string, string> = {
  en: 'English',
  ru: 'Русский',
}

/**
 * The overrides that apply for `locale`: an exact match first, then the base
 * language (so `ru-RU` falls back to `ru`), then nothing. Callers apply the
 * result over the base field with `?? base`.
 */
export function widgetTranslationFor(
  translations: WidgetTranslations | undefined,
  locale: string | undefined | null
): WidgetContentTranslation {
  if (!translations || !locale) return {}
  return translations[locale] ?? translations[locale.split('-')[0]] ?? {}
}
