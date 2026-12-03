// @vitest-environment happy-dom
/**
 * The widget carries its own copy of the title limit and counter, to avoid loading a
 * shared chunk in an iframe that is request-budgeted exactly. This test is what makes that
 * duplication safe: it fails the moment the two copies disagree.
 */
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TITLE_MAX_LENGTH, titleMaxLength } from '@/components/shared/auto-grow-textarea'
import {
  WIDGET_TITLE_MAX_LENGTH,
  WidgetTitleCounter,
  widgetTitleMaxLength,
} from './widget-title-limit'

describe('the widget copy of the title limit', () => {
  it('matches the shared limit', () => {
    // If the shared limit changes and this copy is not updated, the widget would accept
    // titles the rest of the product refuses. Failing here is the point.
    expect(WIDGET_TITLE_MAX_LENGTH).toBe(TITLE_MAX_LENGTH)
  })

  it('computes maxLength the same way as the shared helper', () => {
    for (const n of [0, 1, 79, 80, 81, 198, 5000]) {
      expect(widgetTitleMaxLength(n)).toBe(titleMaxLength(n))
    }
  })

  it('holds a new title to the limit and leaves an old longer one editable', () => {
    expect(widgetTitleMaxLength(0)).toBe(80)
    expect(widgetTitleMaxLength(80)).toBe(80)
    // A 198-character title predates the limit; the cap follows it so it can be edited.
    expect(widgetTitleMaxLength(198)).toBe(198)
  })
})

describe('WidgetTitleCounter', () => {
  it('shows the length against the limit', () => {
    render(<WidgetTitleCounter length={62} limit={80} />)
    expect(screen.getByText('62 / 80')).toBeTruthy()
  })

  it('reports an over-limit length truthfully', () => {
    render(<WidgetTitleCounter length={198} limit={80} />)
    expect(screen.getByText('198 / 80')).toBeTruthy()
  })

  it('warns above the limit and stays muted at or below it', () => {
    const { rerender } = render(<WidgetTitleCounter length={80} limit={80} />)
    expect(screen.getByText('80 / 80').className).toContain('text-muted-foreground/60')

    rerender(<WidgetTitleCounter length={81} limit={80} />)
    expect(screen.getByText('81 / 80').className).toContain('text-warning')
  })

  it('is hidden from assistive technology', () => {
    render(<WidgetTitleCounter length={10} limit={80} />)
    expect(screen.getByText('10 / 80')).toHaveAttribute('aria-hidden', 'true')
  })
})
