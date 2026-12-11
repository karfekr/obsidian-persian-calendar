<div dir="ltr" align="center">

[**English**](CONTRIBUTING.md) / [**فارسی**](CONTRIBUTING_FA.md)

</div>

# Contributing Guide

Welcome to the community of people who keep this project alive! 💚

At the time of writing, this project has **over 15,000 downloads**. This means that every bug fix, every suggestion, and every small improvement can make a difference in the experience of thousands of users.

Contributing is not just about writing code. Reporting bugs, suggesting new features, improving documentation, answering users' questions, recommending the plugin to friends, and even sharing simple feedback are all valuable contributions to the growth of this project.

If you would like to contribute to the development of this plugin, please read the following guidelines.

## How to Contribute

1. **Fork** the repository.
2. Create a **branch** with a descriptive name (e.g., `fix/calendar-header` or `feat/shortcut`).
3. Make your changes and write small, meaningful commits.
4. Specify the version using `git tag` and the `manifest.json` file, then run `pnpm run version`.
5. Open a Pull Request and clearly describe the problem your changes address.

> The architecture of this project draws inspiration from successful Obsidian plugins such as
> [Notebook Navigator](https://github.com/johansan/notebook-navigator),
> [Templater](https://github.com/SilentVoid13/Templater), and
> [Journals](https://github.com/srg-kostyrko/obsidian-journal).
> If you would like to improve the architecture, please discuss your proposed changes with us before proceeding.
>
> Run `pnpm run lint` before submitting your changes. Tooling configurations and validation commands are documented in the [Development Guide](docs/development-and-testing.md).

> The only external runtime dependency of this plugin is
> [`@internationalized/date`](https://www.npmjs.com/package/@internationalized/date),
> part of Adobe's React Aria ecosystem. Please avoid introducing new dependencies without discussing them with us first.

## New to Obsidian Plugin Development?

If you have no experience developing Obsidian plugins but are eager to contribute, we recommend the following learning path:

**Learning TypeScript**:
[Recommended video](https://www.youtube.com/watch?v=BCg4U1FzODs)

**Understanding the structure of Obsidian plugins**:
[Recommended video](https://www.youtube.com/watch?v=AgXa03ZxJ88)

**Creating Pull Requests on GitHub**:
[Recommended video](https://www.youtube.com/watch?v=nCKdihvneS0)

**Understanding the plugin's core utility functions**:
Read the [utility functions documentation](src/utils/README.md) to familiarize yourself with these functions and learn how to use them in your contributions.

**Getting help when facing challenges**:
You can refer to the [official Obsidian developer documentation](https://docs.obsidian.md) or seek assistance from large language models such as
[Claude](https://claude.ai),
[ChatGPT](https://chatgpt.com),
[Gemini](https://gemini.google.com), and
[DeepSeek](https://chat.deepseek.com).

## Get in Touch

You can reach us by opening an issue in this GitHub repository or through the following channels:

<div align="center">

[![Telegram](https://img.shields.io/badge/Telegram-@HMalek-26A5E4?logo=telegram&logoColor=white)](https://t.me/HMalek)
[![Telegram](https://img.shields.io/badge/Telegram-@NedaManiam-26A5E4?logo=telegram&logoColor=white)](https://t.me/NedaManiam)

</div>
