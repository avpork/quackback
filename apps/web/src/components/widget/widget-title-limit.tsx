import { cn } from '@/lib/shared/utils'

/**
 * The widget's own title limit, kept free of imports from the shared field module.
 *
 * WHY THIS FILE EXISTS INSTEAD OF IMPORTING `shared/auto-grow-textarea`. The widget is an
 * iframe loaded on other people's pages, so its request count is budgeted exactly — with
 * no tolerance for `requests` or `jsRequests`. Splitting the field's presentational core
 * out of react-hook-form's wrapper made that core a shared chunk, and the widget journey
 * went from 167 to 168 requests by loading it. The widget needs one number and one line of
 * markup, so it carries them rather than paying a request.
 *
 * WHY THE DUPLICATION CANNOT DRIFT: `widget-title-limit.test.ts` asserts this value
 * equals `TITLE_MAX_LENGTH` from the shared module. Changing one without the other fails
 * a unit test instead of silently giving the widget a different limit.
 */
export const WIDGET_TITLE_MAX_LENGTH = 80

/**
 * The `maxLength` a title field should carry.
 *
 * A native `maxLength` blocks ANY insertion once the value reaches it, so on an existing
 * 198-character title it would make the field delete-only — the author could not fix a
 * typo, because every keystroke would be rejected. Raising the cap to the current length
 * means a new title is held to the limit while an old long one stays editable and can be
 * shortened, but not lengthened.
 *
 * The same function lives in `shared/auto-grow-textarea`; `widget-title-limit.test.ts`
 * asserts the two agree.
 */
export function widgetTitleMaxLength(
  currentLength: number,
  limit: number = WIDGET_TITLE_MAX_LENGTH
): number {
  return Math.max(limit, currentLength)
}

/**
 * The compact `n / max` counter, as the widget renders it. Same markup as the shared
 * `titleCharCounter`, without pulling that module into the widget bundle.
 *
 * A FUNCTION RETURNING AN ELEMENT, NOT A COMPONENT, for the same reason as the shared one:
 * a component of its own would render once per keystroke in addition to the field, and the
 * perf budget for this journey counts component renders exactly.
 *
 * Use `relative` on the container: the counter pins itself to the bottom-right.
 */
export function widgetTitleCounter(length: number, limit: number) {
  return (
    <span
      // Hidden from assistive tech: the field's own value and limit already convey this,
      // and a live region here would announce on every keystroke.
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute bottom-0 right-0 text-xs tabular-nums',
        // Over the limit is not an error: a title written before the limit exists keeps
        // its length, so the counter reports the truth instead of blocking a save.
        length > limit ? 'text-warning' : 'text-muted-foreground/60'
      )}
    >
      {length} / {limit}
    </span>
  )
}
