# Persian Calendar

Start with the matching [task route](docs/README.md). Read its guide section, source and closest test. Follow callers across boundaries only when the change crosses them. Repository skills in `.agents/skills/` cover calendar calculations, vault safety, plugin UI and release checks.

- Keep mobile and desktop support, command and view IDs, stored keys and the frozen API. Check [manifest](manifest.json) for compatibility. Ask before adding runtime dependencies or changing existing filenames, week IDs or emitted links.
- Use Tehran `CalendarDate` helpers. Folder tokens go inside brackets. In filenames brackets escape literals.
- Resolve file ownership through the root `NoteService`. Device selection can change while an operation awaits. Recheck identity and permission at the write. Use disposable fixtures.
- Update both locales for UI copy. Keep independent navigation state for each calendar host.
- Use the pnpm pin in [package.json](package.json), strict TypeScript and separate type imports. Never hand-edit generated `main.js` or `styles.css`.
- Reproduce regressions first. Before committing or opening a PR run `pnpm run lint`, `pnpm run format:check`, `pnpm run build` and `pnpm run test -- run`. Target upstream `dev`. See [validation](docs/development-and-testing.md) for host checks.

When behavior changes, update the owning guide and regression fixture together. Repair affected routes and skill links on moves. Keep shared rules here, procedures in skills and versioned facts in source. Record a decision only when a compatibility tradeoff would otherwise be hard to reconstruct.
