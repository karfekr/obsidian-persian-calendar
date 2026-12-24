---
name: calendar-development
description: Change Tehran date conversion, period boundaries, week IDs, date tokens or generated calendar paths in Persian Calendar.
---

1. Take a failing date and choose the matching [date contract](../../../docs/date-engine.md). Record the input instant or civil date, mode and expected filename separately.
2. For a week change, follow the date through the calculator, path builder and detected anchor. Compare the selected note, timeline start and linked children on both sides of Nowruz or January 1. Run `pnpm exec vitest run tehranWeeks weeklyAnchor periodicNoteLinker`.
3. For tokens, round-trip a literal and a token through both pattern modes and verify a locale switch. Run `pnpm exec vitest run dateEngine notePathBuilder`. For native Date conversions use `apiTimezone` instead.
