---
name: vault-safety
description: Audit or change Persian Calendar note writes, deletion, profile ownership, settings writeback or vault-wide migration.
---

1. Identify the durable target in [ownership](../../../docs/architecture.md#profiles) and the [write path](../../../docs/services-and-flows.md). Reproduce with flat storage, saved default and two journals where applicable.
2. Pause the relevant read, confirmation or save with `tests/helpers/deferred.ts`. Switch selection, then separately replace the file, change ownership or unload. Assert the exact surviving bytes and which host calls occurred. Include a successful control.
3. For deletion, introduce the padded alias after opening the menu. For automatic writes, protect configured sources and exercise the explicit action separately. For settings, spy on saveData before load and retry after rejection.
4. Run the operation’s [fixture](../../../docs/README.md) plus `profiles`. Stop if correctness requires choosing an ambiguous owner or redirecting historical paths.
