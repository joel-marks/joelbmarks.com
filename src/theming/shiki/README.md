# Vendored code themes

Themes that Shiki does not bundle. Register them in `customCodeThemes` in `../presets.ts`.

| File | Source | Licence |
|---|---|---|
| `monokai-dimmed.json` | [microsoft/vscode](https://github.com/microsoft/vscode/blob/f93fdeb454a0f0fafe5f310408cec48dd3b6f58a/extensions/theme-monokai-dimmed/themes/dimmed-monokai-color-theme.json) at `f93fdeb` | MIT, Copyright (c) 2015 - present Microsoft Corporation. Full text in `LICENSE-vscode.txt`. |
| `gruvbox-light-paper.json` | Gruvbox Light Medium from [jdinhify/vscode-theme-gruvbox](https://github.com/jdinhify/vscode-theme-gruvbox), as shipped in Shiki 4.6.1 | MIT, Copyright © 2017 JD. Full text in `LICENSE-gruvbox.txt`. |

Changes to `monokai-dimmed.json`: a `name` was added, and comments and trailing commas were removed so that it is valid JSON. Every colour is as published.

Changes to `gruvbox-light-paper.json`: a new `name`, and ten token colours darkened, hue unchanged, just far enough to reach 4.5:1 on Paper's code background (`#f5f5f5`).

| Old | New | Old ratio | New ratio |
|---|---|---|---|
| `#458588` | `#3f797c` | 3.88 | 4.55 |
| `#928374` | `#7b6e62` | 3.37 | 4.53 |
| `#b57614` | `#9b6511` | 3.46 | 4.52 |
| `#b16286` | `#a25a7a` | 3.88 | 4.50 |
| `#79740e` | `#78730e` | 4.46 | 4.52 |
| `#689d6a` | `#517a53` | 2.91 | 4.52 |
| `#d79921` | `#936917` | 2.27 | 4.51 |
| `#7c6f64` | `#7b6e63` | 4.46 | 4.53 |
| `#d65d0e` | `#ba510c` | 3.55 | 4.51 |
| `#98971a` | `#757414` | 2.84 | 4.52 |
