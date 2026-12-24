---
name: release-validation
description: Validate Persian Calendar release readiness, plugin bundles, version metadata and pre-PR checks.
---

1. Check the [release workflow](../../../.github/workflows/release.yml) against the intended revision. Compare manifest and package versions, minimum app version, versions map and available release notes. Flag mismatches before any version or publication action.
2. Run the four [repository checks](../../../AGENTS.md). If the checkout is installed, build a disposable copy of the current inputs, including untracked source. Verify nonempty main.js and styles.css beside manifest.json.
3. Report command failures, test totals and artifact checks separately from [desktop and mobile checks](../../../docs/development-and-testing.md#host-checks). Keep validation read-only with respect to tags and releases.
