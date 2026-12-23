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

/** Every tag is there, itself or as the parent of a nested one. */
export function matchesTags({ tags }: TimelineQuery, noteTags: readonly string[]): boolean {
	const own = noteTags.map(comparable);
	return tags.every((tag) => own.some((item) => item === tag || item.startsWith(`${tag}/`)));
}

/** Every word is somewhere in the text. */
export function matchesWords({ words }: TimelineQuery, text: string): boolean {
	const own = comparable(text);
	return words.every((word) => own.includes(word));
}
