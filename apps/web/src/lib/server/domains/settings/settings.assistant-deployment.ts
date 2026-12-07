/**
 * The AI answerer's DEPLOYMENT settings: whether it replies, and how many answers a
 * thread may get.
 *
 * WHY THIS IS SEPARATE FROM `settings.widget.ts`. That module owns the widget's
 * configuration and its projection for the browser; this one owns the two flags an
 * admin sets under AI & Automation. They were together until the answer budget made
 * the write long enough to push the widget module past its line ceiling - and the
 * split is honest anyway: nothing here reads the widget's tabs, boards or copy, and
 * the widget projection is what the other module is actually about.
 *
 * The rows are the same (`settings.widget_config.messenger.assistant`), because the
 * assistant's gate already reads that object on every turn - so the budget costs no
 * extra read - and `enabled`/`respond` already live there.
 */
import { db, eq, settings } from '@/lib/server/db'
import { NotFoundError } from '@/lib/shared/errors'
import { recordAuditEventInTransaction } from '@/lib/server/audit/log'
import { normalizeAiReplyLimit } from '@/lib/shared/assistant/reply-budget'
import { DEFAULT_MESSENGER_CONFIG } from './settings.types'
import { parseWidgetConfig, invalidateSettingsCache } from './settings.helpers'
import type { AssistantConfigAuditActor } from './settings.assistant'

/**
 * Update the web-widget deployment flags and the answer budget in one write.
 *
 * A SINGLE WRITER for this object: the Pause control and the budget field both go
 * through here, because `messenger.assistant` is replaced wholesale and two callers
 * writing it separately would each drop the other's field.
 *
 * `replyLimit` is normalized on the way IN, so a value the form could not have
 * produced (a fraction, a negative, past the ceiling) never reaches storage; a caller
 * that omits it keeps whatever is stored, falling back to the shared default.
 */
export async function updateWidgetAssistantDeployment(
  input: { enabled: boolean; respond: boolean; replyLimit?: number },
  actor: AssistantConfigAuditActor
): Promise<{ enabled: boolean; respond: boolean; replyLimit: number }> {
  const result = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: settings.id, widgetConfig: settings.widgetConfig })
      .from(settings)
      .limit(1)
      .for('update')
    if (!row) throw new NotFoundError('SETTINGS_NOT_FOUND', 'Settings not found')

    const config = parseWidgetConfig(row.widgetConfig)
    const current = config.messenger?.assistant ?? {}
    const replyLimit = normalizeAiReplyLimit(input.replyLimit ?? current.replyLimit)
    const messenger = {
      ...(config.messenger ?? DEFAULT_MESSENGER_CONFIG),
      assistant: { enabled: input.enabled, respond: input.respond, replyLimit },
    }
    await tx
      .update(settings)
      .set({ widgetConfig: JSON.stringify({ ...config, messenger }) })
      .where(eq(settings.id, row.id))

    const { headers, ...auditActor } = actor
    await recordAuditEventInTransaction(tx, {
      event: 'assistant.deployment.changed',
      actor: auditActor,
      headers,
      target: { type: 'settings', id: row.id },
      metadata: {
        changedPaths: [
          'widget.assistant.enabled',
          'widget.assistant.respond',
          'widget.assistant.replyLimit',
        ],
        transitions: [
          { path: 'widget.assistant.enabled', from: current.enabled ?? true, to: input.enabled },
          { path: 'widget.assistant.respond', from: current.respond ?? true, to: input.respond },
          {
            path: 'widget.assistant.replyLimit',
            from: normalizeAiReplyLimit(current.replyLimit),
            to: replyLimit,
          },
        ],
      },
    })
    return { enabled: input.enabled, respond: input.respond, replyLimit }
  })
  await invalidateSettingsCache()
  return result
}
