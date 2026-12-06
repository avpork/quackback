/**
 * The workspace display-name rule.
 *
 * WHY THE CASES LOOK LIKE THIS. The rule is deliberately narrow, and the tests pin the narrowness as much
 * as the conversion: a name it cannot read safely must come back UNCHANGED. Getting that wrong prints a
 * stranger's surname initial on someone's posts and comments, which is worse than leaving the long form.
 */
import { describe, expect, it } from 'vitest'
import { shortenPersonName } from '../person-name'

describe('shortenPersonName: the agreed conversion', () => {
  it('turns "Фамилия Имя Отчество" into "<Имя> Ф."', () => {
    // The provider's full_name claim, measured on the live stand.
    expect(shortenPersonName('Прохоров Андрей Викторович')).toBe('Андрей П.')
    expect(shortenPersonName('Яковенко Виктория Сергеевна')).toBe('Виктория Я.')
    expect(shortenPersonName('Юсупова Айгуль Юнировна')).toBe('Айгуль Ю.')
  })

  it('strips the ХАКАТОН marker, in any case, then applies the rule', () => {
    expect(shortenPersonName('ХАКАТОН Мазитов Рустем Тагирович')).toBe('Рустем М.')
    expect(shortenPersonName('ХАКАТОН Левадний Даниил Александрович')).toBe('Даниил Л.')
    expect(shortenPersonName('хакатон Травкин Сергей Михайлович')).toBe('Сергей Т.')
    expect(shortenPersonName('ХАКАТОН Файзрахманов Карен Расулович')).toBe('Карен Ф.')
  })

  it('keeps a hyphenated given name whole', () => {
    expect(shortenPersonName('Иванова Анна-Мария Петровна')).toBe('Анна-Мария И.')
  })

  it('normalises stray whitespace around and inside the name', () => {
    // The live data had a trailing space on one ХАКАТОН row.
    expect(shortenPersonName('  ХАКАТОН Зубаиров Айрат Наилевич  ')).toBe('Айрат З.')
    expect(shortenPersonName('Глушко   Анна   Юрьевна')).toBe('Анна Г.')
  })

  it('is IDEMPOTENT - a name already in the pattern is returned as is', () => {
    // Critical, because the value is stored and re-read on every later sign-in: a rule that shortened its own
    // output would turn "Андрей П." into something else on the second pass.
    for (const already of ['Андрей П.', 'Виктория Я.', 'Айгуль Ю.']) {
      expect(shortenPersonName(already)).toBe(already)
      expect(shortenPersonName(shortenPersonName(already))).toBe(already)
    }
  })
})

describe('shortenPersonName: it must NOT guess', () => {
  it('leaves a two-word name alone, because the order is ambiguous', () => {
    // "Светлана Геворгян" is "Имя Фамилия" in the live data, the REVERSE of a ФИО. Applying the same rule
    // would have produced "Геворгян С." - the wrong word entirely.
    expect(shortenPersonName('Светлана Геворгян')).toBe('Светлана Геворгян')
    expect(shortenPersonName('Петр I')).toBe('Петр I')
  })

  it('leaves a four-word name alone', () => {
    // Found in Cassandra for a real account: a Latin-American name whose given name is the THIRD word.
    // The rule would take "Мендоса" and print the wrong initial, so it declines.
    expect(shortenPersonName('Уаркайя Мендоса Эберт Франк')).toBe('Уаркайя Мендоса Эберт Франк')
  })

  it('leaves a three-word LATIN name alone', () => {
    // The rule encodes a Russian convention (surname first). In "First Middle Last" order it is wrong, so a
    // non-Cyrillic name is never rewritten.
    expect(shortenPersonName('John Ronald Reuel')).toBe('John Ronald Reuel')
    expect(shortenPersonName('Ada King Lovelace')).toBe('Ada King Lovelace')
  })

  it('leaves a mixed-script name alone', () => {
    expect(shortenPersonName('Ivanov Иван Иванович')).toBe('Ivanov Иван Иванович')
  })

  it('returns single words, service names and empty input unchanged', () => {
    // These are real rows: a role name, a handle, and a nickname. None has a surname to take an initial from.
    expect(shortenPersonName('Администратор')).toBe('Администратор')
    expect(shortenPersonName('Максим')).toBe('Максим')
    expect(shortenPersonName('@lenlyaya')).toBe('@lenlyaya')
    expect(shortenPersonName('Специалист Тех-поддержки')).toBe('Специалист Тех-поддержки')
    expect(shortenPersonName('')).toBe('')
    expect(shortenPersonName('   ')).toBe('')
    expect(shortenPersonName(null)).toBe('')
    expect(shortenPersonName(undefined)).toBe('')
  })

  it('does not choke on a parenthetical marker', () => {
    // A row that existed in the live data. It is not the rule's job to clean this up; the important part is
    // that the marker does not make it produce something wrong.
    expect(shortenPersonName('Андрей П.(4)')).toBe('Андрей П.(4)')
  })

  it('only strips ХАКАТОН where it is a standalone word', () => {
    // A name that merely CONTAINS the letters is a person's name, not the marker.
    expect(shortenPersonName('Хакатонов Иван Петрович')).toBe('Иван Х.')
  })
})
