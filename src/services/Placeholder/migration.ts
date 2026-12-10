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
const LEGACY_PLACEHOLDER_SOURCE = ALL_LEGACY_KEYS.map(escapeRegExp).join("|");
const LEGACY_PLACEHOLDER_TEST_REGEX = new RegExp(LEGACY_PLACEHOLDER_SOURCE);

const REPRESENTATIVE_LEGACY_KEYS = [
	"{{تاریخ شمسی یادداشت}}",
	"{{روز هفته یادداشت}}",
	"{{مناسبت یادداشت}}",
	"{{اول هفته}}",
	"{{تاریخ شمسی جاری}}",
] as const;

export type TPlaceholderMigrationPreviewFile = {
	path: string;
	count: number;
};

export type TPlaceholderMigrationFailure = {
	path: string;
	reason: string;
};

export type TPlaceholderMigrationPreview = {
	scannedFiles: number;
	affectedFiles: TPlaceholderMigrationPreviewFile[];
	totalPlaceholders: number;
	failedFiles: TPlaceholderMigrationFailure[];
};

export type TPlaceholderMigrationProgress = {
	processedFiles: number;
	totalFiles: number;
	currentPath: string;
};

export type TPlaceholderMigrationSummary = {
	status: "completed" | "partial-failure" | "failed" | "already-running";
	scannedFiles: number;
	modifiedFiles: number;
	replacedPlaceholders: number;
	failedFiles: TPlaceholderMigrationFailure[];
};

let migrationRunning = false;

export function isLegacyPlaceholderMigrationRunning(): boolean {
	return migrationRunning;
}

export function getRepresentativeMigrationExamples(
	dateFormat: TDateFormatWithoutHijri = "gregorian",
): Array<{ legacy: string; modern: string }> {
	const map = getLegacyPlaceholderMigrationMap(dateFormat);
	return REPRESENTATIVE_LEGACY_KEYS.map((legacy) => ({
		legacy,
		modern: map[legacy],
	}));
}

export function hasLegacyPlaceholders(content: string): boolean {
	return LEGACY_PLACEHOLDER_TEST_REGEX.test(content);
}

export function analyzeLegacyPlaceholdersInContent(
	content: string,
	dateFormat: TDateFormatWithoutHijri = "gregorian",
): { count: number; migratedContent: string } {
	if (!hasLegacyPlaceholders(content)) {
		return { count: 0, migratedContent: content };
	}

	const map = getLegacyPlaceholderMigrationMap(dateFormat);
	const replaceRegex = new RegExp(LEGACY_PLACEHOLDER_SOURCE, "g");
	let count = 0;

	const migratedContent = content.replace(replaceRegex, (match) => {
		const replacement = map[match];
		if (!replacement) return match;
		count += 1;
		return replacement;
	});

	return { count, migratedContent };
}

export function migrateLegacyPlaceholdersInContent(
	content: string,
	dateFormat: TDateFormatWithoutHijri = "gregorian",
): string {
	return analyzeLegacyPlaceholdersInContent(content, dateFormat).migratedContent;
}

export async function scanVaultLegacyPlaceholders(app: App): Promise<TPlaceholderMigrationPreview> {
	const files = app.vault.getMarkdownFiles();
	const affectedFiles: TPlaceholderMigrationPreviewFile[] = [];
	const failedFiles: TPlaceholderMigrationFailure[] = [];
	let scannedFiles = 0;
	let totalPlaceholders = 0;

	for (const file of files) {
		scannedFiles += 1;
		try {
			const content = await app.vault.cachedRead(file);
			const { count } = analyzeLegacyPlaceholdersInContent(content);
			if (count > 0) {
				affectedFiles.push({ path: file.path, count });
				totalPlaceholders += count;
			}
		} catch (error) {
			failedFiles.push({
				path: file.path,
				reason: error instanceof Error ? error.message : String(error),
			});
		}
	}

	return {
		scannedFiles,
		affectedFiles,
		totalPlaceholders,
		failedFiles,
	};
}

export async function executeVaultLegacyPlaceholderMigration(
	app: App,
	options: {
		dateFormat?: TDateFormatWithoutHijri;
		onProgress?: (progress: TPlaceholderMigrationProgress) => void;
	} = {},
): Promise<TPlaceholderMigrationSummary> {
	if (migrationRunning) {
		return {
			status: "already-running",
			scannedFiles: 0,
			modifiedFiles: 0,
			replacedPlaceholders: 0,
			failedFiles: [],
		};
	}

	const dateFormat = options.dateFormat ?? "gregorian";
	migrationRunning = true;

	try {
		const files = app.vault.getMarkdownFiles();
		const failedFiles: TPlaceholderMigrationFailure[] = [];
		let scannedFiles = 0;
		let modifiedFiles = 0;
		let replacedPlaceholders = 0;

		for (const file of files) {
			scannedFiles += 1;
			options.onProgress?.({
				processedFiles: scannedFiles,
				totalFiles: files.length,
				currentPath: file.path,
			});

			try {
				const cachedContent = await app.vault.cachedRead(file);
				if (!hasLegacyPlaceholders(cachedContent)) continue;

				let fileReplacedCount = 0;
				await app.vault.process(file, (current) => {
					const { count, migratedContent } = analyzeLegacyPlaceholdersInContent(
						current,
						dateFormat,
					);
					// Assign rather than accumulate in case vault.process retries on concurrent edits.
					fileReplacedCount = count;
					return migratedContent;
				});

				if (fileReplacedCount > 0) {
					modifiedFiles += 1;
					replacedPlaceholders += fileReplacedCount;
				}
			} catch (error) {
				failedFiles.push({
					path: file.path,
					reason: error instanceof Error ? error.message : String(error),
				});
			}
		}

		const status: TPlaceholderMigrationSummary["status"] =
			failedFiles.length === 0 ? "completed" : modifiedFiles > 0 ? "partial-failure" : "failed";

		return {
			status,
			scannedFiles,
			modifiedFiles,
			replacedPlaceholders,
			failedFiles,
		};
	} finally {
		migrationRunning = false;
	}
}

export async function migrateVaultLegacyPlaceholders(
	app: App,
	dateFormat: TDateFormatWithoutHijri = "gregorian",
): Promise<number> {
	const summary = await executeVaultLegacyPlaceholderMigration(app, { dateFormat });
	return summary.modifiedFiles;
}
