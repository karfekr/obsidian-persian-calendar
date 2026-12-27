# Vault and editor flows

## Periodic files

The builder formats a candidate. [Detection](../src/services/NoteService/periodicDetection.ts) parses and round-trips enabled note types only. [ProfileNoteIndex](../src/services/NoteService/profileOwnership.ts) narrows candidates by folder prefix for enabled types and rejects ambiguous destinations and reserved template or event paths in profile mode. Disabled event sources still reserve paths; disabled periodic note types are excluded from validation, ownership, linking, commands, and prompts while preserving existing notes and saved paths. A missing owner can be an ordinary file. A conflict or shadowed alias blocks the operation.

[NoteService](../src/services/NoteService/index.ts) owns confirmation, folder creation, template application, opening and host trash. Prefer padded weeks, then existing unpadded aliases for weeks 1–9. Preserve both files when both exist. Capture service, target, path and file at menu creation. Check again after confirmation and before mutation. Render the template under the writing guard, recheck permission after the read, and pass the complete properties and body to `vault.create` so Obsidian never opens a transient empty version.

## Automatic links and sources

[PeriodicNoteLinker](../src/services/PeriodicNoteLinker/index.ts) reads `pc-auto-link` and reconciles `pc-links` in the parent's journal. Preserve detached references and unrelated properties. Recheck revision, live frontmatter, identity and ownership inside the host write. A conflict can hide a child from more than one parent. Pause writes globally until resolved, report the path once and reindex on recovery. Never interpret incomplete membership as an empty desired list.

[VaultEventService](../src/services/VaultEventService/index.ts) reads enabled source notes, discards stale results and refreshes live expressions. Renames update configured paths, including descendants. The parser skips frontmatter and reads pipe-separated dated or recurring events. Keep custom visibility and Hijri base consistent across consumers.

## Placeholders and migration

EventManager delays create processing until layout settles. Modify events use file age independently. Both skip configured templates. The explicit command can process ordinary notes. Expansion compares the original bytes with live content inside `vault.process`. Return live text on stale input. Creation reads the template and evaluates in the destination's context.

[Migration](../src/services/Placeholder/migration.ts) scans Markdown including templates. Preview can be cancelled. Confirmation authorizes a separate pass over live text. Dismissing progress leaves execution running. Disable finishes the current file, reports interrupted counts when files remain and stops before the next. A rerun handles remaining legacy keys. Keep per-file failure isolation.

## Editor

[Suggestion](../src/services/Suggestion/index.ts) tries smart dates, static placeholders and live expressions in that order. Consume up to zero, two and one paired closing braces respectively. Preserve Persian keywords. Plain `@/` yields text. Legacy month, season and year links use short Jalali labels. A saved default alone switches links to scoped paths, including configured Gregorian labels. Preserve existing links.

Reading View excludes code nodes. Live Preview skips fenced and inline code and reveals selected source. Widgets subscribe to the shared second, minute or day cadence and release listeners on destruction. Register values in the [expression registry](../src/services/LiveExpression/registry.ts) and check setting-driven refresh as well as resume.
