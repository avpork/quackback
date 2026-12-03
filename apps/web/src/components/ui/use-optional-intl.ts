// Re-exported, not re-implemented.
//
// The hook lives in `lib/client/use-optional-intl` because BOTH trees need it:
// `components/**` renders with it, and `lib/client/mutations/**` calls it to word a
// toast. `lib/` may not import from `components/` (an oxlint no-restricted-imports
// rule, "lib/ must not import from components/"), so keeping the only copy in
// components/ forced that violation. The implementation moved down a layer and this
// path stays for the many existing `@/components/ui/use-optional-intl` importers.
export { useOptionalIntl } from '@/lib/client/use-optional-intl'
