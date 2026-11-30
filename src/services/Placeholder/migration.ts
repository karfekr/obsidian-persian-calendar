import type { App } from "obsidian";
import type { TDateFormatWithoutHijri } from "src/types";

const STATIC_LEGACY_PLACEHOLDER_MAP: Record<string, string> = {
	"{{تاریخ شمسی جاری}}": "{{now:jYYYY-jMM-jDD}}",
	"{{تاریخ میلادی جاری}}": "{{now:YYYY-MM-DD}}",
	"{{تاریخ قمری جاری}}": "{{now:iYYYY-iMM-iDD}}",
	"{{روز هفته جاری}}": "{{now:DDDD}}",
	"{{شماره هفته جاری}}": "{{now:w}}",
	"{{نام ماه جاری}}": "{{now:jMMMM}}",
	"{{روز ماه جاری}}": "{{now:jD}}",
	"{{ماه جاری}}": "{{now:jYYYY-jMM}}",
	"{{نام فصل جاری}}": "{{now:jQQQQ}}",
	"{{فصل جاری}}": "{{now:jYYYY-[S]jQ}}",
	"{{سال جاری}}": "{{now:jYYYY}}",
	"{{مناسبت جاری}}": "{{now:events}}",
	"{{هفته جاری}}": "{{now:week.id}}",

	"{{تاریخ شمسی یادداشت}}": "{{note:jYYYY-jMM-jDD}}",
	"{{تاریخ میلادی یادداشت}}": "{{note:YYYY-MM-DD}}",
	"{{تاریخ قمری یادداشت}}": "{{note:iYYYY-iMM-iDD}}",
	"{{روز هفته یادداشت}}": "{{note:DDDD}}",
	"{{شماره هفته یادداشت}}": "{{note:w}}",
	"{{نام ماه یادداشت}}": "{{note:jMMMM}}",
	"{{روز ماه یادداشت}}": "{{note:jD}}",
	"{{ماه یادداشت}}": "{{note:jYYYY-jMM}}",
	"{{نام فصل یادداشت}}": "{{note:jQQQQ}}",
	"{{فصل یادداشت}}": "{{note:jYYYY-[S]jQ}}",
	"{{سال یادداشت}}": "{{note:jYYYY}}",
	"{{مناسبت یادداشت}}": "{{note:events}}",
	"{{هفته یادداشت}}": "{{note:week.id}}",

	"{{روزهای گذشته سال}}": "{{note:year.elapsed}}",
	"{{روزهای باقیمانده سال}}": "{{note:year.remaining}}",
	"{{روزهای گذشته فصل}}": "{{note:season.elapsed}}",
	"{{روزهای باقیمانده فصل}}": "{{note:season.remaining}}",
	"{{روزهای گذشته ماه}}": "{{note:month.elapsed}}",
	"{{روزهای باقیمانده ماه}}": "{{note:month.remaining}}",
};

export function getLegacyPlaceholderMigrationMap(
	dateFormat: TDateFormatWithoutHijri = "gregorian",
): Record<string, string> {
	const boundaryFormat = dateFormat === "jalali" ? "jYYYY-jMM-jDD" : "YYYY-MM-DD";

	return {
		...STATIC_LEGACY_PLACEHOLDER_MAP,
		"{{اول هفته}}": `{{note:week.start:${boundaryFormat}}}`,
		"{{آخر هفته}}": `{{note:week.end:${boundaryFormat}}}`,
		"{{اول ماه}}": `{{note:month.start:${boundaryFormat}}}`,
		"{{آخر ماه}}": `{{note:month.end:${boundaryFormat}}}`,
		"{{اول فصل}}": `{{note:season.start:${boundaryFormat}}}`,
		"{{آخر فصل}}": `{{note:season.end:${boundaryFormat}}}`,
		"{{اول سال}}": `{{note:year.start:${boundaryFormat}}}`,
		"{{آخر سال}}": `{{note:year.end:${boundaryFormat}}}`,
	};
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const ALL_LEGACY_KEYS = Object.keys(getLegacyPlaceholderMigrationMap("gregorian"));
const LEGACY_PLACEHOLDER_REGEX = new RegExp(ALL_LEGACY_KEYS.map(escapeRegExp).join("|"), "g");

export function hasLegacyPlaceholders(content: string): boolean {
	LEGACY_PLACEHOLDER_REGEX.lastIndex = 0;
	return LEGACY_PLACEHOLDER_REGEX.test(content);
}

export function migrateLegacyPlaceholdersInContent(
	content: string,
	dateFormat: TDateFormatWithoutHijri = "gregorian",
): string {
	if (!hasLegacyPlaceholders(content)) return content;

	const map = getLegacyPlaceholderMigrationMap(dateFormat);
	LEGACY_PLACEHOLDER_REGEX.lastIndex = 0;

	return content.replace(LEGACY_PLACEHOLDER_REGEX, (match) => map[match] ?? match);
}

export async function migrateVaultLegacyPlaceholders(
	app: App,
	dateFormat: TDateFormatWithoutHijri = "gregorian",
): Promise<number> {
	const files = app.vault.getMarkdownFiles();
	let migratedCount = 0;

	for (const file of files) {
		try {
			const content = await app.vault.cachedRead(file);
			if (!hasLegacyPlaceholders(content)) continue;

			await app.vault.process(file, (current) =>
				migrateLegacyPlaceholdersInContent(current, dateFormat),
			);
			migratedCount += 1;
		} catch {
			// Skip unreadable or concurrently deleted files without aborting vault migration.
		}
	}

	return migratedCount;
}
