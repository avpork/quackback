import { errorText } from '@/lib/client/error-text'
import { ENGLISH_INTL } from '@/components/ui/use-optional-intl'
import { useState } from 'react'
import { FormattedMessage, useIntl, type IntlShape } from 'react-intl'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { TrashIcon, XCircleIcon } from '@heroicons/react/24/solid'
import { SettingRow, SettingRows } from '@/components/admin/settings/setting-row'
import { SettingsCard } from '@/components/admin/settings/settings-card'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { InlineSpinner } from '@/components/admin/settings/inline-spinner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { settingsQueries } from '@/lib/client/queries/settings'
import { helpCenterQueries } from '@/lib/client/queries/help-center'
import {
  useUpdateHelpCenterSeo,
  useCreateHelpCenterRedirectRule,
  useDeleteHelpCenterRedirectRule,
  useEnableHelpCenterLocale,
  useDisableHelpCenterLocale,
  useUpdateHelpCenterLocaleChrome,
} from '@/lib/client/mutations/settings'
import { listArticlesFn } from '@/lib/server/functions/help-center'
import { SUPPORTED_LOCALES, type SupportedLocale } from '@/lib/shared/i18n'
import type { HelpCenterConfig } from '@/lib/shared/types/settings'
import { SectionDomainSettingsCard } from '@/components/admin/settings/section-domain-card'
import { LOCALE_NATIVE_NAMES } from '@/lib/shared/locale-names'
import { useLanguageNames } from '@/components/admin/settings/language/use-language-name'
import { AreaMessages } from '@/components/shared/area-messages'
import { AutoTranslateCard } from './auto-translate-card'

const LOCALE_LABELS: Record<string, string> = LOCALE_NATIVE_NAMES

interface LocaleChromeValues {
  homepageTitle: string
  homepageDescription: string
  searchPlaceholder: string
}

/** The reason the texts cannot be saved, or null when they can. */
export function localeChromeError(
  values: LocaleChromeValues,
  intl: IntlShape = ENGLISH_INTL
): string | null {
  if (!values.homepageTitle.trim()) {
    return intl.formatMessage({
      id: 'admin.settings.channels.helpCenterDomains.titleRequired',
      defaultMessage: 'Add a homepage title.',
    })
  }
  if (values.homepageTitle.length > 200) {
    return intl.formatMessage(
      {
        id: 'admin.settings.channels.helpCenterDomains.titleTooLong',
        defaultMessage: 'The homepage title can be up to {max, number} characters.',
      },
      { max: 200 }
    )
  }
  if (values.homepageDescription.length > 500) {
    return intl.formatMessage(
      {
        id: 'admin.settings.channels.helpCenterDomains.descriptionTooLong',
        defaultMessage: 'The homepage description can be up to {max, number} characters.',
      },
      { max: 500 }
    )
  }
  if (values.searchPlaceholder.length > 200) {
    return intl.formatMessage(
      {
        id: 'admin.settings.channels.helpCenterDomains.placeholderTooLong',
        defaultMessage: 'The search placeholder can be up to {max, number} characters.',
      },
      { max: 200 }
    )
  }
  return null
}

interface DomainsLanguagesTabProps {
  config: HelpCenterConfig
}

export function DomainsLanguagesTab({ config }: DomainsLanguagesTabProps) {
  return (
    <div className="space-y-6">
      <SectionDomainSettingsCard section="help" />
      <RedirectRulesCard />
      <IndexingCard indexable={config.seo.indexable} />
      <LocalesCard locales={config.locales} />
      <AutoTranslateCard autoTranslate={config.autoTranslate} locales={config.locales} />
    </div>
  )
}

// ============================================================================
// Redirect rules
// ============================================================================

