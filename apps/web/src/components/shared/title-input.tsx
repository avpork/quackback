import type { Control, FieldValues, Path } from 'react-hook-form'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form'

interface TitleInputProps<T extends FieldValues = FieldValues> {
  control: Control<T, unknown, any>
  name?: Path<T>
  placeholder?: string
  autoFocus?: boolean
}

export function TitleInput<T extends FieldValues = FieldValues>({
  control,
  name = 'title' as Path<T>,
  placeholder,
  autoFocus = false,
}: TitleInputProps<T>) {
  // Optional intl: this input is rendered by tests that mount no IntlProvider.
  const intl = useOptionalIntl()
  const resolved =
    placeholder ??
    intl.formatMessage({ id: 'portal.postDetail.edit.titlePlaceholder', defaultMessage: 'Title' })
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormControl>
            <input
              type="text"
              aria-label={resolved}
              placeholder={resolved}
              className="w-full text-lg sm:text-xl font-semibold bg-transparent border-0 outline-none placeholder:text-muted-foreground/50"
              autoFocus={autoFocus}
              {...field}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}
