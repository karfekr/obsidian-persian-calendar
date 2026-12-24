---
name: plugin-ui
description: Modify Persian Calendar sidebar, embedded blocks, timeline UI, navigation controls, settings forms or injected date fields.
---

1. Locate the state owner in [UI](../../../docs/ui-and-styles.md) or [timeline](../../../docs/architecture.md#timeline). Decide whether a change belongs to one leaf, every renderer or a saved draft.
2. Exercise the same action twice with divergent hosts. Browse one calendar while switching journals in another, or change a timeline filter while a preview is pending. Assert the unaffected host retains its state.
3. Extend the matching [view test](../../../docs/README.md). Check English and Persian labels, keyboard activation and focus after rerender. For a mounted control, repeat attach, detach and locale change. Count surviving handlers or buttons.
4. Record which [host checks](../../../docs/development-and-testing.md#host-checks) were actually observed.
