const QUOTE = /^ {0,3}>[ \t]?/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

const MEDIA_EXTENSIONS = new Set([
	"apng",
	"avif",
	"bmp",
	"gif",
	"heic",
	"heif",
	"ico",
	"jfif",
	"jpeg",
	"jpg",
	"png",
	"svg",
	"tif",
	"tiff",
	"webp",
	"avi",
	"m4v",
	"mkv",
	"mov",
	"mp4",
	"ogv",
	"webm",
	"3gp",
	"aac",
	"flac",
	"m4a",
	"mp3",
	"oga",
	"ogg",
	"opus",
	"wav",
	"weba",
]);

function isMediaTarget(target: string): boolean {
	const cleaned = target.trim();
	if (!cleaned) return false;
	if (/^data:(image|video|audio)\//i.test(cleaned)) return true;
	const withoutFragment = cleaned.split("#")[0] ?? "";
	const withoutQuery = withoutFragment.split("?")[0] ?? "";
	const match = withoutQuery.match(/\.([a-z0-9]+)$/i);
	return !!match && MEDIA_EXTENSIONS.has(match[1].toLowerCase());
}

function stripFencedCode(markdown: string): string {
	const lines = markdown.split(/\r?\n/);
	let fence: { marker: string; depth: number } | undefined;

	return lines
		.map((line) => {
			let rest = line;
			let depth = 0;
			let quote: RegExpMatchArray | null;
			while ((quote = rest.match(QUOTE))) {
				depth++;
				rest = rest.slice(quote[0].length);
			}
			if (fence && depth < fence.depth) fence = undefined;

			const marker = rest.match(FENCE);
			const isBacktickFence = marker && !(marker[1].startsWith("`") && marker[2].includes("`"));
			if (fence) {
				if (depth === fence.depth && marker?.[1].startsWith(fence.marker) && !marker[2].trim()) {
					fence = undefined;
				}
				return "";
			}
			if (isBacktickFence) {
				fence = { marker: marker[1], depth };
				return "";
			}
			return line;
		})
		.join("\n");
}

function countRun(text: string, index: number, char: string): number {
	let end = index;
	while (end < text.length && text[end] === char) end++;
	return end - index;
}

function isBlankLineBreak(text: string, newlineIndex: number): boolean {
	if (text[newlineIndex] !== "\n") return false;
	let j = newlineIndex + 1;
	while (j < text.length && (text[j] === " " || text[j] === "\t")) j++;
	return text[j] === "\n";
}

function findClosingCodeSpan(text: string, start: number, tickCount: number): number {
	let i = start;
	while (i < text.length) {
		if (isBlankLineBreak(text, i)) return -1;
		if (text[i] === "`") {
			const run = countRun(text, i, "`");
			if (run === tickCount) return i + run;
			i += run;
			continue;
		}
		i++;
	}
	return -1;
}

function parseAltEnd(text: string, start: number): number {
	let depth = 1;
	let i = start;
	while (i < text.length) {
		const ch = text[i];
		if (ch === "\\") {
			i += 2;
			continue;
		}
		if (ch === "`") {
			const ticks = countRun(text, i, "`");
			const closed = findClosingCodeSpan(text, i + ticks, ticks);
			i = closed !== -1 ? closed : i + ticks;
			continue;
		}
		if (isBlankLineBreak(text, i)) return -1;
		if (ch === "[") depth++;
		else if (ch === "]") {
			depth--;
			if (depth === 0) return i;
		}
		i++;
	}
	return -1;
}

function skipOptionalWhitespace(text: string, start: number): { pos: number; skipped: boolean } {
	let pos = start;
	while (pos < text.length && (text[pos] === " " || text[pos] === "\t")) pos++;
	if (text[pos] === "\n" && !isBlankLineBreak(text, pos)) {
		pos++;
		while (pos < text.length && (text[pos] === " " || text[pos] === "\t")) pos++;
	}
	return { pos, skipped: pos > start };
}

function skipLinkTitle(text: string, start: number): number {
	const open = text[start];
	const close = open === "(" ? ")" : open;
	let pos = start + 1;
	while (pos < text.length) {
		if (text[pos] === "\\") {
			pos += 2;
			continue;
		}
		if (isBlankLineBreak(text, pos)) return -1;
		if (open === "(" && text[pos] === "(") return -1;
		if (text[pos] === close) return pos + 1;
		pos++;
	}
	return -1;
}

function parseMarkdownImageTarget(
	text: string,
	parenOpen: number,
): { end: number; destination: string } | null {
	let pos = skipOptionalWhitespace(text, parenOpen + 1).pos;
	let destination = "";
	let hasDestination = false;

	if (text[pos] === "<") {
		pos++;
		const destStart = pos;
		while (pos < text.length) {
			if (text[pos] === "\\") {
				pos += 2;
				continue;
			}
			if (text[pos] === "\n" || text[pos] === "<") return null;
			if (text[pos] === ">") {
				destination = text.slice(destStart, pos);
				hasDestination = true;
				pos++;
				break;
			}
			pos++;
		}
		if (!hasDestination) return null;
	} else {
		const destStart = pos;
		let parenDepth = 0;
		while (pos < text.length) {
			const ch = text[pos];
			if (ch === "\\") {
				pos += 2;
				continue;
			}
			if (ch === " " || ch === "\t" || ch === "\n") break;
			if (ch === "(") parenDepth++;
			else if (ch === ")") {
				if (parenDepth === 0) break;
				parenDepth--;
			}
			pos++;
		}
		if (parenDepth !== 0 || pos === destStart) return null;
		destination = text.slice(destStart, pos);
	}

	const afterDest = skipOptionalWhitespace(text, pos);
	pos = afterDest.pos;
	if (afterDest.skipped && (text[pos] === '"' || text[pos] === "'" || text[pos] === "(")) {
		const titleEnd = skipLinkTitle(text, pos);
		if (titleEnd === -1) return null;
		pos = skipOptionalWhitespace(text, titleEnd).pos;
	}

	if (text[pos] !== ")") return null;
	return { end: pos + 1, destination: destination.replace(/\\(.)/g, "$1") };
}

export function extractMediaMarkdown(markdown: string): string {
	const text = stripFencedCode(markdown);
	const matches: string[] = [];
	let i = 0;

	while (i < text.length) {
		if (text[i] === "\\") {
			i += 2;
			continue;
		}
		if (text[i] === "`") {
			const ticks = countRun(text, i, "`");
			const closed = findClosingCodeSpan(text, i + ticks, ticks);
			i = closed !== -1 ? closed : i + ticks;
			continue;
		}
		if (text.startsWith("<!--", i)) {
			const commentEnd = text.indexOf("-->", i + 4);
			i = commentEnd !== -1 ? commentEnd + 3 : i + 4;
			continue;
		}
		if (text.startsWith("![", i)) {
			if (text[i + 2] === "[") {
				const lineEnd = text.indexOf("\n", i + 3);
				const closeWiki = text.indexOf("]]", i + 3);
				if (closeWiki !== -1 && (lineEnd === -1 || closeWiki < lineEnd)) {
					const inner = text.slice(i + 3, closeWiki);
					if (!inner.includes("[[")) {
						const target = (inner.split("|")[0] ?? "").split("#")[0] ?? "";
						if (isMediaTarget(target)) matches.push(text.slice(i, closeWiki + 2));
						i = closeWiki + 2;
						continue;
					}
				}
			}

			const closeBracket = parseAltEnd(text, i + 2);
			if (closeBracket !== -1 && text[closeBracket + 1] === "(") {
				const parsed = parseMarkdownImageTarget(text, closeBracket + 1);
				if (parsed) {
					if (isMediaTarget(parsed.destination)) matches.push(text.slice(i, parsed.end));
					i = parsed.end;
					continue;
				}
			}

			i += 2;
			continue;
		}
		i++;
	}

	return matches.join("\n\n");
}
