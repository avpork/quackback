// @vitest-environment happy-dom
/**
 * The title field's contract.
 *
 * The task's three risky promises live here, so they are pinned by tests rather than by
 * inspection:
 *
 *   1. new input stops at the limit (80);
 *   2. a title that ALREADY exceeds the limit stays editable and is never truncated —
 *      the production database holds titles up to 198 characters, and requirement 6 says
 *      an old record must be editable without loss;
 *   3. the counter reports the truth and warns above the limit instead of blocking.
 */
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { IntlProvider } from 'react-intl'
import {
  AutoGrowTextarea,
  TITLE_MAX_LENGTH,
  TitleCharCounter,
  titleMaxLength,
} from '@/components/shared/auto-grow-textarea'

function wrap(node: React.ReactNode) {
  return (
    <IntlProvider locale="en" messages={{}} onError={() => {}}>
      {node}
    </IntlProvider>
  )
}

describe('titleMaxLength', () => {
  it('allows the limit for a title that is within it', () => {
    expect(titleMaxLength(0)).toBe(TITLE_MAX_LENGTH)
    expect(titleMaxLength(12)).toBe(TITLE_MAX_LENGTH)
    expect(titleMaxLength(TITLE_MAX_LENGTH)).toBe(TITLE_MAX_LENGTH)
  })

  it('raises the cap to the current length so an over-limit title stays editable', () => {
    // Without this, a native maxLength would reject every keystroke on a 198-character
    // title, making it delete-only: the author could shorten it but never correct it.
    expect(titleMaxLength(198)).toBe(198)
    expect(titleMaxLength(81)).toBe(81)
  })

  it('never lowers the cap below the limit', () => {
    for (const n of [0, 1, 79, 80])
      expect(titleMaxLength(n)).toBeGreaterThanOrEqual(TITLE_MAX_LENGTH)
  })
})

describe('AutoGrowTextarea', () => {
  it('is a textarea, so long titles wrap instead of scrolling sideways', () => {
    render(wrap(<AutoGrowTextarea value="a long title" onChange={() => {}} aria-label="Title" />))
    const field = screen.getByLabelText('Title')
    expect(field.tagName).toBe('TEXTAREA')
  })

  it('keeps the value it is given, however long', () => {
    const long = 'x'.repeat(198)
    render(wrap(<AutoGrowTextarea value={long} onChange={() => {}} aria-label="Title" />))
    expect((screen.getByLabelText('Title') as HTMLTextAreaElement).value).toBe(long)
    expect((screen.getByLabelText('Title') as HTMLTextAreaElement).value).toHaveLength(198)
  })

  it('accepts the maxLength it is handed, so an over-limit title is not clamped', () => {
    render(
      wrap(
        <AutoGrowTextarea
          value={'y'.repeat(120)}
          onChange={() => {}}
          aria-label="Title"
          maxLength={titleMaxLength(120)}
        />
      )
    )
    expect(screen.getByLabelText('Title')).toHaveAttribute('maxLength', '120')
  })

  it('renders the counter only when a limit is given', () => {
    const { rerender } = render(
      wrap(<AutoGrowTextarea value="ab" onChange={() => {}} aria-label="Title" />)
    )
    expect(screen.queryByText(/\/ \d+/)).toBeNull()

    rerender(
      wrap(<AutoGrowTextarea value="ab" onChange={() => {}} aria-label="Title" limit={80} />)
    )
    expect(screen.getByText('2 / 80')).toBeTruthy()
  })

  it('does not collapse when the DOM reports no measurable height', () => {
    // happy-dom has no layout, so `scrollHeight` is 0. Writing `height: 0px` from that
    // would collapse the field in every unit test and fail assertions for a reason that
    // does not exist in a browser. The height is only written when there is something to
    // measure.
    render(wrap(<AutoGrowTextarea value="a title" onChange={() => {}} aria-label="Title" />))
    const field = screen.getByLabelText('Title') as HTMLTextAreaElement
    expect(field.style.height === '' || field.style.height === 'auto').toBe(true)
    expect(field).toBeVisible()
  })
})

describe('TitleCharCounter', () => {
  it('shows the length against the limit', () => {
    render(wrap(<TitleCharCounter length={62} limit={80} />))
    expect(screen.getByText('62 / 80')).toBeTruthy()
  })

  it('reports an over-limit length truthfully instead of clamping it', () => {
    render(wrap(<TitleCharCounter length={198} limit={80} />))
    // 198, not 80: the task forbids changing an existing long title, so the counter must
    // not imply the value was shortened.
    expect(screen.getByText('198 / 80')).toBeTruthy()
  })

  it('warns above the limit and stays muted at or below it', () => {
    const { rerender } = render(wrap(<TitleCharCounter length={80} limit={80} />))
    expect(screen.getByText('80 / 80').className).toContain('text-muted-foreground/60')

    rerender(wrap(<TitleCharCounter length={81} limit={80} />))
    expect(screen.getByText('81 / 80').className).toContain('text-warning')
  })

  it('is hidden from assistive technology', () => {
    render(wrap(<TitleCharCounter length={10} limit={80} />))
    // Announcing a counter on every keystroke is noise; the field's value and limit
    // already convey the same thing.
    expect(screen.getByText('10 / 80')).toHaveAttribute('aria-hidden', 'true')
  })
})
