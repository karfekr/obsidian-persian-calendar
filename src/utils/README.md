# Utility entry points

Check the [calendar contracts](../../docs/date-engine.md) before changing arithmetic or parsing. Use the exported signatures for accepted coordinates and optional arguments.

- [Calendar conversions](dateUtils/index.ts) and [Tehran clock](dateUtils/tehran.ts)
- [Dash labels](dashUtils/index.ts) (date pattern engine is imported directly from `persian-date-engine`)
- [Number conversion and formatting](formatters/index.ts)
- [Holiday lookup](eventUtils/index.ts) and [vault event parsing](vaultEventUtils/index.ts)

For consumers and regression fixtures use the [task index](../../docs/README.md).
