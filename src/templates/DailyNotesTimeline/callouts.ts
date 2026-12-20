const QUOTE = /^ {0,3}>[ \t]?/;
// Obsidian treats the bracket contents as the type, including vault-specific names.
const CALLOUT = /^ {0,3}\[![^\]]+\]/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

function splitQuote(line: string) {
	const offsets = [0];
	let marker: RegExpMatchArray | null;
	while ((marker = line.slice(offsets[offsets.length - 1]).match(QUOTE))) {
		offsets.push(offsets[offsets.length - 1] + marker[0].length);
	}
	return { offsets, depth: offsets.length - 1, text: line.slice(offsets[offsets.length - 1]) };
}

export function extractCalloutMarkdown(markdown: string): string {
	const lines = markdown.split(/\r?\n/);
	const quoted = lines.map(splitQuote);
	const matches: string[] = [];
	const callouts = new Set<number>();
	let fence: { marker: string; depth: number } | undefined;

	for (let index = 0; index < quoted.length; index++) {
		const { depth, text } = quoted[index];
		if (fence && depth < fence.depth) fence = undefined;

		const marker = text.match(FENCE);
		if (fence) {
			if (depth === fence.depth && marker?.[1].startsWith(fence.marker) && !marker[2].trim()) {
				fence = undefined;
			}
			continue;
		}
		if (marker) {
			fence = { marker: marker[1], depth };
			continue;
		}
		if (depth > 0 && CALLOUT.test(text)) callouts.add(index);
	}

	let end = 0;
	for (const index of callouts) {
		if (index < end) continue;

		const { depth } = quoted[index];
		end = index + 1;
		while (
			end < quoted.length &&
			quoted[end].depth >= depth &&
			!(quoted[end].depth === depth && callouts.has(end))
		) {
			end++;
		}
		// Preserve nested callouts with their parent, or unwrap them from ordinary quotes.
		matches.push(
			lines
				.slice(index, end)
				.map((line, offset) => line.slice(quoted[index + offset].offsets[depth - 1]))
				.join("\n"),
		);
	}

	return matches.join("\n\n");
}
