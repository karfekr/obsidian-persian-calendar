# Validation

Use the [pinned pnpm and scripts](../package.json). Install with `pnpm install --frozen-lockfile` when needed. Run `pnpm exec vitest run tests/services/profiles.test.ts` with the route's test path. Vitest uses [Node and an Obsidian alias](../vitest.config.mts). Prefer local host fakes and [deferred promises](../tests/helpers/deferred.ts) for event ordering. Check the original failure, then run related consumers and the [required checks](../AGENTS.md).

Use [oxfmt](../.oxfmtrc.json) on changed files. Build cleans both bundles, uses [Lightning CSS](../scripts/build-styles.mjs) and [esbuild](../esbuild.config.mjs), then typechecks. In an installed vault build a disposable source copy to avoid replacing live bundles. Staged hooks run nano-staged fixes, commitlint checks messages and pre-push runs build and tests.

## Host checks

Use a disposable vault. Compare fixture bytes and managed properties before and after writes. Exercise both languages, narrow and mobile layouts, keyboard, touch and desktop popouts. Open a sidebar, pinned and inherited blocks, periodic note and filtered timeline together. Switch journals, edit naming, resume across Tehran midnight and disable then re-enable with a date field open. Record observed behavior separately from mock results.

## Releases

Check [manifest](../manifest.json), package version, [compatibility map](../versions.json) and release notes. The [version script](../scripts/sync-version.mjs) rewrites metadata including the versions map and the package command formats the tree. Reserve it for version changes. Pushing tags triggers [publication](../.github/workflows/release.yml).
