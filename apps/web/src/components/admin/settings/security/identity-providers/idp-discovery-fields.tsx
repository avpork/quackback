/**
 * Discovery inputs for a provider, in two parts.
 *
 * `<IdpDiscoveryFields>` is IdP-aware: per-kind shortcut fields (Okta domain,
 * Entra workspace, Keycloak base+realm) build the canonical discovery URL;
 * `other` takes the raw URL; `google` is a fixed URL with no input.
 *
 * `<ManualEndpointsFields>` is the escape hatch for an IdP with no discovery
 * document, and only ever renders for the `other` kind.
 */
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { getIdpShortcut, type IdpKind } from '../idp-shortcuts'

export function IdpDiscoveryFields({
  kind,
  discoveryUrl,
  disabled,
  onChange,
}: {
  kind: IdpKind
  discoveryUrl: string
  disabled: boolean
  onChange: (url: string) => void
}) {
  const intl = useOptionalIntl()
  const def = getIdpShortcut(kind)
  const [draft, setDraft] = useState<Record<string, string>>({})

  if (kind === 'other') {
    return (
      <div className="space-y-2">
        <Label htmlFor="idp-discovery">
          {intl.formatMessage({
            id: 'admin.settings.security.identityProviders.idpDiscovery.discoveryUrl',
            defaultMessage: 'Discovery URL',
          })}
        </Label>
        <Input
          id="idp-discovery"
          value={discoveryUrl}
          onChange={(e) => onChange(e.target.value)}
          placeholder={intl.formatMessage({
            id: 'admin.settings.security.identityProviders.idpDiscovery.discoveryUrlPlaceholder',
            defaultMessage: 'https://your-idp/.well-known/openid-configuration',
          })}
          disabled={disabled}
        />
      </div>
    )
  }

  if (def.fields.length === 0) {
    // Google: fixed discovery URL, seeded by the kind selector. No input.
    return null
  }

  const parsed = def.parse(discoveryUrl)
  const values = parsed ?? draft
  const apply = (next: Record<string, string>) => {
    setDraft(next)
    const url = def.build(next)
    if (url) onChange(url)
  }

  return (
    <div className="space-y-3">
      {def.fields.map((f) => (
        <div key={f.key} className="space-y-2">
          <Label htmlFor={`idp-field-${f.key}`}>
            {intl.formatMessage({ id: f.labelId, defaultMessage: f.label })}
          </Label>
          <Input
            id={`idp-field-${f.key}`}
            value={values[f.key] ?? ''}
            onChange={(e) => apply({ ...values, [f.key]: e.target.value })}
            placeholder={intl.formatMessage({
              id: f.placeholderId,
              defaultMessage: f.placeholder,
            })}
            disabled={disabled}
          />
          {f.help && <p className="text-xs text-muted-foreground">{f.help}</p>}
        </div>
      ))}
    </div>
  )
}

export type ManualEndpoints = {
  authorizationUrl: string
  tokenUrl: string
  userInfoUrl: string
  jwksUri: string
  issuer: string
}

export const EMPTY_MANUAL_ENDPOINTS: ManualEndpoints = {
  authorizationUrl: '',
  tokenUrl: '',
  userInfoUrl: '',
  jwksUri: '',
  issuer: '',
}

const MANUAL_FIELDS: {
  key: keyof ManualEndpoints
  labelId: string
  label: string
  placeholderId: string
  placeholder: string
}[] = [
  {
    key: 'authorizationUrl',
    labelId: 'admin.settings.security.identityProviders.manualEndpoints.authorizationUrl.label',
    label: 'Authorization URL',
    placeholderId: 'admin.settings.security.identityProviders.manualEndpoints.authorizationUrl.placeholder',
    placeholder: 'https://your-idp/authorize',
  },
  {
    key: 'tokenUrl',
    labelId: 'admin.settings.security.identityProviders.manualEndpoints.tokenUrl.label',
    label: 'Token URL',
    placeholderId: 'admin.settings.security.identityProviders.manualEndpoints.tokenUrl.placeholder',
    placeholder: 'https://your-idp/token',
  },
  {
    key: 'jwksUri',
    labelId: 'admin.settings.security.identityProviders.manualEndpoints.jwksUri.label',
    label: 'JWKS URI',
    placeholderId: 'admin.settings.security.identityProviders.manualEndpoints.jwksUri.placeholder',
    placeholder: 'https://your-idp/.well-known/jwks.json',
  },
  {
    key: 'issuer',
    labelId: 'admin.settings.security.identityProviders.manualEndpoints.issuer.label',
    label: 'Issuer',
    placeholderId: 'admin.settings.security.identityProviders.manualEndpoints.issuer.placeholder',
    placeholder: 'https://your-idp/',
  },
  {
    key: 'userInfoUrl',
    labelId: 'admin.settings.security.identityProviders.manualEndpoints.userInfoUrl.label',
    label: 'User info URL (optional)',
    placeholderId: 'admin.settings.security.identityProviders.manualEndpoints.userInfoUrl.placeholder',
    placeholder: 'https://your-idp/userinfo',
  },
]

/**
 * Manual OIDC endpoints for an IdP with no discovery document. Authorization +
 * Token are the minimum to sign in; adding JWKS URI + Issuer lets the SSO test
 * verify the ID token, which is what unlocks domain enforcement. Rendered only
 * for the `other` kind, inside Connection options.
 */
export function ManualEndpointsFields({
  values,
  disabled,
  onChange,
}: {
  values: ManualEndpoints
  disabled: boolean
  onChange: (patch: Partial<ManualEndpoints>) => void
}) {
  const intl = useOptionalIntl()
  return (
    <div className="space-y-3">
      {MANUAL_FIELDS.map((f) => (
        <div key={f.key} className="space-y-1.5">
          <Label htmlFor={`idp-manual-${f.key}`} className="text-xs">
            {intl.formatMessage({ id: f.labelId, defaultMessage: f.label })}
          </Label>
          <Input
            id={`idp-manual-${f.key}`}
            value={values[f.key]}
            onChange={(e) => onChange({ [f.key]: e.target.value })}
            placeholder={intl.formatMessage({
              id: f.placeholderId,
              defaultMessage: f.placeholder,
            })}
            disabled={disabled}
          />
        </div>
      ))}
    </div>
  )
}
