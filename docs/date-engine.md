# Calendar semantics

## Dates and weeks

Use [Tehran helpers](../src/utils/dateUtils/tehran.ts) for today, wall time and API conversion. Work with immutable CalendarDate values and convert Jalali coordinates explicitly. Use the configured Hijri base where applicable. Displaying another primary calendar keeps the Jalali grid and note targets.

[Week calculators](../src/utils/dateUtils/weekCalculator/index.ts) return the naming year in `jy` even in Gregorian modes. The default counts from the first Saturday of the Jalali year. Earlier dates belong to the preceding week-year. First-day modes anchor week 1 to the Saturday on or before New Year.

Compatibility requires late-year dates numbered 1 to retain their calendar year in first-day modes. Detection reconstructs the earlier anchor from that ID. Timeline sorting and automatic children use the reconstructed interval.

| First-day mode | Gregorian input | File stem | Reconstructed Saturday |
| -------------- | --------------- | --------- | ---------------------- |
| Jalali         | 2025-03-20      | 1403-W01  | 2024-03-16             |
| Gregorian      | 2024-12-31      | 2024-W01  | 2023-12-30             |

The [linker fixtures](../tests/services/periodicNoteLinker.test.ts) exercise this ambiguity. Preserve historical identifiers when adjusting display labels.

## Paths and tokens

[NotePathBuilder](../src/services/NotePathBuilder/index.ts) builds paths using `persian-date-engine` directly. In bracketed folder mode `Journal/[jYYYY]/Daily` evaluates only the year. In standard filename mode `jYYYY-[S]jQ` escapes S, and `buildDetectionPattern()` escapes the trailing extension as `[.md]` so the built-in minute token `m` does not match `.md`. Path names use English for stable parsing under both UI languages. Static placeholder names use the plugin locale. Live expressions have separate output and numeral preferences.

Built-in tokens and engine APIs are documented in [`persian-date-engine`](https://github.com/karfekr/persian-date-engine#tokens). Custom Hijri placeholder tokens (`iYYYY`, `iYY`, `iMMMM`, `iMMM`, `iMM`, `iM`, `iDD`, `iD`) remain scoped to [Placeholder tokens](../src/services/Placeholder/tokens.ts) instead of registering globally on the engine. Test the final path through detection, including partial dates and Gregorian month or year labels. A formatted string alone cannot prove unique ownership.

## Historical storage

[SettingsMigration](../src/services/SettingsMigration/index.ts) escapes non-Jalali tokens (`segment.token.family !== "jalali"`) first, then converts v4 folder patterns to bracketed v5 syntax. Time tokens (`hour`, `minute`, `second` fields) are left untouched as plain text because they were not evaluated in v3/v4 folder paths. Each stage touches only stored paths and has its own flag. Missing daily format derives from the old date preference. Preserve fresh defaults and verify migration is idempotent. Saved profiles require both stages complete.
