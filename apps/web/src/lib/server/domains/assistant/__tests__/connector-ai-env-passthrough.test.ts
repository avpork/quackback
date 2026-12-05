/**
 * The AI variables must actually reach the app container.
 *
 * WHY THIS TEST EXISTS. The assistant's gate (`isAssistantConfigured`) needs an API key AND a base
 * URL AND a chat model. Compose passes only the variables a service lists BY NAME, so a key placed
 * in `.env` while the service omits it is invisible to the container - and the result is the worst
 * kind of failure: the messenger switch reads "respond: true", the operator believes the assistant
 * is on, and it silently never answers because the process has no key.
 *
 * That is exactly what the lite-invest compose file did before this was fixed. Nothing caught it,
 * because no test read the file. This one does.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'

// Eight levels up: this file sits eight directories below the repo root
// (apps/web/src/lib/server/domains/assistant/__tests__), and `resolve` needs one `..` per level.
const root = resolve(import.meta.dirname, '../../../../../../../..')
const compose = parse(
  readFileSync(resolve(root, 'deploy/lite-invest/docker-compose.yml'), 'utf8')
) as {
  services: Record<string, { environment?: Record<string, unknown> | string[] }>
}

/** The variables `config.ts` reads to decide whether AI exists at all. */
const REQUIRED = ['OPENAI_API_KEY', 'OPENAI_BASE_URL', 'AI_CHAT_MODEL'] as const

function environmentNames(service: string): string[] {
  const env = compose.services[service]?.environment
  if (!env) return []
  if (Array.isArray(env)) return env.map((entry) => String(entry).split('=')[0]!)
  return Object.keys(env)
}

describe('the app container receives the AI variables', () => {
  it('passes all three through, so a key in .env is not silently dropped', () => {
    const names = environmentNames('app')
    for (const name of REQUIRED) {
      expect(names, `${name} must be listed for the app service`).toContain(name)
    }
  })

  /**
   * Optional, not required. An install that has not configured a model must still start - absent
   * means "AI off", which is a valid state - and a `${VAR:?}` form would abort the whole stack
   * instead, taking the support desk down over an unconfigured feature.
   */
  it('leaves them optional, so an unconfigured install still starts', () => {
    const env = compose.services.app?.environment
    expect(env).toBeTruthy()
    const values = Array.isArray(env)
      ? Object.fromEntries(
          env.map((e) => [String(e).split('=')[0]!, String(e).split('=').slice(1).join('=')])
        )
      : (env as Record<string, unknown>)
    for (const name of REQUIRED) {
      const value = String(values[name] ?? '')
      expect(value, `${name} must be optional`).toContain(`${name}:-`)
      expect(value, `${name} must not be required`).not.toContain(`${name}:?`)
    }
  })
})
