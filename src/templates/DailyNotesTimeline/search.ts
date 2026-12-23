export type TimelineQuery = { words: string[]; tags: string[] };

/** Text as it is compared: without case, Arabic letter forms and half-spaces, which are typed in different ways. */
function comparable(text: string): string {
	return text
		.normalize("NFC")
		.replace(/ي/g, "ی")
		.replace(/ك/g, "ک")
		.replace(/\u200c/g, "")
		.toLowerCase();
}

/** The words and #tags to look for, or null when nothing is typed. */
export function parseQuery(input: string): TimelineQuery | null {
	const terms = comparable(input).split(/\s+/);
	const words = terms.filter((term) => term && !term.startsWith("#"));
	const tags = terms.filter((term) => term.startsWith("#") && term.length > 1);
	return words.length + tags.length > 0 ? { words, tags } : null;
}

/** Match tags themselves or as parents of nested ones. */
export function matchesTags(
	{ tags }: TimelineQuery,
	noteTags: readonly string[],
	mode: "all" | "any" = "all",
): boolean {
	const own = noteTags.map(comparable);
	const matches = (tag: string) => own.some((item) => item === tag || item.startsWith(`${tag}/`));
	return mode === "all" ? tags.every(matches) : tags.some(matches);
}

/** Match words anywhere in the text. */
export function matchesWords(
	{ words }: TimelineQuery,
	text: string,
	mode: "all" | "any" = "all",
): boolean {
	const own = comparable(text);
	const matches = (word: string) => own.includes(word);
	return mode === "all" ? words.every(matches) : words.some(matches);
}
