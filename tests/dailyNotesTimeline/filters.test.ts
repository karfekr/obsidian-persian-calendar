import { extractCalloutMarkdown } from "src/templates/DailyNotesTimeline/callouts";
import { extractMediaMarkdown } from "src/templates/DailyNotesTimeline/media";
import { describe, expect, it } from "vitest";

describe("timeline callouts", () => {
	it("keeps built-in and custom types, including localized names with spaces", () => {
		const note = [
			"> A plain quote",
			"",
			"> [!tip] Tip",
			"> See [[Plan]].",
			"",
			"> [!project-status]+ Status",
			"> - [x] Done",
			"> [!شوخی میکنی]",
			"> البته که میشه",
			"",
			"Regular paragraph",
		].join("\r\n");

		expect(extractCalloutMarkdown(note)).toBe(
			[
				"> [!tip] Tip",
				"> See [[Plan]].",
				"",
				"> [!project-status]+ Status",
				"> - [x] Done",
				"",
				"> [!شوخی میکنی]",
				"> البته که میشه",
			].join("\n"),
		);
	});

	it("preserves nested callouts without duplicating them and unwraps them from ordinary quotes", () => {
		const source = "> [!note] Project\n> > [!tip]+ Nested project\n> > Content";
		expect(extractCalloutMarkdown(source)).toBe(source);
		expect(
			extractCalloutMarkdown("> Ordinary quote\n> > [!project-status] Title\n> > Content"),
		).toBe("> [!project-status] Title\n> Content");
	});

	it("ignores examples inside fenced code and preserves fenced code within callouts", () => {
		const source = [
			"~~~md",
			"> [!tip] Outside example",
			"~~~",
			"",
			"> [!project-status] Actual",
			"> ```md",
			"> [!tip] Inside example",
			"> ```",
		].join("\n");

		expect(extractCalloutMarkdown(source)).toBe(
			"> [!project-status] Actual\n> ```md\n> [!tip] Inside example\n> ```",
		);
	});
});

describe("timeline media", () => {
	it("extracts wiki-style and standard Markdown images, GIFs, videos, and audio exclusively", () => {
		const note = [
			"# Daily log",
			"",
			"Morning walk with ![[assets/sunrise.PNG|400]] and a quick clip:",
			"![[recordings/walk.mp4#t=5]]",
			"- Voice memo: ![[voice-note.m4a]]",
			"> Animation: ![[memes/laugh.gif|200]]",
			"",
			"Standard Markdown media:",
			'![Cover](images/cover.webp "Cover")',
			"![](<media/my clip (1).webm>)",
			"![Podcast](https://cdn.example.com/audio/episode.mp3?token=abc#t=30)",
			"![Loop](https://example.com/loop.GIF)",
		].join("\r\n");

		expect(extractMediaMarkdown(note)).toBe(
			[
				"![[assets/sunrise.PNG|400]]",
				"![[recordings/walk.mp4#t=5]]",
				"![[voice-note.m4a]]",
				"![[memes/laugh.gif|200]]",
				'![Cover](images/cover.webp "Cover")',
				"![](<media/my clip (1).webm>)",
				"![Podcast](https://cdn.example.com/audio/episode.mp3?token=abc#t=30)",
				"![Loop](https://example.com/loop.GIF)",
			].join("\n\n"),
		);
	});

	it("excludes non-media embeds, plain links, escaped syntax, code, and HTML comments", () => {
		const note = [
			"Plain text and [[photo.png]] wiki link and [label](video.mp4) Markdown link.",
			"![[Another Note]]",
			"![[Notes/Subnote.md]]",
			"![[Report.pdf]]",
			"![Document](files/report.pdf)",
			"\\![[escaped.png]] and \\![escaped](escaped.jpg)",
			"Inline `![[inline.png]]` and ``![inline](inline.mp4)``.",
			"<!-- ![[commented.png]] ![commented](commented.gif) -->",
			"```md",
			"![[fenced.png]]",
			"![fenced](fenced.mp3)",
			"```",
			"> ~~~",
			"> ![[quoted-fence.webm]]",
			"> ~~~",
			"Actual media: ![diagram](img(2).svg)",
		].join("\n");

		expect(extractMediaMarkdown(note)).toBe("![diagram](img(2).svg)");
	});
});
