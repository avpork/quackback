import type { Control, FieldValues, Path } from 'react-hook-form'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { AutoGrowTextarea, TITLE_MAX_LENGTH, titleMaxLength } from './auto-grow-textarea'

export { TITLE_MAX_LENGTH, titleMaxLength }

export interface TitleInputProps<T extends FieldValues = FieldValues> {
  /**
   * The form's `control`. The third type argument is the TRANSFORMED values shape, which
   * the callers leave open; `unknown` is the honest type for it and satisfies react-hook-
   * form's own `Control<TFieldValues, TContext, TTransformedValues>` signature. `any` here
   * was flagged by the linter (`no-explicit-any`) and bought nothing.
   */
  control: Control<T, unknown, T>
  name?: Path<T>
  placeholder?: string
  autoFocus?: boolean
  /**
   * Visible label above the field. Passed per surface: the Feedback titles are renamed
   * to "Short suggestion name", while changelog entries and knowledge-base articles keep
   * their own wording, so a hardcoded label here would mislabel them.
   */
  label?: string
  /** Defaults to the shared limit; see `TITLE_MAX_LENGTH`. */
  maxLength?: number
  /** Defaults to on: a limit with no counter is an invisible wall. */
  showCounter?: boolean
}

/**
 * The react-hook-form binding for a post/article/changelog title.
 *
 * The field itself (a wrapping, growing textarea with a counter) is
 * `AutoGrowTextarea`; this only connects it to a form. The split exists because the
 * admin post card and the public composer hold their values outside react-hook-form and
 * would otherwise need their own copy of the counter and the height logic.
 */
export function TitleInput<T extends FieldValues = FieldValues>({
  control,
  name = 'title' as Path<T>,
  placeholder,
  autoFocus = false,
  label,
  maxLength = TITLE_MAX_LENGTH,
  showCounter = true,
}: TitleInputProps<T>) {
  // Optional intl: this field is rendered by tests that mount no IntlProvider.
  const intl = useOptionalIntl()
  const resolved =
    placeholder ??
    intl.formatMessage({ id: 'portal.postDetail.edit.titlePlaceholder', defaultMessage: 'Title' })

  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => {
        const value = typeof field.value === 'string' ? field.value : ''
        return (
          <FormItem>
            {label && <FormLabel className="text-sm font-medium">{label}</FormLabel>}
            <FormControl>
              {/*
                FormControl clones its single child and puts `id`, `aria-describedby` and
                `aria-invalid` on it, so FormLabel's htmlFor resolves. The child is the
                textarea component itself, NOT a wrapper div: a div would take those
                attributes and the label would no longer point at a labelable control.
                Fourteen other call sites here pass a component the same way.
              */}
              <AutoGrowTextarea
                value={value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                textareaRef={field.ref}
                placeholder={resolved}
                // A visible label supplies the accessible name, so `aria-label` is only
                // set where there is none. Setting both would duplicate the name and let
                // the two drift apart, which is the usual reason a screen reader
                // announces something different from what is on screen.
                aria-label={label ? undefined : resolved}
                maxLength={titleMaxLength(value.length, maxLength)}
                autoFocus={autoFocus}
                limit={showCounter ? maxLength : undefined}
                className="w-full bg-transparent border-0 outline-none whitespace-pre-wrap break-words font-semibold placeholder:font-normal placeholder:text-muted-foreground/50"
              />
            </FormControl>
            {/* The task asks for no explanatory copy under the field, and FormMessage
                renders nothing unless validation fails, so this space stays empty. It is
                kept so a real error (an empty title, say) is still reported. */}
            <FormMessage />
          </FormItem>
        )
      }}
    />
  )
}
