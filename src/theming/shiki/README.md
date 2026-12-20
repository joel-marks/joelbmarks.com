# Vendored code themes

Themes that Shiki does not bundle. Register them in `customCodeThemes` in `../presets.ts`.

| File | Source | Licence |
|---|---|---|
| `monokai-dimmed.json` | [microsoft/vscode](https://github.com/microsoft/vscode/blob/f93fdeb454a0f0fafe5f310408cec48dd3b6f58a/extensions/theme-monokai-dimmed/themes/dimmed-monokai-color-theme.json) at `f93fdeb` | MIT, Copyright (c) 2015 - present Microsoft Corporation. Full text in `LICENSE-vscode.txt`. |
| `gruvbox-light-paper.json` | Gruvbox Light Medium from [jdinhify/vscode-theme-gruvbox](https://github.com/jdinhify/vscode-theme-gruvbox), as shipped in Shiki 4.6.1 | MIT, Copyright © 2017 JD. Full text in `LICENSE-gruvbox.txt`. |
| `min-light-default.json`, `min-dark-default.json` | Min Light and Min Dark from [miguelsolorio/min-theme](https://github.com/miguelsolorio/min-theme), as shipped in Shiki 4.6.1 | MIT, Copyright (c) 2018-2021 Miguel Solorio. Full text in `LICENSE-min.txt`. |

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

Changes to `min-light-default.json`: a new `name`, and five token colours darkened, hue unchanged, just far enough to reach 4.5:1 on Default's light code background (`#f7f7f7`).

| Old | New | Old ratio | New ratio |
|---|---|---|---|
| `#1976d2` | `#1872cc` | 4.30 | 4.54 |
| `#c2c3c5` | `#717173` | 1.65 | 4.55 |
| `#ff9800` | `#a56200` | 2.01 | 4.51 |
| `#22863a` | `#218238` | 4.32 | 4.54 |
| `#cd9731` | `#926b23` | 2.43 | 4.51 |

Changes to `min-dark-default.json`: a new `name`, and five token colours lightened, hue unchanged, just far enough to reach 4.5:1 on Default's dark code background (`#242424`).

| Old | New | Old ratio | New ratio |
|---|---|---|---|
| `#1976d2` | `#418eda` | 3.37 | 4.51 |
| `#6b737c` | `#848b92` | 3.23 | 4.50 |
| `#316bcd` | `#5d8ad8` | 3.04 | 4.50 |
| `#cd3131` | `#da6767` | 3.02 | 4.52 |
| `#800080` | `#b871b8` | 1.65 | 4.50 |
