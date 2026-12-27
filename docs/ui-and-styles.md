# Calendar and settings UI

## Calendar hosts

Sidebar and embedded blocks share [CalendarRenderer](../src/templates/CalendarView/CalendarRenderer/index.ts). Keep browsing and active selection in each host's CalendarState. Sidebar resolves the active periodic file across all five kinds. `refreshCalendar(true)` retains the displayed month. Embeds coalesce refreshes and release renderer resources on unload. In-note navigation mounts per Markdown view and follows its owner.

Preserve primary click, middle-click, keyboard activation, focus after replacement and mobile menu restrictions. Menu styling is optional. Keep tooltips and injected date controls scoped to their document, including popouts. Clean up observers, callbacks and owned elements together. Date property injection supports both `date` and `datetime` properties across legacy `<input type="date">` / `<input type="datetime-local">` (updating the native control directly when the browser accepts the formatted value, falling back to `processFrontMatter` for Jalali-only dates like `1405-02-31`, timezone offsets, stripped seconds, or empty `datetime-local` values), split date/time native inputs (updating only the date input), and Obsidian 1.16+ `.date-input` widgets (serialized `fileManager.processFrontMatter` writes with key-casing preservation, pending-value reads before `metadataCache` refreshes, and dismissing popovers without trapping focus inside the property container), with DOM fallbacks for non-file contexts. For `datetime` properties, the picker edits only the date portion, preserves existing time suffixes (including seconds and timezone offsets) against the latest persisted value, and leaves empty values date-only so Obsidian handles native time initialization.

Use [English](../src/languages/local/en.json) and [Persian](../src/languages/local/fa.json) keys with identical interpolation names. Pass an explicit locale when the model owns it. Calendar direction depends on layout settings. Use logical CSS properties and scoped classes. Import sections from [styles/index.css](../src/styles/index.css).

## Settings

Start with the [setting shape](../src/types/index.ts) and [defaults](../src/constants/setting/index.ts). Validate persisted input before any migration write. Add a section control with bilingual copy and trace its path through `CalendarSettingTab.setControlValue`.

- The Profiles tab always displays the default profile first (identified by its stable ID, independent of its display name or the active profile), followed by remaining profiles sorted alphabetically by name with an edit action and no active-profile indicator. Only additional profiles can be removed.
- The Periodic notes heading leads directly into four toggles with titles only, in weekly, monthly, seasonal, yearly order. Each enabled note type has its own heading with Folder above Template. Toggle, folder, and template edits stay in the profile draft until Save. Cancel discards them. Disabled note types hide their entire group, skip validation, and preserve their saved paths internally. Validate cross-profile overlap and round trips in [profiles.ts](../src/services/profiles.ts).
- Ordinary controls mutate shared settings. [Setting effects](../src/templates/Setting/settingEffects.ts) schedule saves and refreshes. Daily naming persists immediately and debounces rendering. Keep naming validity and membership invalidation aligned through `namingKeys`.
- The Calendars tab starts with the primary calendar selector. The Events tab groups event display and vault sources above Holidays, which includes the official holiday and weekday toggles.
- Event sources and Hijri changes refresh the source cache. Live expression output preferences refresh subscribers. Language changes rerender controls and rebind commands.

For another category, check fresh defaults, preference normalization, leaf restoration, filter modal and preview projection together. Decide how existing hidden choices should behave.
