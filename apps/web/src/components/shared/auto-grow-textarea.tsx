import { useEffect, useLayoutEffect, useRef, type ComponentProps, type Ref } from 'react'
import { cn } from '@/lib/shared/utils'

/**
 * `useLayoutEffect` warns during SSR, where measuring a height is pointless and there is
 * no DOM to measure. Module scope keeps the choice constant for the process, so the hook
 * order never changes between the server and the client render.
 */
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * The limit for a NEW title, in characters.
 *
 * WHY THIS IS NOT A VALIDATION RULE: titles already in the database run up to 198
 * characters (measured in production: 11 posts are over 80). The task requires that
 * those be neither truncated nor changed, AND that editing one still saves. A `max(80)`
 * in the Zod schema would reject exactly that save, so the limit lives on the field
 * only. The server keeps accepting 200 (`lib/shared/schemas/posts.ts`), which is what
 * lets an old row save.
 */
export const TITLE_MAX_LENGTH = 80

/**
 * The `maxLength` a title field should carry.
 *
 * WHY NOT JUST `maxLength={TITLE_MAX_LENGTH}`: a native `maxLength` blocks ANY insertion
 * once the value reaches it. On an existing 198-character title that makes the field
 * delete-only — the author could not fix a typo, because every keystroke would be
 * rejected. Raising the cap to the current length keeps both promises:
 *
 *   - a new title starts empty, so the cap is 80 and cannot grow past it;
 *   - an existing longer title can be edited and shortened, but not lengthened. Once it
 *     drops below the limit, the cap snaps back to 80.
 */
export function titleMaxLength(currentLength: number, limit: number = TITLE_MAX_LENGTH): number {
  return Math.max(limit, currentLength)
}

export interface AutoGrowTextareaProps extends Omit<ComponentProps<'textarea'>, 'rows'> {
  /** react-hook-form's ref is a callback, so both ref shapes are accepted. */
  textareaRef?: Ref<HTMLTextAreaElement>
  /** Show the compact counter, using this many characters as the warning threshold. */
  limit?: number
}

/**
 * The compact `n / max` counter.
 *
 * A FUNCTION RETURNING AN ELEMENT, NOT A COMPONENT. Used as `<TitleCharCounter/>` it would
 * be a component instance of its own, so every keystroke in the field would render it in
 * addition to the field — one extra render per character. Measured by the perf budget:
 * typing 36 characters into the title moved `componentRenders` from 105 to 138, which is
 * the extra renders and nothing else. Returned as an element it lives inside the parent's
 * tree, costs no render of its own, and the `n / max` markup and its over-limit colour
 * still have exactly one definition.
 *
 * The task asks for a compact counter that does not weigh the interface down, so this is
 * deliberately a plain line of markup rather than a shared component.
 *
 * Use `relative` on the container: the counter pins itself to the bottom-right.
 */
export function titleCharCounter(length: number, limit: number) {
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

/**
 * A one-line-looking textarea that wraps instead of scrolling sideways and grows with
 * its content, with an optional character counter.
 *
 * WHY A TEXTAREA: the task asks for three things an `<input>` cannot do — no horizontal
 * scrolling, wrapping onto new lines, and a height that follows the content. An
 * `<input>` is single-line by construction, so the element has to change. `<textarea>`
 * keeps the `textbox` role, so label-, placeholder- and role-based queries (including
 * the e2e specs) keep working.
 *
 * This is the presentational core, shared by the react-hook-form wrapper (`TitleInput`),
 * the admin post card's inline editor, and the public composer — each of which holds its
 * value differently, and none of which should own a second copy of the counter.
 */
export function AutoGrowTextarea({
  textareaRef,
  value,
  limit,
  className,
  ...props
}: AutoGrowTextareaProps) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null)

  const setRefs = (node: HTMLTextAreaElement | null) => {
    innerRef.current = node
    const target = textareaRef
    if (!target) return
    if (typeof target === 'function') target(node)
    else (target as { current: HTMLTextAreaElement | null }).current = node
  }

  // The height must be recomputed before paint, or a restored draft visibly jumps by a
  // row.
  useIsomorphicLayoutEffect(() => {
    const el = innerRef.current
    if (!el) return
    // Collapse first, so the measurement also shrinks when text is deleted.
    el.style.height = 'auto'
    const measured = el.scrollHeight
    // A DOM implementation without layout (`happy-dom` in the unit tests) reports 0.
    // Setting `height: 0px` there would collapse the field and make anything asserting
    // its visibility fail for a reason that has nothing to do with the real browser. When
    // there is nothing to measure, the element keeps its natural `rows={1}` height.
    if (measured > 0) el.style.height = `${measured}px`
  }, [value])

  const text = typeof value === 'string' ? value : ''
  const counted = limit !== undefined

  return (
    <div className="relative">
      {/*
        The spread comes FIRST and the explicit props after it, so the ones this
        component owns always win. In React 19 `ref` is an ordinary prop, so a spread
        placed last would overwrite `setRefs` and silently detach the height measurement —
        and with it react-hook-form's focus target.
      */}
      <textarea
        rows={1}
        {...props}
        ref={setRefs}
        value={value}
        className={cn('overflow-hidden resize-none', counted && 'pb-5', className)}
      />
      {counted && titleCharCounter(text.length, limit)}
    </div>
  )
}
