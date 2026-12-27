<div dir="ltr" align="center">

[**English**](README.md) / [**فارسی**](README.fa.md)

</div>

# <a name="persian-calendar-plugin-for-obsidian"></a> Persian Calendar for Obsidian

Use the Jalali calendar in [Obsidian](https://obsidian.md/) to open periodic notes, view holidays, and work with dates. The interface is available in Persian and English.

[Installation](#installation-guide) · [Feature guide](#guid) · [Contributing](#collaboration)

<div align="center">

<img src="Instructions/view.png" width="360" alt="Jalali sidebar calendar showing Gregorian and Lunar Hijri dates" />

</div>

## Installation Guide

### <a name="first-method-recommended"></a> Community plugins

In **Settings → Community plugins → Browse**, search for **Persian Calendar**, then select **Install** and **Enable**.

[Obsidian plugin listing](https://community.obsidian.md/plugins/persian-calendar)

### <a name="second-method"></a> Manual installation

Download `main.js`, `manifest.json`, and `styles.css` from [GitHub Releases](https://github.com/karfekr/obsidian-persian-calendar/releases). Put them in `.obsidian/plugins/persian-calendar/` inside your vault, reload Obsidian, and enable **Persian Calendar** under **Community plugins**.

## <a name="guid"></a><a name="guide-to-the-essential-features"></a> Feature guide

[Calendar](#other) · [Timeline](#timeline) · [Embedded calendar](#embedded_calendar) · [Paths and naming](#dynamic_path) · [Quick date links](#quick_reference) · [Automatic links](#auto_links)<br />
[Placeholders](#placeholders) · [Live expressions](#live_expressions) · [Custom events](#custom_events)<br />
[Date picker](#date-picker) · [Persian font](#persian-font) · [API](#api)

### <a name="other"></a><a name="other-features"></a> Calendar and navigation

The Persian calendar adjusts to the sidebar width.

<div align="center">

<img src="Instructions/responsive.webp" width="720" loading="lazy" alt="The calendar adjusts as the Obsidian sidebar narrows and widens" />

</div>

### <a name="timeline"></a> Timeline

Open the Timeline from the ribbon icon, the calendar header, or **Open Timeline** in the command palette to browse periodic notes for the active profile. Use the sort button to switch between newest and oldest first (your choice is saved automatically), or select **Search** to filter by **Include** and **Exclude** keywords and `#tags`.

Select **Filters** (the sliders icon) to choose which **Periodic note types** appear (**Daily**, **Weekly**, **Monthly**, **Seasonal**, and **Yearly**). Under **Category customization**, use the checkboxes to show or hide **All**, **Tasks**, **Lists**, **Callouts**, and **Media**, and the up and down arrows to reorder them, then select **Apply**. At least one category must stay visible. Category choices apply to every Timeline tab in the vault.

### <a name="embedded_calendar"></a> Embedded calendar in notes

Add a `persianCalendar` code block to a note to embed an interactive calendar in Reading View and Live Preview. An empty block uses the current global settings and active profile:

<div dir="ltr">

````markdown
```persianCalendar

```
````

</div>

Configure a block with YAML properties. They apply only to that block and do not change global settings or the sidebar:

<div dir="ltr">

````markdown
```persianCalendar
profile: Work
date: "1405-05-01"
primaryCalendar: jalali
showHolidays: true
showSeasonalNotes: false
showJalaliDates: true
showGregorianDates: true
showHijriDates: false
weekendDays: [thursday, friday]
showTooltips: true
showEvents: true
showWeekNumbers: false
showNavigation: false
showIROfficialEvents: false
showGlobalEvents: false
showCustomEvents: true
```
````

</div>

| Property                 | Value                          | Description                                               |
| ------------------------ | ------------------------------ | --------------------------------------------------------- |
| `showTooltips`           | `true` / `false`               | Show event tooltips on hover or touch.                    |
| `showEvents`             | `true` / `false`               | Show events in tooltips; `false` hides event tooltips.    |
| `showHolidays`           | `true` / `false`               | Highlight holidays.                                       |
| `showWeeklyNotes`        | `true` / `false`               | Show week numbers and the refresh control.                |
| `showSeasonalNotes`      | `true` / `false`               | Show the seasonal notes row.                              |
| `showJalaliDates`        | `true` / `false`               | Show Jalali dates as secondary numbers.                   |
| `showGregorianDates`     | `true` / `false`               | Show Gregorian dates as secondary numbers.                |
| `showHijriDates`         | `true` / `false`               | Show Lunar Hijri dates as secondary numbers.              |
| `primaryCalendar`        | `jalali`, `gregorian`, `hijri` | Calendar used for the large day number.                   |
| `weekendDays`            | list of weekday names          | Days marked as weekend, for example `[thursday, friday]`. |
| `showWeekNumbers`        | `true` / `false`               | Show week numbers and the refresh control.                |
| `showNavigation`         | `true` / `false`               | Show month/year navigation and Today controls.            |
| `interactive`            | `true` / `false`               | Show note indicators and open or create notes on click.   |
| `showIROfficialEvents`   | `true` / `false`               | Include official Iranian events.                          |
| `showIRHistoricalEvents` | `true` / `false`               | Include Iranian historical events.                        |
| `showIRAncientEvents`    | `true` / `false`               | Include ancient Iranian events.                           |
| `showShiaEvents`         | `true` / `false`               | Include Shia events.                                      |
| `showSunniEvents`        | `true` / `false`               | Include Sunni events.                                     |
| `showGlobalEvents`       | `true` / `false`               | Include international events.                             |
| `showCustomEvents`       | `true` / `false`               | Include events from your custom event notes.              |
| `profile`                | profile name or `id:stable-id` | Profile used for note indicators and note actions.        |
| `date`                   | `"YYYY-MM-DD"` Jalali date     | Initial month shown when the note opens. Quote the date.  |

Every property is optional; omitted properties inherit the current settings or defaults. Use `id:` for profiles you may rename. An invalid property or unknown profile shows a short inline error in the note. Each block keeps its own month navigation and tooltip state.

### <a name="dynamic_path"></a> Dynamic paths and naming

Set folders under **Profiles** → **Edit profile** → **Note folders**, and set the daily filename format under **Note Naming**. The examples below use 1 Azar 1405 (22 November 2026).

<div align="center">

| Setting                                       | Pattern                 | Result               |
| --------------------------------------------- | ----------------------- | -------------------- |
| Folder path · put date tokens in brackets     | `Journal/[jYYYY]/Daily` | `Journal/1405/Daily` |
| Daily filename · use date tokens directly     | `jYYYY-jMM-jDD`         | `1405-09-01`         |
| Daily filename · put literal text in brackets | `[Daily] YYYY-MM-DD`    | `Daily 2026-11-22`   |

</div>

Folder paths use square brackets around tokens; other text stays literal. Daily filenames use tokens directly and square brackets around literal text. Set paths for daily, weekly, monthly, seasonal, and yearly notes in **Note folders** for each profile. The daily filename format is set in **Note Naming**. Monthly and yearly note names can use Jalali or Gregorian years; week numbers follow the selected week calculation.

The same date tokens are available in folder paths for all five note types and in the daily filename format. Daily and weekly paths can include week numbers. Path names use English in both interface languages. For example, `[jMMMM]` with the default daily filename gives `Farvardin/2026-03-21.md`. In first-day week modes, week 1 includes the Saturday before or on New Year’s Day. Late December can also carry week 1 of the date’s own year, as in `2024-W01` for 2024-12-31.

<div align="center">

| Token                | Meaning                                     | Note types                             | Example for 1 Azar 1405 |
| -------------------- | ------------------------------------------- | -------------------------------------- | ----------------------- |
| `jYYYY`, `jYY`       | Jalali year (4 or 2 digits)                 | All paths; daily filename              | `1405`, `05`            |
| `jMMMM`, `jMMM`      | Jalali month name (full or abbreviated)     | All paths; daily filename              | Azar                    |
| `jMM`, `jM`          | Jalali month number (padded or unpadded)    | All paths; daily filename              | `09`, `9`               |
| `jDD`, `jD`          | Jalali day number (padded or unpadded)      | All paths; daily filename              | `01`, `1`               |
| `jQQQQ`, `jQQ`, `jQ` | Jalali season name or number (2 or 1 digit) | All paths; daily filename              | Autumn, `03`, `3`       |
| `YYYY`, `YY`         | Gregorian year (4 or 2 digits)              | All paths; daily filename              | `2026`, `26`            |
| `MMMM`, `MMM`        | Gregorian month name (full or abbreviated)  | All paths; daily filename              | `November`, `Nov`       |
| `MM`, `M`            | Gregorian month number (padded or unpadded) | All paths; daily filename              | `11`                    |
| `DD`, `D`            | Gregorian day number (padded or unpadded)   | All paths; daily filename              | `22`                    |
| `DDDD`               | Weekday name                                | All paths; daily filename              | `Sunday`                |
| `ww`, `w`            | Configured week number (padded or unpadded) | Daily and weekly paths; daily filename | `36`                    |

</div>

### Calendar profiles

Under **Note Naming**, configure naming conventions shared by every profile. In **Profiles**, create or edit a profile to set its five note folders, optional templates, and whether weekly or seasonal notes appear in its calendar. Enter `/` to use the vault root. Use the selector above the calendar to change the journal used for indicators, the timeline and note commands. The selection is local to this vault on this device. Use **Open in profile…** from a period’s context menu for a one-time choice. Navigation and smart links in an existing periodic note follow that note’s journal.

Changing paths or removing a profile leaves its files in place. A matching path can associate an existing file with a journal. The default profile is always available for editing.

**Before downgrading**, back up the vault and plugin settings. Older builds only understand the flat default settings and may clear managed links in other journals. Test rollback on a copy.

### <a name="quick_reference"></a> Quick reference to calendar notes

Type `@` and pick a Persian date phrase such as `امروز` (today) or `این هفته` (this week) to insert a note link. Type `@/` to insert the resolved date or period as plain text. Suggestions cover days, weekdays, weeks, months, seasons, and years.

<div align="center">

<img src="Instructions/quick%20reference.webp" width="720" loading="lazy" alt="Date autocomplete inserts a note link with @ and a plain date with @/" />

</div>

### <a name="auto_links"></a> Automatic links between periodic notes

Add a list of note types to the parent note's `pc-auto-link` property. The plugin keeps `pc-links` up to date with matching notes already in your vault. For example, an Azar 1405 monthly note would have these properties if the two daily notes below were its only matches.

<div dir="ltr">

```yaml
---
pc-auto-link:
  - daily
  - weekly
pc-links:
  - "[[1405-09-01]]"
  - "[[1405-09-02]]"
---
```

</div>

<div align="center">

| Parent note | Allowed entries in `pc-auto-link`        |
| ----------- | ---------------------------------------- |
| Weekly      | `daily`                                  |
| Monthly     | `daily`, `weekly`                        |
| Seasonal    | `daily`, `weekly`, `monthly`             |
| Yearly      | `daily`, `weekly`, `monthly`, `seasonal` |

</div>

A week that spans two Jalali months, seasons, or years can appear in both parent notes.

<div align="center">

<img src="Instructions/auto%20link.webp" width="720" loading="lazy" alt="Adding pc-auto-link to a weekly note fills pc-links and connects daily notes in Graph View" />

</div>

### <a name="placeholders"></a> Placeholders

Type `{{` for suggestions. Add placeholders to a template under **Note templates** in your profile to insert fixed values when the plugin creates a note. In an existing note, run **Replace Placeholders** from the command palette.

<div dir="ltr">

```text
{{note:jYYYY-jMM-jDD}}
{{note:DDDD}}
{{note:events}}
```

</div>

<div align="center">

<img src="Instructions/placeholders.webp" width="720" loading="lazy" alt="Configuring a daily note template and filling its placeholders when a new note is created" />

</div>

<details>
<summary>Placeholder reference</summary>

Use `{{note:FORMAT}}` for the note's date or period, `{{now:FORMAT}}` for the current date and time, or `{{HH:mm:ss}}` for current Tehran time.

#### Daily Note Placeholders

`{{note:jYYYY-jMM-jDD}}`, `{{note:YYYY-MM-DD}}`, `{{note:iYYYY-iMM-iDD}}`, `{{note:DDDD}}`, `{{note:jD}}`, `{{note:events}}`

#### Weekly Placeholders

`{{note:week.id}}`, `{{note:w}}`, `{{note:week.start:YYYY-MM-DD}}`, `{{note:week.end:YYYY-MM-DD}}`

#### Monthly Placeholders

`{{note:jYYYY-jMM}}`, `{{note:jMMMM}}`, `{{note:month.start:YYYY-MM-DD}}`, `{{note:month.end:YYYY-MM-DD}}`

#### Seasonal Placeholders

`{{note:jYYYY-[S]jQ}}`, `{{note:jQQQQ}}`, `{{note:season.start:YYYY-MM-DD}}`, `{{note:season.end:YYYY-MM-DD}}`

#### Yearly Placeholders

`{{note:jYYYY}}`, `{{note:year.start:YYYY-MM-DD}}`, `{{note:year.end:YYYY-MM-DD}}`

#### Elapsed and Remaining Days

`{{note:year.elapsed}}`, `{{note:year.remaining}}`, `{{note:season.elapsed}}`, `{{note:season.remaining}}`, `{{note:month.elapsed}}`, `{{note:month.remaining}}`

#### Current Date & Time

`{{now:jYYYY-jMM-jDD}}`, `{{now:YYYY-MM-DD}}`, `{{now:iYYYY-iMM-iDD}}`, `{{now:DDDD}}`, `{{now:events}}`, `{{HH:mm:ss}}`, `{{HH:mm}}`

</details>

### <a name="live_expressions"></a> Live expressions

Type `{+` and choose a key to display dates, Tehran time, or events that update in Reading View and Live Preview. In Live Preview, move the cursor outside the expression to see its value. Choose the output language and numerals independently in **Live Expressions** settings.

Use `now:` with date tokens and live values such as `{+now:day.progress}`. Time tokens can be combined as `{+HH:mm:ss}` for a Tehran clock. Existing Persian keys still render in saved notes.

<div dir="ltr">

```markdown
Jalali · {+now:DDDD jDD jMMMM jYYYY}
Gregorian · {+now:YYYY-MM-DD}
Tehran time · {+HH:mm}
Year elapsed · {+now:year.progress}%
Today's events · {+now:events}
```

</div>

#### Live countdowns

Use a Jalali date with digits `0–9` and an optional 24-hour Tehran time. Omit the time to target midnight. One-time countdowns show elapsed time after the target. Annual countdowns move on to the next occurrence.

<div align="center">

| Example                  | One-time                 | Annual              |
| ------------------------ | ------------------------ | ------------------- |
| Nowruz                   | `{+1405-01-01}`          | `{+01-01}`          |
| Birthday lunch           | `{+1405-06-15 13:30}`    | `{+06-15 13:30}`    |
| Anniversary with seconds | `{+1405-09-10 18:45:30}` | `{+09-10 18:45:30}` |

</div>

<details>
<summary>Live expression keys</summary>

<div align="center">

| Use                       | Keys inside <code dir="ltr">{+…}</code>                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clock                     | `HH`, `mm`, `ss`                                                                                                                                  |
| Jalali date               | `now:jYYYY`, `now:jMMMM`, `now:jMM`, `now:jDD`                                                                                                    |
| Gregorian date            | `now:YYYY`, `now:MMMM`, `now:MM`, `now:DD`                                                                                                        |
| Lunar Hijri date          | `now:iYYYY`, `now:iMMMM`, `now:iMM`, `now:iDD`                                                                                                    |
| Weekday and period        | `now:DDDD`, `now:weekday.number`, `now:w`, `now:month.week`, `now:jQQQQ`, `now:jQ`                                                                |
| Day counts                | `now:year.days`, `now:month.days`, `now:year.elapsed`, `now:season.elapsed`                                                                       |
| Time remaining or elapsed | `now:year.remaining`, `now:month.remaining`, `now:season.remaining`, `now:week.remaining`, `now:day.minutes.remaining`, `now:day.minutes.elapsed` |
| Percentage elapsed        | `now:year.progress`, `now:season.progress`, `now:month.progress`, `now:week.progress`, `now:day.progress`                                         |
| Events and holidays       | `now:events`, `now:events.count`, `now:isHoliday`                                                                                                 |

</div>

</details>

### <a name="custom_events"></a><a name="custom-event-repositories"></a> Custom events

The calendar can show official Iranian holidays and events, international observances, and your own events. Under **Events** → **Event display**, enable **Show custom events**, then select **Add event repository**. Choose a vault note and the calendar its dates use (Jalali, Gregorian, or Lunar Hijri), then save.

Write one event per line in the note. The example below uses Jalali dates. Use `MM-DD` for annual events and `YYYY-MM-DD` for one-time events. Use digits `0–9` and hyphens in dates.

<div dir="ltr">

```text
06-15 | Birthday | purple
1405-09-10 | Office closed | | تعطیل
```

</div>

For the optional color in the third field, use `red`, `orange`, `yellow`, `green`, `cyan`, `blue`, `purple`, or `pink`. Put `تعطیل` in the fourth field to mark a holiday. Leave the third field empty to use the default color.

<div align="center">

<img src="Instructions/custom%20events.webp" width="720" loading="lazy" alt="Adding a vault note as an event source and viewing a custom event in the calendar" />

</div>

### Date picker

Use the calendar icon beside an Obsidian `Date` property to choose a Jalali day. To insert or convert a date in the note body, run **Insert & Convert Date** from the command palette.

<div align="center">

<img src="Instructions/datepicker.webp" width="720" loading="lazy" alt="Choosing a Jalali date for a note property and inserting a date in note text" />

</div>

### Persian font

The plugin bundles the [Sahel font](https://github.com/rastikerdar/sahel-font) as **Persian Calendar**. To use it in your notes, open **Settings → Appearance → Text font**, select **Manage**, and add **Persian Calendar**.

<div align="center">

<img src="Instructions/font.webp" width="720" loading="lazy" alt="Selecting Persian Calendar as the Obsidian text font" />

</div>

### <a name="api"></a><a name="using-the-dedicated-api"></a> Plugin API

Use the API from another plugin or a script such as DataviewJS or Templater.

<div dir="ltr">

```javascript
const pcApi = app.plugins.getPlugin("persian-calendar").api;

// Number conversion
pcApi.toEnNumber("۱۲۳ تست test"); // "123 تست test"
pcApi.toFaNumber("123 تست test"); // "۱۲۳ تست test"

// Jalali date conversion
pcApi.jalaliToDate(1405, 9, 13); // Equivalent Gregorian date as Date object
pcApi.jalaliToGregorian(1405, 9, 13); // {gy: 2026, gm: 12, gd: 4}
pcApi.jalaliToHijri(1405, 9, 13); // (Iran basis) {hy: 1448, hm: 6, hd: 24}
pcApi.jalaliToHijri(1405, 9, 13, { base: "umalqura" }); // (Umm al-Qura basis) {hy: 1448, hm: 6, hd: 24}
pcApi.jalaliMonthName(9); // آذر (Azar)
pcApi.jalaliMonthName(9, "en"); // Azar
pcApi.seasonName(3); // پاییز (Autumn)
pcApi.seasonName(3, "en"); // Autumn

// Gregorian date conversion
pcApi.dateToGregorian(new Date()); // {gy, gm, gd}
pcApi.gregorianToDate(2026, 12, 4); // Date object
pcApi.gregorianToJalali(2026, 12, 4); // {jy: 1405, jm: 9, jd: 13}
pcApi.gregorianToHijri(2026, 12, 4); // (Iran) {hy: 1448, hm: 6, hd: 24}
pcApi.gregorianToHijri(2026, 12, 4, { base: "umalqura" }); // (Umm al-Qura basis) {hy: 1448, hm: 6, hd: 24}

// Lunar Hijri date conversion (Iran basis)
pcApi.hijriToDate(1448, 6, 24); // Date object
pcApi.hijriToGregorian(1448, 6, 24); // {gy: 2026, gm: 12, gd: 4}
pcApi.hijriToJalali(1448, 6, 24); // {jy: 1405, jm: 9, jd: 13}

// Lunar Hijri date conversion (Umm al-Qura basis)
pcApi.hijriToDate(1448, 6, 24, { base: "umalqura" }); // Date object
pcApi.hijriToGregorian(1448, 6, 24, { base: "umalqura" }); // {gy: 2026, gm: 12, gd: 4}
pcApi.hijriToJalali(1448, 6, 24, { base: "umalqura" }); // {jy: 1405, jm: 9, jd: 13}

// Events
pcApi.checkHoliday(new Date()); // Is it a holiday? true/false
pcApi.dateToEvents(new Date()); // Array of {title(fa/en), categories, isHolidayInIran}
pcApi.dateToEvents(new Date(), { base: "umalqura" }); // With Umm al-Qura basis

// Note settings and profiles
const settings = pcApi.getNoteSettings(); // Note naming settings, profiles, and activeProfile
```

</div>

- `dailyNoteFormat`: Daily note filename format (for example, `"YYYY-MM-DD"`).
- `weekCalculation`: Week calculation mode (for example, `"jalali-first-week-start"`).
- `monthlyNoteNaming` / `yearlyNoteNaming`: `"jalali"` or `"gregorian"`.
- `weeklyNoteFormat`: `"YYYY-[W]WW"`.
- `monthlyNoteFormat`: `"YYYY-MM"` when `monthlyNoteNaming` is `"gregorian"`, otherwise `"jYYYY-jMM"`.
- `profiles`: Array of `{ id, name, notes }` objects, where `notes` holds the folder paths (`dailyNotesPath`, `weeklyNotesPath`, `monthlyNotesPath`, `seasonalNotesPath`, `yearlyNotesPath`) and template paths (`dailyTemplatePath`, `weeklyTemplatePath`, `monthlyTemplatePath`, `seasonalTemplatePath`, `yearlyTemplatePath`).
- `activeProfile`: The active profile matching the current selection, falling back to the first profile.

## <a name="collaboration"></a><a name="collaboration-and-project-participation"></a> Contributing

This plugin has been developed with love, for non-commercial purposes.

You can support our continued efforts in the following ways:

- Contribute to the development of this plugin
- Report bugs or suggest a feature for development via the Issues section on this GitHub page
- Recommend installing and using this plugin to your friends
- Follow our website and Telegram channel

<div align="center">

[![Website](https://img.shields.io/badge/Website-karfekr.ir-orange)](https://karfekr.ir)
[![Telegram Channel](https://img.shields.io/endpoint?color=neon&label=Karfekr&style=flat-square&url=https%3A%2F%2Ftg.sumanjay.workers.dev%2Fkarfekr)](https://t.me/karfekr)
[![Telegram Group](https://img.shields.io/endpoint?label=ObsidianFarsi&style=flat-square&url=https%3A%2F%2Ftg.sumanjay.workers.dev%2FObsidianFarsi&color=blue)](https://t.me/ObsidianFarsi)

</div>
