import {
	matchesTags,
	matchesWords,
	parseQuery,
	type TimelineQuery,
} from "src/templates/DailyNotesTimeline/search";
import { describe, expect, it } from "vitest";

const query = (input: string) => parseQuery(input) as TimelineQuery;

describe("timeline search", () => {
	it("tells words from tags and finds nothing to do in an empty field", () => {
		expect(parseQuery("  Run #Sport/Gym  park ")).toEqual({
			words: ["run", "park"],
			tags: ["#sport/gym"],
		});
		expect(parseQuery("   ")).toBeNull();
		expect(parseQuery("#")).toBeNull();
	});

	it("needs every word, wherever it is", () => {
		expect(matchesWords(query("park run"), "A long Run\nin the park")).toBe(true);
		expect(matchesWords(query("park swim"), "A long Run\nin the park")).toBe(false);
	});

	it("does not care how Persian letters and half-spaces were typed", () => {
		expect(matchesWords(query("كتاب علي"), "کتاب علی را خواندم")).toBe(true);
		expect(matchesWords(query("می‌روم"), "فردا میروم")).toBe(true);
		expect(matchesWords(query("میروم"), "فردا می‌روم")).toBe(true);
	});

	it("matches a whole tag or its nested ones, in any case", () => {
		expect(matchesTags(query("#work"), ["#Work"])).toBe(true);
		expect(matchesTags(query("#work"), ["#work/meeting"])).toBe(true);
		expect(matchesTags(query("#work"), ["#workshop"])).toBe(false);
		expect(matchesTags(query("#کار #خانه"), ["#کار"])).toBe(false);
		expect(matchesTags(query("no tags asked for"), [])).toBe(true);
	});
});
