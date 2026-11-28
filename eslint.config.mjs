import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier/flat";
import obsidianmd from "eslint-plugin-obsidianmd";
import globals from "globals";

export default defineConfig(
	globalIgnores(["main.js"]),
	...obsidianmd.configs.recommended,
	{
		files: ["src/**/*.ts"],
		languageOptions: { globals: globals.browser },
		rules: { "no-console": "warn" },
	},
	{
		files: ["**/*.{js,mjs,ts}"],
		rules: { eqeqeq: "error", "prefer-const": "error" },
	},
	{
		files: ["**/*.ts"],
		languageOptions: {
			parserOptions: {
				projectService: {
					allowDefaultProject: ["vitest.config.ts", "scripts/get-release-notes.ts"],
				},
				tsconfigRootDir: import.meta.dirname,
			},
		},
		rules: {
			"@typescript-eslint/consistent-type-imports": [
				"error",
				{ fixStyle: "separate-type-imports" },
			],
		},
	},
	prettier,
);
