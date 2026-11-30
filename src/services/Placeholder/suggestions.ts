export const PLACEHOLDER_SUGGESTIONS: readonly string[] = [
	// Daily note placeholders
	"{{note:jYYYY-jMM-jDD}}",
	"{{note:YYYY-MM-DD}}",
	"{{note:iYYYY-iMM-iDD}}",
	"{{note:DDDD}}",
	"{{note:jD}}",
	"{{note:events}}",

	// Weekly placeholders
	"{{note:week.id}}",
	"{{note:w}}",
	"{{note:week.start:YYYY-MM-DD}}",
	"{{note:week.end:YYYY-MM-DD}}",

	// Monthly placeholders
	"{{note:jYYYY-jMM}}",
	"{{note:jMMMM}}",
	"{{note:month.start:YYYY-MM-DD}}",
	"{{note:month.end:YYYY-MM-DD}}",

	// Seasonal placeholders
	"{{note:jYYYY-[S]jQ}}",
	"{{note:jQQQQ}}",
	"{{note:season.start:YYYY-MM-DD}}",
	"{{note:season.end:YYYY-MM-DD}}",

	// Yearly placeholders
	"{{note:jYYYY}}",
	"{{note:year.start:YYYY-MM-DD}}",
	"{{note:year.end:YYYY-MM-DD}}",

	// Elapsed & remaining days
	"{{note:year.elapsed}}",
	"{{note:year.remaining}}",
	"{{note:season.elapsed}}",
	"{{note:season.remaining}}",
	"{{note:month.elapsed}}",
	"{{note:month.remaining}}",

	// Current date & time placeholders
	"{{now:jYYYY-jMM-jDD}}",
	"{{now:YYYY-MM-DD}}",
	"{{now:iYYYY-iMM-iDD}}",
	"{{now:DDDD}}",
	"{{now:events}}",
	"{{HH:mm:ss}}",
	"{{HH:mm}}",

	// Obsidian Daily Notes compatible placeholders
	"{{date}}",
	"{{date:dddd}}",
	"{{time}}",
	"{{title}}",
];
