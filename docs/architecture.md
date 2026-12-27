# Ownership and lifetime

## Startup and teardown

[Main](../src/main.ts) loads settings before constructing services, installing the event adapter and registering views, commands, editor integrations and the `persianCalendar` processor. Both main and EventManager register layout callbacks. Layout starts indexing, event reads, optional daily opening and sidebar activation. Registration can precede usable leaf DOM.

On unload the plugin aborts its lifetime signal, removes injected controls, closes migration UI, stops managers and note operations, unloads embeds, releases subscriptions and detaches both view types. Obsidian owns registered event refs. Bound callbacks and asynchronous continuations must also respect their owner's lifetime. Closing a leaf, closing a modal and disabling the plugin have different scopes.

## Profiles

[profiles.ts](../src/services/profiles.ts) projects the flat paths and templates into the first journal. Saving a profile adds versioned metadata and separate storage for additional journals. Naming belongs to all journals. A label-only change replaces service identities and rebinds the existing index. Storage changes require reclassification.

- Main owns the shared settings object and the serialized save queue. Compare profile and timeline draft identity inside the queue and publish drafts after successful writes. Keep local selection outside those drafts.
- The device-local profile ID selects sidebar, timeline, unpinned embeds and command destinations. Removal falls back to the first journal.
- Each profile independently enables or disables weekly, monthly, seasonal and yearly notes while keeping daily notes always enabled. Commands check the active profile via `checkCallback` without global unregistration.
- Existing files use root `owner(file)`. Navigation follows the file. Smart links prefer the source owner. Profile services capture storage, enablement and naming. Re-resolve after edits and keep the original service during a pending user action.
- Pinned blocks resolve a name or `id:` on refresh. Missing pins produce an error. Each block overlays display overrides on a private settings copy and cannot re-enable note types disabled in the target profile.

## Refresh ownership

| Trigger                          | Owner and effect                                                                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create, rename, delete           | EventManager invalidates PeriodicNoteLinker and schedules presence, timeline and navigation updates. Folder changes can invalidate many paths.           |
| Content edit                     | New files can trigger expansion. Relevant event sources refresh calendars after cache updates. Metadata changes feed linking and timeline.               |
| Naming or reserved source change | Setting effects invalidate membership and reclassify active selection while keeping the browsed month. Appearance-only rendering skips reclassification. |
| Tehran day or resume             | LiveExpression schedules day listeners for blocks and mounted navigation. Sidebar checks its own date.                                                   |

## Timeline

PeriodicNoteLinker indexes all journals. `periodicNotes()` projects the current journal and preferred weekly aliases. [State](../src/templates/DailyNotesTimeline/state.ts) normalizes shared visibility, order and sort, plus leaf-local category and kinds. Settings migration currently imports that normalizer. Search text, page size in use, expanded note paths, preview cache and rendered children belong to the view.

The search scans candidates for exact totals. Missing metadata can mean pending. Check result identity after each await, release obsolete render children and validate cached previews by file, path, time, size, metadata and category. The first matching page shares the bounded cache. Source refresh clears it.

## API

[ApiService](../src/services/ApiService/index.ts) freezes `plugin.api` and reads settings through callbacks. Incoming native dates denote instants interpreted in Tehran. Returned dates use UTC noon. `dateToEvents` requests all built-in categories independently of sidebar filters and respects custom-event visibility.

Call `plugin.api.getNoteSettings()` for a fresh snapshot of naming rules, `profiles` and the device's `activeProfile`. Each profile has an ID, name and `notes` with output and template paths for all five periods. Weekly `YYYY-[W]WW` denotes the week year and padded week according to `weekCalculation`.