function RedirectRulesCard() {
  const intl = useIntl()
  const rulesQuery = useQuery(settingsQueries.helpCenterRedirectRules())
  const deleteRule = useDeleteHelpCenterRedirectRule()
  const [deletingRuleId, setDeletingRuleId] = useState<string | null>(null)

  return (
    <SettingsCard
      title={intl.formatMessage({
        id: 'admin.settings.channels.helpCenterDomains.redirectsTitle',
        defaultMessage: 'Redirect rules',
      })}
      description={intl.formatMessage({
        id: 'admin.settings.channels.helpCenterDomains.redirectsDescription',
        defaultMessage: 'Redirect an old /hc path to a published article or category.',
      })}
    >
      <div className="space-y-3">
        {rulesQuery.isLoading ? (
          <div className="flex justify-center py-2">
            <InlineSpinner visible />
          </div>
        ) : rulesQuery.data && rulesQuery.data.length > 0 ? (
          <ul className="divide-y divide-border/50">
            {rulesQuery.data.map((rule) => (
              <li key={rule.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <code className="text-xs font-medium">{rule.path}</code>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {rule.targetLabel ? (
                      <FormattedMessage
                        id="admin.settings.channels.helpCenterDomains.ruleTarget"
                        defaultMessage={
                          '→ {type, select, category {Category} other {Article}} <name>"{label}"</name>'
                        }
                        values={{
                          type: rule.targetType,
                          label: rule.targetLabel,
                          name: (chunks) => <span dir="auto">{chunks}</span>,
                        }}
                      />
                    ) : (
                      <FormattedMessage
                        id="admin.settings.channels.helpCenterDomains.ruleTargetUnpublished"
                        defaultMessage="→ {type, select, category {Category} other {Article}} (unpublished)"
                        values={{ type: rule.targetType }}
                      />
                    )}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={intl.formatMessage({
                    id: 'admin.settings.channels.helpCenterDomains.deleteRule',
                    defaultMessage: 'Delete redirect rule',
                  })}
                  disabled={deleteRule.isPending}
                  onClick={() => setDeletingRuleId(rule.id)}
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-muted-foreground">
            <FormattedMessage
              id="admin.settings.channels.helpCenterDomains.noRules"
              defaultMessage="No redirect rules yet."
            />
          </p>
        )}
        <CreateRedirectRuleForm />
      </div>
      <ConfirmDialog
        open={deletingRuleId !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingRuleId(null)
        }}
        variant="destructive"
        title={intl.formatMessage({
          id: 'admin.settings.channels.helpCenterDomains.deleteRuleTitle',
          defaultMessage: 'Delete redirect rule?',
        })}
        description={intl.formatMessage({
          id: 'admin.settings.channels.helpCenterDomains.deleteRuleDescription',
          defaultMessage:
            'Visitors to the old path will get a not found page instead of being redirected.',
        })}
        confirmLabel={intl.formatMessage({
          id: 'admin.settings.channels.helpCenterDomains.deleteRule',
          defaultMessage: 'Delete redirect rule',
        })}
        onConfirm={() => {
          if (deletingRuleId) deleteRule.mutate(deletingRuleId)
        }}
      />
    </SettingsCard>
  )
}

function CreateRedirectRuleForm() {
  const intl = useIntl()
  const [path, setPath] = useState('')
  const [targetType, setTargetType] = useState<'article' | 'category'>('article')
  const [targetId, setTargetId] = useState('')
  const createRule = useCreateHelpCenterRedirectRule()

  const categoriesQuery = useQuery({
    ...helpCenterQueries.categories(),
    enabled: targetType === 'category',
  })
  const articlesQuery = useQuery({
    queryKey: ['help-center', 'redirect-target-articles'],
    queryFn: () => listArticlesFn({ data: { status: 'published', limit: 100 } }),
    enabled: targetType === 'article',
  })

  const options =
    targetType === 'article'
      ? (articlesQuery.data?.items ?? []).map((a) => ({ id: a.id, label: a.title }))
      : (categoriesQuery.data ?? [])
          .filter((c) => c.isPublic)
          .map((c) => ({ id: c.id, label: c.name }))

  const canSubmit = path.trim().startsWith('/') && !!targetId

  function handleSubmit() {
    createRule.mutate(
      { path: path.trim(), targetType, targetId },
      {
        onSuccess: () => {
          setPath('')
          setTargetId('')
        },
      }
    )
  }

  return (
    <div className="space-y-2 border-t border-border/50 pt-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto]">
        <Input
          value={path}
          onChange={(e) => setPath(e.target.value)}
          placeholder="/old-slug"
          // A path reads left to right in every language.
          dir="ltr"
          aria-label={intl.formatMessage({
            id: 'admin.settings.channels.helpCenterDomains.redirectPath',
            defaultMessage: 'Redirect path',
          })}
        />
        <Select
          value={targetType}
          onValueChange={(v) => {
            setTargetType(v as 'article' | 'category')
            setTargetId('')
          }}
        >
          <SelectTrigger className="w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="article">
              <FormattedMessage
                id="admin.settings.channels.helpCenterDomains.article"
                defaultMessage="Article"
              />
            </SelectItem>
            <SelectItem value="category">
              <FormattedMessage
                id="admin.settings.channels.helpCenterDomains.category"
                defaultMessage="Category"
              />
            </SelectItem>
          </SelectContent>
        </Select>
        <Select value={targetId} onValueChange={setTargetId}>
          <SelectTrigger>
            <SelectValue
              placeholder={intl.formatMessage(
                {
                  id: 'admin.settings.channels.helpCenterDomains.chooseTarget',
                  defaultMessage:
                    '{type, select, category {Choose category…} other {Choose article…}}',
                },
                { type: targetType }
              )}
            />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.id} value={o.id}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          disabled={!canSubmit || createRule.isPending}
          onClick={handleSubmit}
        >
          <InlineSpinner visible={createRule.isPending} />
          <FormattedMessage
            id="admin.settings.channels.helpCenterDomains.addRule"
            defaultMessage="Add rule"
          />
        </Button>
      </div>
      {createRule.isError && (
        <p className="flex items-center gap-1 text-xs text-destructive">
          <XCircleIcon className="h-3.5 w-3.5" />
          {errorText(
            createRule.error,
            intl.formatMessage({
              id: 'admin.settings.channels.helpCenterDomains.createRuleFailed',
              defaultMessage: 'Could not create rule',
            })
          )}
        </p>
      )}
    </div>
  )
}

// ============================================================================
// Indexing
// ============================================================================

function IndexingCard({ indexable }: { indexable: boolean }) {
  const intl = useIntl()
  const updateSeo = useUpdateHelpCenterSeo()
  const [checked, setChecked] = useState(indexable)

  function handleChange(next: boolean) {
    setChecked(next)
    updateSeo.mutate({ indexable: next }, { onError: () => setChecked(!next) })
  }

  return (
    <SettingsCard
      title={intl.formatMessage({
        id: 'admin.settings.channels.helpCenterDomains.indexingTitle',
        defaultMessage: 'Indexing',
      })}
      description={intl.formatMessage({
        id: 'admin.settings.channels.helpCenterDomains.indexingDescription',
        defaultMessage: 'Control whether search engines can crawl /hc.',
      })}
    >
      <SettingRows>
        <SettingRow
          label={intl.formatMessage({
            id: 'admin.settings.channels.helpCenterDomains.indexable',
            defaultMessage: 'Allow search engines to index the help center',
          })}
          htmlFor="hc-indexable"
          description={intl.formatMessage({
            id: 'admin.settings.channels.helpCenterDomains.indexableDescription',
            defaultMessage:
              'Off adds a noindex tag to every /hc page and removes it from the sitemap and robots.txt',
          })}
          control={<Switch id="hc-indexable" checked={checked} onCheckedChange={handleChange} />}
        />
      </SettingRows>
    </SettingsCard>
  )
}

// ============================================================================
// Locales
// ============================================================================

function LocalesCard({ locales }: { locales: HelpCenterConfig['locales'] }) {
  const intl = useIntl()
  const enableLocale = useEnableHelpCenterLocale()
  const disableLocale = useDisableHelpCenterLocale()
  const candidates = SUPPORTED_LOCALES.filter(
    (l) => l !== locales.default && !locales.additional.includes(l)
  )
  const [pendingLocale, setPendingLocale] = useState<SupportedLocale | ''>('')

  return (
    <SettingsCard
      title={intl.formatMessage({
        id: 'admin.settings.channels.helpCenterDomains.languagesTitle',
        defaultMessage: 'Languages',
      })}
      description={intl.formatMessage({
        id: 'admin.settings.channels.helpCenterDomains.languagesDescription',
        defaultMessage: 'Add a language to translate your articles and collections into it.',
      })}
    >
      <div className="space-y-4">
        <ul className="divide-y divide-border/50">
          <AreaMessages area="languageSettings">
            <MainLanguageRow locale={locales.default} />
          </AreaMessages>
          {locales.additional.map((locale) => (
            <LocaleRow
              key={locale}
              locale={locale}
              chrome={locales.chrome[locale]}
              onDisable={() => disableLocale.mutate(locale as SupportedLocale)}
              disabling={disableLocale.isPending}
            />
          ))}
        </ul>

        {candidates.length > 0 && (
          <div className="flex items-center gap-2">
            <Select
              value={pendingLocale}
              onValueChange={(v) => setPendingLocale(v as SupportedLocale)}
            >
              <SelectTrigger className="w-48">
                <SelectValue
                  placeholder={intl.formatMessage({
                    id: 'admin.settings.channels.helpCenterDomains.addLanguage',
                    defaultMessage: 'Add a language…',
                  })}
                />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((l) => (
                  <SelectItem key={l} value={l}>
                    {LOCALE_LABELS[l] ?? l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              disabled={!pendingLocale || enableLocale.isPending}
              onClick={() => {
                if (!pendingLocale) return
                enableLocale.mutate(
                  {
                    locale: pendingLocale,
                    chrome: {
                      homepageTitle: 'How can we help?',
                      homepageDescription: '',
                      searchPlaceholder: '',
                    },
                  },
                  { onSuccess: () => setPendingLocale('') }
                )
              }}
            >
              <InlineSpinner visible={enableLocale.isPending} />
              <FormattedMessage
                id="admin.settings.channels.helpCenterDomains.add"
                defaultMessage="Add"
              />
            </Button>
          </div>
        )}
        {enableLocale.isError && (
          <p className="text-xs text-destructive">
            {errorText(
              enableLocale.error,
              intl.formatMessage({
                id: 'admin.settings.channels.helpCenterDomains.enableFailed',
                defaultMessage: 'Could not add that language',
              })
            )}
          </p>
        )}
      </div>
    </SettingsCard>
  )
}

/** The main language, which is set on Settings > General, not here. */
function MainLanguageRow({ locale }: { locale: string }) {
  const { name } = useLanguageNames()
  return (
    <li className="flex items-center justify-between gap-4 py-3" data-testid="hc-main-language">
      <span className="text-sm font-medium">{name(locale)}</span>
      <span className="text-[13px] text-muted-foreground">
        <FormattedMessage
          id="admin.settings.language.helpCenter.main"
          defaultMessage="Main language"
        />
        {' · '}
        <Link
          to="/admin/settings/general"
          className="text-foreground underline-offset-4 hover:underline"
        >
          <FormattedMessage
            id="admin.settings.language.helpCenter.change"
            defaultMessage="Change in General"
          />
        </Link>
      </span>
    </li>
  )
}

function LocaleRow({
  locale,
  chrome,
  onDisable,
  disabling,
}: {
  locale: string
  chrome: HelpCenterConfig['locales']['chrome'][string] | undefined
  onDisable: () => void
  disabling: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [homepageTitle, setHomepageTitle] = useState(chrome?.homepageTitle ?? '')
  const [homepageDescription, setHomepageDescription] = useState(chrome?.homepageDescription ?? '')
  const [searchPlaceholder, setSearchPlaceholder] = useState(chrome?.searchPlaceholder ?? '')
  const intl = useIntl()
  const updateChrome = useUpdateHelpCenterLocaleChrome()
  const [invalid, setInvalid] = useState<string | null>(null)

  function save() {
    const next = { homepageTitle, homepageDescription, searchPlaceholder }
    const saved = {
      homepageTitle: chrome?.homepageTitle ?? '',
      homepageDescription: chrome?.homepageDescription ?? '',
      searchPlaceholder: chrome?.searchPlaceholder ?? '',
    }
    if (
      next.homepageTitle === saved.homepageTitle &&
      next.homepageDescription === saved.homepageDescription &&
      next.searchPlaceholder === saved.searchPlaceholder
    ) {
      setInvalid(null)
      return
    }
    const error = localeChromeError(next, intl)
    setInvalid(error)
    if (error) return
    updateChrome.mutate({ locale: locale as SupportedLocale, chrome: next })
  }

  return (
    <li className="py-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{LOCALE_LABELS[locale] ?? locale}</span>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setEditing((v) => !v)}>
            {editing
              ? intl.formatMessage({
                  id: 'admin.settings.channels.helpCenterDomains.close',
                  defaultMessage: 'Close',
                })
              : intl.formatMessage({
                  id: 'admin.settings.channels.helpCenterDomains.editTexts',
                  defaultMessage: 'Edit texts',
                })}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={intl.formatMessage(
              {
                id: 'admin.settings.channels.helpCenterDomains.removeLanguage',
                defaultMessage: 'Remove {language}',
              },
              { language: LOCALE_LABELS[locale] ?? locale }
            )}
            disabled={disabling}
            onClick={onDisable}
          >
            <TrashIcon className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
      {editing && (
        <div className="mt-3 space-y-2">
          <Input
            value={homepageTitle}
            onChange={(e) => setHomepageTitle(e.target.value)}
            onBlur={save}
            placeholder={intl.formatMessage({
              id: 'admin.settings.channels.helpCenterDomains.homepageTitle',
              defaultMessage: 'Homepage title',
            })}
            aria-label={intl.formatMessage({
              id: 'admin.settings.channels.helpCenterDomains.homepageTitle',
              defaultMessage: 'Homepage title',
            })}
          />
          <Input
            value={homepageDescription}
            onChange={(e) => setHomepageDescription(e.target.value)}
            onBlur={save}
            placeholder={intl.formatMessage({
              id: 'admin.settings.channels.helpCenterDomains.homepageDescription',
              defaultMessage: 'Homepage description',
            })}
            aria-label={intl.formatMessage({
              id: 'admin.settings.channels.helpCenterDomains.homepageDescription',
              defaultMessage: 'Homepage description',
            })}
          />
          <Input
            value={searchPlaceholder}
            onChange={(e) => setSearchPlaceholder(e.target.value)}
            onBlur={save}
            placeholder={intl.formatMessage({
              id: 'admin.settings.channels.helpCenterDomains.searchPlaceholder',
              defaultMessage: 'Search placeholder',
            })}
            aria-label={intl.formatMessage({
              id: 'admin.settings.channels.helpCenterDomains.searchPlaceholder',
              defaultMessage: 'Search placeholder',
            })}
          />
          {invalid && (
            <p role="alert" className="text-xs text-destructive">
              {invalid}
            </p>
          )}
        </div>
      )}
    </li>
  )
}
