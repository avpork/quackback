/**
 * The workspace's display-name rule.
 *
 * WHY THIS EXISTS. The business agreed that a person is shown as "<Имя> <первая буква фамилии>."
 * ("Андрей П."), while an OIDC provider hands us the full "Фамилия Имя Отчество"
 * ("Прохоров Андрей Викторович"). This module is the ONE place that turns the provider's form into the
 * agreed one, so a new sign-up arrives already matching instead of needing a cleanup afterwards.
 *
 * WHY IT IS CONSERVATIVE. The rule assumes a RUSSIAN name, whose FIRST word is the surname. That holds for
 * the provider this workspace uses and does not hold in general: in "First Last" order, or in a
 * four-word Latin-American name, the same rule would take the wrong word and print a stranger's name.
 * So the shortening runs ONLY when the shape is unambiguous - exactly three words, all Cyrillic - and
 * anything else is returned exactly as the provider sent it. A wrong initial is worse than no change.
 *
 * THE MARKER. Some accounts historically carried a "ХАКАТОН " prefix. It names an event, not a person, so
 * it is stripped whatever the rest of the string looks like.
 */

/** A Cyrillic word: letters only, optionally hyphenated ("Анна-Мария"). */
const CYRILLIC_WORD = /^\p{Script=Cyrillic}+(?:-\p{Script=Cyrillic}+)*$/u

/** The historical "ХАКАТОН " marker at the start, followed by a space or the end of the name. */
const HACKATHON_MARKER = /^\s*ХАКАТОН(?=\s|$)\s*/iu

/**
 * The agreed display form of a person's name, or the name unchanged when the rule does not safely apply.
 *
 * IDEMPOTENT by construction: the result "Андрей П." is two words, so a second pass leaves it alone. That
 * matters because this value is stored and read back on every later sign-in.
 */
export function shortenPersonName(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return trimmed

  const withoutMarker = trimmed.replace(HACKATHON_MARKER, '').trim()
  if (!withoutMarker) return withoutMarker

  const words = withoutMarker.split(/\s+/)
  // Only the unambiguous shape: three Cyrillic words, i.e. "Фамилия Имя Отчество".
  if (words.length !== 3) return withoutMarker
  if (!words.every((word) => CYRILLIC_WORD.test(word))) return withoutMarker

  const surname = words[0]!
  const given = words[1]!
  return `${given} ${surname.charAt(0).toLocaleUpperCase()}.`
}
