import { createIntl } from 'react-intl'
import { describe, expect, it } from 'vitest'
import ru from '@/locales/ru.json'
import en from '@/locales/en.json'
import { DEFAULT_WELCOME_MESSAGE, shownGreeting } from '../default-greeting'

const russian = createIntl({ locale: 'ru', messages: ru })

describe('shownGreeting', () => {
  it('speaks the visitor language when the workspace kept the default greeting', () => {
    expect(shownGreeting(DEFAULT_WELCOME_MESSAGE, russian)).toBe(
      ru['widget.messenger.defaultGreeting']
    )
    expect(shownGreeting(DEFAULT_WELCOME_MESSAGE, createIntl({ locale: 'en', messages: en }))).toBe(
      DEFAULT_WELCOME_MESSAGE
    )
  })

  it('never touches a greeting the team wrote', () => {
    expect(shownGreeting('Welcome to Acme support', russian)).toBe('Welcome to Acme support')
    expect(shownGreeting(null, russian)).toBeNull()
  })
})
