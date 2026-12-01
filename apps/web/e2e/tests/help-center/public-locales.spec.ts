/**
 * The public help center in another language (/hc/<locale>/...). The enabled
 * languages are workspace-wide, so every test here is `@isolated`.
 *
 * Journeys: HC-P-24, HC-P-27.
 */
import { test, expect } from '../../support/fixtures'
import { ISOLATED, ISOLATED_SKIP } from '../../support/automation'
import { supportDb } from '../../support/db'
import { withSettings } from '../../support/isolated-settings'
import {
  articlePath,
  hcApi,
  hcArticle,
  hcCategory,
  type HcArticle,
} from '../../product/help-center'

/**
 * The workspace's one additional language: Russian, the only locale besides
 * English this fork ships (see SUPPORTED_LOCALES in lib/shared/i18n.ts; the
 * previous fixture named French, whose catalog was removed). The title is the
 * landing heading's own wording in apps/web/src/locales/ru.json
 * (`portal.hc.home.title`); the description is an admin's own text, so the
 * fixture's arbitrary wording stays arbitrary, only in Russian.
 */
const RUSSIAN = {
  help_center_config: {
    'locales.additional': ['ru'],
    'locales.chrome.ru': {
      homepageTitle: 'Чем мы можем помочь?',
      homepageDescription: 'Ищите в наших статьях',
      searchPlaceholder: '',
    },
  },
}

async function translate(article: HcArticle, title: string) {
  await supportDb()`INSERT INTO kb_article_translations
      (id, article_id, locale, title, content, status, created_at, updated_at)
    VALUES (gen_random_uuid(), ${article.uuid}, 'ru', ${title}, ${`Текст: ${title}.`},
      'published', NOW(), NOW())`
}

test.describe('the help center in Russian', { tag: '@isolated' }, () => {
  test.beforeEach(() => {
    test.skip(!ISOLATED, ISOLATED_SKIP)
  })

  test(
    'HC-P-24 /hc/ru shows the Russian homepage texts and only translated content',
    { tag: '@core' },
    async ({ page, marker, playwright }) => {
      const hc = await hcApi(playwright)
      const category = await hcCategory(hc, `Localised ${marker}`)
      const translated = await hcArticle(hc, {
        categoryId: category.id,
        title: `English only? no ${marker}`,
        publish: true,
      })
      await withSettings(RUSSIAN, async () => {
        await translate(translated, `Переведено ${marker}`)
        await page.goto('/hc/ru')
        await expect(
          page.getByRole('heading', { level: 1, name: 'Чем мы можем помочь?' })
        ).toBeVisible()
        await expect(page.getByText('Ищите в наших статьях')).toBeVisible()
        await page.goto(articlePath(translated, 'ru'))
        await expect(
          page.getByRole('heading', { level: 1, name: `Переведено ${marker}` })
        ).toBeVisible()
      })
    }
  )

  test(
    'HC-P-27 an untranslated article has no Russian page, and related links on a Russian page work',
    {
      tag: '@core',
    },
    async ({ page, request, marker, playwright }) => {
      const hc = await hcApi(playwright)
      const category = await hcCategory(hc, `Related ru ${marker}`)
      const main = await hcArticle(hc, {
        categoryId: category.id,
        title: `Router setup guide ${marker}`,
        content: `Router setup steps. ${marker}`,
        publish: true,
      })
      const sibling = await hcArticle(hc, {
        categoryId: category.id,
        title: `Router setup advanced ${marker}`,
        content: `Router setup advanced steps. ${marker}`,
        publish: true,
      })
      await withSettings(RUSSIAN, async () => {
        await translate(main, `Руководство по роутеру ${marker}`)
        // Strict: no English fallback on portal URLs.
        const untranslated = await request.get(articlePath(sibling, 'ru'), {
          headers: { cookie: 'e2e=1' },
          maxRedirects: 0,
        })
        expect(untranslated.status()).toBe(404)

        await page.goto(articlePath(main, 'ru'))
        await expect(
          page.getByRole('heading', { level: 1, name: `Руководство по роутеру ${marker}` })
        ).toBeVisible()
        const related = page.getByRole('link', { name: new RegExp(sibling.title) })
        await expect(related).toBeVisible()
        const href = (await related.getAttribute('href')) ?? ''
        const res = await request.get(href, { headers: { cookie: 'e2e=1' } })
        expect(res.status(), href).toBe(200)
      })
    }
  )
})
