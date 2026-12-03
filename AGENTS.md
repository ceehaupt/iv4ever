# Agent guidance

Read [CLAUDE.md](CLAUDE.md) for the project architecture, legal constraints, performance rules, and development commands.

**Texts are bilingual (English + German) and must stay in sync.** Never add player-visible text as a literal: use
`t()` / `msg()` / `data-i18n` / the rule-name helpers. Whenever you add or change English text, add or update the German
translation in the same change, run `npm run i18n`, then `npm test`. Details: [docs/I18N.md](docs/I18N.md) and the
"Texts & translations" section in [CLAUDE.md](CLAUDE.md).

Before adding or changing UI, read [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md). It explains the shared materials,
components, integration requirements, and validation workflow. Extend the existing design system and keep menus,
online play, and in-game elements consistent.
