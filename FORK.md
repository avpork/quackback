# Lite Invest fork of Quackback

This repository is a **modified version of [Quackback](https://github.com/quackbackio/quackback)**,
maintained by Lite Invest. It is published in source form to satisfy the GNU
Affero General Public License v3.0, under which Quackback is distributed — in
particular section 13, which requires that users interacting with a modified
version over a network be offered its corresponding source.

## Notice of modification (AGPL-3.0 §5(a))

**Modified by:** Lite Invest
**Forked from:** `https://github.com/quackbackio/quackback` at tag `v0.16.1`
(commit `4f73e3182`)
**First modification:** 1 December 2026
**Licence of this repository:** AGPL-3.0 (see [`LICENSE`](LICENSE)), the same
licence as the original. Copyright in the original work remains with Quackback
Ltd and its contributors; copyright in the changes below belongs to Lite Invest.

We are **not** contributing these changes upstream, so the upstream CLA
([`CLA.md`](CLA.md)) does not apply to them.

## What this fork changes

Development happens on the **`lite-invest`** branch. `main` is kept as a mirror
of upstream so future releases can be merged in.

| Change | Where |
|---|---|
| Russian UI terminology unified to "обращение" throughout; the private-portal access wording from the previous deployment carried into the source | `apps/web/src/locales/ru.json` |
| Calendar-day separators ("Сегодня" / "Вчера" / date) in conversation threads, for both staff and traders, computed in the viewer's time zone | `apps/web/src/lib/shared/conversation/date-separators.ts` and the two thread row builders |
| An attach menu naming image, video and PDF in the composer | `apps/web/src/components/shared/conversation/composer-attach-menu.tsx` |
| Only `en` and `ru` are shipped, so a new string needs one translation rather than thirteen | `apps/web/src/lib/shared/i18n.ts`, `apps/web/src/locales/` |
| Image publishing and a deployment stack for our own host | `.github/workflows/publish-lite-invest.yml`, `deploy/lite-invest/` |

For the exact set of changes, see the commit log on `lite-invest` against
`v0.16.1`:

```bash
git log --oneline v0.16.1..lite-invest
git diff v0.16.1..lite-invest
```

## Deployment

See [`deploy/lite-invest/README.md`](deploy/lite-invest/README.md). The
deployment configuration is committed here; **no credentials are** — they live
only in a `.env` file on the host, which is not tracked by git.

## Upstream documentation

The rest of this README is upstream's, and describes the product as a whole.
