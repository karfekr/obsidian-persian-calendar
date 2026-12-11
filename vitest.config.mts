import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		globals: true,
		environment: "node",
	},
	resolve: {
		alias: {
			src: path.resolve(import.meta.dirname, "./src"),
			obsidian: path.resolve(import.meta.dirname, "./tests/__mocks__/obsidian.ts"),
		},
	},
});
